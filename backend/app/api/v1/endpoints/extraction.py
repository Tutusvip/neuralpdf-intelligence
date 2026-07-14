"""
V1 Extraction Endpoint

Exposes the Instructor-based structured extraction via REST API.
"""

import logging
from fastapi import APIRouter, BackgroundTasks, HTTPException, UploadFile, File, Form
from fastapi.responses import FileResponse
from app.models.schemas import ExtractionRequest, ExtractionResponse, ExtractedContract, ExtractedManual, DocumentExtraction
from app.services.agentic.extractor import extractor_service
from app.services.ingestion.loader import loader_service
from app.services.pdf_service import pdf_service
from app.db.mongodb import mongo_client
from app.core.metrics import IMAGE_EXTRACTIONS_TOTAL
from bson.objectid import ObjectId
import gridfs
import os
import tempfile

logger = logging.getLogger(__name__)
router = APIRouter()

@router.post("/extract", response_model=ExtractionResponse)
async def extract_structured_data(request: ExtractionRequest):
    """
    Extracts structured data from a PDF using LLM + Instructor.
    Returns 100% typed and validated Pydantic objects.
    """
    try:
        # 1. Get file from GridFS
        fs = mongo_client.get_fs()
        grid_file = fs.get(ObjectId(request.file_id))
        
        # 2. Save temporarily and load text
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
            tmp.write(grid_file.read())
            tmp_path = tmp.name
        
        try:
            text = loader_service.load_as_markdown(tmp_path)
            
            # 3. Extract based on type
            if request.extraction_type == "contract":
                result = extractor_service.extract_contract(text)
            elif request.extraction_type == "manual":
                result = extractor_service.extract_manual(text)
            else:
                raise HTTPException(status_code=400, detail=f"Tipo de extração inválido: {request.extraction_type}")
            
            pdf_service.record_extraction(
                file_id=request.file_id,
                extraction_type=request.extraction_type,
                data=result.model_dump(),
            )

            return ExtractionResponse(
                file_id=request.file_id,
                extraction_type=request.extraction_type,
                data=result.model_dump(),
                status="completed"
            )
        finally:
            os.unlink(tmp_path)
            
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro na extração: {str(e)}")

@router.post("/extract-to-file")
async def extract_to_file(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    output_format: str = Form(...) # 'xlsx' ou 'docx'
):
    try:
        import pandas as pd
        from docx import Document
        
        # Save temp file
        with tempfile.NamedTemporaryFile(suffix=".pdf" if file.filename.endswith(".pdf") else ".png", delete=False) as tmp:
            tmp.write(await file.read())
            tmp_path = tmp.name
            
        try:
            # OCR / text extraction
            text = loader_service.load_as_markdown(tmp_path)
            
            # Agent structuring
            structured_data = extractor_service.extract_document(text)
            
            output_filename = f"extracted_{file.filename}.{output_format}"
            output_path = os.path.join(tempfile.gettempdir(), output_filename)
            
            # Generate file
            if output_format == "xlsx":
                df = pd.DataFrame(structured_data.rows)
                df.to_excel(output_path, index=False)
            elif output_format == "docx":
                doc = Document()
                doc.add_heading(structured_data.document_type, 0)
                
                # Create table
                if structured_data.rows:
                    table = doc.add_table(rows=1, cols=len(structured_data.headers))
                    table.style = 'Table Grid'
                    hdr_cells = table.rows[0].cells
                    for i, header in enumerate(structured_data.headers):
                        hdr_cells[i].text = header
                    for row_data in structured_data.rows:
                        row_cells = table.add_row().cells
                        for i, key in enumerate(structured_data.headers):
                            # Ensure dict has the key or just iterate values if it matches
                            val = row_data.get(key, "")
                            row_cells[i].text = str(val)
                doc.save(output_path)
            else:
                raise HTTPException(status_code=400, detail="Formato inválido. Use 'xlsx' ou 'docx'.")
                
            # Delete the generated output file after it's been sent to the client
            # (it was leaking in tempfile.gettempdir() indefinitely before this)
            background_tasks.add_task(lambda p: os.path.exists(p) and os.unlink(p), output_path)

            return FileResponse(
                output_path,
                media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" if output_format == "xlsx" else "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                filename=output_filename
            )
        finally:
            # Increment image extraction counter if source was an image
            if not file.filename.lower().endswith(".pdf"):
                try:
                    db = mongo_client.get_db()
                    db['usage_stats'].update_one(
                        {"_id": "image_extractions"},
                        {"$inc": {"count": 1}},
                        upsert=True
                    )
                    IMAGE_EXTRACTIONS_TOTAL.inc()
                except Exception as e:
                    logger.warning("Failed to increment image_extractions counter: %s", e)
            os.unlink(tmp_path)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

