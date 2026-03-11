import asyncio
import json
import os
import re
from datetime import datetime, timezone
from typing import Optional
import aiosqlite
from core.database import DB_PATH

YTDLP_DOMAINS = [
    "youtube.com", "youtu.be", "twitter.com", "x.com",
    "tiktok.com", "vimeo.com", "twitch.tv", "reddit.com",
    "instagram.com", "facebook.com", "dailymotion.com",
    "soundcloud.com", "bandcamp.com", "bilibili.com",
]

GALLERY_DOMAINS = [
    "deviantart.com", "flickr.com", "pixiv.net", "artstation.com",
    "danbooru.donmai.us", "gelbooru.com", "imgur.com",
    "tumblr.com", "patreon.com",
]

def detect_tool(url: str) -> str:
    url_lower = url.lower()
    for domain in GALLERY_DOMAINS:
        if domain in url_lower:
            return "gallery-dl"
    for domain in YTDLP_DOMAINS:
        if domain in url_lower:
            return "yt-dlp"
    return "yt-dlp"

async def _append_log(job_id: str, text: str):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "UPDATE jobs SET log = log || ? WHERE id=?",
            (text + "\n", job_id)
        )
        await db.commit()

async def _update_progress(job_id: str, progress: int):
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("UPDATE jobs SET progress=? WHERE id=?", (progress, job_id))
        await db.commit()

async def _get_setting(key: str, default: str = "") -> str:
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute("SELECT value FROM settings WHERE key=?", (key,)) as cur:
            row = await cur.fetchone()
    return row[0] if row else default

async def _get_cookie_file(options: dict) -> Optional[str]:
    profile_id = options.get("cookie_profile_id")
    if not profile_id:
        return None
    async with aiosqlite.connect(DB_PATH) as db:
        async with db.execute("SELECT cookies FROM cookie_profiles WHERE id=?", (profile_id,)) as cur:
            row = await cur.fetchone()
    if not row:
        return None
    cookies = json.loads(row[0])
    if not cookies:
        return None
    cookie_dir = "/opt/snare/data/cookies"
    os.makedirs(cookie_dir, exist_ok=True)
    cookie_file = os.path.join(cookie_dir, f"{profile_id}.txt")
    with open(cookie_file, "w") as f:
        f.write("# Netscape HTTP Cookie File\n")
        for c in cookies:
            domain = c.get("domain", "")
            flag = "TRUE" if domain.startswith(".") else "FALSE"
            path = c.get("path", "/")
            secure = "TRUE" if c.get("secure", False) else "FALSE"
            expires = str(int(c.get("expirationDate", 0)))
            name = c.get("name", "")
            value = c.get("value", "")
            f.write(f"{domain}\t{flag}\t{path}\t{secure}\t{expires}\t{name}\t{value}\n")
    return cookie_file

async def run_download(job_id: str, url: str, tool: str, options: dict):
    if tool == "auto":
        tool = detect_tool(url)

    download_dir = await _get_setting("download_dir", "/opt/snare/downloads")
    sleep_requests = await _get_setting("sleep_requests", "1")
    os.makedirs(download_dir, exist_ok=True)

    cookie_file = await _get_cookie_file(options)

    await _append_log(job_id, f"[snare] Starting {tool} for: {url}")
    await _append_log(job_id, f"[snare] Output dir: {download_dir}")

    if tool == "yt-dlp":
        cmd = _build_ytdlp_cmd(url, download_dir, sleep_requests, cookie_file, options)
    else:
        cmd = _build_gallery_cmd(url, download_dir, sleep_requests, cookie_file, options)

    await _append_log(job_id, f"[snare] Running: {' '.join(cmd)}")

    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )

    progress_re = re.compile(r"\[download\]\s+(\d+(?:\.\d+)?)%")

    async for raw_line in proc.stdout:
        line = raw_line.decode("utf-8", errors="replace").rstrip()
        await _append_log(job_id, line)
        m = progress_re.search(line)
        if m:
            await _update_progress(job_id, int(float(m.group(1))))

    await proc.wait()

    if proc.returncode != 0:
        raise RuntimeError(f"{tool} exited with code {proc.returncode}")

    await _update_progress(job_id, 100)
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "UPDATE jobs SET status='done', progress=100, finished_at=? WHERE id=?",
            (datetime.now(timezone.utc).isoformat(), job_id)
        )
        await db.commit()
    await _append_log(job_id, "[snare] Download complete.")

def _build_ytdlp_cmd(url, out_dir, sleep, cookie_file, options):
    cmd = [
        "yt-dlp",
        "--newline",
        "--progress",
        "--sleep-requests", str(sleep),
        "-o", os.path.join(out_dir, "%(uploader)s/%(title)s.%(ext)s"),
    ]
    if cookie_file:
        cmd += ["--cookies", cookie_file]
    if options.get("audio_only"):
        cmd += ["-x", "--audio-format", "mp3"]
    if options.get("quality"):
        cmd += ["-f", options["quality"]]
    if options.get("write_subs"):
        cmd += ["--write-subs", "--sub-langs", "en"]
    cmd.append(url)
    return cmd

def _build_gallery_cmd(url, out_dir, sleep, cookie_file, options):
    cmd = [
        "gallery-dl",
        "--sleep-request", str(sleep),
        "-d", out_dir,
    ]
    if cookie_file:
        cmd += ["--cookies", cookie_file]
    cmd.append(url)
    return cmd
