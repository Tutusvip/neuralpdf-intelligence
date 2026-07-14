import logging
from elasticsearch import Elasticsearch
from app.core.config import settings
import time

logger = logging.getLogger(__name__)


class SearchService:
    def __init__(self):
        self.es = Elasticsearch(settings.ELASTICSEARCH_URL)
        self.index_name = "documents"
        # Connection check moved to lazy method to prevent blocking startup

    def _ensure_connection(self):
        try:
            if not self.es.ping():
                logger.warning("Elasticsearch not reachable yet.")
                return False
            self._create_index_if_not_exists()
            return True
        except Exception as e:
            logger.error("Elasticsearch connection error: %s", e)
            return False

    def _create_index_if_not_exists(self):
        try:
            if not self.es.indices.exists(index=self.index_name):
                self.es.indices.create(index=self.index_name, body={
                    "mappings": {
                    "properties": {
                        "filename": {"type": "keyword"},
                        "content": {"type": "text"},
                        "metadata": {"type": "object"}
                    }
                }
            })
        except Exception as e:
            logger.error("Error creating index: %s", e)

    def index_document(self, doc_id, filename, content, metadata):
        body = {
            "filename": filename,
            "content": content,
            "metadata": metadata
        }
        return self.es.index(index=self.index_name, id=doc_id, body=body)

    def search(self, query, owner=None):
        if not self._ensure_connection():
             return {"hits": {"total": {"value": 0}, "hits": []}}

        must = [{
            "multi_match": {
                "query": query,
                "fields": ["content", "filename"],
                "operator": "or"
            }
        }]
        body = {"query": {"bool": {"must": must}}, "size": 10}

        if owner:
            body["query"]["bool"]["filter"] = [{
                "bool": {
                    "should": [
                        {"term": {"metadata.owner.keyword": owner}},
                        {"bool": {"must_not": {"exists": {"field": "metadata.owner"}}}}
                    ],
                    "minimum_should_match": 1
                }
            }]

        try:
            return self.es.search(index=self.index_name, body=body)
        except Exception as e:
            logger.error("Search failed: %s", e)
            return {"hits": {"total": {"value": 0}, "hits": []}}

    def delete_document(self, doc_id):
        if not self._ensure_connection():
            return False
            
        try:
            self.es.delete(index=self.index_name, id=doc_id)
            return True
        except Exception as e:
            logger.error("Failed to delete from Elasticsearch: %s", e)
            return False

search_service = SearchService()
