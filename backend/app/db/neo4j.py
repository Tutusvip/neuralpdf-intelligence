from neo4j import GraphDatabase
from app.core.config import settings

class Neo4jDBClient:
    def __init__(self):
        self.driver = GraphDatabase.driver(
            settings.NEO4J_URI,
            auth=(settings.NEO4J_USER, settings.NEO4J_PASSWORD)
        )

    def close(self):
        self.driver.close()

    def get_session(self):
        return self.driver.session()

    def execute_query(self, query: str, parameters: dict = None):
        with self.driver.session() as session:
            return session.run(query, parameters).data()

# Singleton instance
neo4j_client = Neo4jDBClient()
