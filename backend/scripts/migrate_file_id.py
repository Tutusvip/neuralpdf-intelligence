"""
One-off backfill: retrofits the canonical `file_id` (== stringified GridFS
ObjectId) onto records that predate it. Idempotent - safe to re-run.

Three additive passes, no deletes:
  1. Mongo `pdf_metadata`: set file_id (from gridfs_id, or str(_id) as a last
     resort) and a computed `status` for any doc missing it.
  2. Qdrant: patch `file_id` into the payload of points still matched by the
     old `filename`/`hash` key. Point ids are NOT reassigned here - that is a
     separate, later migration (delete + re-upsert under the new
     file_id-based point id) run only after this pass shows 100% coverage.
  3. Neo4j: SET d.file_id on nodes still matched by `filename`.

Elasticsearch needs no migration - it has been keyed by the file id (as its
native `_id`) since before this backfill existed.
"""
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # run from backend/scripts/, imports need backend/ on sys.path

from app.services.file_registry_service import file_registry_service
from app.services.graph_service import graph_service
from app.services.vector_service import vector_service

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("migrate_file_id")


def migrate_mongo():
    print("\n=== Pass 1: MongoDB (pdf_metadata) ===")
    collection = file_registry_service.collection
    docs = list(collection.find({}))
    print(f"Found {len(docs)} documents.")

    patched = 0
    for doc in docs:
        if doc.get("file_id"):
            continue
        file_id = doc.get("gridfs_id") or str(doc["_id"])
        index_status = doc.get("index_status") or {}
        if index_status:
            status = "ready" if all(v == "ok" for v in index_status.values()) else "partial"
        else:
            status = "ready"  # already-serving file, assume ok if nothing recorded

        collection.update_one(
            {"_id": doc["_id"]},
            {"$set": {"file_id": file_id, "gridfs_id": file_id, "status": status}},
        )
        patched += 1
        print(f"  - {doc.get('filename')}: file_id={file_id}, status={status}")

    print(f"Patched {patched}/{len(docs)} documents.")


def migrate_qdrant():
    print("\n=== Pass 2: Qdrant (payload file_id patch) ===")
    client = vector_service._get_client()
    if not client:
        print("  Qdrant unavailable - skipping.")
        return

    from qdrant_client.http import models

    docs = list(file_registry_service.collection.find({}))
    for doc in docs:
        file_id = doc.get("file_id")
        filename = doc.get("filename")
        if not file_id or not filename:
            continue

        scroll_filter = models.Filter(
            must=[models.FieldCondition(key="filename", match=models.MatchValue(value=filename))]
        )
        offset = None
        patched = 0
        while True:
            points, offset = client.scroll(
                collection_name=vector_service.collection_name,
                scroll_filter=scroll_filter,
                limit=100,
                offset=offset,
                with_payload=True,
            )
            if not points:
                break
            for p in points:
                if p.payload.get("file_id") == file_id:
                    continue
                client.set_payload(
                    collection_name=vector_service.collection_name,
                    payload={"file_id": file_id},
                    points=[p.id],
                )
                patched += 1
            if offset is None:
                break
        if patched:
            print(f"  - {filename}: patched {patched} point(s) with file_id={file_id}")


def migrate_neo4j():
    print("\n=== Pass 3: Neo4j (file_id property) ===")
    driver = graph_service._get_driver()
    if not driver:
        print("  Neo4j unavailable - skipping.")
        return

    docs = list(file_registry_service.collection.find({}))
    with driver.session() as session:
        patched = 0
        for doc in docs:
            file_id = doc.get("file_id")
            filename = doc.get("filename")
            if not file_id or not filename:
                continue
            result = session.run(
                """
                MATCH (d:Document {filename: $filename})
                WHERE d.file_id IS NULL OR d.file_id <> $file_id
                SET d.file_id = $file_id
                RETURN count(d) AS n
                """,
                filename=filename,
                file_id=file_id,
            )
            n = result.single()["n"]
            if n:
                patched += n
                print(f"  - {filename}: set file_id on {n} node(s)")
    print(f"Patched {patched} node(s) total.")


if __name__ == "__main__":
    migrate_mongo()
    migrate_qdrant()
    migrate_neo4j()
    print("\nBackfill complete. Re-run any time - every pass is idempotent.")
