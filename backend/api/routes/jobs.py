import json
import uuid
from datetime import datetime, timezone
from typing import Optional
import aiosqlite
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from core.database import DB_PATH
from core.queue_manager import queue_manager

router = APIRouter()

class JobCreate(BaseModel):
    url: str
    tool: str = "auto"
    cookie_profile_id: Optional[str] = None
    audio_only: bool = False
    quality: Optional[str] = None
    write_subs: bool = False

@router.post("")
async def create_job(body: JobCreate):
    job_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    options = {
        "cookie_profile_id": body.cookie_profile_id,
        "audio_only": body.audio_only,
        "quality": body.quality,
        "write_subs": body.write_subs,
    }
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "INSERT INTO jobs (id, url, tool, status, created_at, options) VALUES (?,?,?,'queued',?,?)",
            (job_id, body.url, body.tool, now, json.dumps(options))
        )
        await db.commit()
    return {"id": job_id, "status": "queued"}

@router.get("")
async def list_jobs(status: Optional[str] = None, limit: int = 50, offset: int = 0):
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        if status:
            async with db.execute(
                "SELECT * FROM jobs WHERE status=? ORDER BY created_at DESC LIMIT ? OFFSET ?",
                (status, limit, offset)
            ) as cur:
                rows = await cur.fetchall()
        else:
            async with db.execute(
                "SELECT * FROM jobs ORDER BY created_at DESC LIMIT ? OFFSET ?",
                (limit, offset)
            ) as cur:
                rows = await cur.fetchall()
    return [dict(r) for r in rows]

@router.get("/stats")
async def job_stats():
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute("""
            SELECT COUNT(*) as total,
                SUM(CASE WHEN status='queued'  THEN 1 ELSE 0 END) as queued,
                SUM(CASE WHEN status='running' THEN 1 ELSE 0 END) as running,
                SUM(CASE WHEN status='done'    THEN 1 ELSE 0 END) as done,
                SUM(CASE WHEN status='error'   THEN 1 ELSE 0 END) as errors
            FROM jobs
        """) as cur:
            row = await cur.fetchone()
    return dict(row)

@router.get("/{job_id}")
async def get_job(job_id: str):
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)) as cur:
            row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Job not found")
    return dict(row)

@router.get("/{job_id}/log")
async def get_job_log(job_id: str):
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute("SELECT log, status, progress FROM jobs WHERE id=?", (job_id,)) as cur:
            row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"log": row[0], "status": row[1], "progress": row[2]}

@router.delete("/{job_id}/cancel")
async def cancel_job(job_id: str):
    cancelled = await queue_manager.cancel_job(job_id)
    if not cancelled:
        raise HTTPException(status_code=400, detail="Job cannot be cancelled")
    return {"cancelled": True}

@router.delete("/{job_id}")
async def delete_job(job_id: str):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("DELETE FROM jobs WHERE id=?", (job_id,))
        await db.commit()
    return {"deleted": True}
