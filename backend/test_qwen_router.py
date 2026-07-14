import time
import instructor
from openai import OpenAI
from pydantic import BaseModel, Field
from typing import Literal

class RouteDecision(BaseModel):
    tool: Literal["system_status", "sql_query", "document_search"] = Field(
        description=(
            "system_status: perguntas sobre saude/status do sistema, dos bancos de dados ou do agente. "
            "sql_query: perguntas quantitativas sobre os documentos (quantos, media, total, distribuicao). "
            "document_search: perguntas sobre o conteudo dos documentos do usuario (padrao para o resto)."
        )
    )
    reasoning: str = Field(description="Uma frase curta explicando a escolha.")

client = instructor.from_openai(
    OpenAI(base_url="http://host.docker.internal:11434/v1", api_key="ollama"),
    mode=instructor.Mode.JSON
)

test_cases = [
    "Qual e o status do sistema?",
    "Quantos documentos eu tenho no total?",
    "O que diz o contrato sobre garantia?",
    "Como esta a saude do banco de dados?",
    "Qual a media de paginas dos meus PDFs?",
    "Resuma o documento sobre logistica.",
]

for model in ["qwen3:0.6b", "llama3"]:
    print(f"\n=== MODEL: {model} ===")
    correct_ish = 0
    total_time = 0
    for msg in test_cases:
        start = time.perf_counter()
        try:
            decision = client.chat.completions.create(
                model=model,
                response_model=RouteDecision,
                max_retries=1,
                messages=[
                    {"role": "system", "content": "Voce roteia mensagens de um chat sobre documentos para a ferramenta certa."},
                    {"role": "user", "content": msg},
                ],
            )
            elapsed = time.perf_counter() - start
            total_time += elapsed
            print(f"  [{elapsed:.2f}s] '{msg}' -> {decision.tool} ({decision.reasoning})")
        except Exception as e:
            elapsed = time.perf_counter() - start
            total_time += elapsed
            print(f"  [{elapsed:.2f}s] '{msg}' -> ERROR: {type(e).__name__}: {e}")
    print(f"  TOTAL: {total_time:.2f}s for {len(test_cases)} calls (avg {total_time/len(test_cases):.2f}s)")
