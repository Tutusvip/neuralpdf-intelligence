"""
V1 Monitoring Endpoint

Provides real-time monitoring data for the custom frontend dashboard:
- Token consumption, latency, and cost metrics
- RAGAS quality logs
- Service health checks
"""

from fastapi import APIRouter, HTTPException
from app.services.monitoring_service import monitoring_service
from prometheus_client import REGISTRY
from datetime import datetime

router = APIRouter()

@router.get("/monitoring/metrics")
async def get_metrics():
    """
    Returns aggregated metrics from both Prometheus and MongoDB.
    """
    db_stats = await monitoring_service.get_system_stats()
    
    # Collect Prometheus metrics
    req_total = 0
    req_errors = 0
    req_active = 0
    latency_stats = {}

    for metric in REGISTRY.collect():
        for sample in metric.samples:
            name = sample.name
            labels = sample.labels
            value = sample.value
            
            if name == "rag_requests_total_total":
                req_total += value
                if labels.get("status_code", "").startswith("5"):
                    req_errors += value
            elif name == "rag_active_requests":
                req_active = value
            elif name == "rag_stage_latency_seconds_sum":
                stage = labels.get("stage", "unknown")
                if stage not in latency_stats:
                    latency_stats[stage] = {"total_time": 0, "count": 0, "avg": 0}
                latency_stats[stage]["total_time"] = value
            elif name == "rag_stage_latency_seconds_count":
                stage = labels.get("stage", "unknown")
                if stage not in latency_stats:
                    latency_stats[stage] = {"total_time": 0, "count": 0, "avg": 0}
                latency_stats[stage]["count"] = value
                if value > 0:
                    latency_stats[stage]["avg"] = latency_stats[stage]["total_time"] / value
    
    return {
        **db_stats,
        "requests": {
            "total": req_total,
            "errors": req_errors,
            "active": req_active
        },
        "latency": latency_stats
    }

@router.get("/monitoring/logs")
async def get_ragas_logs(limit: int = 50, skip: int = 0):
    db = monitoring_service.db
    logs_cursor = db.ragas_evaluation_logs.find().sort("created_at", -1).skip(skip).limit(limit)
    logs = list(logs_cursor)
    for log in logs:
        log["_id"] = str(log["_id"])
        if isinstance(log.get("created_at"), datetime):
            log["created_at"] = log["created_at"].isoformat()
    return {"logs": logs, "total": len(logs)}

@router.get("/monitoring/health")
async def get_health():
    return await monitoring_service.get_service_health()
