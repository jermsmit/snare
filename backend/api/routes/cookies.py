import json
import uuid
from datetime import datetime, timezone
import aiosqlite
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from core.database import DB_PATH

router = APIRouter()

class ProfileCreate(BaseModel):
    name: str
    domain: str

class CookieImport(BaseModel):
    cookies: list

@router.get("")
async def list_profiles():
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT id, name, domain, cookies, created_at, updated_at FROM cookie_profiles ORDER BY name"
        ) as cur:
            rows = await cur.fetchall()
    profiles = []
    for row in rows:
        p = dict(row)
        try:
            p["cookie_count"] = len(json.loads(p.pop("cookies") or "[]"))
        except Exception:
            p["cookie_count"] = 0
        profiles.append(p)
    return profiles

@router.post("")
async def create_profile(body: ProfileCreate):
    profile_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "INSERT INTO cookie_profiles (id, name, domain, cookies, created_at, updated_at) VALUES (?,?,?,'[]',?,?)",
            (profile_id, body.name, body.domain, now, now)
        )
        await db.commit()
    return {"id": profile_id}

@router.post("/{profile_id}/import")
async def import_cookies(profile_id: str, body: CookieImport):
    now = datetime.now(timezone.utc).isoformat()
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute("SELECT id FROM cookie_profiles WHERE id=?", (profile_id,)) as cur:
            if not await cur.fetchone():
                raise HTTPException(status_code=404, detail="Profile not found")
        await db.execute(
            "UPDATE cookie_profiles SET cookies=?, updated_at=? WHERE id=?",
            (json.dumps(body.cookies), now, profile_id)
        )
        await db.commit()
    return {"imported": len(body.cookies)}

@router.delete("/{profile_id}")
async def delete_profile(profile_id: str):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("DELETE FROM cookie_profiles WHERE id=?", (profile_id,))
        await db.commit()
    return {"deleted": True}
