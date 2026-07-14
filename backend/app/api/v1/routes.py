"""
V1 Routes Aggregator

Collects all v1 endpoint routers into a single router
that is mounted in main.py under /api/v1.
"""

from fastapi import APIRouter
from app.api.v1.endpoints import extraction, monitoring

v1_router = APIRouter()

v1_router.include_router(extraction.router, prefix="/extraction", tags=["v1-extraction"])
v1_router.include_router(monitoring.router, tags=["v1-monitoring"])
