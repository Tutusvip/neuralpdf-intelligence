from elasticsearch import AsyncElasticsearch
from app.core.config import settings

class ElasticsearchDBClient:
    def __init__(self):
        self.client = AsyncElasticsearch(
            hosts=[settings.ELASTICSEARCH_URL]
        )

    async def get_client(self) -> AsyncElasticsearch:
        return self.client

    async def close(self):
        await self.client.close()

# Singleton instance
elasticsearch_client = ElasticsearchDBClient()
