# Changelog

## v1.0.1 (2026-03-11)

### Fixed
- `--sleep-requests` flag corrected to `--sleep-request` for gallery-dl
- aiosqlite thread reuse crash on startup — all DB calls now use fresh connections
- Dashboard and Queue page no longer re-render the full DOM on each poll, preventing UI interaction interruptions
- Cancel job route fixed (`/cancel` suffix to avoid conflict with delete route)

### Added
- Archive page replaced with full file browser — navigate download folders in the UI
- Video, audio, and image preview streamed directly in the browser
- Download button on every file in the Archive browser
- Installer now shows verbose output for every step with `[ OK ]` / `[FAIL]` indicators
- Installer error counter — reports total warnings at the end instead of silently failing
- Installer prints journalctl output automatically if the service fails to start

### Changed
- Dashboard stat polling slowed to 8s (was 3s) — uses targeted DOM updates only
- System status poller slowed to 10s (was 5s)
- Queue page job rows update in-place rather than full re-render

## v1.0.0 (2026-03-10)

### Initial release
- Web UI dashboard with job stats and recent activity
- Download queue with yt-dlp and gallery-dl support
- Auto tool detection based on URL domain
- Cookie profile management with JSON import
- Job log viewer with live streaming output
- Settings page for download dir, concurrency, sleep delay
- Ubuntu installer with systemd service
- Docker support
