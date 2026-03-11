import os
import mimetypes
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

router = APIRouter()

DOWNLOAD_DIR = os.environ.get("SNARE_DOWNLOAD_DIR", "/opt/snare/downloads")

VIDEO_EXTS = {'.mp4', '.webm', '.mkv', '.avi', '.mov', '.m4v', '.flv', '.wmv'}
AUDIO_EXTS = {'.mp3', '.m4a', '.ogg', '.flac', '.wav', '.opus', '.aac'}
IMAGE_EXTS = {'.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.svg'}

def file_type(name: str) -> str:
    ext = os.path.splitext(name)[1].lower()
    if ext in VIDEO_EXTS: return 'video'
    if ext in AUDIO_EXTS: return 'audio'
    if ext in IMAGE_EXTS: return 'image'
    return 'file'

def get_safe_path(rel: str) -> str:
    base = os.path.realpath(DOWNLOAD_DIR)
    full = os.path.realpath(os.path.join(DOWNLOAD_DIR, rel)) if rel else base
    if not full.startswith(base):
        raise HTTPException(status_code=400, detail="Invalid path")
    return full

def scan_dir(path: str, base: str) -> list:
    items = []
    try:
        entries = sorted(os.scandir(path), key=lambda e: (e.is_file(), e.name.lower()))
        for entry in entries:
            rel = os.path.relpath(entry.path, base)
            if entry.is_dir():
                items.append({'type': 'dir', 'name': entry.name, 'path': rel})
            elif entry.is_file():
                stat = entry.stat()
                items.append({
                    'type': file_type(entry.name),
                    'name': entry.name,
                    'path': rel,
                    'size': stat.st_size,
                    'modified': stat.st_mtime,
                })
    except PermissionError:
        pass
    return items

@router.get("/browse")
async def browse_files(path: str = ""):
    sp = get_safe_path(path)
    if not os.path.exists(sp):
        return {"path": path, "items": []}
    return {"path": path, "items": scan_dir(sp, DOWNLOAD_DIR)}

@router.get("/stream")
async def stream_file(path: str):
    sp = get_safe_path(path)
    if not os.path.isfile(sp):
        raise HTTPException(status_code=404, detail="File not found")
    mime, _ = mimetypes.guess_type(sp)
    return FileResponse(sp, media_type=mime or 'application/octet-stream')

@router.get("/download")
async def download_file(path: str):
    sp = get_safe_path(path)
    if not os.path.isfile(sp):
        raise HTTPException(status_code=404, detail="File not found")
    filename = os.path.basename(sp)
    mime, _ = mimetypes.guess_type(sp)
    return FileResponse(
        sp,
        media_type=mime or 'application/octet-stream',
        filename=filename,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )

@router.get("/stats")
async def archive_stats():
    total_files = 0
    total_size = 0
    if os.path.exists(DOWNLOAD_DIR):
        for root, dirs, files in os.walk(DOWNLOAD_DIR):
            for f in files:
                try:
                    total_size += os.path.getsize(os.path.join(root, f))
                    total_files += 1
                except OSError:
                    pass
    return {"total_files": total_files, "total_size": total_size}
