from pydantic_settings import BaseSettings
from typing import Optional

class Settings(BaseSettings):
    # API Settings
    API_V1_STR: str = "/api/v1"
    PROJECT_NAME: str = "Enterprise PDF Intelligence RAG"

    # MongoDB Setup
    MONGODB_URL: str = "mongodb://mongodb:27017"
    MONGODB_DB_NAME: str = "pdf_db"

    # Qdrant Setup
    QDRANT_URL: str = "http://qdrant:6333"
    QDRANT_API_KEY: Optional[str] = None
    
    # Elasticsearch Setup
    ELASTICSEARCH_URL: str = "http://elasticsearch:9200"

    # Neo4j Setup
    NEO4J_URI: str = "bolt://neo4j:7687"
    NEO4J_USER: str = "neo4j"
    NEO4J_PASSWORD: str = "password"

    # Redis Setup
    REDIS_URL: str = "redis://redis:6379/0"

    # Auth settings
    SECRET_KEY: str = "dev-secret-key-change-me-in-prod"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days

    # Email settings - leave RESEND_API_KEY empty to just log verification/reset links
    RESEND_API_KEY: Optional[str] = None
    EMAIL_FROM: str = "NeuralPDF <no-reply@neuralpdf.local>"
    FRONTEND_URL: str = "http://localhost:3000"

    # CORS - comma-separated list of allowed origins. Defaults cover the Vite
    # dev server (3000/5173) plus FRONTEND_URL itself.
    ALLOWED_ORIGINS: str = "http://localhost:3000,http://localhost:5173"

    @property
    def cors_origins(self) -> list[str]:
        origins = {o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()}
        origins.add(self.FRONTEND_URL)
        return list(origins)

    # LLM & Observability settings
    OPENAI_API_KEY: Optional[str] = None
    LANGCHAIN_API_KEY: Optional[str] = None
    LANGCHAIN_TRACING_V2: str = "false"
    
    # Telemetry
    OTEL_EXPORTER_OTLP_ENDPOINT: Optional[str] = None

    class Config:
        case_sensitive = True
        env_file = ".env"

settings = Settings()
