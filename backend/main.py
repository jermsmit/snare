import uvicorn
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import os

from api.routes import jobs, cookies, system, archive
from core.database import init_db
from core.queue_manager import QueueManager

queue_manager = QueueManager()

@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    await queue_manager.start()
    yield
    await queue_manager.stop()

app = FastAPI(title="Snare", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(jobs.router, prefix="/api/jobs", tags=["jobs"])
app.include_router(cookies.router, prefix="/api/cookies", tags=["cookies"])
app.include_router(system.router, prefix="/api/system", tags=["system"])
app.include_router(archive.router, prefix="/api/archive", tags=["archive"])

app.mount("/static", StaticFiles(directory="/opt/snare/frontend/static"), name="static")

templates = Jinja2Templates(directory="/opt/snare/frontend/templates")

from fastapi import Request
from fastapi.responses import HTMLResponse

@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})

@app.get("/{path:path}", response_class=HTMLResponse)
async def catch_all(request: Request, path: str):
    return templates.TemplateResponse("index.html", {"request": request})

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8080, reload=False)
