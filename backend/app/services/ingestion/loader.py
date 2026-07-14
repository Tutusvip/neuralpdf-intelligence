from typing import List, Dict, Any
import PyPDF2
from docling.document_converter import DocumentConverter

class PDFLoaderService:
    def __init__(self):
        self.converter = DocumentConverter()

    def load_as_markdown(self, file_path: str) -> str:
        """Uses docling for high-quality semantic extraction"""
        result = self.converter.convert(file_path)
        return result.document.export_to_markdown()

    def get_metadata(self, file_path: str) -> Dict[str, Any]:
        with open(file_path, "rb") as f:
            reader = PyPDF2.PdfReader(f)
            info = reader.metadata
            return {
                "author": info.author if info.author else "Unknown",
                "title": info.title if info.title else "Untitled",
                "pages": len(reader.pages)
            }

loader_service = PDFLoaderService()
