import logging
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from bson.objectid import ObjectId
from bson.errors import InvalidId
from pymongo import MongoClient
from app.core.config import settings
from app.core.security import get_current_user
from app.services.pdf_service import pdf_service
from app.services.file_registry_service import file_registry_service

logger = logging.getLogger(__name__)
router = APIRouter()

_client = MongoClient(settings.MONGODB_URL)
_notes = _client["pdf_db"]["notes"]


def _sync_index(note_id: str, title: str, content: str, owner: str) -> bool:
    """Registers/indexes the note's own text so it becomes searchable and
    shows up in 'Dados Estruturados' - uses the note's own Mongo _id as the
    canonical file_id (notes have no GridFS blob, source_type='note').
    Returns whether indexing succeeded, so the API can tell the frontend."""
    try:
        pdf_service.register_content(
            file_id=note_id,
            filename=title or "Nota sem título",
            content=content,
            owner=owner,
            source_type="note",
        )
        return True
    except Exception as e:
        logger.warning("Falha ao indexar nota %s: %s", note_id, e)
        return False


class NoteIn(BaseModel):
    title: str
    category: str = "Geral"
    content: str = ""
    file_name: Optional[str] = None
    file_id: Optional[str] = None


def _serialize(doc: dict, indexed: Optional[bool] = None) -> dict:
    return {
        "id": str(doc["_id"]),
        "title": doc.get("title", ""),
        "category": doc.get("category", "Geral"),
        "content": doc.get("content", ""),
        "fileName": doc.get("file_name"),
        "fileId": doc.get("file_id"),
        "date": doc.get("created_at", datetime.utcnow()).strftime("%Y-%m-%d"),
        "indexed": indexed,
    }


def _find_owned(note_id: str, owner: str) -> dict:
    try:
        doc = _notes.find_one({"_id": ObjectId(note_id)})
    except InvalidId:
        doc = None
    if not doc or doc.get("owner") != owner:
        raise HTTPException(status_code=404, detail="Documento não encontrado")
    return doc


@router.get("/notes")
async def list_notes(current_user: str = Depends(get_current_user)):
    docs = list(_notes.find({"owner": current_user}).sort("created_at", -1))
    note_ids = [str(d["_id"]) for d in docs]
    indexed_ids = {
        r["file_id"] for r in file_registry_service.collection.find(
            {"file_id": {"$in": note_ids}, "status": "ready"}, {"file_id": 1}
        )
    }
    return [_serialize(doc, indexed=str(doc["_id"]) in indexed_ids) for doc in docs]


@router.post("/notes")
async def create_note(note: NoteIn, current_user: str = Depends(get_current_user)):
    doc = {
        "owner": current_user,
        "title": note.title,
        "category": note.category,
        "content": note.content,
        "file_name": note.file_name,
        "file_id": note.file_id,
        "created_at": datetime.utcnow(),
    }
    result = _notes.insert_one(doc)
    doc["_id"] = result.inserted_id
    indexed = _sync_index(str(result.inserted_id), note.title, note.content, current_user)
    return _serialize(doc, indexed=indexed)


@router.put("/notes/{note_id}")
async def update_note(note_id: str, note: NoteIn, current_user: str = Depends(get_current_user)):
    _find_owned(note_id, current_user)
    _notes.update_one(
        {"_id": ObjectId(note_id)},
        {"$set": {"title": note.title, "category": note.category, "content": note.content}}
    )
    indexed = _sync_index(note_id, note.title, note.content, current_user)
    return _serialize(_notes.find_one({"_id": ObjectId(note_id)}), indexed=indexed)


@router.delete("/notes/{note_id}")
async def delete_note(note_id: str, current_user: str = Depends(get_current_user)):
    _find_owned(note_id, current_user)
    _notes.delete_one({"_id": ObjectId(note_id)})
    try:
        pdf_service.delete_document(note_id, owner=current_user)
    except HTTPException:
        pass  # note predates indexing (no registry/index entry yet) - fine to ignore
    except Exception as e:
        logger.warning("Falha ao remover nota %s dos índices: %s", note_id, e)
    return {"message": "Documento removido"}
