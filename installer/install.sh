#!/usr/bin/env bash
# ─────────────────────────────────────────────
#  Snare Installer — Ubuntu 20.04/22.04/24.04
# ─────────────────────────────────────────────

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

SNARE_DIR="/opt/snare"
SNARE_USER="snare"
SNARE_PORT="${SNARE_PORT:-8080}"
SNARE_VERSION="1.0.1"
ERRORS=0

banner() {
  echo -e "${CYAN}"
  echo "  ╔══════════════════════════════════════╗"
  echo "  ║   ███████╗███╗  ██╗ █████╗ ██████╗  ║"
  echo "  ║   ██╔════╝████╗ ██║██╔══██╗██╔══██╗ ║"
  echo "  ║   ███████╗██╔██╗██║███████║██████╔╝ ║"
  echo "  ║   ╚════██║██║╚████║██╔══██║██╔══██╗ ║"
  echo "  ║   ███████║██║ ╚███║██║  ██║██║  ██║ ║"
  echo "  ║   ╚══════╝╚═╝  ╚══╝╚═╝  ╚═╝╚═╝  ╚═╝ ║"
  echo "  ║        Media Download Manager        ║"
  echo "  ║              v${SNARE_VERSION}                ║"
  echo "  ╚══════════════════════════════════════╝"
  echo -e "${NC}"
}

info()    { echo -e "${CYAN}[INFO]${NC}  $*"; }
success() { echo -e "${GREEN}[ OK ]${NC}  $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC}  $*"; }
fail()    { echo -e "${RED}[FAIL]${NC}  $*"; ERRORS=$((ERRORS+1)); }
step()    { echo -e "\n${BOLD}──── $* ────${NC}"; }

check_root() {
  if [[ $EUID -ne 0 ]]; then
    echo -e "${RED}Please run as root: sudo bash install.sh${NC}"
    exit 1
  fi
}

check_os() {
  step "Checking OS"
  if [[ -f /etc/os-release ]]; then
    . /etc/os-release
    info "Detected: $PRETTY_NAME"
    if [[ "$ID" != "ubuntu" ]]; then
      warn "Snare is tested on Ubuntu — proceeding anyway"
    fi
  else
    warn "Cannot detect OS — proceeding anyway"
  fi
}

install_system_deps() {
  step "Installing system dependencies"
  info "Running apt-get update…"
  if apt-get update -y; then
    success "apt-get update"
  else
    fail "apt-get update failed"
    return
  fi
  info "Installing packages…"
  if apt-get install -y \
      python3 python3-pip python3-venv \
      ffmpeg curl wget git unzip p7zip-full \
      build-essential libssl-dev libffi-dev; then
    success "System packages installed"
  else
    fail "Some packages failed to install"
  fi
}

install_yt_dlp() {
  step "Installing yt-dlp"
  if curl -sSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
      -o /usr/local/bin/yt-dlp && chmod +x /usr/local/bin/yt-dlp; then
    VER=$(yt-dlp --version 2>/dev/null || echo "unknown")
    success "yt-dlp installed: $VER"
  else
    fail "yt-dlp installation failed"
  fi
}

install_gallery_dl() {
  step "Installing gallery-dl"
  if pip3 install -q gallery-dl --break-system-packages 2>/dev/null || pip3 install -q gallery-dl; then
    VER=$(gallery-dl --version 2>/dev/null || echo "unknown")
    success "gallery-dl installed: $VER"
  else
    fail "gallery-dl installation failed"
  fi
}

create_user() {
  step "Creating snare system user"
  if id "$SNARE_USER" &>/dev/null; then
    info "User '$SNARE_USER' already exists"
  else
    useradd --system --shell /usr/sbin/nologin --home "$SNARE_DIR" --create-home "$SNARE_USER"
    success "Created user: $SNARE_USER"
  fi
}

create_directories() {
  step "Creating directories"
  mkdir -p \
    "$SNARE_DIR/backend" \
    "$SNARE_DIR/frontend/static/css" \
    "$SNARE_DIR/frontend/static/js" \
    "$SNARE_DIR/frontend/static/img" \
    "$SNARE_DIR/frontend/templates" \
    "$SNARE_DIR/data/cookies" \
    "$SNARE_DIR/downloads"
  chown -R "$SNARE_USER":"$SNARE_USER" "$SNARE_DIR"
  success "Directories created under $SNARE_DIR"
}

install_python_deps() {
  step "Setting up Python virtual environment"
  if python3 -m venv "$SNARE_DIR/venv"; then
    success "Virtual environment created"
  else
    fail "Failed to create venv"
    return
  fi
  info "Installing Python packages…"
  if "$SNARE_DIR/venv/bin/pip" install -q --upgrade pip && \
     "$SNARE_DIR/venv/bin/pip" install -q \
       fastapi \
       "uvicorn[standard]" \
       aiosqlite \
       pydantic \
       python-multipart \
       jinja2 \
       aiofiles; then
    success "Python dependencies installed"
  else
    fail "Python package installation failed"
  fi
}

copy_files() {
  step "Copying Snare files"
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  SNARE_SRC="$(dirname "$SCRIPT_DIR")"

  if [[ ! -d "$SNARE_SRC/backend" ]]; then
    fail "Cannot find Snare source files at $SNARE_SRC"
    return
  fi

  cp -r "$SNARE_SRC/backend/"* "$SNARE_DIR/backend/"
  cp -r "$SNARE_SRC/frontend/"* "$SNARE_DIR/frontend/"
  chown -R "$SNARE_USER":"$SNARE_USER" "$SNARE_DIR"
  success "Files installed to $SNARE_DIR"
}

create_env_file() {
  step "Writing environment config"
  cat > "$SNARE_DIR/.env" <<ENVEOF
SNARE_DB=/opt/snare/data/snare.db
SNARE_PORT=${SNARE_PORT}
SNARE_DOWNLOAD_DIR=/opt/snare/downloads
ENVEOF
  chown "$SNARE_USER":"$SNARE_USER" "$SNARE_DIR/.env"
  success "Config written to $SNARE_DIR/.env"
}

create_systemd_service() {
  step "Installing systemd service"
  cat > /etc/systemd/system/snare.service <<SVCEOF
[Unit]
Description=Snare Media Download Manager
After=network.target

[Service]
Type=simple
User=${SNARE_USER}
Group=${SNARE_USER}
WorkingDirectory=${SNARE_DIR}/backend
EnvironmentFile=${SNARE_DIR}/.env
ExecStart=${SNARE_DIR}/venv/bin/python -m uvicorn main:app \\
    --host 0.0.0.0 \\
    --port ${SNARE_PORT} \\
    --workers 1 \\
    --log-level info
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal
SyslogIdentifier=snare

[Install]
WantedBy=multi-user.target
SVCEOF

  systemctl daemon-reload
  systemctl enable snare
  systemctl restart snare

  info "Waiting for service to start…"
  sleep 4

  if systemctl is-active --quiet snare; then
    success "Snare service is running"
  else
    fail "Service failed to start — check: journalctl -u snare -n 30"
    journalctl -u snare -n 20 --no-pager
  fi
}

print_summary() {
  LOCAL_IP=$(hostname -I | awk '{print $1}')
  echo ""
  if [[ $ERRORS -eq 0 ]]; then
    echo -e "${GREEN}╔══════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║      Snare installed successfully! ✓     ║${NC}"
    echo -e "${GREEN}╚══════════════════════════════════════════╝${NC}"
  else
    echo -e "${YELLOW}╔══════════════════════════════════════════╗${NC}"
    echo -e "${YELLOW}║   Snare installed with ${ERRORS} warning(s)      ║${NC}"
    echo -e "${YELLOW}╚══════════════════════════════════════════╝${NC}"
  fi
  echo ""
  echo -e "  ${BOLD}Web Interface:${NC}  http://${LOCAL_IP}:${SNARE_PORT}"
  echo -e "  ${BOLD}Service:${NC}        systemctl status snare"
  echo -e "  ${BOLD}Logs:${NC}           journalctl -u snare -f"
  echo -e "  ${BOLD}Downloads:${NC}      ${SNARE_DIR}/downloads"
  echo -e "  ${BOLD}Config:${NC}         ${SNARE_DIR}/.env"
  echo ""
}

# ─── MAIN ───
banner
check_root
check_os
install_system_deps
install_yt_dlp
install_gallery_dl
create_user
create_directories
install_python_deps
copy_files
create_env_file
create_systemd_service
print_summary
