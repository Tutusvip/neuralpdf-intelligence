import redis.asyncio as redis
from app.core.config import settings

class RedisClient:
    def __init__(self):
        self.redis = redis.from_url(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True
        )

    def get_client(self) -> redis.Redis:
        return self.redis

    async def close(self):
        await self.redis.close()

# Singleton instance
redis_client = RedisClient()
