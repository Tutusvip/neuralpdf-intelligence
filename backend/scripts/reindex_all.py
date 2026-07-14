import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # run from backend/scripts/, imports need backend/ on sys.path

from app.services.pdf_service import pdf_service
from app.services.search_service import search_service
from app.services.graph_service import graph_service
from app.services.vector_service import vector_service

def reindex():
    print("Starting global reindex...")
    docs = list(pdf_service.collection.find({}))
    print(f"Found {len(docs)} documents in MongoDB.")
    
    for i, doc in enumerate(docs):
        filename = doc.get("filename")
        content = doc.get("text_content", "")
        gridfs_id = doc.get("file_id") or doc.get("gridfs_id")
        
        # Clean metadata for JSON serialization
        metadata = dict(doc)
        if "_id" in metadata:
            del metadata["_id"]
        
        print(f"[{i+1}/{len(docs)}] Indexing: {filename}")
        
        # 1. Index in Elastic
        try:
            search_service.index_document(
                doc_id=gridfs_id,
                filename=filename,
                content=content,
                metadata=metadata
            )
            print("  - Elastic: OK")
        except Exception as e:
            print(f"  - Elastic: ERROR {e}")

        # 2. Index in Neo4j
        try:
            graph_service.index_document(gridfs_id, filename, metadata)
            print("  - Neo4j: OK")
        except Exception as e:
            print(f"  - Neo4j: ERROR {e}")

        # 3. Index in Qdrant
        try:
            vector_service.index_document(gridfs_id, filename, content, metadata)
            print("  - Qdrant: OK")
        except Exception as e:
            print(f"  - Qdrant: ERROR {e}")

    print("\nReindex complete!")

if __name__ == "__main__":
    reindex()
