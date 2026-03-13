/* ─── SNARE v1.1.0 Frontend ─── */

const API = {
  async get(path) {
    const r = await fetch(`/api${path}`);
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  },
  async post(path, body) {
    const r = await fetch(`/api${path}`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  },
  async put(path, body) {
    const r = await fetch(`/api${path}`, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  },
  async del(path) {
    const r = await fetch(`/api${path}`, { method: 'DELETE' });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  }
};

/* ─── UTILITIES ─── */
function toast(msg, type = 'info') {
  const c = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  c.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function fmt_bytes(b) {
  if (!b || b === 0) return '—';
  const u = ['B','KB','MB','GB','TB'];
  let i = 0, n = b;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return n.toFixed(1) + ' ' + u[i];
}

function fmt_date(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
}

function badge(status) {
  return `<span class="badge badge-${status}">${status}</span>`;
}

function tool_tag(t) {
  const map = {'yt-dlp':['ytdlp','yt-dlp'],'gallery-dl':['gallery','gallery-dl'],'auto':['auto','auto']};
  const [cls, lbl] = map[t] || ['auto', t];
  return `<span class="tool-tag ${cls}">${lbl}</span>`;
}

function statusColor(s) {
  return {queued:'var(--text-2)',running:'var(--yellow)',done:'var(--green)',error:'var(--red)',cancelled:'var(--text-2)'}[s] || 'var(--text-2)';
}

function confirm_dialog(title, message, confirmLabel = 'Confirm', danger = false) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.style.display = 'flex';
    overlay.innerHTML = `
      <div class="modal" style="max-width:420px">
        <div class="modal-header"><h2>${title}</h2></div>
        <div class="modal-body"><p style="color:var(--text-1);line-height:1.6">${message}</p></div>
        <div class="modal-footer">
          <button class="btn btn-ghost" id="cd-cancel">Cancel</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="cd-confirm">${confirmLabel}</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector('#cd-cancel').onclick = () => { overlay.remove(); resolve(false); };
    overlay.querySelector('#cd-confirm').onclick = () => { overlay.remove(); resolve(true); };
  });
}

/* ─── ROUTER ─── */
let currentPage = 'dashboard';
let pagePollers = {};

function navigate(page) {
  document.querySelectorAll('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.page === page));
  currentPage = page;
  const titles = {dashboard:'Dashboard', queue:'Download Queue', archive:'Archive', cookies:'Cookie Profiles', settings:'Settings'};
  document.getElementById('page-title').textContent = titles[page] || page;
  Object.values(pagePollers).forEach(clearInterval);
  pagePollers = {};
  renderPage(page);
}

async function renderPage(page) {
  const content = document.getElementById('content');
  content.innerHTML = `<div class="empty-state"><p style="color:var(--text-2)">Loading…</p></div>`;
  try {
    if (page === 'dashboard') await renderDashboard(content);
    if (page === 'queue')     await renderQueue(content);
    if (page === 'archive')   await renderArchive(content);
    if (page === 'cookies')   await renderCookies(content);
    if (page === 'settings')  await renderSettings(content);
  } catch(e) {
    content.innerHTML = `<div class="empty-state"><p style="color:var(--red)">Error: ${e.message}</p></div>`;
  }
}

/* ─── DASHBOARD ─── */
async function renderDashboard(el) {
  const [stats, jobs, sysinfo] = await Promise.all([
    API.get('/jobs/stats'),
    API.get('/jobs?limit=8'),
    API.get('/system/info'),
  ]);
  el.innerHTML = `
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">Total Jobs</div><div class="stat-value">${stats.total ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Running</div><div class="stat-value yellow">${stats.running ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Queued</div><div class="stat-value accent">${stats.queued ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Completed</div><div class="stat-value green">${stats.done ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Errors</div><div class="stat-value red">${stats.errors ?? 0}</div></div>
      <div class="stat-card"><div class="stat-label">Disk Free</div><div class="stat-value">${fmt_bytes(sysinfo.disk_free)}</div></div>
    </div>
    <div class="section-header">
      <span class="section-title">Recent Activity</span>
      <a href="#" class="btn btn-ghost btn-sm" data-page="queue">View all →</a>
    </div>
    <div class="activity-list">
      ${jobs.length === 0
        ? `<div class="empty-state" style="padding:30px"><p>No downloads yet — click New Download to start</p></div>`
        : jobs.map(j => `
          <div class="activity-item">
            <div class="activity-dot" style="background:${statusColor(j.status)}"></div>
            <div class="activity-info">
              <div class="activity-url">${j.url}</div>
              <div class="activity-meta">${tool_tag(j.tool)} &nbsp; ${fmt_date(j.created_at)}</div>
            </div>
            ${j.status === 'running'
              ? `<div class="progress-wrap" style="width:100px"><div class="progress-bar"><div class="progress-fill running" style="width:${j.progress}%"></div></div><span class="progress-pct">${j.progress}%</span></div>`
              : badge(j.status)}
          </div>`).join('')}
    </div>`;
  el.querySelectorAll('[data-page]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); navigate(a.dataset.page); }));
  if (jobs.some(j => j.status === 'running' || j.status === 'queued')) {
    pagePollers.dash = setInterval(async () => {
      try {
        const [s, si] = await Promise.all([API.get('/jobs/stats'), API.get('/system/info')]);
        const cards = el.querySelectorAll('.stat-card .stat-value');
        if (cards.length >= 6) {
          cards[0].textContent = s.total ?? 0;
          cards[1].textContent = s.running ?? 0;
          cards[2].textContent = s.queued ?? 0;
          cards[3].textContent = s.done ?? 0;
          cards[4].textContent = s.errors ?? 0;
          cards[5].textContent = fmt_bytes(si.disk_free);
        }
        if ((s.running ?? 0) + (s.queued ?? 0) === 0) {
          clearInterval(pagePollers.dash);
          renderDashboard(el);
        }
      } catch(e) {}
    }, 8000);
  }
}

/* ─── QUEUE PAGE ─── */
let queueFilter = 'all';

async function renderQueue(el) {
  const jobs = await API.get('/jobs?limit=100');
  const counts = {all: jobs.length, running: 0, queued: 0, done: 0, error: 0};
  jobs.forEach(j => { if (counts[j.status] !== undefined) counts[j.status]++; });
  const filtered = queueFilter === 'all' ? jobs : jobs.filter(j => j.status === queueFilter);

  el.innerHTML = `
    <div class="section-header" style="margin-bottom:16px">
      <div class="filter-tabs">
        ${['all','queued','running','done','error'].map(f =>
          `<button class="filter-tab ${queueFilter===f?'active':''}" data-filter="${f}">${f} (${counts[f]??0})</button>`
        ).join('')}
      </div>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>URL</th><th>Tool</th><th>Status</th><th>Progress</th><th>Created</th><th></th></tr></thead>
        <tbody id="queue-tbody">
          ${filtered.length === 0
            ? `<tr><td colspan="6"><div class="empty-state" style="padding:40px"><p>No jobs</p></div></td></tr>`
            : filtered.map(j => `
              <tr data-job-id="${j.id}">
                <td class="td-url" title="${j.url}">${j.url}</td>
                <td>${tool_tag(j.tool)}</td>
                <td class="job-status-cell">${badge(j.status)}</td>
                <td class="job-progress-cell">
                  ${j.status === 'running' || j.status === 'done' ? `
                    <div class="progress-wrap">
                      <div class="progress-bar"><div class="progress-fill ${j.status==='running'?'running':''}" style="width:${j.progress}%"></div></div>
                      <span class="progress-pct">${j.progress}%</span>
                    </div>` : '—'}
                </td>
                <td style="white-space:nowrap;font-family:var(--font-mono);font-size:11px;color:var(--text-2)">${fmt_date(j.created_at)}</td>
                <td class="td-actions">
                  <button class="btn-icon" title="View log" data-log="${j.id}">
                    <svg viewBox="0 0 20 20" fill="none"><path d="M4 6h12M4 10h12M4 14h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                  </button>
                  ${j.status === 'queued' || j.status === 'running' ? `
                    <button class="btn-icon" title="Cancel" data-cancel="${j.id}" style="color:var(--red)">
                      <svg viewBox="0 0 20 20" fill="none"><path d="M6 6l8 8M14 6l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                    </button>` : ''}
                  ${j.status === 'done' || j.status === 'error' || j.status === 'cancelled' ? `
                    <button class="btn-icon" title="Delete" data-delete="${j.id}">
                      <svg viewBox="0 0 20 20" fill="none"><path d="M6 8l.5 8h7l.5-8M4 6h12M8 6V4h4v2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                    </button>` : ''}
                </td>
              </tr>`).join('')}
        </tbody>
      </table>
    </div>`;

  el.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { queueFilter = b.dataset.filter; renderQueue(el); }));
  el.querySelectorAll('[data-log]').forEach(b => b.addEventListener('click', () => openLogModal(b.dataset.log)));
  el.querySelectorAll('[data-cancel]').forEach(b => b.addEventListener('click', async () => {
    try { await API.del(`/jobs/${b.dataset.cancel}/cancel`); toast('Job cancelled', 'info'); renderQueue(el); }
    catch(e) { toast('Cancel failed: ' + e.message, 'error'); }
  }));
  el.querySelectorAll('[data-delete]').forEach(b => b.addEventListener('click', async () => {
    try { await API.del(`/jobs/${b.dataset.delete}`); toast('Job removed', 'info'); renderQueue(el); }
    catch(e) { toast('Delete failed: ' + e.message, 'error'); }
  }));

  const badgeEl = document.getElementById('queue-badge');
  const active = counts.running + counts.queued;
  badgeEl.style.display = active > 0 ? '' : 'none';
  badgeEl.textContent = active;

  if (jobs.some(j => j.status === 'running' || j.status === 'queued')) {
    pagePollers.queue = setInterval(async () => {
      try {
        const updated = await API.get('/jobs?limit=100');
        const map = {};
        updated.forEach(j => map[j.id] = j);
        let stillActive = false;
        el.querySelectorAll('tr[data-job-id]').forEach(row => {
          const j = map[row.dataset.jobId];
          if (!j) return;
          if (j.status === 'running' || j.status === 'queued') stillActive = true;
          row.querySelector('.job-status-cell').innerHTML = badge(j.status);
          const progCell = row.querySelector('.job-progress-cell');
          if (j.status === 'running' || j.status === 'done') {
            progCell.innerHTML = `<div class="progress-wrap"><div class="progress-bar"><div class="progress-fill ${j.status==='running'?'running':''}" style="width:${j.progress}%"></div></div><span class="progress-pct">${j.progress}%</span></div>`;
          }
        });
        const updatedCounts = {running:0, queued:0};
        updated.forEach(j => { if (updatedCounts[j.status] !== undefined) updatedCounts[j.status]++; });
        const a = updatedCounts.running + updatedCounts.queued;
        badgeEl.style.display = a > 0 ? '' : 'none';
        badgeEl.textContent = a;
        if (!stillActive) { clearInterval(pagePollers.queue); renderQueue(el); }
      } catch(e) {}
    }, 5000);
  }
}

/* ─── LOG MODAL ─── */
let logPoller = null;
let currentLogJob = null;

async function openLogModal(job_id) {
  currentLogJob = job_id;
  document.getElementById('modal-log').style.display = 'flex';
  await refreshLog();
}

async function refreshLog() {
  if (!currentLogJob) return;
  try {
    const data = await API.get(`/jobs/${currentLogJob}/log`);
    const el = document.getElementById('log-output');
    const lines = (data.log || '').split('\n').map(l => {
      if (l.includes('[download]')) return `<span class="log-line-dl">${l}</span>`;
      if (l.toLowerCase().includes('error')) return `<span class="log-line-err">${l}</span>`;
      if (l.includes('WARNING')) return `<span class="log-line-warn">${l}</span>`;
      if (l.startsWith('[snare]')) return `<span class="log-line-info">${l}</span>`;
      return l;
    });
    el.innerHTML = lines.join('\n') || 'No output yet…';
    el.scrollTop = el.scrollHeight;
    if (data.status === 'running' || data.status === 'queued') {
      if (!logPoller) logPoller = setInterval(refreshLog, 1500);
    } else {
      clearInterval(logPoller); logPoller = null;
    }
  } catch(e) {}
}

document.getElementById('close-log-modal').addEventListener('click', () => {
  document.getElementById('modal-log').style.display = 'none';
  clearInterval(logPoller); logPoller = null; currentLogJob = null;
});

/* ─── ARCHIVE FILE BROWSER ─── */
async function renderArchive(el) {
  const stats = await API.get('/archive/stats');
  el.innerHTML = `
    <div class="stat-grid" style="grid-template-columns:repeat(2,1fr);max-width:360px;margin-bottom:24px">
      <div class="stat-card"><div class="stat-label">Files</div><div class="stat-value accent" id="arc-file-count">${stats.total_files}</div></div>
      <div class="stat-card"><div class="stat-label">Total Size</div><div class="stat-value" id="arc-total-size">${fmt_bytes(stats.total_size)}</div></div>
    </div>
    <div class="section-header">
      <span class="section-title">Downloads</span>
      <div style="display:flex;gap:8px">
        <a href="/api/archive/download-zip" class="btn btn-ghost btn-sm" title="Download entire archive as ZIP">
          <svg viewBox="0 0 20 20" fill="none"><path d="M10 3v10M6 9l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 15h14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          Download All (ZIP)
        </a>
        <button class="btn btn-danger btn-sm" id="delete-all-btn">
          <svg viewBox="0 0 20 20" fill="none"><path d="M6 8l.5 8h7l.5-8M4 6h12M8 6V4h4v2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
          Delete All
        </button>
      </div>
    </div>
    <div id="file-browser"></div>`;

  document.getElementById('delete-all-btn').addEventListener('click', async () => {
    const ok = await confirm_dialog(
      'Delete Entire Archive',
      '⚠️ This will permanently delete <strong>all downloaded files</strong> from the server. This cannot be undone.<br><br>Are you absolutely sure?',
      'Delete Everything',
      true
    );
    if (!ok) return;
    try {
      const res = await API.del('/archive/delete-all');
      toast(`Deleted archive (${res.items_removed} items removed)`, 'info');
      // Refresh stats
      const stats = await API.get('/archive/stats');
      document.getElementById('arc-file-count').textContent = stats.total_files;
      document.getElementById('arc-total-size').textContent = fmt_bytes(stats.total_size);
      await loadFileBrowser('', document.getElementById('file-browser'));
    } catch(e) { toast('Delete failed: ' + e.message, 'error'); }
  });

  await loadFileBrowser('', document.getElementById('file-browser'));
}

async function loadFileBrowser(path, container) {
  container.innerHTML = `<div style="color:var(--text-2);font-family:var(--font-mono);font-size:12px;padding:16px">Loading…</div>`;
  try {
    const data = await API.get('/archive/browse' + (path ? '?path=' + encodeURIComponent(path) : ''));

    if (data.items.length === 0 && !path) {
      container.innerHTML = `<div class="empty-state"><svg viewBox="0 0 20 20" fill="none"><rect x="2" y="5" width="16" height="12" rx="1" stroke="currentColor" stroke-width="1.5"/></svg><p>No files downloaded yet</p></div>`;
      return;
    }

    let html = '';

    if (path) {
      const parent = path.includes('/') ? path.substring(0, path.lastIndexOf('/')) : '';
      html += `<div style="font-family:var(--font-mono);font-size:11px;color:var(--text-2);margin-bottom:8px;display:flex;align-items:center;gap:8px">
        <span class="breadcrumb-back" data-path="${parent}" style="cursor:pointer;color:var(--accent)">← Back</span>
        <span>/ ${path.replace(/\//g, ' / ')}</span>
        <a href="/api/archive/download-zip?path=${encodeURIComponent(path)}" class="btn btn-ghost btn-sm" style="margin-left:auto">⬇ ZIP this folder</a>
      </div>`;
    }

    html += `<div class="table-wrap"><table>
      <thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Actions</th></tr></thead>
      <tbody>`;

    if (data.items.length === 0) {
      html += `<tr><td colspan="4"><div class="empty-state" style="padding:30px"><p>Empty folder</p></div></td></tr>`;
    } else {
      data.items.forEach(item => {
        const icon = item.type === 'dir' ? '📁' : item.type === 'video' ? '🎬' : item.type === 'audio' ? '🎵' : item.type === 'image' ? '🖼️' : '📄';
        const size = item.type === 'dir' ? `${item.child_count ?? 0} items` : fmt_bytes(item.size);
        const isMedia = ['video','audio','image'].includes(item.type);
        html += `<tr>
          <td style="font-family:var(--font-mono);font-size:12px;cursor:${item.type==='dir'?'pointer':'default'}" class="${item.type==='dir'?'browse-dir':''}" data-path="${item.path}">
            ${icon} ${item.name}
          </td>
          <td style="font-family:var(--font-mono);font-size:11px;color:var(--text-2)">${item.type}</td>
          <td style="font-family:var(--font-mono);font-size:11px;color:var(--text-2)">${size}</td>
          <td class="td-actions">
            ${item.type !== 'dir' ? `
              ${isMedia ? `<button class="btn btn-ghost btn-sm preview-file" data-path="${item.path}" data-type="${item.type}" data-name="${item.name}">▶ Preview</button>` : ''}
              <a href="/api/archive/download?path=${encodeURIComponent(item.path)}" class="btn btn-ghost btn-sm" download="${item.name}">⬇ Download</a>
            ` : `
              <a href="/api/archive/download-zip?path=${encodeURIComponent(item.path)}" class="btn btn-ghost btn-sm">⬇ ZIP</a>
              <button class="btn btn-ghost btn-sm browse-dir" data-path="${item.path}">Open →</button>
            `}
            <button class="btn btn-danger btn-sm delete-item" data-path="${item.path}" data-name="${item.name}" data-isdir="${item.type==='dir'}">🗑</button>
          </td>
        </tr>`;
      });
    }

    html += `</tbody></table></div>`;
    container.innerHTML = html;

    container.querySelectorAll('.browse-dir').forEach(el => {
      el.addEventListener('click', () => loadFileBrowser(el.dataset.path, container));
    });
    container.querySelectorAll('.breadcrumb-back').forEach(el => {
      el.addEventListener('click', () => loadFileBrowser(el.dataset.path, container));
    });
    container.querySelectorAll('.preview-file').forEach(btn => {
      btn.addEventListener('click', () => openMediaModal(btn.dataset.path, btn.dataset.type, btn.dataset.name));
    });
    container.querySelectorAll('.delete-item').forEach(btn => {
      btn.addEventListener('click', async () => {
        const isDir = btn.dataset.isdir === 'true';
        const ok = await confirm_dialog(
          `Delete ${isDir ? 'Folder' : 'File'}`,
          `Permanently delete <strong>${btn.dataset.name}</strong>${isDir ? ' and all its contents' : ''}?<br>This cannot be undone.`,
          'Delete',
          true
        );
        if (!ok) return;
        try {
          await API.del(`/archive/delete?path=${encodeURIComponent(btn.dataset.path)}`);
          toast(`Deleted: ${btn.dataset.name}`, 'info');
          // Refresh stats
          const stats = await API.get('/archive/stats');
          const fc = document.getElementById('arc-file-count');
          const ts = document.getElementById('arc-total-size');
          if (fc) fc.textContent = stats.total_files;
          if (ts) ts.textContent = fmt_bytes(stats.total_size);
          // Reload current folder
          await loadFileBrowser(path, container);
        } catch(e) { toast('Delete failed: ' + e.message, 'error'); }
      });
    });
  } catch(e) {
    container.innerHTML = `<div class="empty-state"><p style="color:var(--red)">Error: ${e.message}</p></div>`;
  }
}

/* ─── MEDIA PLAYER MODAL ─── */
function openMediaModal(path, type, name) {
  const streamUrl = `/api/archive/stream?path=${encodeURIComponent(path)}`;
  const dlUrl = `/api/archive/download?path=${encodeURIComponent(path)}`;
  document.getElementById('media-modal-title').textContent = name;
  const content = document.getElementById('media-modal-content');
  if (type === 'video') {
    content.innerHTML = `<video controls autoplay style="max-width:100%;max-height:65vh;border-radius:6px;background:#000;display:block" src="${streamUrl}"></video>`;
  } else if (type === 'audio') {
    content.innerHTML = `
      <div style="text-align:center;padding:30px 20px">
        <div style="font-size:56px;margin-bottom:16px">🎵</div>
        <div style="font-family:var(--font-mono);font-size:13px;color:var(--text-1);margin-bottom:20px">${name}</div>
        <audio controls autoplay style="width:100%"><source src="${streamUrl}"></audio>
      </div>`;
  } else if (type === 'image') {
    content.innerHTML = `<img src="${streamUrl}" style="max-width:100%;max-height:70vh;border-radius:6px;object-fit:contain;display:block;margin:0 auto">`;
  }
  document.getElementById('media-download-btn').href = dlUrl;
  document.getElementById('media-download-btn').download = name;
  document.getElementById('modal-media').style.display = 'flex';
}

document.getElementById('close-media-modal').addEventListener('click', () => {
  document.getElementById('modal-media').style.display = 'none';
  document.getElementById('media-modal-content').innerHTML = '';
});

/* ─── COOKIES PAGE ─── */
async function renderCookies(el) {
  const profiles = await API.get('/cookies');
  el.innerHTML = `
    <div class="info-box" style="margin-bottom:20px">
      <strong>How cookie authentication works:</strong><br>
      Create a profile for each site. Export cookies using the <code>Cookie-Editor</code> extension
      (Chrome/Firefox), then import the JSON here. Snare uses these cookies when downloading from that domain.
    </div>
    <div class="section-header">
      <span class="section-title">Cookie Profiles (${profiles.length})</span>
      <button class="btn btn-primary btn-sm" id="new-profile-btn">
        <svg viewBox="0 0 20 20" fill="none"><path d="M10 4v12M4 10h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        New Profile
      </button>
    </div>
    <div class="profile-grid">
      ${profiles.length === 0
        ? `<div class="empty-state" style="grid-column:1/-1;padding:50px"><p>No cookie profiles yet</p></div>`
        : profiles.map(p => `
          <div class="profile-card">
            <div class="profile-card-header"><span class="profile-name">${p.name}</span></div>
            <div class="profile-domain">${p.domain}</div>
            <div class="profile-meta">${p.cookie_count} cookies</div>
            <div class="profile-actions">
              <button class="btn btn-ghost btn-sm" data-import="${p.id}" data-name="${p.name}">Import cookies</button>
              <button class="btn btn-danger btn-sm" data-del-profile="${p.id}">Delete</button>
            </div>
          </div>`).join('')}
    </div>`;

  el.querySelector('#new-profile-btn')?.addEventListener('click', () => openNewProfileModal(el));
  el.querySelectorAll('[data-import]').forEach(b => b.addEventListener('click', () => openImportCookieModal(b.dataset.import, b.dataset.name, el)));
  el.querySelectorAll('[data-del-profile]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Delete this profile?')) return;
    try { await API.del(`/cookies/${b.dataset.delProfile}`); toast('Profile deleted', 'info'); renderCookies(el); }
    catch(e) { toast('Delete failed: ' + e.message, 'error'); }
  }));
}

function openNewProfileModal(contentEl) {
  const modal = document.getElementById('modal-cookie');
  document.getElementById('cookie-modal-title').textContent = 'New Cookie Profile';
  document.getElementById('cookie-modal-content').innerHTML = `
    <div class="field"><label>Profile Name</label><input id="cp-name" placeholder="e.g. My YouTube Account"></div>
    <div class="field"><label>Domain</label><input id="cp-domain" placeholder="e.g. youtube.com"></div>
    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px">
      <button class="btn btn-ghost" id="cp-cancel">Cancel</button>
      <button class="btn btn-primary" id="cp-save">Create Profile</button>
    </div>`;
  modal.style.display = 'flex';
  document.getElementById('cp-cancel').onclick = () => modal.style.display = 'none';
  document.getElementById('cp-save').onclick = async () => {
    const name = document.getElementById('cp-name').value.trim();
    const domain = document.getElementById('cp-domain').value.trim();
    if (!name || !domain) { toast('Name and domain required', 'error'); return; }
    try {
      await API.post('/cookies', {name, domain});
      toast('Profile created', 'success');
      modal.style.display = 'none';
      renderCookies(contentEl);
    } catch(e) { toast('Error: ' + e.message, 'error'); }
  };
}

function openImportCookieModal(profile_id, profile_name, contentEl) {
  const modal = document.getElementById('modal-cookie');
  document.getElementById('cookie-modal-title').textContent = `Import Cookies — ${profile_name}`;
  document.getElementById('cookie-modal-content').innerHTML = `
    <div class="info-box" style="margin-bottom:14px">
      1. Install <strong>Cookie-Editor</strong> in your browser.<br>
      2. Log into the website.<br>
      3. Open Cookie-Editor → <strong>Export</strong> → copy the JSON.<br>
      4. Paste it below.
    </div>
    <div class="field">
      <label>Cookies JSON</label>
      <textarea id="cookie-json" placeholder='[{"name":"...", "value":"...", "domain":"..."}]'></textarea>
    </div>
    <div class="warn-box" style="margin-top:4px;font-size:12px">⚠ Cookies grant access to your accounts. Keep them private.</div>
    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px">
      <button class="btn btn-ghost" id="ci-cancel">Cancel</button>
      <button class="btn btn-primary" id="ci-save">Import</button>
    </div>`;
  modal.style.display = 'flex';
  document.getElementById('ci-cancel').onclick = () => modal.style.display = 'none';
  document.getElementById('ci-save').onclick = async () => {
    const raw = document.getElementById('cookie-json').value.trim();
    let cookies;
    try { cookies = JSON.parse(raw); } catch(e) { toast('Invalid JSON', 'error'); return; }
    try {
      const res = await API.post(`/cookies/${profile_id}/import`, {cookies});
      toast(`Imported ${res.imported} cookies`, 'success');
      modal.style.display = 'none';
      renderCookies(contentEl);
    } catch(e) { toast('Error: ' + e.message, 'error'); }
  };
}

document.getElementById('close-cookie-modal').addEventListener('click', () => {
  document.getElementById('modal-cookie').style.display = 'none';
});

/* ─── SETTINGS PAGE ─── */
async function renderSettings(el) {
  const info = await API.get('/system/info');
  const s = info.settings || {};
  el.innerHTML = `
    <div class="settings-section">
      <div class="settings-section-title">Downloads</div>
      <div class="settings-row">
        <div><div class="settings-label">Download Directory</div><div class="settings-desc">Where files are saved on the server</div></div>
        <input class="field input settings-input" id="set-dl-dir" value="${s.download_dir || '/opt/snare/downloads'}">
      </div>
      <div class="settings-row">
        <div><div class="settings-label">Max Concurrent Downloads</div><div class="settings-desc">Parallel jobs running at once</div></div>
        <input class="field input settings-input" id="set-concurrent" type="number" min="1" max="10" value="${s.max_concurrent || 3}">
      </div>
      <div class="settings-row">
        <div><div class="settings-label">Sleep Between Requests (s)</div><div class="settings-desc">Polite delay between requests</div></div>
        <input class="field input settings-input" id="set-sleep" type="number" min="0" max="60" value="${s.sleep_requests || 1}">
      </div>
      <div class="settings-row">
        <div><div class="settings-label">Default Tool</div><div class="settings-desc">Fallback when auto-detect can't determine the tool</div></div>
        <select class="field input settings-input" id="set-default-tool">
          <option value="auto" ${s.default_tool==='auto'?'selected':''}>Auto-detect</option>
          <option value="yt-dlp" ${s.default_tool==='yt-dlp'?'selected':''}>yt-dlp</option>
          <option value="gallery-dl" ${s.default_tool==='gallery-dl'?'selected':''}>gallery-dl</option>
        </select>
      </div>
    </div>
    <div class="settings-section">
      <div class="settings-section-title">System Info</div>
      <div class="settings-row">
        <div><div class="settings-label">Snare Version</div></div>
        <span style="font-family:var(--font-mono);font-size:13px;color:var(--accent)">${info.version}</span>
      </div>
      <div class="settings-row">
        <div><div class="settings-label">Disk Usage</div></div>
        <span style="font-family:var(--font-mono);font-size:13px;color:var(--text-1)">${fmt_bytes(info.disk_used)} used / ${fmt_bytes(info.disk_total)} total</span>
      </div>
    </div>
    <button class="btn btn-primary" id="save-settings">Save Settings</button>`;

  document.getElementById('save-settings').addEventListener('click', async () => {
    try {
      await API.put('/system/settings', {
        download_dir: document.getElementById('set-dl-dir').value,
        max_concurrent: document.getElementById('set-concurrent').value,
        sleep_requests: document.getElementById('set-sleep').value,
        default_tool: document.getElementById('set-default-tool').value,
      });
      toast('Settings saved', 'success');
    } catch(e) { toast('Save failed: ' + e.message, 'error'); }
  });
}

/* ─── NEW JOB MODAL ─── */
document.getElementById('new-job-btn').addEventListener('click', async () => {
  const sel = document.getElementById('job-cookie');
  sel.innerHTML = '<option value="">None</option>';
  try {
    const profiles = await API.get('/cookies');
    profiles.forEach(p => {
      const o = document.createElement('option');
      o.value = p.id; o.textContent = `${p.name} (${p.domain})`;
      sel.appendChild(o);
    });
  } catch(e) {}
  document.getElementById('modal-new-job').style.display = 'flex';
  setTimeout(() => document.getElementById('job-url').focus(), 50);
});

document.getElementById('close-modal').addEventListener('click', () => document.getElementById('modal-new-job').style.display = 'none');
document.getElementById('cancel-modal').addEventListener('click', () => document.getElementById('modal-new-job').style.display = 'none');

document.getElementById('submit-job').addEventListener('click', async () => {
  const url = document.getElementById('job-url').value.trim();
  if (!url) { toast('URL is required', 'error'); return; }
  const body = {
    url,
    tool: document.getElementById('job-tool').value,
    cookie_profile_id: document.getElementById('job-cookie').value || null,
    audio_only: document.getElementById('job-audio-only').checked,
    quality: document.getElementById('job-quality').value || null,
    write_subs: document.getElementById('job-write-subs').checked,
  };
  try {
    await API.post('/jobs', body);
    toast('Job queued!', 'success');
    document.getElementById('modal-new-job').style.display = 'none';
    document.getElementById('job-url').value = '';
    navigate('queue');
  } catch(e) { toast('Error: ' + e.message, 'error'); }
});

/* ─── CLOSE MODALS ON OVERLAY CLICK ─── */
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', e => {
    if (e.target === overlay) {
      overlay.style.display = 'none';
      const mc = document.getElementById('media-modal-content');
      if (mc) mc.innerHTML = '';
    }
  });
});

/* ─── SYSTEM STATUS POLLER ─── */
async function pollSystem() {
  try {
    const [info, stats] = await Promise.all([API.get('/system/info'), API.get('/jobs/stats')]);
    document.getElementById('status-dot').className = 'status-dot ok';
    document.getElementById('status-label').textContent = 'Online';
    const pct = info.disk_total > 0 ? Math.round(info.disk_used / info.disk_total * 100) : 0;
    document.getElementById('disk-pct').textContent = pct + '%';
    document.getElementById('disk-fill').style.width = pct + '%';
    const active = (stats.running || 0) + (stats.queued || 0);
    const b = document.getElementById('queue-badge');
    b.style.display = active > 0 ? '' : 'none';
    b.textContent = active;
  } catch(e) {
    document.getElementById('status-dot').className = 'status-dot err';
    document.getElementById('status-label').textContent = 'Offline';
  }
}

setInterval(pollSystem, 10000);
pollSystem();

/* ─── NAV ─── */
document.querySelectorAll('.nav-item').forEach(a => {
  a.addEventListener('click', e => { e.preventDefault(); navigate(a.dataset.page); });
});

/* ─── INIT ─── */
navigate('dashboard');
