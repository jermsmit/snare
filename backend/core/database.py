import aiosqlite
import os

DB_PATH = os.environ.get("SNARE_DB", "/opt/snare/data/snare.db")

async def init_db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    async with aiosqlite.connect(DB_PATH) as db:
        await db.executescript("""
            CREATE TABLE IF NOT EXISTS jobs (
                id          TEXT PRIMARY KEY,
                url         TEXT NOT NULL,
                tool        TEXT NOT NULL DEFAULT 'auto',
                status      TEXT NOT NULL DEFAULT 'queued',
                progress    INTEGER DEFAULT 0,
                log         TEXT DEFAULT '',
                error       TEXT DEFAULT '',
                filename    TEXT DEFAULT '',
                filesize    INTEGER DEFAULT 0,
                created_at  TEXT NOT NULL,
                started_at  TEXT,
                finished_at TEXT,
                options     TEXT DEFAULT '{}'
            );

            CREATE TABLE IF NOT EXISTS cookie_profiles (
                id          TEXT PRIMARY KEY,
                name        TEXT NOT NULL,
                domain      TEXT NOT NULL,
                cookies     TEXT DEFAULT '[]',
                created_at  TEXT NOT NULL,
                updated_at  TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
                key         TEXT PRIMARY KEY,
                value       TEXT NOT NULL
            );

            INSERT OR IGNORE INTO settings (key, value) VALUES
                ('download_dir', '/opt/snare/downloads'),
                ('max_concurrent', '3'),
                ('sleep_requests', '1'),
                ('default_tool', 'auto');
        """)
        await db.commit()
