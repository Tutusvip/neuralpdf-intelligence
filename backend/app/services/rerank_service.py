import logging
from sentence_transformers import CrossEncoder
import time

logger = logging.getLogger(__name__)


class RerankService:
    def __init__(self):
        self.model_name = 'cross-encoder/ms-marco-MiniLM-L-6-v2'
        self.model = None

    def _get_model(self):
        if self.model is None:
            try:
                logger.info("Loading Rerank model: %s...", self.model_name)
                self.model = CrossEncoder(self.model_name)
                logger.info("Rerank model loaded successfully.")
            except Exception as e:
                logger.error("Error loading Rerank model: %s", e)
        return self.model

    def rerank(self, query, documents, top_n=10):
        """
        Reranks a list of documents based on a query.
        documents should be a list of dicts with at least 'content' or 'text'.
        """
        model = self._get_model()
        if not model or not documents:
            return documents[:top_n]

        # Prepare pairs for cross-encoder
        # Documents usually come with _source which contains content
        pairs = []
        for doc in documents:
            content = ""
            if "_source" in doc:
                content = doc["_source"].get("content") or doc["_source"].get("text_content") or ""
            elif "content" in doc:
                content = doc["content"]
            
            # Truncate content for reranker performance
            pairs.append([query, str(content)[:2000]])

        try:
            start_time = time.time()
            scores = model.predict(pairs)
            
            # Attach scores to documents
            for i, score in enumerate(scores):
                documents[i]["rerank_score"] = float(score)

            # Sort by rerank_score
            sorted_docs = sorted(documents, key=lambda x: x.get("rerank_score", -100), reverse=True)
            
            logger.info("Reranked %d docs in %.2fs", len(documents), time.time() - start_time)
            return sorted_docs[:top_n]
        except Exception as e:
            logger.error("Rerank failed: %s", e)
            return documents[:top_n]

rerank_service = RerankService()
