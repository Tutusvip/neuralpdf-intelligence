"""
FastAPI Telemetry Middleware

Intercepts every request to capture:
- Total latency per endpoint
- Active request count
- Error tracking
- Request counters by status code
"""

import time
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response
from app.core.metrics import REQUEST_COUNT, REQUEST_LATENCY, ACTIVE_REQUESTS, ERROR_COUNT

class TelemetryMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        # Skip metrics endpoint to avoid recursion
        if request.url.path == "/metrics":
            return await call_next(request)
        
        endpoint = request.url.path
        method = request.method
        
        ACTIVE_REQUESTS.inc()
        start_time = time.perf_counter()
        
        try:
            response = await call_next(request)
            status_code = response.status_code
            
            # Record metrics
            REQUEST_COUNT.labels(
                endpoint=endpoint,
                method=method,
                status_code=str(status_code)
            ).inc()
            
            REQUEST_LATENCY.labels(endpoint=endpoint).observe(
                time.perf_counter() - start_time
            )
            
            return response
            
        except Exception as e:
            ERROR_COUNT.labels(
                stage="http_request",
                error_type=type(e).__name__
            ).inc()
            
            REQUEST_COUNT.labels(
                endpoint=endpoint,
                method=method,
                status_code="500"
            ).inc()
            
            raise
        finally:
            ACTIVE_REQUESTS.dec()
