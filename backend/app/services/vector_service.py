import logging
from qdrant_client import QdrantClient
from qdrant_client.http import models
from app.core.config import settings
import uuid

logger = logging.getLogger(__name__)

class VectorService:
    def __init__(self):
        self.client = None
        self.collection_name = "documents"
        self.model = None
        # Client and Model initialized on first use

    def _get_client(self):
        if self.client:
            return self.client
        
        try:
            from qdrant_client import QdrantClient
            from qdrant_client.http import models
            
            self.client = QdrantClient(url=settings.QDRANT_URL)
            # Ensure collection exists
            try:
                self.client.get_collection(self.collection_name)
            except Exception:
                try:
                    self.client.create_collection(
                        collection_name=self.collection_name,
                        vectors_config=models.VectorParams(size=384, distance=models.Distance.COSINE)
                    )
                except Exception as e:
                    logger.error("Failed to create Qdrant collection: %s", e)
            
            # Always ensure the Full-text index exists for filename
            try:
                self.client.create_payload_index(
                    collection_name=self.collection_name,
                    field_name="filename",
                    field_schema=models.TextIndexParams(
                        type="text",
                        tokenizer=models.TokenizerType.WORD,
                        min_token_len=2,
                        max_token_len=20,
                        lowercase=True
                    )
                )
            except Exception:
                # Likely already exists, which is fine
                pass

            # Keyword index on the canonical file_id, for fast delete-by-filter
            try:
                self.client.create_payload_index(
                    collection_name=self.collection_name,
                    field_name="file_id",
                    field_schema=models.PayloadSchemaType.KEYWORD
                )
            except Exception:
                pass

            return self.client
        except Exception as e:
            logger.error("Failed to connect to Qdrant: %s", e)
            return None

    def _get_model(self):
        if self.model:
            return self.model
        
        try:
            from sentence_transformers import SentenceTransformer
            # Using a lightweight, high-performance model
            self.model = SentenceTransformer('all-MiniLM-L6-v2')
            return self.model
        except Exception as e:
            logger.error("Failed to load embedding model: %s", e)
            return None

    def index_document(self, file_id, filename, content, metadata):
        client = self._get_client()
        model = self._get_model()

        if not client or not model:
            return

        try:
            from app.services.ingestion.chunker import chunker_service
            chunks = chunker_service.split_text(content) or [content]

            # Batch-encode all chunks in a single call
            vectors = model.encode(chunks).tolist()

            from qdrant_client.http import models
            points = [
                models.PointStruct(
                    # Deterministic ID based on the canonical file_id + chunk index,
                    # so two files sharing a filename/hash never collide
                    id=str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{file_id}_{i}")),
                    vector=vector,
                    payload={
                        "file_id": file_id,
                        "filename": filename,
                        "content_preview": chunk[:200],
                        "chunk_index": i,
                        **metadata,
                        "owner": metadata.get("owner") or ""
                    }
                )
                for i, (chunk, vector) in enumerate(zip(chunks, vectors))
            ]
            client.upsert(collection_name=self.collection_name, points=points)
        except Exception as e:
            logger.error("Error indexing in Qdrant: %s", e)

    def search(self, query, owner=None):
        client = self._get_client()
        model = self._get_model()

        if not client or not model:
             return {"hits": {"total": {"value": 0}, "hits": []}}

        try:
            # Generate query embedding
            query_vector = model.encode(query).tolist()

            from qdrant_client.http import models

            owner_condition = None
            if owner:
                owner_condition = models.Filter(should=[
                    models.FieldCondition(key="owner", match=models.MatchValue(value=owner)),
                    models.FieldCondition(key="owner", match=models.MatchValue(value=""))
                ])

            # 1. Vector Search (Semantic)
            vector_hits = []
            try:
                search_result = client.search(
                    collection_name=self.collection_name,
                    query_vector=query_vector,
                    query_filter=owner_condition,
                    limit=10, # Return more results
                    score_threshold=0.05 # VERY low threshold to ensure SOMETHING shows up
                )
                for hit in search_result:
                    vector_hits.append(hit)
            except: pass

            # 2. Keyword Match (Filename) - Case-insensitive fallback
            keyword_hits = []
            try:
                # Qdrant Text index is lowercase: True, so we search with lowercase query
                search_term = query.lower()
                filename_condition = models.FieldCondition(
                    key="filename",
                    match=models.MatchText(text=search_term)
                )
                scroll_filter = models.Filter(must=[filename_condition, owner_condition]) if owner_condition else \
                    models.Filter(should=[filename_condition])
                scroll_result = client.scroll(
                    collection_name=self.collection_name,
                    scroll_filter=scroll_filter,
                    limit=10
                )[0]
                for hit in scroll_result:
                    keyword_hits.append(hit)
            except: pass
            
            # Combine
            hits = []
            seen_ids = set()

            # Add keyword hits first
            for hit in keyword_hits:
                if hit.id not in seen_ids:
                    meta = dict(hit.payload)
                    meta["type"] = "Vector Point (Filename Match)"
                    hits.append({
                        "_score": 1.0,
                        "_source": {
                            "filename": hit.payload.get("filename"),
                            "metadata": meta
                        },
                        "highlight": {}
                    })
                    seen_ids.add(hit.id)

            # Add semantic hits
            for hit in vector_hits:
                if hit.id not in seen_ids:
                    meta = dict(hit.payload)
                    meta["type"] = "Vector Point (Semantic)"
                    hits.append({
                        "_score": hit.score,
                        "_source": {
                            "filename": hit.payload.get("filename"),
                            "metadata": meta
                        },
                        "highlight": {}
                    })
                    seen_ids.add(hit.id)

            return {
                "hits": {
                    "total": {"value": len(hits)},
                    "hits": hits
                }
            }
        except Exception as e:
            logger.error("Qdrant search error: %s", e)
            return {"hits": {"total": {"value": 0}, "hits": []}}

    def delete_document(self, file_id):
        client = self._get_client()
        if not client:
            return

        try:
            from qdrant_client.http import models
            client.delete(
                collection_name=self.collection_name,
                points_selector=models.FilterSelector(
                    filter=models.Filter(
                        must=[
                            models.FieldCondition(
                                key="file_id",
                                match=models.MatchValue(value=file_id)
                            )
                        ]
                    )
                )
            )
        except Exception as e:
            logger.error("Qdrant deletion error: %s", e)

vector_service = VectorService()
