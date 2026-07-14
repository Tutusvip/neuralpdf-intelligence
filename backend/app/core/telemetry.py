"""
Observability & Telemetry Configuration

Configures OpenTelemetry for tracing the entire RAG pipeline.
Each service call (retrieval, reranking, LLM, extraction) is wrapped
in spans to allow full visibility in tools like LangSmith or Arize Phoenix.
"""

import functools
from typing import Callable, Any
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from app.core.config import settings

tracer_provider = TracerProvider()
tracer = trace.get_tracer("pdf-intelligence-rag")

def setup_telemetry(app):
    """Initialize OpenTelemetry and instrument FastAPI"""
    # OTLP Exporter (compatible with Jaeger, Arize Phoenix, etc.)
    endpoint = settings.OTEL_EXPORTER_OTLP_ENDPOINT
    if endpoint:
        otlp_exporter = OTLPSpanExporter(endpoint=endpoint)
        span_processor = BatchSpanProcessor(otlp_exporter)
        tracer_provider.add_span_processor(span_processor)
    
    trace.set_tracer_provider(tracer_provider)
    
    # Auto-instrument FastAPI endpoints
    FastAPIInstrumentor.instrument_app(app)

def trace_step(step_name: str):
    """
    Decorator to trace a function as a named step in the RAG chain.
    
    Usage:
        @trace_step("hybrid_search")
        async def search(query: str): ...
    """
    def decorator(func: Callable) -> Callable:
        @functools.wraps(func)
        async def async_wrapper(*args, **kwargs) -> Any:
            with tracer.start_as_current_span(step_name) as span:
                span.set_attribute("step.name", step_name)
                try:
                    result = await func(*args, **kwargs)
                    span.set_attribute("step.status", "success")
                    return result
                except Exception as e:
                    span.set_attribute("step.status", "error")
                    span.set_attribute("step.error", str(e))
                    raise
        
        @functools.wraps(func)
        def sync_wrapper(*args, **kwargs) -> Any:
            with tracer.start_as_current_span(step_name) as span:
                span.set_attribute("step.name", step_name)
                try:
                    result = func(*args, **kwargs)
                    span.set_attribute("step.status", "success")
                    return result
                except Exception as e:
                    span.set_attribute("step.status", "error")
                    span.set_attribute("step.error", str(e))
                    raise
        
        import asyncio
        if asyncio.iscoroutinefunction(func):
            return async_wrapper
        return sync_wrapper
    return decorator
