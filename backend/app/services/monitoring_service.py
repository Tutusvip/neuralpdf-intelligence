from app.db.mongodb import mongo_client
from app.db.elasticsearch import elasticsearch_client
from app.db.qdrant import qdrant_client
from app.db.neo4j import neo4j_client
from app.db.redis import redis_client
from prometheus_client import REGISTRY
from datetime import datetime

class MonitoringService:
    def __init__(self):
        self.db = mongo_client.get_db()

    async def get_system_stats(self):
        """Fetch all persistent metrics from database"""
        # 1. Total Files (from pdf_metadata)
        total_files = self.db.pdf_metadata.count_documents({})
        
        # 2. Translated Files (from translation_tasks)
        translated_files = self.db.translation_tasks.count_documents({"status": "completed"})
        
        # 3. Image Extractions (from usage_stats)
        usage_doc = self.db.usage_stats.find_one({"_id": "image_extractions"})
        image_extractions = usage_doc.get("count", 0) if usage_doc else 0
        
        return {
            "total_files": total_files,
            "translated_files": translated_files,
            "image_extractions": image_extractions
        }

    async def get_service_health(self):
        """Comprehensive check of all backend services"""
        health = {}
        
        # MongoDB
        try:
            self.db.command("ping")
            health["mongodb"] = {"status": "ok", "message": "Conectado"}
        except Exception as e:
            health["mongodb"] = {"status": "error", "message": str(e)}
            
        # Redis (Async)
        try:
            await redis_client.get_client().ping()
            health["redis"] = {"status": "ok", "message": "Conectado"}
        except Exception as e:
            health["redis"] = {"status": "error", "message": str(e)}

        # Elasticsearch (Async)
        try:
            es = await elasticsearch_client.get_client()
            if await es.ping():
                info = await es.info()
                health["elasticsearch"] = {"status": "ok", "message": f"v{info['version']['number']}"}
            else:
                health["elasticsearch"] = {"status": "error", "message": "Ping failed"}
        except Exception as e:
            health["elasticsearch"] = {"status": "error", "message": str(e)}

        # Qdrant (Sync)
        try:
            client = qdrant_client.get_client()
            collections = client.get_collections()
            health["qdrant"] = {"status": "ok", "message": f"{len(collections.collections)} coleções"}
        except Exception as e:
            health["qdrant"] = {"status": "error", "message": str(e)}

        # Neo4j (Sync wrapper)
        try:
            neo4j_client.execute_query("RETURN 1")
            health["neo4j"] = {"status": "ok", "message": "Conectado"}
        except Exception as e:
            health["neo4j"] = {"status": "error", "message": str(e)}

        return health

    async def get_system_summary_for_llm(self):
        """Get a concise string for LLM system prompt context"""
        stats = await self.get_system_stats()
        health = await self.get_service_health()
        
        healthy_services = [s for s, v in health.items() if v["status"] == "ok"]
        failed_services = [s for s, v in health.items() if v["status"] != "ok"]
        
        summary = f"### STATUS DO SISTEMA (AGENTE OBSERVADOR) ###\n"
        summary += f"- Documentos Ingeridos: {stats['total_files']}\n"
        summary += f"- Traduções Concluídas: {stats['translated_files']}\n"
        summary += f"- Extrações de Imagem: {stats['image_extractions']}\n"
        summary += f"- Integridade: {len(healthy_services)}/5 serviços operacionais.\n"
        if failed_services:
            summary += f"- ALERTAS: Falha detectada em: {', '.join(failed_services)}\n"
        summary += "###########################################"
        
        return summary

monitoring_service = MonitoringService()
