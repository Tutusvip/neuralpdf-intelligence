import logging
from datetime import datetime
from typing import Optional

from bson.objectid import ObjectId

from app.db.mongodb import mongo_client
from app.models.domain.file import FileStatus

logger = logging.getLogger(__name__)


class FileRegistryService:
    """Single source of truth for file identity (`file_id` == stringified GridFS
    ObjectId). Every feature that needs to look up, create, or update a file's
    registry record should go through this service instead of opening its own
    MongoClient/GridFS connection against `pdf_db`."""

    def __init__(self):
        self.db = mongo_client.get_db()
        self.fs = mongo_client.get_fs()
        self.collection = self.db["pdf_metadata"]

    def get_fs(self):
        return self.fs

    def find_by_hash(self, file_hash: str) -> Optional[dict]:
        return self.collection.find_one({"hash": file_hash})

    def register(
        self,
        *,
        file_id: str,
        filename: str,
        text_content: str,
        owner: Optional[str],
        file_hash: Optional[str] = None,
        cover_id: Optional[str] = None,
        page_count: int = 1,
        source_type: str = "upload",
    ) -> dict:
        metadata = {
            "filename": filename,
            "hash": file_hash,
            "file_id": file_id,
            "gridfs_id": file_id,  # dual-write for one release; drop once backfill is confirmed complete
            "cover_id": str(cover_id) if cover_id else None,
            "text_content": text_content,
            "page_count": page_count,
            "upload_date": datetime.utcnow(),
            "status": FileStatus.UPLOADED.value,
            "source_type": source_type,
        }
        if owner:
            # Omit the key entirely rather than writing `"owner": None` -
            # owner_filter() (app/core/security.py) treats a MISSING owner
            # field as "legacy/ownerless, visible to everyone", but an
            # explicit null value doesn't match its $exists check and would
            # silently hide the record from every user.
            metadata["owner"] = owner
        self.collection.insert_one(metadata)
        return metadata

    def get(self, file_id: str) -> Optional[dict]:
        """Canonical lookup. Falls back to the pre-migration `gridfs_id` field
        and a legacy direct `_id` match for records that predate the file_id
        backfill (`backend/migrate_file_id.py`)."""
        doc = self.collection.find_one({"file_id": file_id})
        if doc:
            return doc
        doc = self.collection.find_one({"gridfs_id": file_id})
        if doc:
            return doc
        try:
            return self.collection.find_one({"_id": ObjectId(file_id)})
        except Exception:
            return None

    def list(self, ofilter: Optional[dict] = None):
        return self.collection.find(ofilter or {}).sort("upload_date", -1)

    def update_status(self, file_id: str, status: FileStatus, **fields):
        update = {"status": status.value if isinstance(status, FileStatus) else status}
        update.update(fields)
        self.collection.update_one({"file_id": file_id}, {"$set": update})

    def delete(self, file_id: str):
        doc = self.collection.find_one({"file_id": file_id})
        source_type = (doc or {}).get("source_type", "upload")
        self.collection.delete_many({"file_id": file_id})
        if source_type != "upload":
            return  # notes/translations never had a GridFS blob to clean up
        try:
            self.fs.delete(ObjectId(file_id))
        except Exception as e:
            logger.warning("Error deleting GridFS file %s: %s", file_id, e)


file_registry_service = FileRegistryService()
