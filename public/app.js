const PRESETS = [
  'narrator_deadpan',
  'squeaky_kid',
  'booming_chad',
  'unhinged_scream',
  'creepy_whisper',
  'slowed_punchline',
  'phone_radio',
];

let state = {
  storageMode: 'local',
  humors: [],
  humorRequests: [],
  queue: [],
  approved: [],
  approvedPinoy: [],
  declined: [],
};
let activeTab = 'queue';
let langMode = localStorage.getItem('memehunter_lang_mode') === 'ph' ? 'ph' : 'en';

let syncChain = Promise.resolve();
let pendingSyncCount = 0;

function parseTimeSec(val) {
  const s = String(val ?? '').trim();
  if (!s) return 0;
  if (s.includes(':')) {
    const parts = s.split(':').map(Number);
    if (parts.some(Number.isNaN)) return 0;
    if (parts.length === 2) return Math.max(0, parts[0] * 60 + parts[1]);
    if (parts.length === 3) return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  const n = Number(s);
  return Number.isNaN(n) ? 0 : Math.max(0, n);
}

function formatTimeSec(sec) {
  const n = Math.max(0, Math.round(Number(sec || 0)));
  if (n < 60) return String(n);
  const m = Math.floor(n / 60);
  const rem = String(n % 60).padStart(2, '0');
  return `${m}:${rem}`;
}

function updateSyncBadge() {
  const badge = document.getElementById('storageBadge');
  if (pendingSyncCount > 0) {
    badge.textContent = `Syncing (${pendingSyncCount})...`;
    badge.className = 'badge syncing';
  } else if (state.storageMode === 'github') {
    badge.textContent = 'Synced: GitHub Repo';
    badge.className = 'badge ok';
  } else if (state.storageMode === 'local') {
    badge.textContent = 'Local Repo Mode';
    badge.className = 'badge ok';
  } else {
    badge.textContent = 'Cloud Read-Only';
    badge.className = 'badge warn';
  }
}

function enqueueSync(fn, onErrorMsg) {
  pendingSyncCount++;
  updateSyncBadge();
  syncChain = syncChain
    .then(() => fn())
    .catch((err) => showToast(`${onErrorMsg || 'Sync failed'}: ${err.message}`))
    .finally(() => {
      pendingSyncCount = Math.max(0, pendingSyncCount - 1);
      updateSyncBadge();
    });
}

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function showToast(msg) {
  const wrap = document.getElementById('toastContainer');
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  wrap.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

function setStatus(msg) {
  document.getElementById('statusBar').textContent = msg;
}

function modeHumors() {
  return (state.humors || []).filter((h) => (h.langMode || 'en') === langMode);
}
function modeQueue() {
  return (state.queue || []).filter((q) => (q.langMode || 'en') === langMode);
}
function modeApproved() {
  return langMode === 'ph' ? state.approvedPinoy || [] : state.approved || [];
}
function modeDeclined() {
  return (state.declined || []).filter((d) => (d.langMode || 'en') === langMode);
}
function modeRequests() {
  return (state.humorRequests || []).filter((r) => (r.langMode || 'en') === langMode);
}

function selectedPlatforms() {
  return [...document.querySelectorAll('#platformChips input:checked')]
    .filter((i) => !i.closest('.chip')?.classList.contains('hidden'))
    .map((i) => i.value);
}

function updateTabCounts() {
  const isPh = langMode === 'ph';
  document.getElementById('tabQueue').textContent = `Review Queue (${modeQueue().length})`;
  document.getElementById('tabApproved').textContent = `${isPh ? 'Approved Pinoy Vids' : 'Approved Pack'} (${modeApproved().length})`;
  document.getElementById('tabDeclined').textContent = `Declined (${modeDeclined().length})`;
}

function populatePasteStudioSelects() {
  const isPh = langMode === 'ph';
  const humors = modeHumors();
  document.getElementById('pasteArchetypeSelect').innerHTML = humors
    .map((h) => `<option value="${esc(h.id)}">${esc(h.name)}</option>`)
    .join('');

  const styles = isPh
    ? ['video_clip', 'pinoy_fast_cut', 'pinoy_subtitled_clip', 'pinoy_reaction_duet']
    : ['crop_reveal', 'comment_chain', 'text_reveal', 'cursed_cutaway', 'video_clip'];
  document.getElementById('pasteRevealSelect').innerHTML = styles
    .map((s) => `<option value="${esc(s)}">${esc(s)}</option>`)
    .join('');

  document.getElementById('pasteCutawayWrap').classList.toggle('hidden', isPh);
}

function applyModeChrome() {
  const isPh = langMode === 'ph';
  document.body.classList.toggle('ph-mode', isPh);
  document.getElementById('modeEnBtn').classList.toggle('active', !isPh);
  document.getElementById('modePhBtn').classList.toggle('active', isPh);

  const bannerTitle = document.getElementById('modeBannerTitle');
  const bannerSub = document.getElementById('modeBannerSub');
  const mediaSel = document.getElementById('mediaModeSelect');
  const phLangSel = document.getElementById('phLangSelect');
  const queryIn = document.getElementById('queryInput');
  const huntLabel = document.getElementById('huntBtnLabel');

  if (isPh) {
    bannerTitle.textContent = '🇵🇭 Pinoy Raw Vid Mode — Tagalog & Bisaya Encounters (Zero Podcasts, Zero EN)';
    bannerSub.textContent = 'Raw street/kanto clips only across TikTok, Facebook, YouTube & Classics · Saves to data/approved-pinoy.json';
    mediaSel.value = 'videos_only';
    mediaSel.disabled = true;
    phLangSel.classList.remove('hidden');
    queryIn.placeholder = "Search Tagalog/Bisaya raw vids (e.g. 'jeepney', 'bisaya binuang', 'kanto laughtrip')...";
    huntLabel.textContent = 'Hunt Pinoy Vids';
  } else {
    bannerTitle.textContent = '🇺🇸 Caldruki EN Mode — Zero-Politics Memes & Cuts';
    bannerSub.textContent = 'Non-political Images + Video fallback across Reddit, Facebook, TikTok, X & Classics · Saves to data/approved-memes.json';
    mediaSel.disabled = false;
    if (mediaSel.value === 'videos_only') mediaSel.value = 'images_then_video';
    phLangSel.classList.add('hidden');
    queryIn.placeholder = "Search EN memes (zero politics — e.g. 'parking ticket', '2014 vine', 'cursed dog')...";
    huntLabel.textContent = 'Hunt Memes';
  }

  const redditChip = document.querySelector('#platformChips [data-p="reddit"]');
  const xChip = document.querySelector('#platformChips [data-p="x"]');
  const videoChip = document.querySelector('#platformChips [data-p="video"] input');
  if (isPh) {
    redditChip?.classList.add('hidden');
    xChip?.classList.add('hidden');
    if (videoChip) {
      videoChip.checked = true;
      videoChip.closest('.chip')?.classList.add('active');
    }
  } else {
    redditChip?.classList.remove('hidden');
    xChip?.classList.remove('hidden');
  }

  const humorSel = document.getElementById('humorSelect');
  const list = modeHumors();
  const prevVal = humorSel.value;
  humorSel.innerHTML =
    `<option value="">All ${isPh ? 'Pinoy/Bisaya' : 'EN'} Humors / Free Query</option>` +
    list.map((h) => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join('');
  if (list.some((h) => h.id === prevVal)) humorSel.value = prevVal;

  populatePasteStudioSelects();
  updateTabCounts();
}

function buildSpliceRowHtml(sp = { start: 0, end: 12, note: '' }) {
  return `
    <div class="splice-row">
      <input type="text" class="sp-start splice-time" value="${esc(formatTimeSec(sp.start))}" placeholder="0:00" title="Start (e.g. 1:25 or 85)" />
      <span style="text-align:center;color:var(--muted)">→</span>
      <input type="text" class="sp-end splice-time" value="${esc(formatTimeSec(sp.end))}" placeholder="0:12" title="End (e.g. 1:40 or 100)" />
      <input type="text" class="sp-note" value="${esc(sp.note || '')}" placeholder="Splice label/note (e.g. funny dog chase)..." />
      <button type="button" class="btn btn-sm sp-play" title="Jump preview to this splice">▶</button>
      <button type="button" class="btn btn-sm sp-del" title="Remove splice">×</button>
    </div>`;
}

function buildLineRowHtml(ln = { preset: 'narrator_deadpan', text: '' }) {
  return `
    <div class="line-row">
      <select class="ln-preset">
        ${PRESETS.map((p) => `<option value="${p}" ${ln.preset === p ? 'selected' : ''}>${p}</option>`).join('')}
      </select>
      <input class="ln-text" value="${esc(ln.text)}" placeholder="Spoken line or caption..." />
      <button type="button" class="btn btn-sm ln-del">×</button>
    </div>`;
}

function initPasteStudioRows() {
  document.getElementById('pasteSplicesList').innerHTML = buildSpliceRowHtml({ start: 0, end: 15, note: '' });
  document.getElementById('pasteLinesList').innerHTML = buildLineRowHtml({ preset: 'narrator_deadpan', text: '' });
}
initPasteStudioRows();

document.getElementById('toggleLinkStudioBtn').addEventListener('click', () => {
  const body = document.getElementById('linkStudioBody');
  const open = body.classList.toggle('hidden');
  document.getElementById('toggleLinkStudioBtn').textContent = open ? 'Expand Studio ▾' : 'Collapse Studio ▴';
});

function renderPlayerHtml(meta, mediaUrl, title = '') {
  if (meta.mediaType === 'image') {
    return `<img src="${esc(mediaUrl)}" alt="${esc(title)}" />`;
  }
  if (meta.videoProvider === 'youtube' && meta.youtubeId) {
    return `<iframe src="https://www.youtube.com/embed/${esc(meta.youtubeId)}?start=0" allowfullscreen loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'tiktok' && meta.tiktokId) {
    return `<iframe src="https://www.tiktok.com/embed/v2/${esc(meta.tiktokId)}" allowfullscreen loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'dailymotion' && meta.dailymotionId) {
    return `<iframe src="https://www.dailymotion.com/embed/video/${esc(meta.dailymotionId)}?start=0" allowfullscreen loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'direct_mp4') {
    return `<video controls preload="metadata" src="${esc(mediaUrl)}"></video>`;
  }
  return `
    <div class="ext-thumb-card">
      ${meta.thumbUrl ? `<img src="${esc(meta.thumbUrl)}" alt="${esc(title)}" />` : ''}
      <div class="ext-thumb-overlay">
        <span class="pill p-${esc(meta.platform)}">${esc(meta.subsource || meta.platform)}</span>
        <a class="btn btn-primary btn-sm" href="${esc(mediaUrl)}" target="_blank">Open Link ↗</a>
      </div>
    </div>`;
}

async function inspectPastedUrl() {
  const url = document.getElementById('pasteUrlInput').value.trim();
  if (!url || !/^https?:\/\//i.test(url)) return showToast('Enter a valid http(s) URL');

  document.getElementById('linkStudioBody').classList.remove('hidden');
  document.getElementById('toggleLinkStudioBtn').textContent = 'Collapse Studio ▴';

  const btn = document.getElementById('pasteInspectBtn');
  btn.disabled = true;
  try {
    const res = await fetch('/api/add-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'inspect', url }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not inspect URL');
    document.getElementById('pastePreviewBox').innerHTML = renderPlayerHtml(data.meta, url, data.detectedTitle);
    const titleEl = document.getElementById('pasteTitleInput');
    if (!titleEl.value.trim() && data.detectedTitle) titleEl.value = data.detectedTitle;
    showToast('Loaded preview ✓');
  } catch (err) {
    showToast(`Preview error: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

document.getElementById('pasteInspectBtn').addEventListener('click', inspectPastedUrl);
document.getElementById('pasteUrlInput').addEventListener('paste', () => setTimeout(inspectPastedUrl, 80));

document.getElementById('pasteAddSpliceBtn').addEventListener('click', () => {
  const list = document.getElementById('pasteSplicesList');
  const lastEnd = list.querySelector('.splice-row:last-child .sp-end')?.value || '0';
  const startSec = parseTimeSec(lastEnd);
  list.insertAdjacentHTML('beforeend', buildSpliceRowHtml({ start: startSec, end: startSec + 12, note: '' }));
});

document.getElementById('pasteAddLineBtn').addEventListener('click', () => {
  document.getElementById('pasteLinesList').insertAdjacentHTML('beforeend', buildLineRowHtml());
});

document.getElementById('linkStudioBody').addEventListener('click', (e) => {
  const spRow = e.target.closest('.splice-row');
  if (spRow) {
    if (e.target.classList.contains('sp-del')) {
      if (document.querySelectorAll('#pasteSplicesList .splice-row').length > 1) spRow.remove();
      return;
    }
    if (e.target.classList.contains('sp-play')) {
      const startSec = parseTimeSec(spRow.querySelector('.sp-start').value);
      jumpPlayerTo(document.getElementById('pastePreviewBox'), startSec);
      return;
    }
  }
  const lnRow = e.target.closest('.line-row');
  if (lnRow && e.target.classList.contains('ln-del')) {
    lnRow.remove();
  }
});

document.getElementById('pasteResetBtn').addEventListener('click', () => {
  document.getElementById('pasteUrlInput').value = '';
  document.getElementById('pasteTitleInput').value = '';
  document.getElementById('pasteCommentInput').value = '';
  document.getElementById('pastePreviewBox').innerHTML =
    '<div style="color:var(--muted);font-size:0.82rem;padding:24px;text-align:center">Paste a link and click <b>Load Preview</b> to watch &amp; splice it right here.</div>';
  initPasteStudioRows();
});

function readSplicesFrom(container) {
  return [...container.querySelectorAll('.splice-row')].map((row, idx) => {
    const start = parseTimeSec(row.querySelector('.sp-start').value);
    const rawEnd = parseTimeSec(row.querySelector('.sp-end').value);
    const end = Math.max(start + 1, rawEnd);
    return {
      id: `sp_${idx + 1}`,
      start,
      end,
      note: row.querySelector('.sp-note')?.value.trim() || '',
    };
  });
}

function readLinesFrom(container) {
  return [...container.querySelectorAll('.line-row')]
    .map((row, idx) => ({
      speaker: `speaker_${idx + 1}`,
      preset: row.querySelector('.ln-preset').value,
      text: row.querySelector('.ln-text').value.trim(),
    }))
    .filter((l) => l.text);
}

async function savePastedLink(destination) {
  const urlEl = document.getElementById('pasteUrlInput');
  const url = urlEl.value.trim();
  if (!url) return showToast('Paste a URL first!');

  const splices = readSplicesFrom(document.getElementById('pasteSplicesList'));
  const lines = readLinesFrom(document.getElementById('pasteLinesList'));
  const payload = {
    url,
    langMode,
    destination,
    title: document.getElementById('pasteTitleInput').value.trim(),
    archetype: document.getElementById('pasteArchetypeSelect').value,
    revealMode: document.getElementById('pasteRevealSelect').value,
    formatTarget: document.getElementById('pasteFormatSelect').value,
    reactionCutaway: document.getElementById('pasteCutawaySelect').value,
    userComment: document.getElementById('pasteCommentInput').value.trim(),
    splices,
    lines,
  };

  const btn = document.getElementById(
    destination === 'approved' ? 'pasteApproveBtn' : 'pasteQueueBtn'
  );
  const quickBtn = document.getElementById('pasteQuickApproveBtn');
  btn.disabled = true;
  quickBtn.disabled = true;
  try {
    const res = await fetch('/api/add-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save link');

    document.getElementById('pasteResetBtn').click();
    if (destination === 'approved') {
      if (langMode === 'ph') state.approvedPinoy = [data.item, ...(state.approvedPinoy || []).filter((x) => x.id !== data.item.id)];
      else state.approved = [data.item, ...(state.approved || []).filter((x) => x.id !== data.item.id)];
      showToast(`Saved link (${splices.length} splice${splices.length > 1 ? 's' : ''}) to Approved ✓`);
    } else {
      state.queue = [data.item, ...(state.queue || []).filter((x) => x.id !== data.item.id)];
      showToast('Added link to Review Queue ✓');
    }
    updateTabCounts();
    render();
  } catch (err) {
    showToast(`Link error: ${err.message}`);
  } finally {
    btn.disabled = false;
    quickBtn.disabled = false;
  }
}

document.getElementById('pasteApproveBtn').addEventListener('click', () => savePastedLink('approved'));
document.getElementById('pasteQuickApproveBtn').addEventListener('click', () => savePastedLink('approved'));
document.getElementById('pasteQueueBtn').addEventListener('click', () => savePastedLink('queue'));

function jumpPlayerTo(container, startSec) {
  const iframe = container.querySelector('iframe');
  const video = container.querySelector('video');
  if (iframe) {
    const base = iframe.src.split('?')[0];
    iframe.src = base.includes('tiktok.com') ? base : `${base}?start=${Math.floor(startSec)}&autoplay=1`;
  } else if (video) {
    video.currentTime = startSec;
    video.play();
  }
}

document.getElementById('modeEnBtn').addEventListener('click', () => {
  langMode = 'en';
  localStorage.setItem('memehunter_lang_mode', 'en');
  applyModeChrome();
  render();
});

document.getElementById('modePhBtn').addEventListener('click', () => {
  langMode = 'ph';
  localStorage.setItem('memehunter_lang_mode', 'ph');
  applyModeChrome();
  render();
});

document.getElementById('platformChips').addEventListener('change', (e) => {
  const label = e.target.closest('.chip');
  if (label) label.classList.toggle('active', e.target.checked);
});

async function loadState() {
  const res = await fetch('/api/state');
  state = await res.json();

  const warn = document.getElementById('cloudWarn');
  if (state.storageMode === 'readonly-cloud') {
    warn.classList.remove('hidden');
    warn.className = 'alert';
    warn.innerHTML =
      '<b>Vercel storage notice:</b> Set <code>GITHUB_TOKEN</code> in Vercel Environment Variables to persist approvals, declined items &amp; pasted links.';
  } else {
    warn.classList.add('hidden');
  }

  updateSyncBadge();
  applyModeChrome();
  render();
}

function renderCardMedia(item) {
  const playerHtml = renderPlayerHtml(item, item.mediaUrl, item.title);
  if (item.mediaType !== 'video') {
    return `<div class="media-box">${playerHtml}</div>`;
  }
  const splices =
    Array.isArray(item.splices) && item.splices.length
      ? item.splices
      : [{ id: 'sp_1', start: Number(item.clipStart || 0), end: Number(item.clipEnd || 12), note: '' }];

  return `
    <div class="media-box">
      ${playerHtml}
      <div class="card-splices-wrap">
        <div class="section-head" style="margin-bottom:5px">
          <span>✂️ Splices (${splices.length}) · <code>MM:SS</code> or sec</span>
          <button type="button" class="btn btn-sm card-add-splice">+ Add Splice</button>
        </div>
        <div class="splices-list">
          ${splices.map((sp) => buildSpliceRowHtml(sp)).join('')}
        </div>
      </div>
    </div>`;
}

function renderMemeCard(item, tabKind) {
  const isPh = langMode === 'ph';
  const humorsList = modeHumors();
  const linesHtml = (item.lines || []).map((ln) => buildLineRowHtml(ln)).join('');

  let actionButtons = '';
  if (tabKind === 'queue') {
    actionButtons = `
      <button type="button" class="btn btn-sm add-line">+ Add ${isPh ? 'Note/Line' : 'Voice Line'}</button>
      <button type="button" class="btn btn-decline do-decline">Decline ✕</button>
      <button type="button" class="btn btn-approve do-approve">Approve ${isPh ? 'Pinoy Clip' : 'for Edit'} ✓</button>`;
  } else if (tabKind === 'approved') {
    actionButtons = `
      <button type="button" class="btn btn-sm add-line">+ Add ${isPh ? 'Note/Line' : 'Voice Line'}</button>
      <button type="button" class="btn btn-approve btn-sm do-save-approved">Save Edits ✓</button>
      <button type="button" class="btn btn-decline btn-sm do-remove">Remove</button>`;
  } else {
    actionButtons = `
      <button type="button" class="btn btn-sm do-restore">Restore to Queue ↺</button>
      <button type="button" class="btn btn-approve btn-sm do-approve-declined">Approve Anyway ✓</button>
      <button type="button" class="btn btn-decline btn-sm do-delete-declined">Delete Permanently ✕</button>`;
  }

  return `
    <div class="card" data-id="${esc(item.id)}">
      ${renderCardMedia(item)}
      <div>
        <div class="meta">
          <span class="pill ${item.mediaType === 'video' ? 'video' : ''}">${esc(item.mediaType.toUpperCase())}</span>
          <span class="pill p-${esc(item.platform)}">${esc(item.platform)} · ${esc(item.subsource || '')}</span>
          ${item.addedByLink ? '<span class="pill">PASTED LINK</span>' : ''}
          ${item.era === 'classic' ? '<span class="pill">OLD / CLASSIC</span>' : ''}
          ${item.sourceUrl ? `<a href="${esc(item.sourceUrl)}" target="_blank" style="color:var(--muted);font-size:0.75rem;text-decoration:none">Open source ↗</a>` : ''}
        </div>
        <input type="text" class="title-edit f-title" value="${esc(item.title)}" />
        <div class="fields">
          <label class="field">${isPh ? 'Pinoy Humor Style' : 'Humor Archetype'}
            <select class="f-archetype">
              ${humorsList.map((h) => `<option value="${esc(h.id)}" ${item.archetype === h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}
            </select>
          </label>
          <label class="field">Edit Style
            <select class="f-reveal">
              ${
                isPh
                  ? ['video_clip', 'pinoy_fast_cut', 'pinoy_subtitled_clip', 'pinoy_reaction_duet']
                      .map((r) => `<option value="${r}" ${item.revealMode === r ? 'selected' : ''}>${r}</option>`)
                      .join('')
                  : ['crop_reveal', 'comment_chain', 'text_reveal', 'cursed_cutaway', 'video_clip']
                      .map((r) => `<option value="${r}" ${item.revealMode === r ? 'selected' : ''}>${r}</option>`)
                      .join('')
              }
            </select>
          </label>
          <label class="field">Target Format
            <select class="f-format">
              ${['both', '9:16', '16:9'].map((f) => `<option value="${f}" ${item.formatTarget === f ? 'selected' : ''}>${f}</option>`).join('')}
            </select>
          </label>
          ${
            !isPh
              ? `<label class="field">Reaction Cutaway
                  <select class="f-cutaway">
                    ${['none', 'elon_stare', 'uncanny_cat', 'stretched_mouth', 'blind_sage', 'bishop_piece'].map((c) => `<option value="${c}" ${item.reactionCutaway === c ? 'selected' : ''}>${c}</option>`).join('')}
                  </select>
                </label>`
              : ''
          }
        </div>

        <div class="comment-box">
          <label class="field">💬 Your Comment / Edit Instructions for Agent
            <textarea class="f-user-comment" placeholder="Tell me what you want on this specific clip/img (e.g. 'zoom in on his face at 0:05', 'use screaming chipmunk voice', 'add Bisaya subtitle')...">${esc(item.userComment || '')}</textarea>
          </label>
        </div>

        <div style="font-size:0.75rem;color:var(--muted);margin-bottom:5px">${
          isPh ? 'Clip Notes / Spoken Hook:' : 'TTS Script & Voice Presets:'
        }</div>
        <div class="lines">${linesHtml}</div>
        <div class="actions">${actionButtons}</div>
      </div>
    </div>`;
}

function renderHumorsTab() {
  const isPh = langMode === 'ph';
  const humors = modeHumors();
  const reqs = modeRequests();

  const humorCards = humors
    .map(
      (h) => `
      <div class="humor-card" data-humor-id="${esc(h.id)}">
        <div class="meta">
          <span class="pill">${esc(h.id)}</span>
          <span class="pill">${esc((h.platforms || []).join(', '))}</span>
        </div>
        <h3 style="margin:4px 0;font-size:0.98rem">${esc(h.name)}</h3>
        <p style="font-size:0.8rem;color:var(--muted);margin:4px 0 8px">${esc(h.description)}</p>
        <div style="font-size:0.75rem;color:var(--muted);margin-bottom:10px">Keywords: ${esc((h.keywords || []).join(', '))}</div>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn btn-primary btn-sm hunt-this-humor">Hunt This Humor</button>
          <button type="button" class="btn btn-sm delete-this-humor">Delete</button>
        </div>
      </div>`
    )
    .join('');

  const reqsHtml = reqs.length
    ? reqs
        .map(
          (r) => `
        <div class="req-item">
          <div>
            <b>${esc(r.prompt)}</b>
            <div style="font-size:0.74rem;color:var(--muted)">
              ${esc(r.createdAt)} · ID: ${esc(r.id)}
              ${r.issueUrl ? ` · <a href="${esc(r.issueUrl)}" target="_blank" style="color:var(--accent)">GitHub Issue ↗</a>` : ''}
            </div>
          </div>
          <span class="pill ${r.status === 'applied' ? '' : 'video'}">${esc(r.status)}</span>
        </div>`
        )
        .join('')
    : `<p style="font-size:0.82rem;color:var(--muted)">No ${isPh ? 'Pinoy' : 'EN'} update requests logged yet.</p>`;

  return `
    <div class="panel">
      <h2>Add ${isPh ? 'Tagalog / Bisaya Vid Humor' : 'EN Humor'} / Update Searcher (Connects to Antigravity)</h2>
      <p>${
        isPh
          ? 'Describe any raw Filipino/Bisaya street humor vibe (podcasts & US/English memes are filtered out). Creates a live video-only rule and queues an agent update.'
          : 'Describe any non-political English humor style, era, or platform. Creates a live draft rule and queues an agent update.'
      }</p>
      <textarea id="humorPromptInput" rows="3" style="margin-bottom:10px" placeholder="${
        isPh
          ? 'Example: Search Bisaya street pranks, funny karenderya moments, and raw Tagalog jeepney encounters'
          : 'Example: Search 2012-2017 Facebook comment wars where someone misses sarcasm completely'
      }"></textarea>
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between">
        <label style="font-size:0.82rem;color:var(--muted);display:flex;align-items:center;gap:6px">
          <input type="checkbox" id="applyDraftChk" checked style="width:auto" /> Create instant live draft humor profile right now
        </label>
        <button id="submitHumorReqBtn" class="btn btn-approve">Send Update to Agent &amp; Save</button>
      </div>
    </div>

    <div class="panel">
      <h2>Agent Sync Requests (${isPh ? 'Pinoy Mode' : 'EN Mode'})</h2>
      ${reqsHtml}
    </div>

    <div class="panel">
      <h2>Active ${isPh ? 'Tagalog / Bisaya Video' : 'EN'} Humor Profiles (${humors.length})</h2>
      <div class="humor-grid">${humorCards}</div>
    </div>`;
}

function render() {
  const el = document.getElementById('content');
  if (activeTab === 'humors') {
    el.innerHTML = renderHumorsTab();
    return;
  }

  const isPh = langMode === 'ph';
  const items = activeTab === 'queue' ? modeQueue() : activeTab === 'approved' ? modeApproved() : modeDeclined();

  let topBar = '';
  if (activeTab === 'approved') {
    const filename = isPh ? 'approved-pinoy.json' : 'approved-memes.json';
    topBar = `
      <div class="alert ${isPh ? 'ph-note' : 'hidden'}" style="${isPh ? '' : 'display:none'}">
        <b>Separate Pinoy Video Workflow:</b> Approved &amp; pasted Pinoy clips (including multi-splices &amp; edit comments) save directly to <code>data/approved-pinoy.json</code> for your second Antigravity conversation.
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-bottom:12px">
        <button id="downloadApprovedBtn" class="btn btn-primary btn-sm">Download ${filename}</button>
      </div>`;
  } else if (activeTab === 'queue' && items.length) {
    topBar = `
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-bottom:12px">
        <button id="clearQueueBtn" class="btn btn-sm">Clear ${isPh ? 'Pinoy' : 'EN'} Queue</button>
      </div>`;
  }

  if (!items.length) {
    const emptyMsg =
      activeTab === 'queue'
        ? `<b>${isPh ? 'Pinoy Vid' : 'EN Meme'} queue is empty.</b><br/>Click <b>${isPh ? 'Hunt Pinoy Vids' : 'Hunt Memes'}</b> or use the Paste Link Studio above.`
        : activeTab === 'approved'
        ? `No approved ${isPh ? 'Pinoy videos' : 'EN memes'} yet.`
        : `No declined ${isPh ? 'Pinoy videos' : 'EN memes'} yet. Declined items appear here so you can double-check or restore them anytime.`;
    el.innerHTML = topBar + `<div class="empty">${emptyMsg}</div>`;
    return;
  }

  el.innerHTML = topBar + items.map((it) => renderMemeCard(it, activeTab)).join('');
}

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeTab = btn.dataset.tab;
    render();
  });
});

document.getElementById('huntBtn').addEventListener('click', async () => {
  const btn = document.getElementById('huntBtn');
  btn.disabled = true;
  document.getElementById('huntBtnLabel').textContent = 'Hunting...';
  const phLang = document.getElementById('phLangSelect').value;
  setStatus(
    langMode === 'ph'
      ? `Searching raw ${phLang === 'mix' ? 'Tagalog & Bisaya' : phLang} videos (zero podcasts, zero EN)...`
      : 'Searching non-political EN memes...'
  );
  try {
    const res = await fetch('/api/hunt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: document.getElementById('queryInput').value.trim(),
        langMode,
        phLang,
        humorId: document.getElementById('humorSelect').value || null,
        era: document.getElementById('eraSelect').value,
        mediaMode: langMode === 'ph' ? 'videos_only' : document.getElementById('mediaModeSelect').value,
        platforms: selectedPlatforms(),
        limit: 16,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Hunt failed');

    if (Array.isArray(data.addedItems)) {
      const existingIds = new Set(state.queue.map((x) => x.id));
      const fresh = data.addedItems.filter((x) => !existingIds.has(x.id));
      state.queue = [...fresh, ...state.queue];
      updateTabCounts();
      render();
    }
    const summary = `Found ${data.addedCount} items (${data.imageCount} images, ${data.videoCount} videos${
      data.videoFallbackTriggered ? ' — video fallback active' : ''
    }).`;
    setStatus(summary);
    showToast(summary);
  } catch (err) {
    setStatus(`Error: ${err.message}`);
    showToast(`Hunt error: ${err.message}`);
  } finally {
    btn.disabled = false;
    document.getElementById('huntBtnLabel').textContent = langMode === 'ph' ? 'Hunt Pinoy Vids' : 'Hunt Memes';
  }
});

function collectCardEdits(card) {
  const splices = readSplicesFrom(card);
  const updates = {
    title: card.querySelector('.f-title')?.value.trim() || '',
    archetype: card.querySelector('.f-archetype').value,
    revealMode: card.querySelector('.f-reveal').value,
    formatTarget: card.querySelector('.f-format').value,
    reactionCutaway: card.querySelector('.f-cutaway')?.value || 'none',
    userComment: card.querySelector('.f-user-comment')?.value.trim() || '',
    lines: readLinesFrom(card),
  };
  if (splices.length) {
    updates.splices = splices;
    updates.clipStart = splices[0].start;
    updates.clipEnd = splices[0].end;
  }
  return updates;
}

document.getElementById('content').addEventListener('click', async (e) => {
  if (e.target.id === 'clearQueueBtn') {
    state.queue = state.queue.filter((x) => (x.langMode || 'en') !== langMode);
    updateTabCounts();
    render();
    showToast('Cleared queue.');
    enqueueSync(() =>
      fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'all', action: 'clear_queue', langMode }),
      })
    );
    return;
  }

  if (e.target.id === 'downloadApprovedBtn') {
    const filename = langMode === 'ph' ? 'approved-pinoy.json' : 'approved-memes.json';
    const blob = new Blob([JSON.stringify(modeApproved(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    return;
  }

  if (e.target.id === 'submitHumorReqBtn') {
    const prompt = document.getElementById('humorPromptInput').value.trim();
    if (!prompt) return;
    const btn = e.target;
    btn.disabled = true;
    try {
      const res = await fetch('/api/humors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request',
          langMode,
          prompt,
          applyDraft: document.getElementById('applyDraftChk').checked,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save humor request');
      showToast('Saved humor request & updated draft profile!');
      await loadState();
    } catch (err) {
      showToast(`Error: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
    return;
  }

  const humorCard = e.target.closest('.humor-card');
  if (humorCard) {
    const hId = humorCard.dataset.humorId;
    if (e.target.classList.contains('hunt-this-humor')) {
      document.getElementById('humorSelect').value = hId;
      document.getElementById('tabQueue').click();
      document.getElementById('huntBtn').click();
    } else if (e.target.classList.contains('delete-this-humor')) {
      state.humors = state.humors.filter((h) => h.id !== hId);
      applyModeChrome();
      render();
      enqueueSync(() =>
        fetch('/api/humors', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete_humor', id: hId }),
        })
      );
    }
    return;
  }

  const card = e.target.closest('.card');
  if (!card) return;
  const id = card.dataset.id;

  // Splices & script lines inside any card
  if (e.target.classList.contains('card-add-splice')) {
    const list = card.querySelector('.splices-list');
    const lastEnd = list.querySelector('.splice-row:last-child .sp-end')?.value || '0';
    const startSec = parseTimeSec(lastEnd);
    list.insertAdjacentHTML('beforeend', buildSpliceRowHtml({ start: startSec, end: startSec + 12, note: '' }));
    return;
  }
  const spRow = e.target.closest('.splice-row');
  if (spRow) {
    if (e.target.classList.contains('sp-del')) {
      if (card.querySelectorAll('.splice-row').length > 1) spRow.remove();
      return;
    }
    if (e.target.classList.contains('sp-play')) {
      const startSec = parseTimeSec(spRow.querySelector('.sp-start').value);
      jumpPlayerTo(card.querySelector('.media-box'), startSec);
      return;
    }
  }
  if (e.target.classList.contains('ln-del')) {
    e.target.closest('.line-row').remove();
    return;
  }
  if (e.target.classList.contains('add-line')) {
    card.querySelector('.lines').insertAdjacentHTML('beforeend', buildLineRowHtml());
    return;
  }

  const queueSnapshot = state.queue.find((x) => x.id === id);
  const declinedSnapshot = state.declined.find((x) => x.id === id);

  if (e.target.classList.contains('do-approve')) {
    const updates = collectCardEdits(card);
    const approvedItem = {
      ...queueSnapshot,
      ...updates,
      langMode,
      approvedAt: new Date().toISOString(),
      status: 'approved_for_edit',
    };
    state.queue = state.queue.filter((x) => x.id !== id);
    if (langMode === 'ph') state.approvedPinoy = [approvedItem, ...(state.approvedPinoy || [])];
    else state.approved = [approvedItem, ...(state.approved || [])];

    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => { card.remove(); if (!modeQueue().length) render(); }, 140);
    showToast(`Approved (${(updates.splices || []).length || 1} cut) ✓`);

    const currentMode = langMode;
    enqueueSync(async () => {
      const res = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'approve', langMode: currentMode, updates, itemSnapshot: queueSnapshot }),
      });
      if (!res.ok) throw new Error((await res.json()).error || res.status);
    }, 'Approve sync failed');
  } else if (e.target.classList.contains('do-decline')) {
    const updates = collectCardEdits(card);
    const declinedItem = { ...queueSnapshot, ...updates, langMode, declinedAt: new Date().toISOString() };
    state.queue = state.queue.filter((x) => x.id !== id);
    state.declined = [declinedItem, ...(state.declined || []).filter((x) => x.id !== id)];

    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => { card.remove(); if (!modeQueue().length) render(); }, 140);
    showToast('Moved to Declined');

    const currentMode = langMode;
    enqueueSync(async () => {
      const res = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'decline', langMode: currentMode, updates, itemSnapshot: queueSnapshot }),
      });
      if (!res.ok) throw new Error((await res.json()).error || res.status);
    }, 'Decline sync failed');
  } else if (e.target.classList.contains('do-save-approved')) {
    const updates = collectCardEdits(card);
    const list = modeApproved();
    const idx = list.findIndex((x) => x.id === id);
    if (idx >= 0) list[idx] = { ...list[idx], ...updates };
    showToast('Saved edits ✓');
    const currentMode = langMode;
    enqueueSync(async () => {
      const res = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'update_approved', langMode: currentMode, updates }),
      });
      if (!res.ok) throw new Error((await res.json()).error || res.status);
    }, 'Save failed');
  } else if (e.target.classList.contains('do-remove')) {
    if (langMode === 'ph') state.approvedPinoy = state.approvedPinoy.filter((x) => x.id !== id);
    else state.approved = state.approved.filter((x) => x.id !== id);
    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => { card.remove(); if (!modeApproved().length) render(); }, 140);
    showToast('Removed from Approved Pack.');
    const currentMode = langMode;
    enqueueSync(() =>
      fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'remove_approved', langMode: currentMode }),
      })
    );
  } else if (e.target.classList.contains('do-restore') || e.target.classList.contains('do-approve-declined')) {
    const updates = collectCardEdits(card);
    const isApprove = e.target.classList.contains('do-approve-declined');
    state.declined = state.declined.filter((x) => x.id !== id);
    const merged = { ...declinedSnapshot, ...updates, langMode };
    delete merged.declinedAt;

    if (isApprove) {
      merged.approvedAt = new Date().toISOString();
      merged.status = 'approved_for_edit';
      if (langMode === 'ph') state.approvedPinoy = [merged, ...(state.approvedPinoy || [])];
      else state.approved = [merged, ...(state.approved || [])];
      showToast('Approved from Declined ✓');
    } else {
      state.queue = [merged, ...state.queue];
      showToast('Restored to Review Queue ↺');
    }
    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => { card.remove(); if (!modeDeclined().length) render(); }, 140);

    const currentMode = langMode;
    enqueueSync(async () => {
      const res = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          action: isApprove ? 'approve_declined' : 'restore_declined',
          langMode: currentMode,
          updates,
          itemSnapshot: declinedSnapshot,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error || res.status);
    }, 'Restore failed');
  } else if (e.target.classList.contains('do-delete-declined')) {
    state.declined = state.declined.filter((x) => x.id !== id);
    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => { card.remove(); if (!modeDeclined().length) render(); }, 140);
    showToast('Deleted permanently.');
    enqueueSync(() =>
      fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'delete_declined' }),
      })
    );
  }
});

loadState();
