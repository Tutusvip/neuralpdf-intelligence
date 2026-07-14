from qdrant_client import QdrantClient
from app.core.config import settings

class QdrantDBClient:
    def __init__(self):
        self.client = QdrantClient(
            url=settings.QDRANT_URL,
            api_key=settings.QDRANT_API_KEY,
        )

    def get_client(self) -> QdrantClient:
        return self.client

    def recreate_collection(self, collection_name: str, vector_size: int):
        from qdrant_client.http import models
        self.client.recreate_collection(
            collection_name=collection_name,
            vectors_config=models.VectorParams(size=vector_size, distance=models.Distance.COSINE),
        )

# Singleton instance
qdrant_client = QdrantDBClient()
