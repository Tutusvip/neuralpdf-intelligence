import asyncio
import time
import sys

async def main():
    print("=== Testing agent_router.decide() ===", flush=True)
    from app.services.agentic.router import agent_router
    start = time.perf_counter()
    try:
        decision = await asyncio.wait_for(agent_router.decide("Qual e o codinome usado no protocolo de testes?"), timeout=30)
        print(f"router OK in {time.perf_counter()-start:.2f}s -> {decision}", flush=True)
    except Exception as e:
        print(f"router FAILED after {time.perf_counter()-start:.2f}s: {type(e).__name__}: {e}", flush=True)

    print("\n=== Testing llm_service.stream_chat() ===", flush=True)
    from app.services.llm_service import llm_service
    start = time.perf_counter()
    try:
        async def run_stream():
            chunks = []
            async for chunk in llm_service.stream_chat("Voce e um assistente.", "Diga apenas OK"):
                chunks.append(chunk)
            return "".join(chunks)
        result = await asyncio.wait_for(run_stream(), timeout=30)
        print(f"stream_chat OK in {time.perf_counter()-start:.2f}s -> {result!r}", flush=True)
    except Exception as e:
        print(f"stream_chat FAILED after {time.perf_counter()-start:.2f}s: {type(e).__name__}: {e}", flush=True)

asyncio.run(main())
