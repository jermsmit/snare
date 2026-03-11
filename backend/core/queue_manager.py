import asyncio
import json
from datetime import datetime, timezone
from typing import Dict, Optional
import aiosqlite
from core.database import DB_PATH
from core.downloader import run_download

class QueueManager:
    def __init__(self):
        self.active_jobs: Dict[str, asyncio.Task] = {}
        self.semaphore: Optional[asyncio.Semaphore] = None
        self._running = False
        self._worker_task: Optional[asyncio.Task] = None

    async def start(self):
        self._running = True
        async with aiosqlite.connect(DB_PATH) as db:
            async with db.execute("SELECT value FROM settings WHERE key='max_concurrent'") as cur:
                row = await cur.fetchone()
                max_c = int(row[0]) if row else 3
        self.semaphore = asyncio.Semaphore(max_c)
        self._worker_task = asyncio.create_task(self._worker_loop())

    async def stop(self):
        self._running = False
        if self._worker_task:
            self._worker_task.cancel()
        for task in self.active_jobs.values():
            task.cancel()

    async def _worker_loop(self):
        while self._running:
            await self._dispatch_queued()
            await asyncio.sleep(2)

    async def _dispatch_queued(self):
        async with aiosqlite.connect(DB_PATH) as db:
            async with db.execute(
                "SELECT id FROM jobs WHERE status='queued' ORDER BY created_at LIMIT 10"
            ) as cur:
                rows = await cur.fetchall()
        for (job_id,) in rows:
            if job_id not in self.active_jobs:
                task = asyncio.create_task(self._run_job(job_id))
                self.active_jobs[job_id] = task

    async def _run_job(self, job_id: str):
        async with self.semaphore:
            async with aiosqlite.connect(DB_PATH) as db:
                await db.execute(
                    "UPDATE jobs SET status='running', started_at=? WHERE id=?",
                    (datetime.now(timezone.utc).isoformat(), job_id)
                )
                await db.commit()
                async with db.execute("SELECT url, tool, options FROM jobs WHERE id=?", (job_id,)) as cur:
                    row = await cur.fetchone()
            if not row:
                return
            url, tool, options_str = row
            options = json.loads(options_str or "{}")
            try:
                await run_download(job_id, url, tool, options)
            except asyncio.CancelledError:
                async with aiosqlite.connect(DB_PATH) as db:
                    await db.execute(
                        "UPDATE jobs SET status='cancelled', finished_at=? WHERE id=?",
                        (datetime.now(timezone.utc).isoformat(), job_id)
                    )
                    await db.commit()
            except Exception as e:
                async with aiosqlite.connect(DB_PATH) as db:
                    await db.execute(
                        "UPDATE jobs SET status='error', error=?, finished_at=? WHERE id=?",
                        (str(e), datetime.now(timezone.utc).isoformat(), job_id)
                    )
                    await db.commit()
            finally:
                self.active_jobs.pop(job_id, None)

    async def cancel_job(self, job_id: str) -> bool:
        task = self.active_jobs.get(job_id)
        if task:
            task.cancel()
            return True
        async with aiosqlite.connect(DB_PATH) as db:
            async with db.execute("SELECT status FROM jobs WHERE id=?", (job_id,)) as cur:
                row = await cur.fetchone()
            if row and row[0] == 'queued':
                await db.execute(
                    "UPDATE jobs SET status='cancelled', finished_at=? WHERE id=?",
                    (datetime.now(timezone.utc).isoformat(), job_id)
                )
                await db.commit()
                return True
        return False

queue_manager = QueueManager()
