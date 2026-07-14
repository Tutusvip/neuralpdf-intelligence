"""
Agentic Extractor Service

Uses the `instructor` library to guarantee 100% typed, validated
structured outputs from LLM extraction. Instructor patches the
OpenAI client to enforce Pydantic model schemas as output.
"""

import logging
from typing import Type, TypeVar
from pydantic import BaseModel
import instructor
from openai import OpenAI
from app.core.config import settings
from app.core.telemetry import trace_step
from app.models.schemas import ExtractedContract, ExtractedManual, DocumentExtraction

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)

class ExtractorService:
    def __init__(self):
        # Determine which client to use based on configuration
        api_key = settings.OPENAI_API_KEY
        
        if not api_key or api_key.startswith("dummy"):
            # Use local Ollama via OpenAI-compatible endpoint
            # Note: Ollama (0.1.24+) provides an OpenAI-compatible /v1 endpoint
            base_url = "http://host.docker.internal:11434/v1"
            self.client = instructor.from_openai(
                OpenAI(base_url=base_url, api_key="ollama"),
                mode=instructor.Mode.JSON
            )
            self.model = "llama3" # Default local model
            logger.info("ExtractorService: Using Local Ollama (%s)", base_url)
        else:
            # Use real OpenAI
            self.client = instructor.from_openai(
                OpenAI(api_key=api_key)
            )
            self.model = "gpt-4o-mini"
            logger.info("ExtractorService: Using OpenAI (gpt-4o-mini)")

    @trace_step("structured_extraction")
    def extract(self, text: str, schema: Type[T], max_retries: int = 3) -> T:
        """
        Extract structured data from text using a Pydantic model.
        Instructor handles retries and validation automatically.
        
        Args:
            text: The document text to extract from
            schema: A Pydantic model class (e.g. ExtractedContract)
            max_retries: Number of retries if LLM output fails validation
            
        Returns:
            An instance of the provided schema, fully validated
        """
        return self.client.chat.completions.create(
            model=self.model,
            response_model=schema,
            max_retries=max_retries,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "Você é um especialista em extração de dados de documentos em português. "
                        "Extraia informações estruturadas do texto fornecido com precisão total. "
                        "Sempre retorne dados no formato solicitado."
                    )
                },
                {
                    "role": "user",
                    "content": f"Extraia as informações estruturadas do seguinte texto:\n\n{text}"
                }
            ]
        )

    def extract_contract(self, text: str) -> ExtractedContract:
        return self.extract(text, ExtractedContract)

    def extract_manual(self, text: str) -> ExtractedManual:
        return self.extract(text, ExtractedManual)

    def extract_document(self, text: str) -> DocumentExtraction:
        return self.extract(text, DocumentExtraction)

extractor_service = ExtractorService()
