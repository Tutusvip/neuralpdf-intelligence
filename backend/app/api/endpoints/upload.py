import asyncio
import logging
from fastapi import APIRouter, Depends, UploadFile, File, HTTPException
from app.core.security import get_current_user
from app.services.pdf_service import pdf_service

logger = logging.getLogger(__name__)
router = APIRouter()

from typing import List

@router.post("/upload")
async def upload_pdf(files: List[UploadFile] = File(...), current_user: str = Depends(get_current_user)):
    valid_files = []
    errors = []

    for file in files:
        if file.content_type not in ["application/pdf", "text/markdown", "text/x-markdown"] and not file.filename.lower().endswith(".md"):
            errors.append(f"{file.filename}: Apenas arquivos PDF e Markdown (.md) são permitidos")
            continue
        valid_files.append(file)

    # Process valid files concurrently instead of one-by-one
    outcomes = await asyncio.gather(
        *[pdf_service.process_pdf(file, owner=current_user) for file in valid_files],
        return_exceptions=True
    )

    results = []
    for file, outcome in zip(valid_files, outcomes):
        if isinstance(outcome, HTTPException):
            errors.append(f"{file.filename}: {outcome.detail}")
        elif isinstance(outcome, Exception):
            errors.append(f"{file.filename}: {str(outcome)}")
        else:
            results.append(outcome)

    # Construct a summary message
    msg = f"Processados {len(results)} de {len(files)} arquivos."
    if errors:
        msg += f" Erros: {'; '.join(errors)}"

    return {"message": msg, "results": results, "errors": errors}

@router.get("/extracted")
async def get_extracted_data(current_user: str = Depends(get_current_user)):
    try:
        from fastapi.responses import JSONResponse
        from fastapi.encoders import jsonable_encoder
        data = pdf_service.get_all_extracted_data(owner=current_user)
        return JSONResponse(content=jsonable_encoder(data))
    except Exception as e:
        logger.error("Error fetching extracted data: %s", e)
        raise HTTPException(status_code=500, detail=str(e))

@router.delete("/database/reset")
async def delete_all_documents(current_user: str = Depends(get_current_user)):
    try:
        pdf_service.delete_all_documents(owner=current_user)
        return {"message": "Seus documentos foram removidos com sucesso"}
    except Exception as e:
        logger.error("Error in delete_all_documents: %s", e)
        raise HTTPException(status_code=500, detail=str(e))

@router.delete("/documents/{file_id}")
async def delete_document(file_id: str, current_user: str = Depends(get_current_user)):
    try:
        pdf_service.delete_document(file_id, owner=current_user)
        return {"message": "Document deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


