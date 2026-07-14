from typing import List
import re

class ChunkerService:
    def __init__(self, chunk_size: int = 1000, overlap: int = 200):
        self.chunk_size = chunk_size
        self.overlap = overlap

    def split_text(self, text: str) -> List[str]:
        """Simple recursive-style chunking by paragraphs then size"""
        # Split by double newlines first (paragraphs)
        paragraphs = re.split(r'\n\s*\n', text)
        chunks = []
        current_chunk = ""

        for p in paragraphs:
            if len(current_chunk) + len(p) <= self.chunk_size:
                current_chunk += p + "\n\n"
            else:
                if current_chunk:
                    chunks.append(current_chunk.strip())
                
                # If a single paragraph is larger than chunk_size, split it by sentences or characters
                if len(p) > self.chunk_size:
                    # Simple split by character for now, can be improved to sentence split
                    start = 0
                    while start < len(p):
                        end = start + self.chunk_size
                        chunks.append(p[start:end])
                        start += self.chunk_size - self.overlap
                    current_chunk = ""
                else:
                    current_chunk = p + "\n\n"

        if current_chunk:
            chunks.append(current_chunk.strip())
            
        return chunks

chunker_service = ChunkerService()
