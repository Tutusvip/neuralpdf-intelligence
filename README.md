# NeuralPDF Intelligence

![Python](https://img.shields.io/badge/python-3.11+-blue)
![FastAPI](https://img.shields.io/badge/FastAPI-backend-009688)
![React](https://img.shields.io/badge/React-Vite-61DAFB)
![RAG](https://img.shields.io/badge/RAG-hybrid%20search-8A2BE2)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**PT-BR:** O NeuralPDF é uma plataforma de inteligência sobre documentos PDF. Você envia os PDFs, e a plataforma:
- busca por texto e por significado (semântica);
- responde perguntas num **chat com IA (RAG)** que cita os próprios documentos;
- traduz documentos;
- extrai dados estruturados de imagens;
- monitora a saúde de todo o pipeline num painel de observabilidade.

O LLM roda **localmente** (Ollama), então os documentos não saem da máquina.

**EN:** A PDF intelligence platform. Upload documents, then run full-text and semantic search, chat with them through a RAG assistant, translate them, and extract structured data from images, all while monitoring the pipeline health. The LLM runs locally through Ollama, so documents never leave the machine.

### [▶ Abrir a demonstração online](https://tutusvip.github.io/neuralpdf-intelligence/)

A demonstração roda só no navegador, com 3 documentos fictícios de exemplo e respostas pré-definidas, para mostrar a interface sem precisar de servidor. A versão completa (RAG real, LLM local e os 5 bancos) roda com Docker Compose; veja [Como rodar](#como-rodar).

![Painel de observabilidade](docs/screenshots/dashboard.png)

## Funcionalidades

- **Ingestão de PDFs:** extração de texto, divisão em trechos (chunking) e indexação em paralelo em vários bancos.
- **Busca híbrida:**
  - **Elasticsearch** para texto completo;
  - **Qdrant** para busca vetorial com embeddings `all-MiniLM-L6-v2`;
  - **reranking** com cross-encoder (`ms-marco-MiniLM-L-6-v2`) para ordenar os resultados mais relevantes.
- **Chat com IA (RAG) e agente roteador:** um LLM decide qual ferramenta usar em cada pergunta: busca nos documentos, estado do sistema ou extração. As respostas trazem o contexto recuperado.
- **Grafo de documentos:** **Neo4j** mapeia as relações entre os documentos.
- **Tradução** de documentos e **extração visual** de dados estruturados de imagens, com saída validada por schema (`instructor` + Pydantic).
- **Observabilidade:** painel em tempo real com a saúde de MongoDB, Elasticsearch, Qdrant, Neo4j e Redis, mais a latência do pipeline e os erros. Métricas no Prometheus.
- **Segurança:**
  - autenticação JWT com verificação de e-mail;
  - limite de tentativas nos endpoints de login e cadastro;
  - CORS configurável;
  - cada usuário só vê os próprios documentos.

## Arquitetura

```
React (Vite) ──► FastAPI ──┬─► Ingestão (loader → chunker) ──┬─► Qdrant (vetores)
                           │                                 ├─► Elasticsearch (texto)
                           │                                 ├─► Neo4j (grafo)
                           │                                 └─► MongoDB (metadados)
                           ├─► Agente roteador ─► Ollama (LLM local, API compatível com OpenAI)
                           ├─► Reranker (cross-encoder)
                           ├─► Redis (cache)
                           └─► Monitoramento ─► Prometheus
```

## Stack

**Backend:** Python, FastAPI, Pydantic, instructor, sentence-transformers, SQLAlchemy, slowapi, pytest
**IA:** Ollama (Llama 3 / Qwen), embeddings e reranking locais
**Dados:** Qdrant, Elasticsearch, Neo4j, MongoDB, Redis
**Frontend:** React, Vite, Recharts, Lucide
**Infra:** Docker Compose, Nginx (build de produção), Prometheus

## Como rodar

Requisitos: Docker e Docker Compose, e o [Ollama](https://ollama.com) rodando na máquina com um modelo baixado (por exemplo, `ollama pull llama3`).

```bash
git clone https://github.com/Tutusvip/neuralpdf-intelligence.git
cd neuralpdf-intelligence
cp .env.example .env          # ajuste as variáveis se precisar
docker compose up --build -d
```

- Frontend: http://localhost:3000
- API (docs Swagger): http://localhost:8000/docs
- Monitor: http://localhost:3000/monitor

### Build de produção do frontend

```bash
docker build -f frontend/Dockerfile.prod -t neuralpdf-frontend:prod ./frontend
docker run -p 80:80 -e BACKEND_HOST=backend --network <rede-do-compose> neuralpdf-frontend:prod
```

### Testes

```bash
cd backend
pip install -r requirements.txt
pytest tests
```

## Próximos passos

- **Editor de páginas de PDF:** excluir, reordenar, girar e extrair páginas, e exportar para Word. A especificação e o plano já estão em [`docs/superpowers`](docs/superpowers).
- Testes automatizados no GitHub Actions.
- Avaliação da qualidade do RAG (precisão da recuperação e das respostas).

## Autor

**Thales Sousa**, Engenheiro de Dados: [LinkedIn](https://www.linkedin.com/in/thales-sousa-249062234/) · [GitHub](https://github.com/Tutusvip)

## Licença

[MIT](LICENSE)
