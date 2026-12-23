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
};
let activeTab = 'queue';

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function setStatus(msg) {
  document.getElementById('statusBar').textContent = msg;
}

function selectedPlatforms() {
  return [...document.querySelectorAll('#platformChips input:checked')].map((i) => i.value);
}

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
    warn.innerHTML =
      '<b>Vercel storage notice:</b> Set <code>GITHUB_TOKEN</code> (and optional <code>GITHUB_REPO=port-boogiesaur/MemeHunter</code>) in Vercel Environment Variables so Approvals and Humor Updates commit directly to your repo for Antigravity to sync. You can still test live searches and export Approved JSON below.';
  }

  document.getElementById('tabQueue').textContent = `Review Queue (${state.queue.length})`;
  document.getElementById('tabApproved').textContent = `Approved Pack (${state.approved.length})`;

  const humorSel = document.getElementById('humorSelect');
  const prevVal = humorSel.value;
  humorSel.innerHTML =
    '<option value="">All Humors / Free Query</option>' +
    state.humors.map((h) => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join('');
  humorSel.value = prevVal;

  render();
}

function renderMediaPreview(item, isApproved) {
  if (item.mediaType === 'video') {
    const start = Number(item.clipStart || 0);
    const end = Number(item.clipEnd || 12);
    const playerHtml =
      item.videoProvider === 'youtube' && item.youtubeId
        ? `<iframe src="https://www.youtube.com/embed/${esc(item.youtubeId)}?start=${Math.max(0, Math.floor(start))}" allowfullscreen loading="lazy"></iframe>`
        : `<video controls preload="metadata" src="${esc(item.mediaUrl)}"></video>`;

    return `
      <div class="media-box">
        ${playerHtml}
        <div class="clip-bar">
          <span>Cut good part:
            Start <input type="number" min="0" step="1" class="f-clip-start" value="${start}" ${isApproved ? 'disabled' : ''} />s
            End <input type="number" min="1" step="1" class="f-clip-end" value="${end}" ${isApproved ? 'disabled' : ''} />s
          </span>
          ${!isApproved ? '<button type="button" class="btn btn-sm preview-cut">Preview Cut</button>' : ''}
        </div>
      </div>`;
  }
  return `
    <div class="media-box">
      <img src="${esc(item.mediaUrl)}" alt="${esc(item.title)}" loading="lazy" onerror="this.alt='Preview blocked by remote host — click Source link'; this.style.padding='24px'" />
    </div>`;
}

function renderMemeCard(item, isApproved) {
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
          <span class="pill">${esc(item.platform)} · ${esc(item.subsource || '')}</span>
          ${item.era === 'classic' ? '<span class="pill">OLD / CLASSIC</span>' : ''}
          ${item.sourceUrl ? `<a href="${esc(item.sourceUrl)}" target="_blank" style="color:var(--muted);font-size:0.75rem">Open source ↗</a>` : ''}
        </div>
        <h3>${esc(item.title)}</h3>
        <div class="fields">
          <label class="field">Humor Archetype
            <select class="f-archetype" ${isApproved ? 'disabled' : ''}>
              ${state.humors.map((h) => `<option value="${esc(h.id)}" ${item.archetype === h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}
            </select>
          </label>
          <label class="field">Reveal Mode
            <select class="f-reveal" ${isApproved ? 'disabled' : ''}>
              ${['crop_reveal', 'comment_chain', 'text_reveal', 'cursed_cutaway', 'video_clip'].map((r) => `<option value="${r}" ${item.revealMode === r ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
          </label>
          <label class="field">Video Format
            <select class="f-format" ${isApproved ? 'disabled' : ''}>
              ${['both', '16:9', '9:16'].map((f) => `<option value="${f}" ${item.formatTarget === f ? 'selected' : ''}>${f}</option>`).join('')}
            </select>
          </label>
          <label class="field">Reaction Cutaway
            <select class="f-cutaway" ${isApproved ? 'disabled' : ''}>
              ${['none', 'elon_stare', 'uncanny_cat', 'stretched_mouth', 'blind_sage', 'bishop_piece'].map((c) => `<option value="${c}" ${item.reactionCutaway === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </label>
        </div>
        <div style="font-size:0.75rem;color:var(--muted);margin-bottom:4px">TTS Script &amp; Voice Presets:</div>
        <div class="lines">${linesHtml}</div>
        <div class="actions">
          ${
            !isApproved
              ? `<button type="button" class="btn btn-sm add-line">+ Add Voice Line</button>
                 <button type="button" class="btn btn-decline do-decline">Decline ✕</button>
                 <button type="button" class="btn btn-approve do-approve">Approve for Edit ✓</button>`
              : `<button type="button" class="btn btn-decline do-remove">Remove from Pack</button>`
          }
        </div>
      </div>
    </div>`;
}

function renderHumorsTab() {
  const humorCards = state.humors
    .map(
      (h) => `
      <div class="humor-card" data-humor-id="${esc(h.id)}">
        <div class="meta">
          <span class="pill">${esc(h.id)}</span>
          <span class="pill">${esc((h.platforms || []).join(', '))}</span>
        </div>
        <h3 style="margin:4px 0">${esc(h.name)}</h3>
        <p style="font-size:0.8rem;color:var(--muted);margin:4px 0 8px">${esc(h.description)}</p>
        <div style="font-size:0.76rem;color:var(--muted);margin-bottom:10px">Keywords: ${esc((h.keywords || []).join(', '))}</div>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn btn-primary btn-sm hunt-this-humor">Hunt This Humor</button>
          <button type="button" class="btn btn-sm delete-this-humor">Delete</button>
        </div>
      </div>`
    )
    .join('');

  const reqsHtml = state.humorRequests.length
    ? state.humorRequests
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
    : '<p style="font-size:0.82rem;color:var(--muted)">No update requests logged yet.</p>';

  return `
    <div class="panel">
      <h2>Add Humor / Update Searcher (Connects to Antigravity Agent)</h2>
      <p>Describe any new humor style, era, platform, or inside joke in plain English. It immediately creates a live draft search profile AND queues an update request in the GitHub repo so Antigravity can upgrade the searcher rules and push updates back.</p>
      <textarea id="humorPromptInput" rows="3" style="width:100%;margin-bottom:10px" placeholder="Example: Search 2012-2017 Facebook comment wars where someone misses sarcasm completely, plus absurd Roblox chat screenshots"></textarea>
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between">
        <label style="font-size:0.82rem;color:var(--muted);display:flex;align-items:center;gap:6px">
          <input type="checkbox" id="applyDraftChk" checked /> Create instant live draft humor profile right now
        </label>
        <button id="submitHumorReqBtn" class="btn btn-approve">Send Update to Agent &amp; Save</button>
      </div>
    </div>

    <div class="panel">
      <h2>Pending &amp; Applied Agent Sync Requests</h2>
      ${reqsHtml}
    </div>

    <div class="panel">
      <h2>Active Humor Profiles (${state.humors.length})</h2>
      <div class="humor-grid">${humorCards}</div>
    </div>`;
}

function render() {
  const el = document.getElementById('content');
  if (activeTab === 'humors') {
    el.innerHTML = renderHumorsTab();
    return;
  }

  const items = activeTab === 'queue' ? state.queue : state.approved;
  const headerControls =
    activeTab === 'approved'
      ? `<div style="display:flex;gap:8px;justify-content:flex-end;margin-bottom:12px">
           <button id="downloadApprovedBtn" class="btn btn-primary btn-sm">Download approved-memes.json</button>
         </div>`
      : state.queue.length
      ? `<div style="display:flex;gap:8px;justify-content:flex-end;margin-bottom:12px">
           <button id="clearQueueBtn" class="btn btn-sm">Clear Review Queue</button>
         </div>`
      : '';

  if (!items.length) {
    el.innerHTML =
      headerControls +
      `<div class="empty">${
        activeTab === 'queue'
          ? 'Review queue is empty. Pick your platforms above and click <b>Hunt Memes</b>.'
          : 'No approved memes yet. Review candidates in the Queue and click <b>Approve for Edit</b>.'
      }</div>`;
    return;
  }

  el.innerHTML = headerControls + items.map((it) => renderMemeCard(it, activeTab === 'approved')).join('');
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
  btn.textContent = 'Hunting...';
  setStatus('Searching selected platforms...');
  try {
    const res = await fetch('/api/hunt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: document.getElementById('queryInput').value.trim(),
        humorId: document.getElementById('humorSelect').value || null,
        era: document.getElementById('eraSelect').value,
        mediaMode: document.getElementById('mediaModeSelect').value,
        platforms: selectedPlatforms(),
        limit: 16,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Hunt failed');

    if (!data.persisted && Array.isArray(data.addedItems)) {
      state.queue = [...data.addedItems, ...state.queue];
      render();
    } else {
      await loadState();
    }
    setStatus(
      `Found ${data.addedCount} items (${data.imageCount} images, ${data.videoCount} videos${
        data.videoFallbackTriggered ? ' — video fallback activated!' : ''
      }).`
    );
  } catch (err) {
    setStatus(`Error: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Hunt Memes';
  }
});

document.getElementById('content').addEventListener('click', async (e) => {
  if (e.target.id === 'clearQueueBtn') {
    await fetch('/api/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'all', action: 'clear_queue' }),
    });
    return loadState();
  }

  if (e.target.id === 'downloadApprovedBtn') {
    const blob = new Blob([JSON.stringify(state.approved, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'approved-memes.json';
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
          prompt,
          applyDraft: document.getElementById('applyDraftChk').checked,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save humor request');
      setStatus('Saved humor request & updated draft searcher profile.');
      await loadState();
    } catch (err) {
      setStatus(`Error: ${err.message}`);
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
      <input class="ln-text" placeholder="Spoken line..." />
      <button type="button" class="btn btn-sm ln-del">×</button>`;
    card.querySelector('.lines').appendChild(row);
    return;
  }
  if (e.target.classList.contains('preview-cut')) {
    const start = Math.max(0, Number(card.querySelector('.f-clip-start')?.value || 0));
    const iframe = card.querySelector('iframe');
    const video = card.querySelector('video');
    if (iframe) {
      const base = iframe.src.split('?')[0];
      iframe.src = `${base}?start=${Math.floor(start)}&autoplay=1`;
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
      reactionCutaway: card.querySelector('.f-cutaway').value,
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
      body: JSON.stringify({ id, action: 'approve', updates, itemSnapshot }),
    });
    if (!res.ok) {
      const err = await res.json();
      if (err.code === 'READONLY_CLOUD') {
        state.queue = state.queue.filter((x) => x.id !== id);
        state.approved.unshift({ ...itemSnapshot, ...updates, approvedAt: new Date().toISOString() });
        render();
        setStatus('Approved in browser session (configure GITHUB_TOKEN on Vercel to commit to repo).');
        return;
      }
      return setStatus(`Error: ${err.error}`);
    }
    await loadState();
  } else if (e.target.classList.contains('do-decline')) {
    await fetch('/api/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'decline', itemSnapshot }),
    });
    await loadState();
  } else if (e.target.classList.contains('do-remove')) {
    await fetch('/api/decide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'remove_approved' }),
    });
    await loadState();
  }
});

loadState();
