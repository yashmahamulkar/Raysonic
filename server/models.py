from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, Float, Integer, String
from database import Base


class User(Base):
    __tablename__ = "user"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(150), unique=True, nullable=False, index=True)
    password = Column(String(255), nullable=False)
    gender = Column(String(50), nullable=False)
    username = Column(String(150), unique=True, nullable=False, index=True)
    phonenumber = Column(String(20), nullable=False)


class GenderDetection(Base):
    __tablename__ = "gender_detection"

    id = Column(Integer, primary_key=True, index=True)
    timestamp = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
        nullable=False,
    )
    male_count = Column(Integer, nullable=False, default=0)
    female_count = Column(Integer, nullable=False, default=0)


class Cctv(Base):
    __tablename__ = "cctv"

    cctvid = Column(Integer, primary_key=True, autoincrement=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    status = Column(String(50), nullable=False, default="active")
    proxyaddress = Column(String(150), nullable=True)


class SafetyAlert(Base):
    __tablename__ = "safety_alert"

    id = Column(Integer, primary_key=True, index=True)
    category = Column(String(32), nullable=False, default="surveillance", index=True)
    title = Column(String(255), nullable=False)
    location = Column(String(120), nullable=False, default="CAM-15")
    status = Column(String(32), nullable=False, default="active", index=True)
    created_at = Column(
        DateTime,
        default=lambda: datetime.now(timezone.utc).replace(tzinfo=None),
        nullable=False,
    )
