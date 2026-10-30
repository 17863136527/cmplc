import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{ROOT / 'test_cmplc.db'}"
os.environ["DEBUG"] = "true"
os.environ["DEV_BYPASS_AUTH"] = "true"
os.environ["DEV_BYPASS_ROLE"] = "admin"
os.environ["MINIO_ENDPOINT"] = ""
os.environ["LOCAL_STORAGE_DIR"] = str(ROOT / "test_storage")

db_file = ROOT / "test_cmplc.db"
if db_file.exists():
    db_file.unlink()
