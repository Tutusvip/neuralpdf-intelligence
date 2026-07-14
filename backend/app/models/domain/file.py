from enum import Enum
from datetime import datetime
from typing import Optional
from pydantic import BaseModel


class FileStatus(str, Enum):
    UPLOADED = "uploaded"
    PROCESSING = "processing"
    READY = "ready"
    PARTIAL = "partial"
    TRANSLATING = "translating"
    TRANSLATED = "translated"
    FAILED = "failed"


class FileRecord(BaseModel):
    file_id: str
    filename: str
    hash: Optional[str] = None
    owner: Optional[str] = None
    page_count: Optional[int] = None
    upload_date: Optional[datetime] = None
    cover_id: Optional[str] = None
    status: FileStatus = FileStatus.UPLOADED
    store_status: dict = {}
