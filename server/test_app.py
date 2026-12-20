import io
import os
import tempfile
import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import app
from database import Base, get_db


@pytest.fixture()
def client():
    fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    test_engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    test_engine.dispose()
    if os.path.exists(db_path):
        os.remove(db_path)


def test_health(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_signup_login_and_verify_token(client):
    mismatch = client.post(
        "/api/signup",
        json={
            "username": "alice",
            "email": "alice@example.com",
            "password": "secret123",
            "confirmPassword": "wrong",
            "gender": "female",
            "phonenumber": "9999999999",
        },
    )
    assert mismatch.status_code == 400

    signup = client.post(
        "/api/signup",
        json={
            "username": "alice",
            "email": "alice@example.com",
            "password": "secret123",
            "confirmPassword": "secret123",
            "gender": "female",
            "phonenumber": "9999999999",
        },
    )
    assert signup.status_code == 201

    login = client.post("/api/login", json={"email": "alice@example.com", "password": "secret123"})
    assert login.status_code == 200
    token = login.json()["token"]
    assert login.json()["username"] == "alice"

    verify = client.get("/api/verify-token", headers={"Authorization": f"Bearer {token}"})
    assert verify.status_code == 200
    assert verify.json()["status"] == "valid"

    bad_verify = client.get("/api/verify-token", headers={"Authorization": "Bearer invalid-token"})
    assert bad_verify.status_code == 401


def test_cctv_empty_and_create(client):
    empty = client.get("/cctvdata")
    assert empty.status_code == 200
    assert empty.json() == []

    created = client.post("/api/cctv", json={"latitude": 19.076, "longitude": 72.8777})
    assert created.status_code == 201

    listed = client.get("/cctvdata")
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    cctv_id = listed.json()[0]["cctvid"]
    assert listed.json()[0]["proxyaddress"] == "1"

    toggled = client.patch(f"/api/cctv/{cctv_id}", json={"status": "inactive"})
    assert toggled.status_code == 200
    assert toggled.json()["new_status"] == "inactive"

    deleted = client.delete(f"/api/cctv/{cctv_id}")
    assert deleted.status_code == 200
    assert client.get("/cctvdata").json() == []


def test_alerts_lifecycle(client):
    created = client.post(
        "/api/alerts",
        json={"category": "sos", "title": "SOS Test Alert", "location": "Panvel"},
    )
    assert created.status_code == 201
    alert_id = created.json()["id"]

    active = client.get("/api/alerts", params={"status_filter": "active"})
    assert active.status_code == 200
    assert any(a["id"] == alert_id for a in active.json())

    resolved = client.patch(f"/api/alerts/{alert_id}", json={"status": "resolved"})
    assert resolved.status_code == 200
    assert resolved.json()["new_status"] == "resolved"


def test_detect_endpoint(client):
    blank = np.zeros((240, 320, 3), dtype=np.uint8)
    ok, buf = cv2.imencode(".jpg", blank)
    assert ok
    res = client.post("/api/detect", files={"file": ("frame.jpg", io.BytesIO(buf.tobytes()), "image/jpeg")})
    assert res.status_code == 200
    data = res.json()
    assert "male_count" in data
    assert "female_count" in data
    assert data["low_light_enhanced"] is True
    assert data["annotated_frame"].startswith("data:image/jpeg;base64,")


def test_detector_tracking_mode():
    from detector import GenderDetector

    det = GenderDetector.get_instance()
    bright = np.full((240, 320, 3), 200, dtype=np.uint8)
    ok, buf = cv2.imencode(".jpg", bright)
    assert ok
    out = det.detect_bytes(buf.tobytes(), annotate=True, track=True)
    assert out["low_light_enhanced"] is False
    assert "tracked_count" in out
    assert "loitering_detected" in out
    assert "following_detected" in out


def test_composite_sketch_validation(client):
    res = client.post(
        "/api/composite-sketch",
        json={"description": "abc", "style": "forensic_pencil"},
    )
    assert res.status_code == 422
