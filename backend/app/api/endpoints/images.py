from fastapi import APIRouter, HTTPException, Response
from bson.objectid import ObjectId
from app.services.file_registry_service import file_registry_service

router = APIRouter()

fs = file_registry_service.get_fs()

@router.get("/images/{image_id}")
async def get_image(image_id: str):
    try:
        grid_out = fs.get(ObjectId(image_id))
        return Response(content=grid_out.read(), media_type="image/jpeg")
    except Exception:
        raise HTTPException(status_code=404, detail="Image not found")
