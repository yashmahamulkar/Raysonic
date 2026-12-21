# Copy to /var/www/<user>_pythonanywhere_com_wsgi.py and set PROJECT to the uploaded server folder.
# PythonAnywhere WSGI entry for the Raysonic FastAPI backend.
# PythonAnywhere serves WSGI, so the ASGI app is wrapped with a2wsgi.
import asyncio
import os
import sys

PROJECT = "/home/raysonics/raysonic"
if PROJECT not in sys.path:
    sys.path.insert(0, PROJECT)
# .env and relative paths (model, static files) are resolved from the project folder
os.chdir(PROJECT)

from a2wsgi import ASGIMiddleware  # noqa: E402

from app import app, lifespan  # noqa: E402


async def _startup() -> None:
    # WSGI has no ASGI lifespan events: run the app's startup (tables, seed data, model) once
    cm = lifespan(app)
    await cm.__aenter__()


asyncio.run(_startup())
application = ASGIMiddleware(app)
