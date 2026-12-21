import base64
import json
import os
import time
import urllib.parse
from contextlib import asynccontextmanager
from typing import Optional

import anyio
import httpx
from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from google import genai
from google.genai import types
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth import create_access_token, get_current_user, get_optional_user, hash_password, verify_password
from config import get_settings
from database import Base, SessionLocal, engine, get_db
from detector import GenderDetector, decode_base64_frame
from models import Cctv, GenderDetection, SafetyAlert, User

settings = get_settings()
_last_rule_trigger: dict[str, float] = {}


def _seed_initial_alerts(db: Session) -> None:
    if db.query(SafetyAlert).count() > 0:
        return
    defaults = [
        SafetyAlert(category="surveillance", title="Unusual Activity detected at Panvel", location="CAM-17", status="active"),
        SafetyAlert(category="surveillance", title="Lone Woman detected at Seawoods", location="CAM-15", status="active"),
        SafetyAlert(category="sos", title="SOS Alert from Priya at Panvel", location="Panvel", status="active"),
        SafetyAlert(category="sos", title="SOS Alert issued at Seawoods", location="Seawoods", status="active"),
        SafetyAlert(category="sos", title="SOS Alert issued at Kharghar", location="Kharghar", status="active"),
        SafetyAlert(category="sos", title="SOS Alert issued at Badlapur", location="Badlapur", status="active"),
    ]
    db.add_all(defaults)
    db.commit()


def _evaluate_safety_rules(
    db: Session,
    male_count: int,
    female_count: int,
    location: str = "CAM-15",
    loitering_detected: bool = False,
    following_detected: bool = False,
) -> None:
    now = time.time()
    triggers: list[tuple[str, str, str]] = []

    if following_detected:
        triggers.append(("following", "sos", "Potential following behavior detected via multi-object tracking"))
    if loitering_detected:
        triggers.append(("loitering", "surveillance", "Extended loitering detected near monitored person"))
    if female_count == 1 and male_count >= 3:
        triggers.append(("crowding_risk", "surveillance", f"Isolation / crowding risk detected ({female_count}F, {male_count}M)"))
    elif female_count == 1 and male_count == 0:
        triggers.append(("lone_woman", "surveillance", "Lone woman detected in monitored zone"))

    added = False
    for rule_key, category, title in triggers:
        if now - _last_rule_trigger.get(rule_key, 0.0) >= 30.0:
            _last_rule_trigger[rule_key] = now
            db.add(SafetyAlert(category=category, title=title, location=location, status="active"))
            added = True
    if added:
        db.commit()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        _seed_initial_alerts(db)
    finally:
        db.close()
    if os.path.exists(settings.MODEL_PATH):
        GenderDetector.get_instance()
    yield


app = FastAPI(title=settings.APP_NAME, version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=settings.cors_origins_list != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------- Schemas ----------


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=150)
    password: str = Field(min_length=1)


class SignupRequest(BaseModel):
    username: str = Field(min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    confirmPassword: Optional[str] = None
    confirm_password: Optional[str] = None
    gender: str = Field(default="unspecified", max_length=50)
    phonenumber: str = Field(min_length=5, max_length=20)


class CctvCreateRequest(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    status: str = "active"


class CctvUpdateRequest(BaseModel):
    status: str = Field(pattern="^(active|inactive)$")


class AlertCreateRequest(BaseModel):
    category: str = Field(default="sos", pattern="^(surveillance|sos)$")
    title: str = Field(min_length=3, max_length=255)
    location: str = Field(default="CAM-15", min_length=1, max_length=120)


class AlertUpdateRequest(BaseModel):
    status: str = Field(pattern="^(active|resolved)$")


class CompositeSketchRequest(BaseModel):
    description: str = Field(min_length=5, max_length=2000)
    style: str = "forensic_pencil"
    api_key: Optional[str] = None


class ThreatAnalyzeRequest(BaseModel):
    frame: str = Field(min_length=20)
    male_count: int = 0
    female_count: int = 0
    location: str = "CAM-15"


# ---------- Health ----------


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "model_loaded": GenderDetector._instance is not None,
    }


# ---------- Auth Endpoints ----------


@app.post("/api/login")
def api_login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    token = create_access_token(username=user.username, email=user.email)
    return {
        "status": "success",
        "username": user.username,
        "token": token,
    }


@app.get("/api/verify-token")
def verify_token(current_user: dict = Depends(get_current_user)):
    return {
        "status": "valid",
        "username": current_user.get("sub"),
        "email": current_user.get("email"),
    }


def _create_user(db: Session, username: str, email: str, password: str, confirm_password: Optional[str], gender: str, phonenumber: str):
    if confirm_password is not None and password != confirm_password:
        raise HTTPException(status_code=400, detail="Passwords do not match.")

    existing = db.query(User).filter((User.email == email) | (User.username == username)).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email or username already exists.")

    new_user = User(
        email=email,
        password=hash_password(password),
        username=username,
        gender=gender,
        phonenumber=phonenumber,
    )
    try:
        db.add(new_user)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Email or username already exists.")

    return {"status": "success", "message": "Signup successful! Please log in."}


@app.post("/api/signup", status_code=status.HTTP_201_CREATED)
def api_signup(payload: SignupRequest, db: Session = Depends(get_db)):
    confirm = payload.confirmPassword if payload.confirmPassword is not None else payload.confirm_password
    return _create_user(
        db=db,
        username=payload.username,
        email=payload.email,
        password=payload.password,
        confirm_password=confirm,
        gender=payload.gender,
        phonenumber=payload.phonenumber,
    )


@app.post("/signup")
async def form_signup(request: Request, db: Session = Depends(get_db)):
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        data = await request.json()
    else:
        form = await request.form()
        data = dict(form)

    required = ["email", "password", "username", "phonenumber"]
    if not all(data.get(k) for k in required):
        return JSONResponse({"status": "error", "message": "All fields are required"}, status_code=400)

    confirm = data.get("confirmPassword") or data.get("confirm_password")
    if confirm is not None and data["password"] != confirm:
        return JSONResponse({"status": "error", "message": "Passwords do not match"}, status_code=400)

    try:
        return _create_user(
            db=db,
            username=data["username"],
            email=data["email"],
            password=data["password"],
            confirm_password=confirm,
            gender=data.get("gender") or "unspecified",
            phonenumber=data["phonenumber"],
        )
    except HTTPException as exc:
        return JSONResponse({"status": "error", "message": exc.detail}, status_code=exc.status_code)


# ---------- Dashboard & Map Data ----------


@app.get("/homepagedata")
def homepage_data(
    db: Session = Depends(get_db),
    current_user: Optional[dict] = Depends(get_optional_user),
):
    male_count = db.query(GenderDetection).filter(GenderDetection.male_count > 0).count()
    female_count = db.query(GenderDetection).filter(GenderDetection.female_count > 0).count()
    return {
        "username": current_user.get("sub") if current_user else None,
        "total_people": male_count + female_count,
        "male_count": male_count,
        "female_count": female_count,
    }


@app.get("/chartdata")
def chart_data(db: Session = Depends(get_db)):
    rows = db.query(GenderDetection).order_by(GenderDetection.timestamp).all()
    return {
        "timestamps": [entry.timestamp.strftime("%Y-%m-%d %H:%M:%S") for entry in rows],
        "male_count": [entry.male_count for entry in rows],
        "female_count": [entry.female_count for entry in rows],
    }


@app.get("/cctvdata")
def get_cctvs(db: Session = Depends(get_db)):
    cctvs = db.query(Cctv).all()
    return [
        {
            "cctvid": c.cctvid,
            "latitude": c.latitude,
            "longitude": c.longitude,
            "status": c.status,
            "proxyaddress": c.proxyaddress,
        }
        for c in cctvs
    ]


@app.post("/api/cctv", status_code=status.HTTP_201_CREATED)
def add_cctv(payload: CctvCreateRequest, db: Session = Depends(get_db)):
    last_cctv = db.query(Cctv).order_by(Cctv.cctvid.desc()).first()
    next_proxy = "1"
    if last_cctv and last_cctv.proxyaddress is not None:
        try:
            next_proxy = str(int(last_cctv.proxyaddress) + 1)
        except ValueError:
            next_proxy = str((last_cctv.cctvid or 0) + 1)

    new_cctv = Cctv(
        latitude=payload.latitude,
        longitude=payload.longitude,
        status=payload.status,
        proxyaddress=next_proxy,
    )
    db.add(new_cctv)
    db.commit()
    db.refresh(new_cctv)
    return {
        "status": "success",
        "message": "CCTV added successfully!",
        "cctvid": new_cctv.cctvid,
    }


@app.patch("/api/cctv/{cctvid}")
def update_cctv_status(cctvid: int, payload: CctvUpdateRequest, db: Session = Depends(get_db)):
    cctv = db.query(Cctv).filter(Cctv.cctvid == cctvid).first()
    if not cctv:
        raise HTTPException(status_code=404, detail="CCTV not found")
    cctv.status = payload.status
    db.commit()
    return {
        "status": "success",
        "cctvid": cctv.cctvid,
        "new_status": cctv.status,
    }


@app.delete("/api/cctv/{cctvid}")
def delete_cctv(cctvid: int, db: Session = Depends(get_db)):
    cctv = db.query(Cctv).filter(Cctv.cctvid == cctvid).first()
    if not cctv:
        raise HTTPException(status_code=404, detail="CCTV not found")
    db.delete(cctv)
    db.commit()
    return {"status": "success", "deleted_cctvid": cctvid}


@app.get("/api/alerts")
def get_alerts(
    category: Optional[str] = None,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
):
    query = db.query(SafetyAlert)
    if category:
        query = query.filter(SafetyAlert.category == category)
    if status_filter:
        query = query.filter(SafetyAlert.status == status_filter)
    rows = query.order_by(SafetyAlert.created_at.desc(), SafetyAlert.id.desc()).all()
    return [
        {
            "id": a.id,
            "category": a.category,
            "title": a.title,
            "location": a.location,
            "status": a.status,
            "time": a.created_at.strftime("%H:%M"),
            "created_at": a.created_at.strftime("%Y-%m-%d %H:%M:%S"),
        }
        for a in rows
    ]


@app.post("/api/alerts", status_code=status.HTTP_201_CREATED)
def create_alert(payload: AlertCreateRequest, db: Session = Depends(get_db)):
    alert = SafetyAlert(
        category=payload.category,
        title=payload.title,
        location=payload.location,
        status="active",
    )
    db.add(alert)
    db.commit()
    db.refresh(alert)
    return {
        "id": alert.id,
        "category": alert.category,
        "title": alert.title,
        "location": alert.location,
        "status": alert.status,
        "time": alert.created_at.strftime("%H:%M"),
    }


@app.patch("/api/alerts/{alert_id}")
def update_alert_status(alert_id: int, payload: AlertUpdateRequest, db: Session = Depends(get_db)):
    alert = db.query(SafetyAlert).filter(SafetyAlert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    alert.status = payload.status
    db.commit()
    return {"status": "success", "id": alert.id, "new_status": alert.status}


@app.get("/api/policestations")
def get_police_stations():
    path = os.path.join("static", "policestation.json")
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Police station data not found")
    return FileResponse(path, media_type="application/json")


# ---------- Detection Endpoints (Cloud-Ready) ----------


# Throttle state for live frames sent over HTTP (track=true), mirroring the WebSocket loop
_http_live = {"last_save": 0.0, "max_male": 0, "max_female": 0}


@app.post("/api/detect")
async def detect_image(
    file: UploadFile = File(...),
    save: bool = True,
    enhance_mode: str = "auto",
    track: bool = False,
    db: Session = Depends(get_db),
):
    image_bytes = await file.read()
    detector = GenderDetector.get_instance()
    try:
        result = await anyio.to_thread.run_sync(detector.detect_bytes, image_bytes, True, track, enhance_mode)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    if track:
        # Live camera frame: keep track IDs across calls and save at most every N seconds
        state = _http_live
        state["max_male"] = max(state["max_male"], result["male_count"])
        state["max_female"] = max(state["max_female"], result["female_count"])
        loiter = result.get("loitering_detected", False)
        follow = result.get("following_detected", False)
        now = time.time()
        due = now - state["last_save"] >= settings.DETECTION_SAVE_INTERVAL_SEC
        if save and (due or loiter or follow):
            if due:
                db.add(GenderDetection(male_count=state["max_male"], female_count=state["max_female"]))
                db.commit()
            _evaluate_safety_rules(
                db, state["max_male"], state["max_female"],
                loitering_detected=loiter, following_detected=follow,
            )
            if due:
                state.update(last_save=now, max_male=0, max_female=0)
        return result

    if save:
        record = GenderDetection(
            male_count=result["male_count"],
            female_count=result["female_count"],
        )
        db.add(record)
        db.commit()
        _evaluate_safety_rules(db, result["male_count"], result["female_count"])

    return result


@app.post("/stop_feed")
def stop_feed():
    return {"status": "Camera stopped"}


@app.post("/api/composite-sketch")
async def generate_composite_sketch(payload: CompositeSketchRequest):
    api_key = (payload.api_key or settings.GEMINI_API_KEY or "").strip()

    style_prompts = {
        "forensic_pencil": "hand-drawn forensic police composite graphite pencil sketch on plain white paper, front-facing head-and-shoulders portrait, realistic proportions",
        "charcoal": "detailed forensic charcoal portrait sketch on off-white paper, front-facing head-and-shoulders, high contrast",
        "photorealistic": "clear front-facing head-and-shoulders identification portrait, neutral studio background, natural lighting",
    }
    style_desc = style_prompts.get(payload.style, style_prompts["forensic_pencil"])
    refined_prompt = f"{style_desc} of {payload.description.strip()}, no text, no watermark"

    # Step 1: Use Gemini 3.5 Flash Lite to refine witness description into a crisp visual prompt
    if api_key:
        def _refine_prompt() -> str:
            client = genai.Client(api_key=api_key)
            resp = client.models.generate_content(
                model=settings.GEMINI_TEXT_MODEL,
                contents=(
                    "Convert this witness description into a concise 25-to-35 word image generation prompt "
                    f"for a {style_desc}. Output ONLY the prompt, with no quotes and no text/watermarks.\n\n"
                    f"Witness description: {payload.description.strip()}"
                ),
            )
            return (resp.text or "").strip()

        try:
            candidate_prompt = await anyio.to_thread.run_sync(_refine_prompt)
            if candidate_prompt:
                refined_prompt = candidate_prompt
        except Exception:
            pass

    # Step 2: Generate the sketch image via free Pollinations endpoint
    encoded_prompt = urllib.parse.quote(refined_prompt)
    image_url = f"https://image.pollinations.ai/prompt/{encoded_prompt}?width=768&height=768&nologo=true"
    headers = {}
    if settings.POLLINATIONS_API_KEY.strip():
        headers["Authorization"] = f"Bearer {settings.POLLINATIONS_API_KEY.strip()}"

    try:
        async with httpx.AsyncClient(timeout=60.0, follow_redirects=True) as client:
            img_resp = await client.get(image_url, headers=headers)
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Image service network error: {exc}")

    if img_resp.status_code in (402, 429, 503):
        raise HTTPException(
            status_code=429,
            detail="Free image generation rate limit reached (1 image per ~45s). Please wait a moment and try again.",
        )

    if img_resp.status_code != 200 or not img_resp.content:
        raise HTTPException(
            status_code=502,
            detail=f"Image generation failed (HTTP {img_resp.status_code}).",
        )

    mime = (img_resp.headers.get("content-type") or "image/jpeg").split(";")[0].strip()
    if not mime.startswith("image/"):
        raise HTTPException(status_code=502, detail="Image service did not return a valid image.")

    b64 = base64.b64encode(img_resp.content).decode("utf-8")
    return {
        "image": f"data:{mime};base64,{b64}",
        "model": f"{settings.GEMINI_TEXT_MODEL} + pollinations",
        "notes": refined_prompt,
    }


@app.post("/api/analyze-threat")
async def analyze_threat(payload: ThreatAnalyzeRequest, db: Session = Depends(get_db)):
    api_key = settings.GEMINI_API_KEY.strip()
    if not api_key:
        raise HTTPException(
            status_code=400,
            detail="Missing GEMINI_API_KEY in server/.env.",
        )

    try:
        frame_bytes = decode_base64_frame(payload.frame)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid base64 image frame.")

    prompt = (
        "You are a women's safety CCTV monitoring assistant. Analyze this camera frame "
        f"(detected counts: {payload.female_count} female, {payload.male_count} male; camera: {payload.location}). "
        "Respond ONLY with valid JSON containing exactly these 3 keys:\n"
        '{"risk_level": "Low" | "Medium" | "High", '
        '"summary": "1-2 concise sentences describing lighting, crowd behavior, and any visible safety concern", '
        '"recommended_action": "Continue Monitoring" | "Alert Operator" | "Dispatch Nearest Patrol"}'
    )

    def _run_analysis() -> str:
        client = genai.Client(api_key=api_key)
        resp = client.models.generate_content(
            model=settings.GEMINI_TEXT_MODEL,
            contents=[
                prompt,
                types.Part.from_bytes(data=frame_bytes, mime_type="image/jpeg"),
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
            ),
        )
        return (resp.text or "").strip()

    try:
        raw_text = await anyio.to_thread.run_sync(_run_analysis)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Threat analysis failed: {exc}")

    try:
        parsed = json.loads(raw_text)
    except json.JSONDecodeError:
        parsed = {
            "risk_level": "Low",
            "summary": raw_text[:240] or "Scene analyzed.",
            "recommended_action": "Continue Monitoring",
        }

    risk_level = parsed.get("risk_level", "Low")
    if risk_level not in ("Low", "Medium", "High"):
        risk_level = "Low"
    summary = str(parsed.get("summary", "Scene analyzed."))
    recommended_action = str(parsed.get("recommended_action", "Continue Monitoring"))

    alert_logged = False
    if risk_level in ("Medium", "High"):
        category = "sos" if risk_level == "High" else "surveillance"
        db.add(
            SafetyAlert(
                category=category,
                title=f"[{risk_level} Risk] {summary[:140]}",
                location=payload.location,
                status="active",
            )
        )
        db.commit()
        alert_logged = True

    return {
        "risk_level": risk_level,
        "summary": summary,
        "recommended_action": recommended_action,
        "alert_logged": alert_logged,
    }


async def websocket_detect(websocket: WebSocket):
    await websocket.accept()
    detector = GenderDetector.get_instance()

    last_save = time.time()
    max_male = 0
    max_female = 0

    try:
        while True:
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                break

            enhance_mode = "auto"
            if "bytes" in message and message["bytes"] is not None:
                frame_bytes = message["bytes"]
            elif "text" in message and message["text"] is not None:
                raw = message["text"]
                if raw.startswith("{"):
                    parsed = json.loads(raw)
                    frame_str = parsed.get("frame", "")
                    enhance_mode = parsed.get("enhance_mode", "auto")
                else:
                    frame_str = raw
                if not frame_str:
                    continue
                frame_bytes = decode_base64_frame(frame_str)
            else:
                continue

            try:
                result = await anyio.to_thread.run_sync(
                    detector.detect_bytes, frame_bytes, True, True, enhance_mode
                )
            except ValueError:
                await websocket.send_json({"error": "Invalid frame"})
                continue

            max_male = max(max_male, result["male_count"])
            max_female = max(max_female, result["female_count"])
            any_loitering = result.get("loitering_detected", False)
            any_following = result.get("following_detected", False)

            now = time.time()
            if now - last_save >= settings.DETECTION_SAVE_INTERVAL_SEC or any_following or any_loitering:
                def _save_record(m: int, f: int, loiter: bool, follow: bool):
                    db = SessionLocal()
                    try:
                        if now - last_save >= settings.DETECTION_SAVE_INTERVAL_SEC:
                            db.add(GenderDetection(male_count=m, female_count=f))
                            db.commit()
                        _evaluate_safety_rules(
                            db,
                            m,
                            f,
                            loitering_detected=loiter,
                            following_detected=follow,
                        )
                    finally:
                        db.close()

                await anyio.to_thread.run_sync(
                    _save_record,
                    max_male,
                    max_female,
                    any_loitering,
                    any_following,
                )
                if now - last_save >= settings.DETECTION_SAVE_INTERVAL_SEC:
                    last_save = now
                    max_male = 0
                    max_female = 0

            await websocket.send_json(result)
    except WebSocketDisconnect:
        pass


# The WebSocket route exists only when ENABLE_WEBSOCKET is true
if settings.ENABLE_WEBSOCKET:
    app.add_api_websocket_route("/ws/detect", websocket_detect)
