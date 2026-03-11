FROM python:3.12-slim-bookworm

LABEL maintainer="Snare Project"
LABEL description="Snare — Self-hosted media download manager"

# Install system deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    curl \
    p7zip-full \
    && rm -rf /var/lib/apt/lists/*

# Install yt-dlp
RUN curl -sSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
    -o /usr/local/bin/yt-dlp && chmod +x /usr/local/bin/yt-dlp

# Install gallery-dl
RUN pip install --no-cache-dir gallery-dl

# Install Python deps
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt

# Create snare dirs
RUN mkdir -p /opt/snare/{data,downloads,data/cookies}

# Copy app
COPY backend/ /opt/snare/backend/
COPY frontend/ /opt/snare/frontend/

# Create non-root user
RUN useradd --system --shell /usr/sbin/nologin --uid 1000 snare \
    && chown -R snare:snare /opt/snare

USER snare
WORKDIR /opt/snare/backend

EXPOSE 8080

VOLUME ["/opt/snare/downloads", "/opt/snare/data"]

ENV SNARE_DB=/opt/snare/data/snare.db
ENV PYTHONUNBUFFERED=1

CMD ["python", "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8080", "--workers", "1"]
