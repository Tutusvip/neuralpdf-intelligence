import asyncio
import logging
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from app.core.security import get_current_user
from app.core.prompts import SYSTEM_PROMPT_RAG, SYSTEM_PROMPT_STATUS
from app.core.ragas_logger import ragas_logger
from app.services.pdf_service import pdf_service
from app.services.llm_service import llm_service
from app.services.sql_service import sql_service
from app.services.monitoring_service import monitoring_service
from app.services.agentic.router import agent_router

logger = logging.getLogger(__name__)
router = APIRouter()

class ChatRequest(BaseModel):
    message: str

@router.post("/chat")
async def chat(request: ChatRequest, current_user: str = Depends(get_current_user)):
    try:
        from fastapi.responses import StreamingResponse

        # Router decision and retrieval run concurrently instead of
        # sequentially. document_search is the default/most common path, so
        # overlapping them removes one full serial LLM round-trip in the
        # common case. Trade-off: on the minority sql_query/system_status
        # paths this burns hybrid-search+rerank compute that ends up
        # discarded - deliberate, not a bug.
        decision, search_results = await asyncio.gather(
            agent_router.decide(request.message),
            pdf_service.search_hybrid(request.message, top_n=5, owner=current_user),
            return_exceptions=True,
        )
        if isinstance(decision, Exception):
            logger.warning("Router decision failed: %s", decision)
            decision = agent_router._fallback_heuristic(request.message)
        if isinstance(search_results, Exception):
            logger.warning("search_hybrid failed: %s", search_results)
            search_results = {"hits": {"hits": []}}

        is_quantitative = decision.tool == "sql_query"
        is_system_query = decision.tool == "system_status"

        if is_system_query:
            # Only fetched here - not on every request - since it's
            # DB-aggregate work irrelevant to ordinary document questions.
            system_context = await monitoring_service.get_system_summary_for_llm()
            user_prompt = f"{system_context}\n\nUsuário perguntou: {request.message}"

            async def status_generator():
                async for chunk in llm_service.stream_chat(SYSTEM_PROMPT_STATUS, user_prompt):
                    yield chunk
            return StreamingResponse(status_generator(), media_type="text/plain")

        if is_quantitative:
            # SQL Tool path - Non-streaming for simplicity in this path
            result = await sql_service.query(request.message, owner=current_user)
            return {"response": str(result), "source": "sql_agent"}

        # RAG path - Hybrid search (Elasticsearch + Qdrant + Neo4j, RRF fusion + rerank)
        hits = search_results.get('hits', {}).get('hits', [])

        context, contexts = "", []
        for hit in hits[:3]:
            source = hit.get('_source', {})
            content = (source.get('content') or source.get('metadata', {}).get('content_preview', ''))[:400]
            context += f"Doc: {source.get('filename')}\nContent: {content}\n---\n"
            contexts.append(content)

        if not context: context = "No info."

        user_prompt = f"CONTEXTO DE DOCUMENTOS:\n{context}\n\nPergunta: {request.message}"

        async def event_generator():
            chunks, stats = [], {}
            async for chunk in llm_service.stream_chat(SYSTEM_PROMPT_RAG, user_prompt, stats=stats):
                chunks.append(chunk)
                yield chunk
            # Logged after the last token has already been sent to the
            # client - adds a few ms to when the HTTP stream closes, not to
            # when the user sees tokens.
            try:
                ragas_logger.log_interaction(
                    query=request.message,
                    retrieved_contexts=contexts,
                    generated_answer="".join(chunks),
                    model=llm_service.model,
                    prompt_tokens=stats.get("prompt_tokens", 0),
                    completion_tokens=stats.get("completion_tokens", 0),
                    latency_ms=stats.get("latency_ms", 0.0),
                    metadata={
                        "owner": current_user,
                        "source_files": [h.get('_source', {}).get('filename') for h in hits[:3]],
                    },
                )
            except Exception as e:
                logger.warning("Falha ao registrar log RAGAS: %s", e)

        return StreamingResponse(event_generator(), media_type="text/plain")

    except Exception as e:
        logger.exception("Chat request failed: %s", e)
        raise HTTPException(status_code=500, detail=str(e))
