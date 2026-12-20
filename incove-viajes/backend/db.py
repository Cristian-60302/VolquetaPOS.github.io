import os
import psycopg
from psycopg.rows import dict_row
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise RuntimeError("Falta la variable de entorno DATABASE_URL en el archivo .env")

def get_db_connection():
    """
    Abre una conexión a Neon PostgreSQL configurada para devolver
    filas como diccionarios (dict_row), facilitando la conversión a JSON.
    """
    return psycopg.connect(DATABASE_URL, row_factory=dict_row)
