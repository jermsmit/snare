import shutil
import os
import aiosqlite
from fastapi import APIRouter
from core.database import DB_PATH

router = APIRouter()

@router.get("/info")
async def system_info():
    download_dir = "/opt/snare/downloads"
    try:
        total, used, free = shutil.disk_usage(download_dir)
    except Exception:
        total, used, free = 0, 0, 0
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute("SELECT key, value FROM settings") as cur:
            rows = await cur.fetchall()
    settings = {r[0]: r[1] for r in rows}
    return {
        "disk_total": total,
        "disk_used": used,
        "disk_free": free,
        "settings": settings,
        "version": "1.0.1",
    }

@router.put("/settings")
async def update_settings(body: dict):
    allowed = {"download_dir", "max_concurrent", "sleep_requests", "default_tool"}
    async with aiosqlite.connect(DB_PATH) as db:
        for k, v in body.items():
            if k in allowed:
                await db.execute(
                    "INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                    (k, str(v))
                )
        await db.commit()
    return {"updated": True}
