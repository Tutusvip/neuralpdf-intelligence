from pymongo import MongoClient
import gridfs
import os
from bson.objectid import ObjectId

client = MongoClient(os.getenv("MONGODB_URL", "mongodb://mongodb:27017"))
db = client['pdf_db']
fs = gridfs.GridFS(db)
tasks_collection = db['translation_tasks']

# Delete translated files from GridFS
tasks = tasks_collection.find()
for task in tasks:
    if "grid_id" in task:
        try:
            fs.delete(ObjectId(task["grid_id"]))
            print(f"Deleted translated file: {task['grid_id']}")
        except Exception as e:
            print("Error deleting from GridFS:", e)

# Delete all tasks
result = tasks_collection.delete_many({})
print(f"Deleted {result.deleted_count} translation tasks.")
