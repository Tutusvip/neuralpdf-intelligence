import pandas as pd
from app.core.security import owner_filter
from app.services.llm_service import llm_service
from app.db.mongodb import mongo_client
import json

class SQLService:
    def __init__(self):
        self.db = mongo_client.get_db()
        self.collection = self.db['structured_data']

    def _get_dataframe(self, owner: str = None):
        cursor = self.collection.find(owner_filter(owner))
        # Flatten the 'data' field
        data = []
        for doc in cursor:
            item = doc.get('data', {})
            item['filename'] = doc.get('filename')
            item['upload_date'] = doc.get('upload_date')
            data.append(item)
        return pd.DataFrame(data)

    async def query(self, question: str, owner: str = None):
        df = self._get_dataframe(owner=owner)
        if df.empty:
            return "Não há dados disponíveis para análise."

        # Schema description
        columns = ", ".join(df.columns)
        
        # ... existing pandas prompt ... (omitted) ...

        from sqlalchemy import create_engine
        engine = create_engine('sqlite:///:memory:')
        df.to_sql('data', engine, index=False)
        
        sql_prompt = f"""
        You have a table named 'data' with columns: {columns}.
        Write a SQL query to answer: "{question}".
        Return ONLY the SQL query, nothing else.
        SQL:
        """
        
        # Call LLM
        response_sql = await llm_service.generate_text(sql_prompt, mock_response="SELECT * FROM data LIMIT 1")
        
        # Clean SQL
        response_sql = response_sql.replace('```sql', '').replace('```', '').strip()
        
        try:
            from sqlalchemy import text
            with engine.connect() as conn:
                result_proxy = conn.execute(text(response_sql))
                result = result_proxy.fetchall()
                keys = result_proxy.keys()
                return [dict(zip(keys, row)) for row in result]
        except Exception as e:
            return f"Erro ao executar consulta: {str(e)}"

sql_service = SQLService()
