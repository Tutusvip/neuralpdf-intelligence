FROM python:3.11

WORKDIR /app

COPY requirements.txt .
RUN apt-get update && apt-get install -y poppler-utils libgl1 libglib2.0-0 pandoc && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir -r requirements.txt

# Pre-download the rerank/embedding models at build time instead of on the
# first live request - saves the ~10-15s HuggingFace download+load delay
# (visible in logs as a burst of huggingface.co HEAD/GET requests) from
# hitting whoever's search/chat happens to be first after a deploy.
RUN python -c "from sentence_transformers import CrossEncoder; CrossEncoder('cross-encoder/ms-marco-MiniLM-L-6-v2')" \
    && python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2')"

COPY . .

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
