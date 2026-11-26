"""SQLite bağlantısı ve ilk kurulum: veritabanı yoksa tohumlanır, kanonik veri setleri yüklenir ve dışa aktarılır."""

import os
import sqlite3

from ..config import DATA_DIR, DATASETS_DIR, DB_PATH
from .datasets import export_datasets
from .seed import populate_database

MIN_MEETINGS = 16


def connect(db_path: str = DB_PATH) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    return conn


def ensure_database(db_path: str = DB_PATH) -> None:
    os.makedirs(DATA_DIR, exist_ok=True)
    need_seed = not os.path.exists(db_path)
    if not need_seed:
        try:
            conn = sqlite3.connect(db_path)
            need_seed = conn.execute("SELECT COUNT(*) FROM meetings").fetchone()[0] < MIN_MEETINGS
            conn.close()
        except sqlite3.Error:
            need_seed = True
    if need_seed:
        populate_database(db_path)
    export_datasets(db_path, DATASETS_DIR)
