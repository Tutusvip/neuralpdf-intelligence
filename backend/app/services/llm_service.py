import asyncio
import json
import logging
import os
import time
from app.core.config import settings
from app.core.metrics import STAGE_LATENCY

logger = logging.getLogger(__name__)

# Transient network errors only - a bad response body / non-2xx status won't
# fix itself on retry, so those are not included here.
RETRY_BACKOFF_SECONDS = [1, 2]


def _is_transient(exc, httpx_module):
    return isinstance(exc, (httpx_module.ConnectError, httpx_module.ConnectTimeout, httpx_module.ReadTimeout))


class LLMService:
    def __init__(self):
        self.api_url = os.getenv("LLM_API_URL", "http://localhost:11434/api/generate") # Default to Ollama
        self.chat_api_url = os.getenv("LLM_CHAT_API_URL", self.api_url.replace("/api/generate", "/api/chat"))
        self.model = os.getenv("LLM_MODEL", "llama3")

    async def stream_chat(self, system_prompt: str, user_prompt: str, stats: dict = None):
        """Like stream_text, but uses Ollama's /api/chat with separated
        system/user roles (matches the message-role pattern already used by
        AgentRouter/ExtractorService) instead of stream_text's flat prompt
        string. If `stats` is passed, it's mutated in place with
        prompt_tokens/completion_tokens/latency_ms read off Ollama's final
        chunk, so callers can log the interaction after streaming completes
        without a second LLM call."""
        import httpx
        start = time.perf_counter()
        last_error = None
        try:
            # Only retries before the first token is yielded - once output
            # has reached the client there's no way to "undo" a partial
            # answer, so a mid-stream failure just appends the error suffix
            # instead of retrying.
            for attempt, delay in enumerate([0] + RETRY_BACKOFF_SECONDS):
                if delay:
                    logger.warning("Retrying chat stream (attempt %d) after %ss", attempt + 1, delay)
                    await asyncio.sleep(delay)
                got_output = False
                try:
                    async with httpx.AsyncClient(timeout=300.0) as client:
                        async with client.stream("POST", self.chat_api_url, json={
                            "model": self.model,
                            "messages": [
                                {"role": "system", "content": system_prompt},
                                {"role": "user", "content": user_prompt},
                            ],
                            "stream": True,
                        }) as response:
                            async for line in response.aiter_lines():
                                if not line:
                                    continue
                                json_data = json.loads(line)
                                content = json_data.get("message", {}).get("content")
                                if content:
                                    got_output = True
                                    yield content
                                if json_data.get("done"):
                                    if stats is not None:
                                        stats["prompt_tokens"] = json_data.get("prompt_eval_count", 0)
                                        stats["completion_tokens"] = json_data.get("eval_count", 0)
                                    return
                except Exception as e:
                    last_error = e
                    if got_output or not _is_transient(e, httpx):
                        logger.error("Chat streaming error: %s", e)
                        yield f"\n[Erro na IA: {e}]"
                        return
            logger.error("Chat streaming error: %s", last_error)
            yield f"\n[Erro na IA: {last_error}]"
        finally:
            elapsed = time.perf_counter() - start
            STAGE_LATENCY.labels(stage="llm_generation").observe(elapsed)
            if stats is not None:
                stats["latency_ms"] = elapsed * 1000

    async def stream_text(self, prompt: str):
        """Streams response from Ollama using a generator and httpx."""
        import httpx
        start = time.perf_counter()
        last_error = None
        try:
            for attempt, delay in enumerate([0] + RETRY_BACKOFF_SECONDS):
                if delay:
                    logger.warning("Retrying stream_text (attempt %d) after %ss", attempt + 1, delay)
                    await asyncio.sleep(delay)
                got_output = False
                try:
                    async with httpx.AsyncClient(timeout=300.0) as client:
                        async with client.stream("POST", self.api_url, json={
                            "model": self.model,
                            "prompt": prompt,
                            "stream": True
                        }) as response:
                            async for line in response.aiter_lines():
                                if line:
                                    json_data = json.loads(line)
                                    if 'response' in json_data:
                                        got_output = True
                                        yield json_data['response']
                                    if json_data.get('done'):
                                        return
                except Exception as e:
                    last_error = e
                    if got_output or not _is_transient(e, httpx):
                        logger.error("Streaming error: %s", e)
                        yield f"\n[Erro na IA: {e}]"
                        return
            logger.error("Streaming error: %s", last_error)
            yield f"\n[Erro na IA: {last_error}]"
        finally:
            STAGE_LATENCY.labels(stage="llm_generation").observe(time.perf_counter() - start)

    async def generate_text(self, prompt: str, mock_response: str = None):
        import httpx
        start = time.perf_counter()
        last_error = None
        try:
            for attempt, delay in enumerate([0] + RETRY_BACKOFF_SECONDS):
                if delay:
                    logger.warning("Retrying Ollama request (attempt %d) after %ss", attempt + 1, delay)
                    await asyncio.sleep(delay)
                try:
                    async with httpx.AsyncClient(timeout=300.0) as client:
                        response = await client.post(self.api_url, json={
                            "model": self.model,
                            "prompt": prompt,
                            "stream": False
                        })
                    if response.status_code == 200:
                        return response.json().get('response', '')
                    last_error = Exception(f"HTTP {response.status_code}")
                    break  # non-2xx isn't a transient network error - don't retry
                except Exception as e:
                    last_error = e
                    if not _is_transient(e, httpx):
                        break
            logger.error("Erro ao conectar com Ollama: %s", last_error)
            return mock_response if mock_response else f"IA Indisponível (Erro: {last_error})"
        finally:
            STAGE_LATENCY.labels(stage="llm_generation").observe(time.perf_counter() - start)

    async def extract_data(self, text: str):
        prompt = f"""
        Extract the following information from the text below and return it as a JSON object:
        - name (Name of the person)
        - cpf (CPF number)
        - email
        - scholarship_type (Type of scholarship)

        Text:
        {text[:2000]}

        JSON:
        """

        import httpx
        last_error = None
        for attempt, delay in enumerate([0] + RETRY_BACKOFF_SECONDS):
            if delay:
                logger.warning("Retrying LLM extraction (attempt %d) after %ss", attempt + 1, delay)
                await asyncio.sleep(delay)
            try:
                async with httpx.AsyncClient(timeout=300.0) as client:
                    response = await client.post(self.api_url, json={
                        "model": self.model,
                        "prompt": prompt,
                        "stream": False,
                        "format": "json"
                    })
                if response.status_code == 200:
                    return response.json().get('response', {})
                last_error = Exception(f"HTTP {response.status_code}")
                break  # non-2xx isn't a transient network error - don't retry
            except Exception as e:
                last_error = e
                if not _is_transient(e, httpx):
                    break

        # Do NOT fabricate data on failure - a stuck/offline Ollama must
        # surface as a visibly failed extraction, never as fake-but-plausible
        # name/cpf/email that could be mistaken for real extracted data in
        # "Dados Estruturados".
        logger.error("LLM extraction unavailable: %s", last_error)
        return None

llm_service = LLMService()
