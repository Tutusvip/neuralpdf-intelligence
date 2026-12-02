from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, Response
from fastapi.openapi.docs import get_swagger_ui_html
from slowapi.errors import RateLimitExceeded
from slowapi import _rate_limit_exceeded_handler
from app.api.endpoints import upload, search, chat, images, translator, auth, notes
from app.api.v1.routes import v1_router
from app.core.config import settings
from app.core.security import get_current_user
from app.core.logging_config import setup_logging
from app.core.telemetry import setup_telemetry
from app.core.middleware import TelemetryMiddleware
from app.core.rate_limit import limiter
from prometheus_client import generate_latest, CONTENT_TYPE_LATEST

setup_logging()

app = FastAPI(title="Aplicação Web 2 - PDF Processor", docs_url=None)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory="app/static"), name="static")

@app.get("/docs", include_in_schema=False)
async def custom_swagger_ui_html():
    return get_swagger_ui_html(
        openapi_url=app.openapi_url,
        title=app.title + " - Swagger UI",
        swagger_css_url="/static/css/swagger.css?v=1.9"
    )

# Auth endpoints (not protected - this is how you get a token)
app.include_router(auth.router, prefix="/api", tags=["auth"])

_auth_dep = [Depends(get_current_user)]

# Legacy endpoints (backward compatibility)
app.include_router(upload.router, prefix="/api", tags=["upload"], dependencies=_auth_dep)
app.include_router(search.router, prefix="/api", tags=["search"], dependencies=_auth_dep)
app.include_router(chat.router, prefix="/api", tags=["chat"], dependencies=_auth_dep)
app.include_router(images.router, prefix="/api", tags=["images"], dependencies=_auth_dep)
app.include_router(translator.router, prefix="/api", tags=["translator"], dependencies=_auth_dep)
app.include_router(notes.router, prefix="/api", tags=["notes"], dependencies=_auth_dep)

# Extraction & monitoring (previously mounted under /api/v1 — unified
# under /api since there's no other API version to distinguish from)
app.include_router(v1_router, prefix="/api", dependencies=_auth_dep)

# Telemetry Middleware (captures latency, errors, active requests)
app.add_middleware(TelemetryMiddleware)

# Telemetry (OpenTelemetry instrumentation)
setup_telemetry(app)

# Prometheus metrics endpoint
@app.get("/metrics", include_in_schema=False)
async def prometheus_metrics():
    return Response(
        content=generate_latest(),
        media_type=CONTENT_TYPE_LATEST
    )

@app.get("/")
def read_root():
    return FileResponse('app/static/index.html')
