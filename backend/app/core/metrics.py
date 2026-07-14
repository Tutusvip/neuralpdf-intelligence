"""
Prometheus Metrics for LLM Observability

Defines all Prometheus metrics used to monitor the RAG pipeline:
- Token consumption (prompt + completion)
- Latency per stage (Embedding, Search, Neo4j, LLM)
- Cost estimation
- Request counts and error rates
"""

from prometheus_client import Counter, Histogram, Gauge, Info

# --- Request-Level Metrics ---

REQUEST_COUNT = Counter(
    "rag_requests_total",
    "Total number of RAG pipeline requests",
    ["endpoint", "method", "status_code"]
)

REQUEST_LATENCY = Histogram(
    "rag_request_latency_seconds",
    "Total request latency in seconds",
    ["endpoint"],
    buckets=[0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0, 60.0]
)

# --- Token Metrics ---

TOKENS_TOTAL = Counter(
    "llm_tokens_total",
    "Total tokens consumed (prompt + completion)",
    ["model", "token_type"]  # token_type: "prompt" or "completion"
)

# --- Feature Usage Metrics ---
# Mirrors (doesn't replace) the persistent `usage_stats` Mongo counter used by
# the "Extrações IA (Imagens)" KPI card - that one survives restarts and is
# what the dashboard reads; this one makes the same event visible/alertable
# in Grafana/Prometheus without an extra DB round-trip from the scrape path.

IMAGE_EXTRACTIONS_TOTAL = Counter(
    "image_extractions_total",
    "Total number of image/non-PDF documents processed via /extract-to-file"
)

TOKENS_PER_REQUEST = Histogram(
    "llm_tokens_per_request",
    "Token count distribution per request",
    ["model"],
    buckets=[50, 100, 250, 500, 1000, 2000, 4000, 8000, 16000]
)

# --- Stage Latency Metrics ---

STAGE_LATENCY = Histogram(
    "rag_stage_latency_seconds",
    "Latency per RAG pipeline stage",
    ["stage"],  # stages: "embedding", "qdrant_search", "es_search", "neo4j_query", "reranking", "router_decision", "llm_generation"
    buckets=[0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0]
)

# --- Cost Metrics ---

COST_ESTIMATE = Counter(
    "llm_cost_estimate_usd",
    "Estimated cost in USD based on model pricing",
    ["model"]
)

# Model pricing per 1M tokens (input/output)
MODEL_PRICING = {
    "gemini-1.5-flash": {"input": 0.075, "output": 0.30},
    "gemini-1.5-pro": {"input": 1.25, "output": 5.00},
    "gpt-4o-mini": {"input": 0.15, "output": 0.60},
    "gpt-4o": {"input": 2.50, "output": 10.00},
}

def record_tokens(model: str, prompt_tokens: int, completion_tokens: int):
    """Record token usage and estimate cost"""
    TOKENS_TOTAL.labels(model=model, token_type="prompt").inc(prompt_tokens)
    TOKENS_TOTAL.labels(model=model, token_type="completion").inc(completion_tokens)
    TOKENS_PER_REQUEST.labels(model=model).observe(prompt_tokens + completion_tokens)
    
    # Cost estimation
    pricing = MODEL_PRICING.get(model, MODEL_PRICING["gpt-4o-mini"])
    cost = (prompt_tokens * pricing["input"] / 1_000_000) + \
           (completion_tokens * pricing["output"] / 1_000_000)
    COST_ESTIMATE.labels(model=model).inc(cost)

# --- Health Metrics ---

ACTIVE_REQUESTS = Gauge(
    "rag_active_requests",
    "Number of currently active requests"
)

ERROR_COUNT = Counter(
    "rag_errors_total",
    "Total number of errors in the RAG pipeline",
    ["stage", "error_type"]
)
