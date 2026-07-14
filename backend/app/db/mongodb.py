from pymongo import MongoClient
import gridfs
from app.core.config import settings

class MongoDBClient:
    def __init__(self):
        self.client = MongoClient(settings.MONGODB_URL)
        self.db = self.client[settings.MONGODB_DB_NAME]
        self.fs = gridfs.GridFS(self.db)
        
    def get_db(self):
        return self.db

    def get_fs(self):
        return self.fs

    def get_collection(self, collection_name: str):
        return self.db[collection_name]
        
    def close(self):
        self.client.close()

# Singleton instance
mongo_client = MongoDBClient()
