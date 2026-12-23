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
  setTimeout(() => t.remove(), 3400);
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

function applyModeChrome() {
  const isPh = langMode === 'ph';
  document.body.classList.toggle('ph-mode', isPh);
  document.getElementById('modeEnBtn').classList.toggle('active', !isPh);
  document.getElementById('modePhBtn').classList.toggle('active', isPh);

  const bannerTitle = document.getElementById('modeBannerTitle');
  const bannerSub = document.getElementById('modeBannerSub');
  const mediaSel = document.getElementById('mediaModeSelect');
  const queryIn = document.getElementById('queryInput');
  const huntLabel = document.getElementById('huntBtnLabel');

  if (isPh) {
    bannerTitle.textContent = '🇵🇭 Pinoy Vid Mode — Funny Filipino Videos Only (Separate Edit Workflow)';
    bannerSub.textContent = 'Videos-only search across YouTube, TikTok, Facebook, Dailymotion & Pinoy throwbacks · Saves to data/approved-pinoy.json';
    mediaSel.value = 'videos_only';
    mediaSel.disabled = true;
    queryIn.placeholder = "Search Pinoy humor vids (e.g. 'pinoy dogshow', 'filipino mentality core', 'comshop trashtalk')...";
    huntLabel.textContent = 'Hunt Pinoy Vids';
  } else {
    bannerTitle.textContent = '🇺🇸 Caldruki EN Mode — Screenshots & Meme Cuts';
    bannerSub.textContent = 'Images + Video fallback across Reddit, Facebook, TikTok, X & Classic Archives · Saves to data/approved-memes.json';
    mediaSel.disabled = false;
    if (mediaSel.value === 'videos_only') mediaSel.value = 'images_then_video';
    queryIn.placeholder = "Search memes or vibes (e.g. 'how fast parking ticket', '2014 vine', 'cursed dog')...";
    huntLabel.textContent = 'Hunt Memes';
  }

  // Toggle platform chips cleanly per mode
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
    `<option value="">All ${isPh ? 'Pinoy' : 'EN'} Humors / Free Query</option>` +
    list.map((h) => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join('');
  if (list.some((h) => h.id === prevVal)) humorSel.value = prevVal;

  document.getElementById('tabQueue').textContent = `Review Queue (${modeQueue().length})`;
  document.getElementById('tabApproved').textContent = `${isPh ? 'Approved Pinoy Vids' : 'Approved Pack'} (${modeApproved().length})`;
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

  const badge = document.getElementById('storageBadge');
  const warn = document.getElementById('cloudWarn');
  if (state.storageMode === 'github') {
    badge.textContent = 'Synced: GitHub Repo';
    badge.className = 'badge ok';
    warn.classList.add('hidden');
  } else if (state.storageMode === 'local') {
    badge.textContent = 'Local Repo Mode';
    badge.className = 'badge ok';
    warn.classList.add('hidden');
  } else {
    badge.textContent = 'Cloud Read-Only';
    badge.className = 'badge warn';
    warn.classList.remove('hidden');
    warn.className = 'alert';
    warn.innerHTML =
      '<b>Vercel storage notice:</b> Set <code>GITHUB_TOKEN</code> in Vercel Environment Variables to commit approvals &amp; humor updates to your repo.';
  }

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
            <a class="btn btn-primary btn-sm" href="${esc(item.sourceUrl || item.mediaUrl)}" target="_blank">Watch Clip on ${esc(item.platform)} ↗</a>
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
        <div style="font-size:0.75rem;color:var(--muted);margin-bottom:5px">${
          isPh ? 'Clip Notes / Tagalog Caption Hook:' : 'TTS Script & Voice Presets:'
        }</div>
        <div class="lines">${linesHtml}</div>
        <div class="actions">
          ${
            !isApproved
              ? `<button type="button" class="btn btn-sm add-line">+ Add ${isPh ? 'Note/Line' : 'Voice Line'}</button>
                 <button type="button" class="btn btn-decline do-decline">Decline ✕</button>
                 <button type="button" class="btn btn-approve do-approve">Approve ${isPh ? 'Pinoy Clip' : 'for Edit'} ✓</button>`
              : `<button type="button" class="btn btn-decline do-remove">Remove from Pack</button>`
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
      <h2>Add ${isPh ? 'Pinoy Video Humor' : 'EN Humor'} / Update Searcher (Connects to Antigravity)</h2>
      <p>${
        isPh
          ? 'Type any Filipino humor vibe (e.g. "2015 jeepney viral fails, Visayan comedy skits, Pinoy office dogshow"). It immediately builds a live video-only search rule and logs an update request for your Antigravity agent.'
          : 'Describe any new humor style, era, platform, or inside joke. It immediately creates a live draft search rule AND queues an update request in GitHub for Antigravity.'
      }</p>
      <textarea id="humorPromptInput" rows="3" style="margin-bottom:10px" placeholder="${
        isPh
          ? 'Example: Search funny Pinoy teacher/student TikTok clips and classic Filipino viral dubs'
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
      <h2>Active ${isPh ? 'Pinoy Video' : 'EN'} Humor Profiles (${humors.length})</h2>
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
        <b>Separate Pinoy Video Workflow:</b> Approved clips here are saved to <code>data/approved-pinoy.json</code> so your second Antigravity conversation can edit them separately with zero English meme overlap.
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
          ? `<b>${isPh ? 'Pinoy Vid' : 'EN Meme'} queue is empty.</b><br/>Pick your platforms above and click <b>${isPh ? 'Hunt Pinoy Vids' : 'Hunt Memes'}</b>.`
          : `No approved ${isPh ? 'Pinoy videos' : 'EN memes'} yet. Review items in the Queue and click <b>Approve</b>.`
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

document.getElementById('huntBtn').addEventListener('click', async () => {
  const btn = document.getElementById('huntBtn');
  btn.disabled = true;
  document.getElementById('huntBtnLabel').textContent = 'Hunting...';
  setStatus(`Searching ${langMode === 'ph' ? 'Pinoy funny videos' : 'selected platforms'}...`);
  try {
    const res = await fetch('/api/hunt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: document.getElementById('queryInput').value.trim(),
        langMode,
        humorId: document.getElementById('humorSelect').value || null,
        era: document.getElementById('eraSelect').value,
        mediaMode: langMode === 'ph' ? 'videos_only' : document.getElementById('mediaModeSelect').value,
        platforms: selectedPlatforms(),
        limit: 16,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Hunt failed');

    if (!data.persisted && Array.isArray(data.addedItems)) {
      state.queue = [...data.addedItems, ...state.queue];
      applyModeChrome();
      render();
    } else {
      await loadState();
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
    await fetch('/api/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'all', action: 'clear_queue', langMode }),
    });
    showToast('Cleared queue.');
    return loadState();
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
      await fetch('/api/humors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_humor', id: hId }),
      });
      showToast('Removed humor profile.');
      await loadState();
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
      lines,
    };
    const cs = card.querySelector('.f-clip-start');
    const ce = card.querySelector('.f-clip-end');
    if (cs && ce) {
      updates.clipStart = Number(cs.value || 0);
      updates.clipEnd = Number(ce.value || 12);
    }

    const res = await fetch('/api/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'approve', langMode, updates, itemSnapshot }),
    });
    if (!res.ok) {
      const err = await res.json();
      showToast(`Error: ${err.error}`);
      return;
    }
    showToast(langMode === 'ph' ? 'Approved Pinoy clip!' : 'Approved meme for edit!');
    await loadState();
  } else if (e.target.classList.contains('do-decline')) {
    await fetch('/api/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'decline', langMode, itemSnapshot }),
    });
    showToast('Declined item.');
    await loadState();
  } else if (e.target.classList.contains('do-remove')) {
    await fetch('/api/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'remove_approved', langMode }),
    });
    showToast('Removed from pack.');
    await loadState();
  }
});

loadState();
