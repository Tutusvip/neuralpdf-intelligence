"""
Pydantic schemas for structured document extraction.

These models are used with the `instructor` library to guarantee
strongly-typed, validated outputs from LLM calls.
"""

from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import date

# --- Extraction Schemas (used by Instructor) ---

class ExtractedPerson(BaseModel):
    """A person extracted from a document"""
    name: str = Field(..., description="Full name of the person")
    cpf: Optional[str] = Field(None, description="CPF number if available (ex: 123.456.789-00)")
    role: Optional[str] = Field(None, description="Role or title of the person within the document context")

class ExtractedDate(BaseModel):
    """A date extracted from a document"""
    label: str = Field(..., description="What the date refers to (ex: 'Data de emissão', 'Validade')")
    value: date = Field(..., description="The actual date value")

class ExtractedContract(BaseModel):
    """Structured extraction of a contract document"""
    title: str = Field(..., description="Title or subject of the contract")
    parties: List[ExtractedPerson] = Field(default_factory=list, description="People/entities involved")
    dates: List[ExtractedDate] = Field(default_factory=list, description="Important dates")
    summary: str = Field(..., description="Brief summary of the document's purpose")
    key_clauses: List[str] = Field(default_factory=list, description="Key clauses or obligations identified")

class ExtractedManual(BaseModel):
    """Structured extraction of a technical manual"""
    title: str = Field(..., description="Title of the manual")
    product_name: Optional[str] = Field(None, description="Product or system the manual refers to")
    version: Optional[str] = Field(None, description="Version of the manual or product")
    sections: List[str] = Field(default_factory=list, description="Main sections identified")
    parts_mentioned: List[str] = Field(default_factory=list, description="Part numbers or components mentioned")

class DocumentExtraction(BaseModel):
    """Esquema para estruturar dados de fotos/documentos físicos"""
    headers: List[str] = Field(..., description="Nomes das colunas para a planilha")
    rows: List[Dict[str, Any]] = Field(..., description="Dados das linhas da tabela")
    document_type: str = Field(..., description="Ex: Fatura, Contrato, Recibo")

class TaskOrchestrator(BaseModel):
    """Decisão do Agente sobre qual funcionalidade ativar"""
    action_type: str = Field(..., description="Valores: 'translate', 'extract_structured', 'rag_chat'")
    
    # Parâmetros para Tradução
    target_lang: Optional[str] = Field(None, description="Código ISO da língua destino")
    
    # Parâmetros para Extração (Melhoria 2)
    export_format: Optional[str] = Field(None, description="xlsx ou docx")
    structured_data: Optional[DocumentExtraction] = Field(None, description="Dados limpos para o arquivo")
    
    reasoning: str = Field(..., description="Explicação da lógica usada pelo agente")

# --- API Request/Response Schemas ---

class SearchRequest(BaseModel):
    query: str = Field(..., description="Search query text")
    limit: int = Field(10, ge=1, le=100, description="Number of results to return")
    use_reranker: bool = Field(True, description="Whether to apply Cross-Encoder reranking")

class SearchResult(BaseModel):
    id: str
    score: float
    text: str
    title: Optional[str] = None
    metadata: dict = Field(default_factory=dict)

class SearchResponse(BaseModel):
    results: List[SearchResult]
    query: str
    total: int

class ExtractionRequest(BaseModel):
    file_id: str = Field(..., description="ID of the document in GridFS")
    extraction_type: str = Field("contract", description="Type of extraction: 'contract' or 'manual'")

class ExtractionResponse(BaseModel):
    file_id: str
    extraction_type: str
    data: dict
    status: str = "completed"
