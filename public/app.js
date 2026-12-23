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
};
let activeTab = 'queue';
let langMode = localStorage.getItem('memehunter_lang_mode') === 'ph' ? 'ph' : 'en';

// Serial background sync queue so rapid Approve/Decline clicks happen in 0ms without GitHub 409 conflicts
let syncChain = Promise.resolve();
let pendingSyncCount = 0;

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
    .catch((err) => {
      showToast(`${onErrorMsg || 'Sync failed'}: ${err.message}`);
    })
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
    bannerTitle.textContent = '🇵🇭 Pinoy Raw Vid Mode — Tagalog & Bisaya Encounters (Zero Podcasts)';
    bannerSub.textContent = 'Raw street/kanto clips only across TikTok, Facebook, YouTube & Classics · Saves to data/approved-pinoy.json';
    mediaSel.value = 'videos_only';
    mediaSel.disabled = true;
    phLangSel.classList.remove('hidden');
    queryIn.placeholder = "Search Tagalog/Bisaya raw vids (e.g. 'jeepney', 'bisaya binuang', 'kanto caught on cam')...";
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

  updateTabCounts();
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
      '<b>Vercel storage notice:</b> Set <code>GITHUB_TOKEN</code> in Vercel Environment Variables to commit approvals &amp; pasted links.';
  } else {
    warn.classList.add('hidden');
  }

  updateSyncBadge();
  applyModeChrome();
  render();
}

function renderMediaPreview(item, isApproved) {
  if (item.mediaType === 'video') {
    const start = Number(item.clipStart || 0);
    const end = Number(item.clipEnd || 12);
    let playerHtml = '';

    if (item.videoProvider === 'youtube' && item.youtubeId) {
      playerHtml = `<iframe src="https://www.youtube.com/embed/${esc(item.youtubeId)}?start=${Math.max(0, Math.floor(start))}" allowfullscreen loading="lazy"></iframe>`;
    } else if (item.videoProvider === 'tiktok' && item.tiktokId) {
      playerHtml = `<iframe src="https://www.tiktok.com/embed/v2/${esc(item.tiktokId)}" allowfullscreen loading="lazy"></iframe>`;
    } else if (item.videoProvider === 'dailymotion' && item.dailymotionId) {
      playerHtml = `<iframe src="https://www.dailymotion.com/embed/video/${esc(item.dailymotionId)}?start=${Math.max(0, Math.floor(start))}" allowfullscreen loading="lazy"></iframe>`;
    } else if (item.videoProvider === 'direct_mp4') {
      playerHtml = `<video controls preload="metadata" src="${esc(item.mediaUrl)}"></video>`;
    } else {
      playerHtml = `
        <div class="ext-thumb-card">
          ${item.thumbUrl ? `<img src="${esc(item.thumbUrl)}" alt="${esc(item.title)}" />` : ''}
          <div class="ext-thumb-overlay">
            <span class="pill p-${esc(item.platform)}">${esc(item.subsource || item.platform)}</span>
            <a class="btn btn-primary btn-sm" href="${esc(item.sourceUrl || item.mediaUrl)}" target="_blank">Watch / Open Link ↗</a>
          </div>
        </div>`;
    }

    return `
      <div class="media-box">
        ${playerHtml}
        <div class="clip-bar">
          <div class="clip-inputs">
            <span>Cut:</span>
            <input type="number" min="0" step="1" class="f-clip-start" value="${start}" title="Start second" ${isApproved ? 'disabled' : ''} />s
            <span>→</span>
            <input type="number" min="1" step="1" class="f-clip-end" value="${end}" title="End second" ${isApproved ? 'disabled' : ''} />s
          </div>
          ${
            !isApproved
              ? `<div class="clip-presets">
                   <button type="button" class="clip-chip set-dur" data-sec="6">6s</button>
                   <button type="button" class="clip-chip set-dur" data-sec="10">10s</button>
                   <button type="button" class="clip-chip set-dur" data-sec="15">15s</button>
                   <button type="button" class="btn btn-sm preview-cut">Preview ▶</button>
                 </div>`
              : ''
          }
        </div>
      </div>`;
  }

  return `
    <div class="media-box">
      <img src="${esc(item.mediaUrl)}" alt="${esc(item.title)}" loading="lazy" onerror="this.alt='Preview blocked by remote host — click Open source'; this.style.padding='24px'" />
    </div>`;
}

function renderMemeCard(item, isApproved) {
  const isPh = langMode === 'ph';
  const humorsList = modeHumors();
  const linesHtml = (item.lines || [])
    .map(
      (ln) => `
      <div class="line-row">
        <select class="ln-preset" ${isApproved ? 'disabled' : ''}>
          ${PRESETS.map((p) => `<option value="${p}" ${ln.preset === p ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
        <input class="ln-text" value="${esc(ln.text)}" ${isApproved ? 'disabled' : ''} />
        ${!isApproved ? '<button type="button" class="btn btn-sm ln-del">×</button>' : '<span></span>'}
      </div>`
    )
    .join('');

  return `
    <div class="card" data-id="${esc(item.id)}">
      ${renderMediaPreview(item, isApproved)}
      <div>
        <div class="meta">
          <span class="pill ${item.mediaType === 'video' ? 'video' : ''}">${esc(item.mediaType.toUpperCase())}</span>
          <span class="pill p-${esc(item.platform)}">${esc(item.platform)} · ${esc(item.subsource || '')}</span>
          ${item.addedByLink ? '<span class="pill">PASTED LINK</span>' : ''}
          ${item.era === 'classic' ? '<span class="pill">OLD / CLASSIC</span>' : ''}
          ${item.sourceUrl ? `<a href="${esc(item.sourceUrl)}" target="_blank" style="color:var(--muted);font-size:0.75rem;text-decoration:none">Open source ↗</a>` : ''}
        </div>
        <h3>${esc(item.title)}</h3>
        <div class="fields">
          <label class="field">${isPh ? 'Pinoy Humor Style' : 'Humor Archetype'}
            <select class="f-archetype" ${isApproved ? 'disabled' : ''}>
              ${humorsList.map((h) => `<option value="${esc(h.id)}" ${item.archetype === h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}
            </select>
          </label>
          <label class="field">Edit Style
            <select class="f-reveal" ${isApproved ? 'disabled' : ''}>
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
            <select class="f-format" ${isApproved ? 'disabled' : ''}>
              ${['both', '9:16', '16:9'].map((f) => `<option value="${f}" ${item.formatTarget === f ? 'selected' : ''}>${f}</option>`).join('')}
            </select>
          </label>
          ${
            !isPh
              ? `<label class="field">Reaction Cutaway
                  <select class="f-cutaway" ${isApproved ? 'disabled' : ''}>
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
        <div class="actions">
          ${
            !isApproved
              ? `<button type="button" class="btn btn-sm add-line">+ Add ${isPh ? 'Note/Line' : 'Voice Line'}</button>
                 <button type="button" class="btn btn-decline do-decline">Decline ✕</button>
                 <button type="button" class="btn btn-approve do-approve">Approve ${isPh ? 'Pinoy Clip' : 'for Edit'} ✓</button>`
              : `<button type="button" class="btn btn-sm do-save-note">Save Comment ✓</button>
                 <button type="button" class="btn btn-decline do-remove">Remove from Pack</button>`
          }
        </div>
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
          ? 'Describe any raw Filipino/Bisaya street humor vibe (podcasts are already blocked). Creates a live video-only rule and queues an agent update.'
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
  const items = activeTab === 'queue' ? modeQueue() : modeApproved();

  let topBar = '';
  if (activeTab === 'approved') {
    const filename = isPh ? 'approved-pinoy.json' : 'approved-memes.json';
    topBar = `
      <div class="alert ${isPh ? 'ph-note' : 'hidden'}" style="${isPh ? '' : 'display:none'}">
        <b>Separate Pinoy Video Workflow:</b> Approved &amp; pasted Pinoy clips save directly to <code>data/approved-pinoy.json</code> for your second Antigravity conversation to download and edit separately.
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-bottom:12px">
        <button id="downloadApprovedBtn" class="btn btn-primary btn-sm">Download ${filename}</button>
      </div>`;
  } else if (items.length) {
    topBar = `
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-bottom:12px">
        <button id="clearQueueBtn" class="btn btn-sm">Clear ${isPh ? 'Pinoy' : 'EN'} Queue</button>
      </div>`;
  }

  if (!items.length) {
    el.innerHTML =
      topBar +
      `<div class="empty">${
        activeTab === 'queue'
          ? `<b>${isPh ? 'Pinoy Vid' : 'EN Meme'} queue is empty.</b><br/>Click <b>${isPh ? 'Hunt Pinoy Vids' : 'Hunt Memes'}</b> or paste any funny link above.`
          : `No approved ${isPh ? 'Pinoy videos' : 'EN memes'} yet. Review items in the Queue or paste a link above.`
      }</div>`;
    return;
  }

  el.innerHTML = topBar + items.map((it) => renderMemeCard(it, activeTab === 'approved')).join('');
}

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeTab = btn.dataset.tab;
    render();
  });
});

async function handlePasteLink(destination) {
  const urlEl = document.getElementById('pasteUrlInput');
  const url = urlEl.value.trim();
  if (!url) return showToast('Paste a URL first!');

  const start = Number(document.getElementById('pasteStartInput').value || 0);
  const endRaw = document.getElementById('pasteEndInput').value;
  const end = endRaw ? Number(endRaw) : Math.max(15, start + 15);
  const commentEl = document.getElementById('pasteCommentInput');
  const userComment = commentEl.value.trim();

  const btn = document.getElementById(destination === 'approved' ? 'pasteApproveBtn' : 'pasteQueueBtn');
  btn.disabled = true;
  try {
    const res = await fetch('/api/add-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url,
        langMode,
        destination,
        clipStart: start,
        clipEnd: end,
        userComment,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to add link');

    urlEl.value = '';
    commentEl.value = '';
    document.getElementById('pasteStartInput').value = '';
    document.getElementById('pasteEndInput').value = '';

    if (destination === 'approved') {
      if (langMode === 'ph') state.approvedPinoy = [data.item, ...(state.approvedPinoy || [])];
      else state.approved = [data.item, ...(state.approved || [])];
      showToast(`Saved link to ${langMode === 'ph' ? 'Approved Pinoy Vids' : 'Approved Pack'} ✓`);
    } else {
      state.queue = [data.item, ...(state.queue || [])];
      showToast('Added link to Review Queue ✓');
    }
    updateTabCounts();
    render();
  } catch (err) {
    showToast(`Link error: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

document.getElementById('pasteApproveBtn').addEventListener('click', () => handlePasteLink('approved'));
document.getElementById('pasteQueueBtn').addEventListener('click', () => handlePasteLink('queue'));

document.getElementById('huntBtn').addEventListener('click', async () => {
  const btn = document.getElementById('huntBtn');
  btn.disabled = true;
  document.getElementById('huntBtnLabel').textContent = 'Hunting...';
  const phLang = document.getElementById('phLangSelect').value;
  setStatus(
    langMode === 'ph'
      ? `Searching raw ${phLang === 'mix' ? 'Tagalog & Bisaya' : phLang} videos (podcasts blocked)...`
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

document.getElementById('content').addEventListener('click', async (e) => {
  if (e.target.id === 'clearQueueBtn') {
    state.queue = state.queue.filter((x) => (x.langMode || 'en') !== langMode);
    updateTabCounts();
    render();
    showToast('Cleared queue.');
    enqueueSync(
      () =>
        fetch('/api/decide', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'all', action: 'clear_queue', langMode }),
        }).then(async (r) => {
          if (!r.ok) throw new Error((await r.json()).error || r.status);
        }),
      'Clear queue failed'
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

  if (e.target.classList.contains('ln-del')) {
    e.target.closest('.line-row').remove();
    return;
  }
  if (e.target.classList.contains('add-line')) {
    const row = document.createElement('div');
    row.className = 'line-row';
    row.innerHTML = `
      <select class="ln-preset">${PRESETS.map((p) => `<option value="${p}">${p}</option>`).join('')}</select>
      <input class="ln-text" placeholder="Note or spoken line..." />
      <button type="button" class="btn btn-sm ln-del">×</button>`;
    card.querySelector('.lines').appendChild(row);
    return;
  }
  if (e.target.classList.contains('set-dur')) {
    const sec = Number(e.target.dataset.sec || 10);
    const start = Math.max(0, Number(card.querySelector('.f-clip-start')?.value || 0));
    const endEl = card.querySelector('.f-clip-end');
    if (endEl) endEl.value = start + sec;
    return;
  }
  if (e.target.classList.contains('preview-cut')) {
    const start = Math.max(0, Number(card.querySelector('.f-clip-start')?.value || 0));
    const iframe = card.querySelector('iframe');
    const video = card.querySelector('video');
    if (iframe) {
      const base = iframe.src.split('?')[0];
      iframe.src = base.includes('tiktok.com') ? base : `${base}?start=${Math.floor(start)}&autoplay=1`;
    } else if (video) {
      video.currentTime = start;
      video.play();
    }
    return;
  }

  const itemSnapshot = state.queue.find((x) => x.id === id);

  // INSTANT optimistic Approve (0ms UI response, serial GitHub sync in background)
  if (e.target.classList.contains('do-approve')) {
    const lines = [...card.querySelectorAll('.line-row')]
      .map((row, idx) => ({
        speaker: `speaker_${idx + 1}`,
        preset: row.querySelector('.ln-preset').value,
        text: row.querySelector('.ln-text').value.trim(),
      }))
      .filter((l) => l.text);

    const updates = {
      archetype: card.querySelector('.f-archetype').value,
      revealMode: card.querySelector('.f-reveal').value,
      formatTarget: card.querySelector('.f-format').value,
      reactionCutaway: card.querySelector('.f-cutaway')?.value || 'none',
      userComment: card.querySelector('.f-user-comment')?.value.trim() || '',
      lines,
    };
    const cs = card.querySelector('.f-clip-start');
    const ce = card.querySelector('.f-clip-end');
    if (cs && ce) {
      updates.clipStart = Number(cs.value || 0);
      updates.clipEnd = Number(ce.value || 12);
    }

    const approvedItem = {
      ...itemSnapshot,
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
    setTimeout(() => {
      card.remove();
      if (!modeQueue().length) render();
    }, 140);
    showToast(langMode === 'ph' ? 'Approved Pinoy clip ✓' : 'Approved meme ✓');

    const currentMode = langMode;
    enqueueSync(async () => {
      const res = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'approve', langMode: currentMode, updates, itemSnapshot }),
      });
      if (!res.ok) throw new Error((await res.json()).error || res.status);
    }, 'Approve sync failed');
  } else if (e.target.classList.contains('do-decline')) {
    state.queue = state.queue.filter((x) => x.id !== id);
    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => {
      card.remove();
      if (!modeQueue().length) render();
    }, 140);

    const currentMode = langMode;
    enqueueSync(async () => {
      const res = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'decline', langMode: currentMode, itemSnapshot }),
      });
      if (!res.ok) throw new Error((await res.json()).error || res.status);
    }, 'Decline sync failed');
  } else if (e.target.classList.contains('do-save-note')) {
    const userComment = card.querySelector('.f-user-comment')?.value.trim() || '';
    const list = modeApproved();
    const target = list.find((x) => x.id === id);
    if (target) target.userComment = userComment;
    showToast('Saved edit note ✓');
    const currentMode = langMode;
    enqueueSync(async () => {
      const res = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'update_approved', langMode: currentMode, updates: { userComment } }),
      });
      if (!res.ok) throw new Error((await res.json()).error || res.status);
    }, 'Save note failed');
  } else if (e.target.classList.contains('do-remove')) {
    if (langMode === 'ph') state.approvedPinoy = state.approvedPinoy.filter((x) => x.id !== id);
    else state.approved = state.approved.filter((x) => x.id !== id);
    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => {
      card.remove();
      if (!modeApproved().length) render();
    }, 140);
    showToast('Removed from pack.');

    const currentMode = langMode;
    enqueueSync(async () => {
      const res = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'remove_approved', langMode: currentMode }),
      });
      if (!res.ok) throw new Error((await res.json()).error || res.status);
    }, 'Remove failed');
  }
});

loadState();
