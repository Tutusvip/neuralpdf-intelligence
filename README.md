# NeuralPDF Intelligence 🧠✨

A premium, enterprise-grade PDF analysis and intelligence platform. This project combines advanced RAG (Retrieval-Augmented Generation), Multi-database Orchestration, and a modern "Glassmorphism" UI to provide a state-of-the-art document processing experience.

![Dashboard Preview](docs/screenshots/dashboard.png)

## 🚀 Key Features

-   **Intelligent Chat IA**: A RAG-powered assistant that knows your documents and the current system state (Concierge Agent).
-   **Premium Monitoring Dashboard**: A custom-built observability layer with a stunning Glassmorphism 2.0 design.
-   **Multi-Database Orchestration**:
    -   **MongoDB**: Persistent metadata and usage statistics.
    -   **Elasticsearch**: High-speed full-text search.
    -   **Qdrant**: Vector search for semantic similarity.
    -   **Neo4j**: Graph-based relationship mapping between documents.
    -   **Redis**: High-performance caching.
-   **Document Services**: PDF translation, structured data extraction from images, and OCR confidence monitoring.
-   **Real-time Observability**: Live health checks for all services and system-wide latency tracking.

## 🏗️ Architecture & Technology Stack

-   **Backend**: Python (FastAPI)
-   **Frontend**: React (Vite) + Vanilla CSS (Glassmorphism)
-   **LLM Integration**: Ollama (Local Llama3) / OpenAI support
-   **Orchestration**: Docker Compose
-   **Icons**: Lucide-React
-   **Charts**: Recharts

## 🛠️ Getting Started

### Prerequisites
-   Docker and Docker Compose
-   Ollama (running locally on the host)

### Running the Project

1.  **Clone the repository**:
    ```bash
    git clone https://github.com/YOUR_USERNAME/NeuralPDF-Intelligence.git
    cd NeuralPDF-Intelligence
    ```

2.  **Start the services**:
    ```bash
    docker-compose up --build -d
    ```

3.  **Access the application**:
    -   Frontend: `http://localhost:3000`
    -   Backend API: `http://localhost:8000`
    -   Monitoring: `http://localhost:3000/monitor`

### Production build (frontend)

`docker-compose.yml` runs the Vite dev server for local development. To build/run a production frontend image instead (Nginx serving static files, proxying `/api` to the backend):

```bash
docker build -f frontend/Dockerfile.prod -t neuralpdf-frontend:prod ./frontend
docker run -p 80:80 -e BACKEND_HOST=backend --network <compose-network> neuralpdf-frontend:prod
```

## 📊 Monitoring & Agent System

The project features a dedicated **Observability Agent** that monitors six critical metrics and five database systems in real-time. The AI Chatbot is integrated with this monitor, allowing users to ask about system performance directly in natural language.

---

*Desenvolvido por [Seu Nome/GitHub]*
