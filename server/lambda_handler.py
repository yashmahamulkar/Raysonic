# AWS Lambda entry point: Mangum adapts Lambda Function URL events to the FastAPI app.
# Lambda has no WebSockets, so deploy with ENABLE_WEBSOCKET=false and build the
# frontend with VITE_DETECT_TRANSPORT=http.
from mangum import Mangum

from app import app

handler = Mangum(app, lifespan="auto")
