#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
#  Snare Installer / Upgrader — Ubuntu 20.04 / 22.04 / 24.04
#  Usage:
#    Fresh install:  sudo bash installer/install.sh
#    Upgrade:        sudo bash installer/install.sh --upgrade
# ─────────────────────────────────────────────────────────────

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

SNARE_DIR="/opt/snare"
SNARE_USER="snare"
SNARE_PORT="${SNARE_PORT:-8080}"
SNARE_VERSION="1.1.0"
ERRORS=0
UPGRADE=false
PREVIOUS_VERSION="unknown"

# Parse flags
for arg in "$@"; do
  case $arg in
    --upgrade) UPGRADE=true ;;
  esac
done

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
  if $UPGRADE; then
    echo "  ║           Upgrading to v${SNARE_VERSION}         ║"
  else
    echo "  ║            Installing v${SNARE_VERSION}          ║"
  fi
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
    echo -e "${RED}Please run as root: sudo bash installer/install.sh${NC}"
    exit 1
  fi
}

check_os() {
  step "Checking system"
  if [[ -f /etc/os-release ]]; then
    . /etc/os-release
    info "OS: $PRETTY_NAME"
    if [[ "$ID" != "ubuntu" ]]; then
      warn "Snare is tested on Ubuntu — proceeding anyway"
    fi
  fi

  if $UPGRADE; then
    if systemctl is-active --quiet snare 2>/dev/null; then
      # Try to get existing version
      PREVIOUS_VERSION=$(grep -o '"version": "[^"]*"' "$SNARE_DIR/backend/api/routes/system.py" 2>/dev/null | grep -o '[0-9.]*' || echo "unknown")
      info "Existing installation detected: v${PREVIOUS_VERSION}"
      info "Upgrading to v${SNARE_VERSION}"
    else
      info "No running Snare service found — performing fresh install"
      UPGRADE=false
    fi
  else
    if systemctl is-active --quiet snare 2>/dev/null; then
      warn "Snare is already installed. To upgrade, run: sudo bash installer/install.sh --upgrade"
      warn "Continuing with reinstall…"
    fi
  fi
}

install_system_deps() {
  step "Installing / updating system dependencies"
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

update_yt_dlp() {
  step "Installing / updating yt-dlp"
  if command -v yt-dlp &>/dev/null && $UPGRADE; then
    info "Updating existing yt-dlp…"
    if yt-dlp -U 2>&1 | grep -q "up-to-date\|Updated"; then
      success "yt-dlp updated: $(yt-dlp --version)"
      return
    fi
  fi
  info "Downloading latest yt-dlp…"
  if curl -sSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
      -o /usr/local/bin/yt-dlp && chmod +x /usr/local/bin/yt-dlp; then
    success "yt-dlp installed: $(yt-dlp --version 2>/dev/null || echo 'unknown')"
  else
    fail "yt-dlp installation failed"
  fi
}

update_gallery_dl() {
  step "Installing / updating gallery-dl"
  if $UPGRADE; then
    info "Upgrading gallery-dl…"
    if pip3 install -q --upgrade gallery-dl --break-system-packages 2>/dev/null || \
       pip3 install -q --upgrade gallery-dl; then
      success "gallery-dl updated: $(gallery-dl --version 2>/dev/null || echo 'unknown')"
      return
    fi
  fi
  if pip3 install -q gallery-dl --break-system-packages 2>/dev/null || \
     pip3 install -q gallery-dl; then
    success "gallery-dl installed: $(gallery-dl --version 2>/dev/null || echo 'unknown')"
  else
    fail "gallery-dl installation failed"
  fi
}

create_user() {
  step "Checking snare system user"
  if id "$SNARE_USER" &>/dev/null; then
    success "User '$SNARE_USER' already exists"
  else
    useradd --system --shell /usr/sbin/nologin --home "$SNARE_DIR" --create-home "$SNARE_USER"
    success "Created user: $SNARE_USER"
  fi
}

create_directories() {
  step "Ensuring directories exist"
  mkdir -p \
    "$SNARE_DIR/backend" \
    "$SNARE_DIR/frontend/static/css" \
    "$SNARE_DIR/frontend/static/js" \
    "$SNARE_DIR/frontend/static/img" \
    "$SNARE_DIR/frontend/templates" \
    "$SNARE_DIR/data/cookies" \
    "$SNARE_DIR/downloads"
  # Don't chown downloads — preserve existing file ownership on upgrade
  chown -R "$SNARE_USER":"$SNARE_USER" "$SNARE_DIR/backend" "$SNARE_DIR/frontend" "$SNARE_DIR/data"
  success "Directories ready"
}

update_python_deps() {
  step "Updating Python virtual environment"
  if [[ ! -d "$SNARE_DIR/venv" ]]; then
    info "Creating virtual environment…"
    if python3 -m venv "$SNARE_DIR/venv"; then
      success "Virtual environment created"
    else
      fail "Failed to create venv"
      return
    fi
  else
    info "Virtual environment exists — updating packages"
  fi

  if "$SNARE_DIR/venv/bin/pip" install -q --upgrade pip && \
     "$SNARE_DIR/venv/bin/pip" install -q --upgrade \
       fastapi \
       "uvicorn[standard]" \
       aiosqlite \
       pydantic \
       python-multipart \
       jinja2 \
       aiofiles; then
    success "Python dependencies up to date"
  else
    fail "Python package installation failed"
  fi
}

stop_service() {
  if systemctl is-active --quiet snare 2>/dev/null; then
    step "Stopping Snare service for upgrade"
    systemctl stop snare
    success "Service stopped"
  fi
}

copy_files() {
  step "Installing Snare application files"
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  SNARE_SRC="$(dirname "$SCRIPT_DIR")"

  if [[ ! -d "$SNARE_SRC/backend" ]]; then
    fail "Cannot find Snare source files at $SNARE_SRC"
    return
  fi

  cp -r "$SNARE_SRC/backend/"* "$SNARE_DIR/backend/"
  cp -r "$SNARE_SRC/frontend/"* "$SNARE_DIR/frontend/"
  chown -R "$SNARE_USER":"$SNARE_USER" "$SNARE_DIR/backend" "$SNARE_DIR/frontend"
  success "Application files installed (v${SNARE_VERSION})"
}

create_env_file() {
  step "Checking environment config"
  if [[ -f "$SNARE_DIR/.env" ]] && $UPGRADE; then
    info "Preserving existing config at $SNARE_DIR/.env"
    success "Config preserved"
  else
    cat > "$SNARE_DIR/.env" <<ENVEOF
SNARE_DB=/opt/snare/data/snare.db
SNARE_PORT=${SNARE_PORT}
SNARE_DOWNLOAD_DIR=/opt/snare/downloads
ENVEOF
    chown "$SNARE_USER":"$SNARE_USER" "$SNARE_DIR/.env"
    success "Config written to $SNARE_DIR/.env"
  fi
}

install_service() {
  step "Installing systemd service"
  # Always overwrite the service file to pick up any changes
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
    if $UPGRADE; then
      echo -e "${GREEN}╔══════════════════════════════════════════════╗${NC}"
      echo -e "${GREEN}║   Snare upgraded successfully!  v${PREVIOUS_VERSION} → v${SNARE_VERSION}  ║${NC}"
      echo -e "${GREEN}╚══════════════════════════════════════════════╝${NC}"
    else
      echo -e "${GREEN}╔══════════════════════════════════════════╗${NC}"
      echo -e "${GREEN}║      Snare installed successfully! ✓     ║${NC}"
      echo -e "${GREEN}╚══════════════════════════════════════════╝${NC}"
    fi
  else
    echo -e "${YELLOW}╔══════════════════════════════════════════╗${NC}"
    echo -e "${YELLOW}║   Completed with ${ERRORS} error(s) — check above  ║${NC}"
    echo -e "${YELLOW}╚══════════════════════════════════════════╝${NC}"
  fi
  echo ""
  echo -e "  ${BOLD}Web Interface:${NC}  http://${LOCAL_IP}:${SNARE_PORT}"
  echo -e "  ${BOLD}Version:${NC}        v${SNARE_VERSION}"
  echo -e "  ${BOLD}Service:${NC}        systemctl status snare"
  echo -e "  ${BOLD}Logs:${NC}           journalctl -u snare -f"
  echo -e "  ${BOLD}Downloads:${NC}      ${SNARE_DIR}/downloads"
  echo -e "  ${BOLD}Config:${NC}         ${SNARE_DIR}/.env"
  echo ""
  if $UPGRADE; then
    echo -e "  ${CYAN}Your existing downloads and settings were preserved.${NC}"
    echo ""
  fi
}

# ─── MAIN ───
banner
check_root
check_os
install_system_deps
update_yt_dlp
update_gallery_dl
create_user
create_directories
update_python_deps
$UPGRADE && stop_service || true
copy_files
create_env_file
install_service
print_summary
