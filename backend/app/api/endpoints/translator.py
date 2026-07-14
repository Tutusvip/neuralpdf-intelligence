import logging
from fastapi import APIRouter, UploadFile, File, HTTPException, BackgroundTasks, Depends
from fastapi.responses import FileResponse, StreamingResponse
import os
import uuid
import shutil
import io
import anyio
from datetime import datetime
from bson.objectid import ObjectId
from app.services.translator_service import translate_docx, translate_pdf_to_docx, translate_md_to_docx, extract_text_from_docx
from app.services.file_registry_service import file_registry_service
from app.services.pdf_service import pdf_service
from app.models.domain.file import FileStatus
from app.core.security import get_current_user

logger = logging.getLogger(__name__)
router = APIRouter()

# Registry (Mongo `pdf_metadata` + GridFS) is owned by file_registry_service -
# no more standalone MongoClient here.
fs = file_registry_service.get_fs()
db = file_registry_service.db
tasks_collection = db['translation_tasks']

UPLOAD_DIR = "app/static/uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

def update_task_progress(task_id: str, progress: int, status_msg: str):
    tasks_collection.update_one(
        {"_id": task_id},
        {"$set": {"progress": progress, "status_msg": status_msg, "last_update": datetime.utcnow()}}
    )

@router.get("/translate/ping")
async def ping_translator():
    return {"status": "ok", "message": "Translator API is up"}

@router.get("/translate/available")
async def get_available_documents():
    """List all PDFs in metadata that can be translated."""
    try:
        # Only original uploads are translatable sources - notes and
        # already-translated outputs also live in pdf_metadata now (so they
        # show up in "Dados Estruturados"/search/chat), but they must not
        # show up here as if they were translatable documents themselves.
        metadata_cursor = file_registry_service.list({"source_type": {"$in": ["upload", None]}})
        available = []

        # Get all translation tasks for status mapping
        tasks = {t.get("source_file_id"): t for t in tasks_collection.find() if t.get("source_file_id")}

        # Batch-check which completed translations actually made it into the
        # searchable/chat-answerable index (source_type="translation").
        completed_grid_ids = [str(t["grid_id"]) for t in tasks.values() if t.get("status") == "completed" and t.get("grid_id")]
        indexed_grid_ids = {
            r["file_id"] for r in file_registry_service.collection.find(
                {"file_id": {"$in": completed_grid_ids}, "source_type": "translation", "status": "ready"}, {"file_id": 1}
            )
        } if completed_grid_ids else set()

        for meta in metadata_cursor:
            file_id = meta.get("file_id") or meta.get("gridfs_id")
            task = tasks.get(file_id, {})
            grid_id = task.get("grid_id")

            # Ensure serialization-safe values
            available.append({
                "file_id": str(file_id),
                "filename": meta.get("filename"),
                "upload_date": meta.get("upload_date").isoformat() if isinstance(meta.get("upload_date"), datetime) else str(meta.get("upload_date")),
                "status": task.get("status", "not_started"),
                "progress": task.get("progress", 0),
                "status_msg": task.get("status_msg", ""),
                "task_id": str(task.get("_id")) if task and task.get("_id") else None,
                "indexed": (grid_id in indexed_grid_ids) if task.get("status") == "completed" else None,
            })
            
        return available
    except Exception as e:
        logger.error("Error listing available documents for translation: %s", e)
        raise HTTPException(status_code=500, detail=str(e))

async def background_translate(task_id: str, file_id: str, original_filename: str, original_extension: str, owner: str = None):
    is_md = original_extension.lower() == '.md'
    input_ext = '.md' if is_md else '.pdf'
    input_path = os.path.join(UPLOAD_DIR, f"{task_id}_input{input_ext}")
    output_path = os.path.join(UPLOAD_DIR, f"{task_id}_output.docx")
    
    try:
        update_task_progress(task_id, 5, "Recuperando arquivo do banco...")
        
        # 1. Get file from GridFS
        grid_file = fs.get(ObjectId(file_id))
        with open(input_path, "wb") as f:
            f.write(grid_file.read())
            
        def progress_callback(percent, msg):
            update_task_progress(task_id, percent, msg)

        # 2. Translate
        if is_md:
            await anyio.to_thread.run_sync(translate_md_to_docx, input_path, output_path, progress_callback)
        else:
            await anyio.to_thread.run_sync(translate_pdf_to_docx, input_path, output_path, progress_callback)

        # 3. Store translated version in GridFS
        with open(output_path, "rb") as f:
            file_data = f.read()
            grid_id = fs.put(file_data, filename=f"traduzido_{original_filename}.docx")

        # 4. Index the translated text so it's searchable/chat-answerable and
        # shows up in "Dados Estruturados" (reads output_path while it's
        # still on disk - the finally block below removes it).
        try:
            translated_text = extract_text_from_docx(output_path)
            source_meta = file_registry_service.get(file_id) or {}
            pdf_service.register_content(
                file_id=str(grid_id),
                filename=f"traduzido_{original_filename}.docx",
                content=translated_text,
                owner=owner,
                source_type="translation",
                page_count=source_meta.get("page_count", 1),
            )
        except Exception as e:
            logger.warning("Falha ao indexar tradução %s: %s", grid_id, e)

        # Mark task as completed
        tasks_collection.update_one(
            {"_id": task_id},
            {"$set": {
                "status": "completed",
                "progress": 100,
                "status_msg": "Concluído",
                "grid_id": str(grid_id),
                "finished_at": datetime.utcnow()
            }}
        )
        file_registry_service.update_status(file_id, FileStatus.TRANSLATED)
    except Exception as e:
        logger.error("Error in background translation: %s", e)
        tasks_collection.update_one(
            {"_id": task_id},
            {"$set": {"status": "error", "error_msg": str(e), "status_msg": "Erro no processamento"}}
        )
        file_registry_service.update_status(file_id, FileStatus.FAILED)
    finally:
        # Cleanup local files
        for path in [input_path, output_path]:
            if os.path.exists(path):
                try: os.remove(path)
                except: pass

@router.post("/translate/{file_id}")
async def start_translation(file_id: str, background_tasks: BackgroundTasks, current_user: str = Depends(get_current_user)):
    # Check if document exists
    meta = file_registry_service.get(file_id)
    if not meta:
        raise HTTPException(status_code=404, detail="Documento não encontrado")

    # Check if there is already a processing task
    existing_task = tasks_collection.find_one({"source_file_id": file_id, "status": "processing"})
    if existing_task:
        return {"task_id": existing_task["_id"], "message": "Já existe uma tradução em curso."}

    task_id = str(uuid.uuid4())

    # Register/Insert task (removing any old task first)
    tasks_collection.delete_one({"source_file_id": file_id})
    tasks_collection.insert_one({
        "_id": task_id,
        "source_file_id": file_id,
        "filename": meta.get("filename"),
        "status": "processing",
        "progress": 0,
        "status_msg": "Iniciando...",
        "created_at": datetime.utcnow()
    })
    file_registry_service.update_status(file_id, FileStatus.TRANSLATING)

    # Start background task
    original_name = meta.get("filename", "documento.pdf")
    base_name, ext = os.path.splitext(original_name)
    background_tasks.add_task(background_translate, task_id, file_id, base_name, ext, current_user)

    return {"task_id": task_id}

@router.get("/translate/status/{task_id}")
async def get_translation_status(task_id: str):
    task = tasks_collection.find_one({"_id": task_id})
    if not task:
        raise HTTPException(status_code=404, detail="Tarefa não encontrada")
    
    # Remove _id from response
    task["task_id"] = task.pop("_id")
    return {k: str(v) if isinstance(v, (datetime, ObjectId)) else v for k, v in task.items()}

@router.get("/translate/download/{task_id}")
async def download_translated_file(task_id: str):
    task = tasks_collection.find_one({"_id": task_id})
    if not task or task.get("status") != "completed":
        raise HTTPException(status_code=404, detail="Arquivo não disponível para download")
    
    grid_id = task.get("grid_id")
    try:
        file_data = fs.get(ObjectId(grid_id))
        
        # Safely replace extension, handling both .pdf and .PDF
        original_name = task.get('filename', 'documento')
        base_name, _ = os.path.splitext(original_name)
        new_filename = f"traduzido_{base_name}.docx"

        return StreamingResponse(
            io.BytesIO(file_data.read()),
            media_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            headers={"Content-Disposition": f"attachment; filename={new_filename}"}
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro ao recuperar arquivo: {str(e)}")
