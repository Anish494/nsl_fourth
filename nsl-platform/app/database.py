import os
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

BASE_DIR = Path(__file__).resolve().parent.parent
# NSL_DB_PATH lets tests run against a throwaway database
DB_PATH = Path(os.getenv("NSL_DB_PATH") or BASE_DIR / "data" / "nsl.db")

engine = create_engine(
    f"sqlite:///{DB_PATH}",
    connect_args={"check_same_thread": False},
)
SessionLocal = sessionmaker(bind=engine, autoflush=False)


class Base(DeclarativeBase):
    pass


def add_missing_columns():
    """create_all() creates new tables but never changes existing ones. This adds new nullable columns to
    existing tables, so adding an optional column doesn't require deleting the database. Anything else
    (a new required column, a changed type) still needs the database file moved away."""
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if not inspector.has_table(table.name):
                continue
            have = {c["name"] for c in inspector.get_columns(table.name)}
            for column in table.columns:
                if column.name in have:
                    continue
                if not column.nullable:
                    raise RuntimeError(
                        f"The database at {DB_PATH} is older than the code (table '{table.name}' has no "
                        f"'{column.name}'). Stop the server, rename that file (e.g. to nsl.db.bak), and start again."
                    )
                conn.execute(text(
                    f'ALTER TABLE "{table.name}" ADD COLUMN "{column.name}" {column.type.compile(engine.dialect)}'
                ))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()