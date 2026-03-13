/* ================================================
   VaultStream — Frontend Application
   ================================================ */

const API = '';
let currentUser = null;
let allContent  = [];
let allCodes    = [];
let selectedFile = null;
let pdfDoc = null, pdfCurrentPage = 1, pdfTotalPages = 1, pdfScale = 1.4;
let currentVideoId = null, currentPdfId = null;

// ── Bootstrap ─────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  const token = localStorage.getItem('vs_token');
  if (token) {
    fetchMe(token);
  }
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
});

async function fetchMe(token) {
  try {
    const res = await apiFetch('/api/auth/me', 'GET');
    if (res.ok) {
      const user = await res.json();
      loginSuccess(user, token);
    } else {
      localStorage.removeItem('vs_token');
    }
  } catch {}
}

// ── Auth ──────────────────────────────────────
function switchAuthTab(tab) {
  document.querySelectorAll('.auth-tab').forEach((t, i) => {
    t.classList.toggle('active', (i === 0 && tab === 'login') || (i === 1 && tab === 'signup'));
  });
  document.getElementById('login-form').classList.toggle('hidden', tab !== 'login');
  document.getElementById('signup-form').classList.toggle('hidden', tab !== 'signup');
}

async function handleLogin(e) {
  e.preventDefault();
  const btn = document.getElementById('login-btn');
  const errEl = document.getElementById('login-error');
  errEl.classList.add('hidden');
  btn.disabled = true; btn.textContent = 'Signing in…';
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: document.getElementById('login-email').value,
        password: document.getElementById('login-password').value
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Login failed');
    localStorage.setItem('vs_token', data.token);
    loginSuccess(data.user, data.token);
  } catch (err) {
    errEl.textContent = err.message; errEl.classList.remove('hidden');
  } finally { btn.disabled = false; btn.textContent = 'Sign In'; }
}

async function handleSignup(e) {
  e.preventDefault();
  const btn = document.getElementById('signup-btn');
  const errEl = document.getElementById('signup-error');
  errEl.classList.add('hidden');
  btn.disabled = true; btn.textContent = 'Creating account…';
  try {
    const res = await fetch('/api/auth/signup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: document.getElementById('signup-name').value,
        email: document.getElementById('signup-email').value,
        password: document.getElementById('signup-password').value
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Signup failed');
    localStorage.setItem('vs_token', data.token);
    loginSuccess(data.user, data.token);
  } catch (err) {
    errEl.textContent = err.message; errEl.classList.remove('hidden');
  } finally { btn.disabled = false; btn.textContent = 'Create Account'; }
}

function loginSuccess(user, token) {
  currentUser = user;
  document.getElementById('user-name-display').textContent = user.name;
  document.getElementById('user-role-display').textContent = user.role === 'admin' ? '⭐ Admin' : 'Member';
  document.getElementById('user-avatar').textContent = user.name.charAt(0).toUpperCase();
  if (user.role === 'admin') document.getElementById('admin-nav').classList.remove('hidden');
  document.getElementById('auth-screen').classList.remove('active');
  document.getElementById('app-screen').classList.add('active');
  loadContent();
}

function logout() {
  localStorage.removeItem('vs_token');
  currentUser = null; allContent = [];
  document.getElementById('auth-screen').classList.add('active');
  document.getElementById('app-screen').classList.remove('active');
  document.getElementById('admin-nav').classList.add('hidden');
}

// ── API Helper ────────────────────────────────
async function apiFetch(url, method = 'GET', body = null) {
  const token = localStorage.getItem('vs_token');
  const opts = { method, headers: { Authorization: `Bearer ${token}` } };
  if (body && !(body instanceof FormData)) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  } else if (body) { opts.body = body; }
  return fetch(url, opts);
}

// ── Navigation ────────────────────────────────
function showPage(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById(`page-${page}`).classList.add('active');
  document.querySelector(`[data-page="${page}"]`).classList.add('active');
  if (window.innerWidth <= 768) document.getElementById('sidebar').classList.remove('open');

  if (page === 'videos' || page === 'pdfs') renderContentGrids();
  if (page === 'upload') { loadContent(); loadCodesContentSelect(); }
  if (page === 'codes') { loadCodesAll(); loadCodesContentSelect(); }
  if (page === 'analytics') loadAnalytics();
  if (page === 'users') loadUsers();
  if (page === 'unlock') renderUnlockedList();
}

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
}

// ── Content ────────────────────────────────────
async function loadContent() {
  try {
    const res = await apiFetch('/api/content');
    if (!res.ok) return;
    allContent = await res.json();
    renderContentGrids();
    renderAdminContentList();
    updateSubtitles();
  } catch {}
}

function updateSubtitles() {
  const vids = allContent.filter(c => c.type === 'video');
  const pdfs = allContent.filter(c => c.type === 'pdf');
  document.getElementById('videos-subtitle').textContent =
    `${vids.length} video${vids.length !== 1 ? 's' : ''} · ${vids.filter(c=>c.unlocked).length} unlocked`;
  document.getElementById('pdfs-subtitle').textContent =
    `${pdfs.length} document${pdfs.length !== 1 ? 's' : ''} · ${pdfs.filter(c=>c.unlocked).length} unlocked`;
}

function filterContent(type) {
  renderContentGrids();
}

function renderContentGrids() {
  const videoSearch = (document.getElementById('video-search')?.value || '').toLowerCase();
  const pdfSearch   = (document.getElementById('pdf-search')?.value || '').toLowerCase();

  const videos = allContent.filter(c => c.type === 'video' && (!videoSearch || c.title.toLowerCase().includes(videoSearch) || (c.description||'').toLowerCase().includes(videoSearch)));
  const pdfs   = allContent.filter(c => c.type === 'pdf'   && (!pdfSearch   || c.title.toLowerCase().includes(pdfSearch)   || (c.description||'').toLowerCase().includes(pdfSearch)));

  renderGrid('video-grid', videos);
  renderGrid('pdf-grid', pdfs);
}

function renderGrid(containerId, items) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!items.length) {
    el.innerHTML = `<div class="empty-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 2H5a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9L13 2H9z"/></svg>
      <p>No content here yet.</p>
    </div>`;
    return;
  }
  el.innerHTML = items.map(item => contentCard(item)).join('');
}

function contentCard(item) {
  const isVideo = item.type === 'video';
  const sizeStr = formatBytes(item.size);
  const iconSvg = isVideo
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>`
    : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;

  const lockOverlay = !item.unlocked ? `
    <div class="card-lock-overlay">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      <span>Enter code to unlock</span>
    </div>` : '';

  const clickAttr = item.unlocked
    ? `onclick="${isVideo ? `openVideo('${item.id}')` : `openPdf('${item.id}')`}"`
    : '';

  return `
    <div class="content-card${item.unlocked ? '' : ' locked'}" ${clickAttr}>
      <div class="card-thumb">
        <div class="card-thumb-gradient"></div>
        <div class="card-thumb-icon">${iconSvg}</div>
        <div class="card-thumb-type">${item.type.toUpperCase()}</div>
        ${lockOverlay}
      </div>
      <div class="card-body">
        <div class="card-title">${escHtml(item.title)}</div>
        ${item.description ? `<div class="card-desc">${escHtml(item.description)}</div>` : ''}
        <div class="card-meta">
          <span class="card-size">${sizeStr}</span>
          <span class="card-badge ${item.unlocked ? 'badge-unlocked' : 'badge-locked'}">${item.unlocked ? '✓ Unlocked' : '🔒 Locked'}</span>
        </div>
      </div>
    </div>`;
}

// ── Video Player ───────────────────────────────
async function openVideo(id) {
  const item = allContent.find(c => c.id === id);
  if (!item) return;
  currentVideoId = id;
  document.getElementById('video-modal-title').textContent = item.title;
  document.getElementById('video-modal-desc').textContent = item.description || '';
  const token = localStorage.getItem('vs_token');
  const player = document.getElementById('video-player');
  player.src = `/api/content/${id}/stream?token=${token}`;
  document.getElementById('video-modal').classList.remove('hidden');

  // restore progress
  try {
    const res = await apiFetch(`/api/content/${id}/progress`);
    if (res.ok) {
      const { position } = await res.json();
      if (position > 5) {
        player.addEventListener('loadedmetadata', () => { player.currentTime = position; }, { once: true });
      }
    }
  } catch {}

  // save progress periodically
  player._progressInterval = setInterval(async () => {
    if (player.currentTime > 0) {
      await apiFetch(`/api/content/${id}/progress`, 'POST', { position: player.currentTime });
    }
  }, 10000);
}

function closeVideoModal() {
  const player = document.getElementById('video-player');
  if (player._progressInterval) clearInterval(player._progressInterval);
  if (currentVideoId && player.currentTime > 0) {
    apiFetch(`/api/content/${currentVideoId}/progress`, 'POST', { position: player.currentTime });
  }
  player.pause();
  player.src = '';
  document.getElementById('video-modal').classList.add('hidden');
  currentVideoId = null;
}

// ── PDF Viewer ─────────────────────────────────
async function openPdf(id) {
  const item = allContent.find(c => c.id === id);
  if (!item) return;
  currentPdfId = id;
  pdfCurrentPage = 1; pdfScale = 1.4;
  document.getElementById('pdf-modal-title').textContent = item.title;
  document.getElementById('pdf-modal-desc').textContent = item.description || '';
  document.getElementById('pdf-canvas-container').innerHTML = '';
  document.getElementById('pdf-loading').classList.remove('hidden');
  document.getElementById('pdf-modal').classList.remove('hidden');

  const token = localStorage.getItem('vs_token');
  try {
    pdfDoc = await pdfjsLib.getDocument({
      url: `/api/content/${id}/stream?token=${token}`,
      withCredentials: false
    }).promise;
    pdfTotalPages = pdfDoc.numPages;
    document.getElementById('pdf-loading').classList.add('hidden');

    // restore progress
    try {
      const res = await apiFetch(`/api/content/${id}/progress`);
      if (res.ok) { const { position } = await res.json(); if (position > 0) pdfCurrentPage = Math.min(position, pdfTotalPages); }
    } catch {}

    await renderAllPdfPages();
    updatePdfInfo();
  } catch (err) {
    document.getElementById('pdf-loading').innerHTML = `<p style="color:var(--danger)">Failed to load PDF: ${err.message}</p>`;
  }
}

async function renderAllPdfPages() {
  const container = document.getElementById('pdf-canvas-container');
  container.innerHTML = '';
  for (let p = 1; p <= pdfTotalPages; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: pdfScale });
    const canvas = document.createElement('canvas');
    canvas.id = `pdf-page-${p}`;
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    container.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;
  }
  updatePdfInfo();
}

async function renderPdfPage(pageNum) {
  if (!pdfDoc) return;
  const page = await pdfDoc.getPage(pageNum);
  const viewport = page.getViewport({ scale: pdfScale });
  const canvas = document.getElementById(`pdf-page-${pageNum}`);
  if (!canvas) return;
  canvas.width = viewport.width; canvas.height = viewport.height;
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
}

function pdfPrevPage() {
  if (pdfCurrentPage > 1) {
    pdfCurrentPage--;
    const el = document.getElementById(`pdf-page-${pdfCurrentPage}`);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
    updatePdfInfo();
    apiFetch(`/api/content/${currentPdfId}/progress`, 'POST', { position: pdfCurrentPage });
  }
}

function pdfNextPage() {
  if (pdfCurrentPage < pdfTotalPages) {
    pdfCurrentPage++;
    const el = document.getElementById(`pdf-page-${pdfCurrentPage}`);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
    updatePdfInfo();
    apiFetch(`/api/content/${currentPdfId}/progress`, 'POST', { position: pdfCurrentPage });
  }
}

async function pdfZoomIn() {
  pdfScale = Math.min(pdfScale + 0.25, 4);
  document.getElementById('pdf-canvas-container').innerHTML = '<div class="pdf-loading" style="position:relative;height:120px"><div class="spinner"></div></div>';
  await renderAllPdfPages();
}
async function pdfZoomOut() {
  pdfScale = Math.max(pdfScale - 0.25, 0.5);
  document.getElementById('pdf-canvas-container').innerHTML = '<div class="pdf-loading" style="position:relative;height:120px"><div class="spinner"></div></div>';
  await renderAllPdfPages();
}

function updatePdfInfo() {
  document.getElementById('pdf-page-info').textContent = `${pdfCurrentPage} / ${pdfTotalPages}`;
  document.getElementById('pdf-zoom-info').textContent = `${Math.round(pdfScale * 100)}%`;
}

// Track visible page in PDF viewer
document.addEventListener('DOMContentLoaded', () => {
  const wrap = document.getElementById('pdf-viewer-wrap') || document.querySelector('.pdf-viewer-wrap');
});

function closePdfModal() {
  if (currentPdfId && pdfCurrentPage > 0) {
    apiFetch(`/api/content/${currentPdfId}/progress`, 'POST', { position: pdfCurrentPage });
  }
  document.getElementById('pdf-modal').classList.add('hidden');
  pdfDoc = null; currentPdfId = null;
}

// ── Unlock Code ────────────────────────────────
function formatCodeInput(input) {
  let v = input.value.replace(/[^A-Z0-9a-z]/gi, '').toUpperCase().slice(0, 12);
  let out = '';
  for (let i = 0; i < v.length; i++) {
    if (i === 4 || i === 8) out += '-';
    out += v[i];
  }
  input.value = out;
}

async function redeemCode() {
  const code = document.getElementById('unlock-code-input').value.trim();
  const resultEl = document.getElementById('unlock-result');
  if (!code) { showResult(resultEl, 'error', 'Please enter a code.'); return; }
  if (code.length < 14) { showResult(resultEl, 'error', 'Code must be in format XXXX-XXXX-XXXX.'); return; }

  try {
    const res = await apiFetch('/api/codes/redeem', 'POST', { code });
    const data = await res.json();
    if (!res.ok) { showResult(resultEl, 'error', data.error || 'Redemption failed.'); return; }
    showResult(resultEl, 'success', `🎉 ${data.message}`);
    document.getElementById('unlock-code-input').value = '';
    await loadContent();
    renderUnlockedList();
    toast('Content unlocked successfully!', 'success');
  } catch { showResult(resultEl, 'error', 'Network error. Please try again.'); }
}

function showResult(el, type, msg) {
  el.className = `unlock-result ${type}`;
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 6000);
}

function renderUnlockedList() {
  const container = document.getElementById('user-unlocked-list');
  const unlocked = allContent.filter(c => c.unlocked);
  if (!unlocked.length) {
    container.innerHTML = '<p class="empty-hint">No content unlocked yet.</p>';
    return;
  }
  container.innerHTML = unlocked.map(item => {
    const isVideo = item.type === 'video';
    const iconSvg = isVideo
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;
    return `<div class="mini-content-item" onclick="${isVideo ? `openVideo('${item.id}')` : `openPdf('${item.id}')`}">
      <div class="mini-item-icon">${iconSvg}</div>
      <div>
        <div class="mini-item-title">${escHtml(item.title)}</div>
        <div class="mini-item-type">${item.type.toUpperCase()}</div>
      </div>
    </div>`;
  }).join('');
}

// ── Upload ─────────────────────────────────────
function handleDragOver(e) { e.preventDefault(); document.getElementById('drop-zone').classList.add('drag-over'); }
function handleDragLeave(e) { document.getElementById('drop-zone').classList.remove('drag-over'); }
function handleDrop(e) {
  e.preventDefault();
  document.getElementById('drop-zone').classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file) setSelectedFile(file);
}
function handleFileSelect(e) { if (e.target.files[0]) setSelectedFile(e.target.files[0]); }

function setSelectedFile(file) {
  selectedFile = file;
  const selEl = document.getElementById('file-selected');
  const nameEl = document.getElementById('file-selected-name');
  selEl.classList.remove('hidden');
  document.querySelector('.drop-zone-inner').classList.add('hidden');
  nameEl.textContent = `${file.name} (${formatBytes(file.size)})`;
  if (!document.getElementById('upload-title').value) {
    document.getElementById('upload-title').value = file.name.replace(/\.[^.]+$/, '');
  }
}

async function uploadContent() {
  const errEl = document.getElementById('upload-error');
  const succEl = document.getElementById('upload-success');
  errEl.classList.add('hidden'); succEl.classList.add('hidden');

  if (!selectedFile) { errEl.textContent = 'Please select a file.'; errEl.classList.remove('hidden'); return; }
  const title = document.getElementById('upload-title').value.trim();
  if (!title) { errEl.textContent = 'Please enter a title.'; errEl.classList.remove('hidden'); return; }

  const formData = new FormData();
  formData.append('file', selectedFile);
  formData.append('title', title);
  formData.append('description', document.getElementById('upload-description').value);

  const token = localStorage.getItem('vs_token');
  const btn = document.getElementById('upload-btn');
  const progWrap = document.getElementById('upload-progress-wrap');
  const progFill = document.getElementById('upload-progress-fill');
  const progText = document.getElementById('upload-progress-text');

  btn.disabled = true; btn.textContent = 'Uploading…';
  progWrap.classList.remove('hidden');

  const xhr = new XMLHttpRequest();
  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) {
      const pct = Math.round((e.loaded / e.total) * 100);
      progFill.style.width = pct + '%';
      progText.textContent = pct + '%';
    }
  };
  xhr.onload = async () => {
    btn.disabled = false; btn.textContent = 'Upload Content';
    progWrap.classList.add('hidden');
    if (xhr.status === 200) {
      const data = JSON.parse(xhr.responseText);
      succEl.textContent = `✓ "${data.content.title}" uploaded successfully!`;
      succEl.classList.remove('hidden');
      selectedFile = null;
      document.getElementById('file-selected').classList.add('hidden');
      document.querySelector('.drop-zone-inner').classList.remove('hidden');
      document.getElementById('upload-title').value = '';
      document.getElementById('upload-description').value = '';
      document.getElementById('file-input').value = '';
      progFill.style.width = '0%';
      await loadContent();
      toast('Upload complete!', 'success');
    } else {
      const data = JSON.parse(xhr.responseText);
      errEl.textContent = data.error || 'Upload failed.';
      errEl.classList.remove('hidden');
    }
  };
  xhr.onerror = () => {
    btn.disabled = false; btn.textContent = 'Upload Content';
    progWrap.classList.add('hidden');
    errEl.textContent = 'Network error during upload.'; errEl.classList.remove('hidden');
  };
  xhr.open('POST', '/api/content/upload');
  xhr.setRequestHeader('Authorization', `Bearer ${token}`);
  xhr.send(formData);
}

function renderAdminContentList() {
  const el = document.getElementById('admin-content-list');
  if (!el) return;
  if (!allContent.length) { el.innerHTML = '<p class="empty-hint" style="text-align:center;padding:16px">No content uploaded yet.</p>'; return; }
  el.innerHTML = allContent.map(item => `
    <div class="admin-content-item">
      <span class="admin-item-type-badge ${item.type === 'video' ? 'type-video' : 'type-pdf'}">${item.type}</span>
      <div class="admin-item-info">
        <div class="admin-item-title">${escHtml(item.title)}</div>
        <div class="admin-item-meta">${formatBytes(item.size)} · ${formatDate(item.createdAt)}</div>
      </div>
      <button class="btn-danger" onclick="deleteContent('${item.id}', '${escHtml(item.title)}')">Delete</button>
    </div>
  `).join('');
}

async function deleteContent(id, title) {
  if (!confirm(`Delete "${title}"? This will also remove all associated codes and access.`)) return;
  const res = await apiFetch(`/api/content/${id}`, 'DELETE');
  if (res.ok) {
    toast(`"${title}" deleted.`, 'info');
    await loadContent();
  } else {
    const d = await res.json();
    toast(d.error || 'Delete failed', 'error');
  }
}

// ── Codes ──────────────────────────────────────
async function loadCodesContentSelect() {
  const sel = document.getElementById('code-content-select');
  if (!sel) return;
  if (!allContent.length) await loadContent();
  sel.innerHTML = '<option value="">— Choose a video or PDF —</option>' +
    allContent.map(c => `<option value="${c.id}">[${c.type.toUpperCase()}] ${escHtml(c.title)}</option>`).join('');
}

async function loadCodesAll() {
  const res = await apiFetch('/api/codes');
  if (!res.ok) return;
  allCodes = await res.json();
  renderCodesList();
}

function renderCodesList() {
  const container = document.getElementById('codes-list');
  if (!container) return;
  const statusFilter = document.getElementById('codes-filter-status')?.value || 'all';
  const typeFilter   = document.getElementById('codes-filter-type')?.value || 'all';

  const now = new Date();
  let filtered = allCodes.filter(c => {
    const status = c.usedBy ? 'used' : (c.expiresAt && new Date(c.expiresAt) < now ? 'expired' : 'unused');
    if (statusFilter !== 'all' && status !== statusFilter) return false;
    if (typeFilter !== 'all' && c.contentType !== typeFilter) return false;
    return true;
  });

  if (!filtered.length) {
    container.innerHTML = '<p class="empty-hint" style="padding:24px;text-align:center">No codes found.</p>';
    return;
  }

  container.innerHTML = `<table class="codes-table">
    <thead><tr>
      <th>Code</th><th>Content</th><th>Status</th><th>Used By</th><th>Expires</th><th>Note</th><th></th>
    </tr></thead>
    <tbody>${filtered.map(c => {
      const status = c.usedBy ? 'used' : (c.expiresAt && new Date(c.expiresAt) < now ? 'expired' : 'unused');
      const statusLabel = status === 'used' ? 'Used' : status === 'expired' ? 'Expired' : 'Active';
      return `<tr>
        <td><span class="code-text">${c.code}</span></td>
        <td style="max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(c.contentTitle)}<br><small style="color:var(--text-3)">${c.contentType}</small></td>
        <td><span class="status-badge status-${status}">${statusLabel}</span></td>
        <td style="font-size:0.82rem;color:var(--text-2)">${c.usedByName ? `${escHtml(c.usedByName)}<br><span style="color:var(--text-3)">${c.usedByEmail}</span>` : '—'}</td>
        <td style="font-size:0.8rem;color:var(--text-3);font-family:var(--font-mono)">${c.expiresAt ? formatDate(c.expiresAt) : '∞'}</td>
        <td style="font-size:0.8rem;color:var(--text-3)">${escHtml(c.note || '')}</td>
        <td><button class="btn-danger" onclick="revokeCode('${c.id}')">Revoke</button></td>
      </tr>`;
    }).join('')}</tbody>
  </table>`;
}

async function generateCodes() {
  const contentId = document.getElementById('code-content-select').value;
  const count     = document.getElementById('code-count').value;
  const expires   = document.getElementById('code-expires').value;
  const note      = document.getElementById('code-note').value;
  const errEl     = document.getElementById('code-gen-error');
  errEl.classList.add('hidden');

  if (!contentId) { errEl.textContent = 'Please select content.'; errEl.classList.remove('hidden'); return; }

  const res = await apiFetch('/api/codes/generate', 'POST', {
    contentId, count: parseInt(count)||1,
    expiresInDays: expires ? parseInt(expires) : null, note
  });
  const data = await res.json();
  if (!res.ok) { errEl.textContent = data.error || 'Failed to generate codes'; errEl.classList.remove('hidden'); return; }

  const resultEl = document.getElementById('generated-codes-result');
  const titleEl  = document.getElementById('generated-codes-title');
  const listEl   = document.getElementById('generated-codes-list');
  titleEl.textContent = `${data.codes.length} code${data.codes.length !== 1 ? 's' : ''} generated`;
  listEl.innerHTML = data.codes.map(c => `
    <div class="code-chip">
      <span class="code-chip-text">${c.code}</span>
      <button class="code-chip-copy" onclick="copyCode('${c.code}', this)" title="Copy">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
      </button>
    </div>`).join('');
  resultEl.classList.remove('hidden');

  document.getElementById('code-note').value = '';
  await loadCodesAll();
  toast(`${data.codes.length} code(s) generated!`, 'success');
}

async function revokeCode(id) {
  if (!confirm('Revoke this code? Users who already redeemed it will lose access too.')) return;
  const res = await apiFetch(`/api/codes/${id}`, 'DELETE');
  if (res.ok) { toast('Code revoked.', 'info'); await loadCodesAll(); }
  else { const d = await res.json(); toast(d.error || 'Failed', 'error'); }
}

function copyCode(code, btn) {
  navigator.clipboard.writeText(code).then(() => {
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`;
    setTimeout(() => { btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`; }, 1500);
  });
}

function copyAllCodes() {
  const codes = Array.from(document.querySelectorAll('.code-chip-text')).map(el => el.textContent).join('\n');
  navigator.clipboard.writeText(codes).then(() => toast('All codes copied!', 'success'));
}

// ── Analytics ──────────────────────────────────
async function loadAnalytics() {
  const el = document.getElementById('analytics-content');
  el.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading...</p></div>';
  const res = await apiFetch('/api/admin/analytics');
  if (!res.ok) { el.innerHTML = '<p style="color:var(--danger);padding:24px">Failed to load analytics.</p>'; return; }
  const d = await res.json();

  el.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card accent">
        <div class="stat-label">Total Content</div>
        <div class="stat-value">${d.totalContent}</div>
        <div class="stat-sub">${d.totalVideos} videos · ${d.totalPdfs} PDFs</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total Users</div>
        <div class="stat-value">${d.totalUsers}</div>
        <div class="stat-sub">+${d.recentUsers} last 30 days</div>
      </div>
      <div class="stat-card success">
        <div class="stat-label">Codes Used</div>
        <div class="stat-value">${d.usedCodes}</div>
        <div class="stat-sub">of ${d.totalCodes} total</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total Unlocks</div>
        <div class="stat-value">${d.totalAccess}</div>
        <div class="stat-sub">${d.recentCodes} last 30 days</div>
      </div>
    </div>

    <div class="analytics-row">
      <div class="analytics-card">
        <h3>Code Redemption Rate</h3>
        <div class="stat-value" style="font-size:2.5rem">${d.codeRedemptionRate}%</div>
        <div class="rate-bar"><div class="rate-fill" style="width:${d.codeRedemptionRate}%"></div></div>
        <div style="font-size:0.82rem;color:var(--text-3)">${d.usedCodes} of ${d.totalCodes} codes redeemed</div>
      </div>
      <div class="analytics-card">
        <h3>Most Unlocked Content</h3>
        ${d.topContent.length
          ? d.topContent.map((c, i) => `
            <div class="top-content-item">
              <div class="top-content-rank">${i+1}</div>
              <div class="top-content-title">${escHtml(c.title)}</div>
              <div class="top-content-count">${c.count} unlock${c.count !== 1 ? 's' : ''}</div>
            </div>`).join('')
          : '<p class="empty-hint">No data yet.</p>'
        }
      </div>
    </div>`;
}

// ── Users ──────────────────────────────────────
async function loadUsers() {
  const el = document.getElementById('users-content');
  el.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading users...</p></div>';
  const res = await apiFetch('/api/admin/users');
  if (!res.ok) return;
  const users = await res.json();

  el.innerHTML = `<div class="table-wrap">
    <table class="users-table">
      <thead><tr>
        <th>Name</th><th>Email</th><th>Role</th><th>Unlocked Items</th><th>Joined</th><th>Actions</th>
      </tr></thead>
      <tbody>${users.map(u => `
        <tr>
          <td><strong>${escHtml(u.name)}</strong></td>
          <td style="color:var(--text-2)">${escHtml(u.email)}</td>
          <td><span class="role-badge ${u.role === 'admin' ? 'role-admin' : 'role-user'}">${u.role}</span></td>
          <td style="font-family:var(--font-mono)">${u.accessCount}</td>
          <td style="font-size:0.82rem;color:var(--text-3)">${formatDate(u.createdAt)}</td>
          <td style="display:flex;gap:6px">
            ${u.role !== 'admin' ? `<button class="btn-secondary small" onclick="promoteUser('${u.id}','${escHtml(u.name)}')">Make Admin</button>` : ''}
            ${u.id !== currentUser.id ? `<button class="btn-danger" onclick="deleteUser('${u.id}','${escHtml(u.name)}')">Delete</button>` : ''}
          </td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

async function deleteUser(id, name) {
  if (!confirm(`Delete user "${name}"? This will also remove their access.`)) return;
  const res = await apiFetch(`/api/admin/users/${id}`, 'DELETE');
  if (res.ok) { toast(`User "${name}" deleted.`, 'info'); loadUsers(); }
  else { const d = await res.json(); toast(d.error || 'Failed', 'error'); }
}

async function promoteUser(id, name) {
  if (!confirm(`Promote "${name}" to admin?`)) return;
  const res = await apiFetch(`/api/admin/users/${id}/promote`, 'POST');
  if (res.ok) { toast(`"${name}" is now an admin.`, 'success'); loadUsers(); }
  else { const d = await res.json(); toast(d.error || 'Failed', 'error'); }
}

// ── Toast ──────────────────────────────────────
function toast(msg, type = 'info') {
  const icons = {
    success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`,
    error:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
    info:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="8"/></svg>`
  };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${icons[type]}<span class="toast-msg">${escHtml(msg)}</span>
    <button class="toast-close" onclick="this.parentElement.remove()">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>`;
  document.getElementById('toast-container').appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// ── Utils ──────────────────────────────────────
function formatBytes(b) {
  if (!b) return '0 B';
  const k = 1024, sizes = ['B','KB','MB','GB'];
  const i = Math.floor(Math.log(b) / Math.log(k));
  return parseFloat((b / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function escHtml(str) {
  return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Close modals on Escape
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeVideoModal();
    closePdfModal();
    if (document.getElementById('sidebar').classList.contains('open'))
      document.getElementById('sidebar').classList.remove('open');
  }
});

// Scroll spy for PDF viewer — update current page indicator as user scrolls
document.addEventListener('DOMContentLoaded', () => {
  const pdfWrap = document.querySelector('.pdf-viewer-wrap');
  if (pdfWrap) {
    pdfWrap.addEventListener('scroll', () => {
      if (!pdfDoc) return;
      const container = document.getElementById('pdf-canvas-container');
      if (!container) return;
      const pages = container.querySelectorAll('canvas');
      let visible = 1;
      pages.forEach((canvas, i) => {
        const rect = canvas.getBoundingClientRect();
        const wrapRect = pdfWrap.getBoundingClientRect();
        if (rect.top < wrapRect.bottom && rect.bottom > wrapRect.top) {
          visible = i + 1;
        }
      });
      if (visible !== pdfCurrentPage) {
        pdfCurrentPage = visible;
        updatePdfInfo();
      }
    }, { passive: true });
  }
});
