import os
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from config import get_settings

settings = get_settings()
db_url = settings.sqlalchemy_database_url

if db_url.startswith("sqlite:///"):
    # Create the folder the SQLite file lives in (instance/ locally, /tmp on Lambda)
    db_dir = os.path.dirname(db_url[len("sqlite:///"):])
    if db_dir:
        os.makedirs(db_dir, exist_ok=True)
    engine = create_engine(db_url, connect_args={"check_same_thread": False})
else:
    engine = create_engine(db_url, pool_pre_ping=True)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
