import os
import shutil
import mimetypes
import zipfile
import io
from urllib.parse import quote
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel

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
                # Count children for display
                try:
                    child_count = sum(1 for _ in os.scandir(entry.path))
                except:
                    child_count = 0
                items.append({
                    'type': 'dir',
                    'name': entry.name,
                    'path': rel,
                    'child_count': child_count,
                })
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
    )

@router.delete("/delete")
async def delete_file(path: str):
    sp = get_safe_path(path)
    if not os.path.exists(sp):
        raise HTTPException(status_code=404, detail="Not found")
    if os.path.isfile(sp):
        os.remove(sp)
        # Clean up empty parent directories (but not the root download dir)
        parent = os.path.dirname(sp)
        base = os.path.realpath(DOWNLOAD_DIR)
        while os.path.realpath(parent) != base:
            try:
                if not os.listdir(parent):
                    os.rmdir(parent)
                    parent = os.path.dirname(parent)
                else:
                    break
            except Exception:
                break
        return {"deleted": True, "path": path}
    elif os.path.isdir(sp):
        shutil.rmtree(sp)
        return {"deleted": True, "path": path}
    raise HTTPException(status_code=400, detail="Not a file or directory")

@router.delete("/delete-all")
async def delete_all():
    if not os.path.exists(DOWNLOAD_DIR):
        return {"deleted": True, "message": "Already empty"}
    count = 0
    for entry in os.scandir(DOWNLOAD_DIR):
        if entry.is_dir():
            shutil.rmtree(entry.path)
        else:
            os.remove(entry.path)
        count += 1
    return {"deleted": True, "items_removed": count}

@router.get("/download-zip")
async def download_zip(path: str = ""):
    """Stream the entire archive (or a subfolder) as a zip file."""
    sp = get_safe_path(path)
    if not os.path.exists(sp):
        raise HTTPException(status_code=404, detail="Path not found")

    zip_name = os.path.basename(sp.rstrip('/')) if path else "snare-archive"
    zip_name = f"{zip_name}.zip"

    # Calculate size estimate first
    total_size = 0
    file_count = 0
    for root, dirs, files in os.walk(sp):
        for f in files:
            try:
                total_size += os.path.getsize(os.path.join(root, f))
                file_count += 1
            except OSError:
                pass

    def generate_zip():
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, mode='w', compression=zipfile.ZIP_DEFLATED, allowZip64=True) as zf:
            if os.path.isfile(sp):
                zf.write(sp, os.path.basename(sp))
                buffer.seek(0)
                yield buffer.read()
                return
            for root, dirs, files in os.walk(sp):
                for file in files:
                    file_path = os.path.join(root, file)
                    arcname = os.path.relpath(file_path, os.path.dirname(sp))
                    try:
                        zf.write(file_path, arcname)
                        # Flush periodically to stream chunks
                        if buffer.tell() > 5 * 1024 * 1024:  # every 5MB
                            buffer.seek(0)
                            yield buffer.read()
                            buffer.seek(0)
                            buffer.truncate()
                    except (OSError, PermissionError):
                        continue
        buffer.seek(0)
        remaining = buffer.read()
        if remaining:
            yield remaining

    encoded_name = quote(zip_name, safe="")
    disposition = (
        f'attachment; filename="{zip_name}"'
        if encoded_name == zip_name
        else f"attachment; filename*=utf-8''{encoded_name}"
    )
    return StreamingResponse(
        generate_zip(),
        media_type="application/zip",
        headers={
            "Content-Disposition": disposition,
            "X-File-Count": str(file_count),
            "X-Estimated-Size": str(total_size),
        }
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
