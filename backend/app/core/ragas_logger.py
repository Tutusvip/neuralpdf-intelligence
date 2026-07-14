"""
RAGAS Quality Logger

Stores each LLM interaction (query + retrieved context + response) 
in MongoDB for later RAGAS evaluation (Faithfulness, Answer Relevancy, etc.).

This structured log enables offline quality measurement without 
affecting runtime performance.
"""

from datetime import datetime
from typing import List, Optional, Dict, Any
from app.db.mongodb import mongo_client

class RAGASLogger:
    def __init__(self):
        self.collection = mongo_client.get_collection("ragas_evaluation_logs")

    def log_interaction(
        self,
        query: str,
        retrieved_contexts: List[str],
        generated_answer: str,
        model: str,
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        latency_ms: float = 0.0,
        metadata: Optional[Dict[str, Any]] = None
    ):
        """
        Log a complete RAG interaction for RAGAS evaluation.
        
        Fields stored:
        - query: The user's original question
        - contexts: The chunks retrieved by the hybrid search
        - answer: The LLM's generated response
        - model: Which model was used
        - tokens: Token counts for cost tracking
        - latency_ms: Total response time
        - metadata: Any extra info (reranker scores, source doc IDs, etc.)
        """
        doc = {
            "query": query,
            "contexts": retrieved_contexts,
            "answer": generated_answer,
            "model": model,
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
            "total_tokens": prompt_tokens + completion_tokens,
            "latency_ms": latency_ms,
            "metadata": metadata or {},
            "created_at": datetime.utcnow(),
            # RAGAS scores will be populated offline by evaluation scripts
            "ragas_scores": {
                "faithfulness": None,
                "answer_relevancy": None,
                "context_precision": None,
                "context_recall": None
            }
        }
        self.collection.insert_one(doc)

    def get_logs(self, limit: int = 100, skip: int = 0):
        """Retrieve logs for RAGAS evaluation"""
        return list(
            self.collection.find()
            .sort("created_at", -1)
            .skip(skip)
            .limit(limit)
        )

ragas_logger = RAGASLogger()
