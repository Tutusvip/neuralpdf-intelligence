"""
Agent Router

Replaces keyword/string matching with a real LLM-driven decision: given the
user's message, the model picks which tool the chat should use. Same
instructor + OpenAI-compatible-Ollama pattern already used by
ExtractorService, so it works with a plain instruction-following model
(no dependency on native function-calling support in the configured model).
"""

import logging
import os
import time
from typing import Literal

import instructor
from openai import OpenAI
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.metrics import STAGE_LATENCY

logger = logging.getLogger(__name__)


class RouteDecision(BaseModel):
    tool: Literal["system_status", "sql_query", "document_search"] = Field(
        description=(
            "system_status: perguntas sobre saúde/status do sistema, dos bancos de dados ou do agente. "
            "sql_query: perguntas quantitativas sobre os documentos (quantos, média, total, distribuição). "
            "document_search: perguntas sobre o conteúdo dos documentos do usuário (padrão para o resto)."
        )
    )
    reasoning: str = Field(description="Uma frase curta explicando a escolha.")


class AgentRouter:
    def __init__(self):
        api_key = settings.OPENAI_API_KEY

        if not api_key or api_key.startswith("dummy"):
            base_url = "http://host.docker.internal:11434/v1"
            self.client = instructor.from_openai(
                OpenAI(base_url=base_url, api_key="ollama"),
                mode=instructor.Mode.JSON
            )
            # Routing is a 3-way classification, not prose generation - a
            # small model is plenty and meaningfully faster than reusing the
            # full llama3 (benchmarked: qwen3:0.6b ~40% faster, same
            # accuracy on representative routing prompts). The final RAG
            # answer still goes through the full model via llm_service.
            self.model = os.getenv("ROUTER_MODEL", "qwen3:0.6b")
        else:
            self.client = instructor.from_openai(OpenAI(api_key=api_key))
            self.model = "gpt-4o-mini"

    def _decide_sync(self, message: str) -> RouteDecision:
        return self.client.chat.completions.create(
            model=self.model,
            response_model=RouteDecision,
            max_retries=1,
            messages=[
                {
                    "role": "system",
                    "content": "Você roteia mensagens de um chat sobre documentos para a ferramenta certa.",
                },
                {"role": "user", "content": message},
            ],
        )

    async def decide(self, message: str) -> RouteDecision:
        """
        Asks the LLM which tool fits the message. Falls back to a keyword
        heuristic if the model/Ollama is unavailable or returns something
        unusable — the chat must keep working even without a live LLM router.
        """
        import asyncio

        start = time.perf_counter()
        try:
            return await asyncio.to_thread(self._decide_sync, message)
        except Exception as e:
            logger.warning("AgentRouter: falling back to keyword heuristic (%s)", e)
            return self._fallback_heuristic(message)
        finally:
            STAGE_LATENCY.labels(stage="router_decision").observe(time.perf_counter() - start)

    @staticmethod
    def _fallback_heuristic(message: str) -> RouteDecision:
        lowered = message.lower()
        if any(k in lowered for k in [
            "status", "agente", "sistema", "saúde", "health", "monitor", "métricas"
        ]):
            return RouteDecision(tool="system_status", reasoning="fallback: palavra-chave de sistema")
        if any(k in lowered for k in [
            "quantos", "quantas", "média", "total", "soma", "distribuição", "maior", "menor",
            "how many", "average", "sum", "distribution", "highest", "lowest", "count"
        ]):
            return RouteDecision(tool="sql_query", reasoning="fallback: palavra-chave quantitativa")
        return RouteDecision(tool="document_search", reasoning="fallback: padrão")


agent_router = AgentRouter()
