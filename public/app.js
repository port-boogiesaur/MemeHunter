const PRESETS = [
  'narrator_deadpan',
  'squeaky_kid',
  'booming_chad',
  'unhinged_scream',
  'creepy_whisper',
  'slowed_punchline',
  'phone_radio',
];

const SPLICE_ROLES = ['main', 'hook', 'setup', 'punchline', 'b_roll', 'bonus'];
const TRANSITIONS = ['smpte_static', 'hard_cut', 'vine_boom_zoom', 'vhs_glitch', 'whip_pan', 'none'];
const CAPTION_STYLES = ['caldruki_clean', 'tiktok_pop_yellow', 'pinoy_bold_stroke', 'whisper_minimal', 'none'];
const VISUAL_FX_TAGS = [
  'slow_zoom',
  'bass_shake',
  'freeze_frame',
  'bw_dramatic',
  'red_vignette',
  'speed_ramp_1.25x',
  'blur_bg_9x16',
  'mute_original_audio',
];
const SFX_TAGS = [
  'vine_boom',
  'bruh',
  'record_scratch',
  'steel_pipe',
  'cricket_chirp',
  'gasp_crowd',
  'ph_laughtrip_boing',
  'police_siren',
];
const QUICK_COMMENTS_EN = [
  'Zoom in on weird face',
  'Slow-mo on punchline',
  'Add Vine Boom + cutaway',
  'Cut dead air before joke',
  'Heavy bass distortion at end',
];
const QUICK_COMMENTS_PH = [
  'Cut bago mag-outro',
  'Add Bisaya/Tagalog subtitle',
  'Zoom in sa mukha pagkatapos',
  'I-mute ang background music',
  'Freeze frame + record scratch sa punchline',
];

let state = {
  storageMode: 'local',
  humors: [],
  humorRequests: [],
  queue: [],
  approved: [],
  approvedPinoy: [],
  declined: [],
  episodes: {
    en: { hasStartedOnce: false, activeEpisode: null, savedEpisodes: [] },
    ph: { hasStartedOnce: false, activeEpisode: null, savedEpisodes: [] },
  },
};

let activeTab = 'queue';
let langMode = localStorage.getItem('memehunter_lang_mode') === 'ph' ? 'ph' : 'en';
let introDismissed = false;
let pendingSaveCheckerOrigin = 'topbar'; // 'intro' | 'topbar'

let syncChain = Promise.resolve();
let pendingSyncCount = 0;

let studioDraft = null; // { item, sourceKind: 'queue'|'approved'|'declined'|'new_link', originalId, aspectPreview, cropZone, activeSpliceIdx, subtab, playbackRate, dirty }
let videoClockTimer = null;
let studioPreviewStopAt = null;
let ytLiveState = { time: 0, duration: 0, connected: false };
let ytPlayer = null;
let ytPlayerReady = false;
let ytApiPromise = null;
let isScrubbingTimeline = false;
let scrubHoldTimer = null;
let scrubLastSec = 0;

function loadYouTubeApi() {
  if (window.YT && typeof window.YT.Player === 'function') return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    tag.onerror = () => resolve(null);
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

// ---------------- HELPERS ----------------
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

function formatClock(sec) {
  const n = Math.max(0, Number(sec || 0));
  const m = Math.floor(n / 60);
  const s = Math.floor(n % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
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
  setTimeout(() => t.remove(), 3200);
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
function currentTrack() {
  const eps = state.episodes || {};
  return eps[langMode] || { hasStartedOnce: false, activeEpisode: null, savedEpisodes: [] };
}
function modeRequests() {
  return (state.humorRequests || []).filter((r) => (r.langMode || 'en') === langMode);
}

function generateLocalSummary(items) {
  if (!items.length) return langMode === 'ph' ? 'Pinoy Compilation Draft' : 'Compilation Draft';
  const snippets = [];
  const seen = new Set();
  for (const it of items) {
    const clean = String(it.title || '')
      .replace(/#\S+/g, '')
      .replace(/\[[^\]]*\]|\([^)]*\)/g, '')
      .replace(/[|•·—–]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean || /^pasted\s+(youtube|tiktok|facebook|link)/i.test(clean)) continue;
    const phrase = clean.split(/\s+/).slice(0, 4).join(' ').replace(/[,:;!?]+$/, '');
    if (phrase && !seen.has(phrase.toLowerCase())) {
      seen.add(phrase.toLowerCase());
      snippets.push(phrase);
    }
    if (snippets.length >= 2) break;
  }
  if (!snippets.length) return `${items.length} ${langMode === 'ph' ? 'Raw Pinoy Vids' : 'Brainrot Cuts'}`;
  const rem = items.length - snippets.length;
  let joined = snippets.join(' & ');
  if (rem > 0) joined += ` + ${rem} More`;
  return joined.length > 62 ? `${joined.slice(0, 59).trim()}...` : joined;
}

function getNextEpNumClient(track) {
  const saved = Array.isArray(track?.savedEpisodes) ? track.savedEpisodes : [];
  if (!saved.length) return 1;
  return Math.max(...saved.map((e) => Number(e.number || 0))) + 1;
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

function updateEpisodeHud() {
  const track = currentTrack();
  const approved = modeApproved();
  const active = track.activeEpisode;
  const epNum = active?.number || getNextEpNumClient(track);
  const summary = active?.customSummary ? active.summary : generateLocalSummary(approved);
  const totalSplices = approved.reduce((acc, it) => acc + (Array.isArray(it.splices) && it.splices.length ? it.splices.length : 1), 0);
  const isSaved = Boolean(active?.saved);

  document.getElementById('epStatusPill').textContent = `EPISODE ${epNum}`;
  document.getElementById('epNameLabel').textContent = `Episode ${epNum} - ${summary}`;

  const saveBadge = document.getElementById('epSaveBadge');
  saveBadge.textContent = isSaved ? 'Saved ✓' : approved.length || active?.dirty ? 'Unsaved ●' : 'New Draft';
  saveBadge.className = `ep-save-state ${isSaved ? 'saved' : 'unsaved'}`;

  document.getElementById('epStatsLabel').textContent = `${approved.length} clip${approved.length === 1 ? '' : 's'} · ${totalSplices} splice${totalSplices === 1 ? '' : 's'}`;
  document.getElementById('tabEpisodes').textContent = `Episodes (${(track.savedEpisodes || []).length})`;
}

function updateTabCounts() {
  const isPh = langMode === 'ph';
  document.getElementById('tabQueue').textContent = `Review Queue (${modeQueue().length})`;
  document.getElementById('tabApproved').textContent = `${isPh ? 'Approved Pinoy Vids' : 'Approved Pack'} (${modeApproved().length})`;
  document.getElementById('tabDeclined').textContent = `Declined (${modeDeclined().length})`;
  updateEpisodeHud();
}

function applyModeChrome() {
  const isPh = langMode === 'ph';
  document.body.classList.toggle('ph-mode', isPh);
  document.getElementById('modeEnBtn').classList.toggle('active', !isPh);
  document.getElementById('modePhBtn').classList.toggle('active', isPh);
  document.getElementById('introModeEnBtn')?.classList.toggle('active', !isPh);
  document.getElementById('introModePhBtn')?.classList.toggle('active', isPh);

  const bannerTitle = document.getElementById('modeBannerTitle');
  const bannerSub = document.getElementById('modeBannerSub');
  const mediaSel = document.getElementById('mediaModeSelect');
  const phLangSel = document.getElementById('phLangSelect');
  const queryIn = document.getElementById('queryInput');
  const huntLabel = document.getElementById('huntBtnLabel');

  if (isPh) {
    bannerTitle.textContent = '🇵🇭 Pinoy Raw Vid Mode — Tagalog & Bisaya Encounters (Zero Podcasts, Zero EN)';
    bannerSub.textContent = 'Raw street/kanto clips only across TikTok, Facebook, YouTube & Classics · Compiles into PH Episodes';
    mediaSel.value = 'videos_only';
    mediaSel.disabled = true;
    phLangSel.classList.remove('hidden');
    queryIn.placeholder = "Search Tagalog/Bisaya raw vids (e.g. 'jeepney', 'bisaya binuang', 'kanto laughtrip')...";
    huntLabel.textContent = 'Hunt Pinoy Vids';
  } else {
    bannerTitle.textContent = '🇺🇸 Caldruki EN Mode — Zero-Politics Memes & Cuts';
    bannerSub.textContent = 'Non-political Images + Video fallback across Reddit, Facebook, TikTok, X & Classics · Compiles into EN Episodes';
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

function selectedPlatforms() {
  return [...document.querySelectorAll('#platformChips input:checked')]
    .filter((i) => !i.closest('.chip')?.classList.contains('hidden'))
    .map((i) => i.value);
}

// ---------------- INTRO & EPISODE GATE ----------------
function hideIntroOverlay() {
  introDismissed = true;
  document.body.classList.remove('intro-open');
  const ov = document.getElementById('introOverlay');
  ov.classList.add('leaving');
  setTimeout(() => ov.classList.add('hidden'), 320);
}

function showIntroOverlay() {
  introDismissed = false;
  document.body.classList.add('intro-open');
  renderIntroCard();
  const ov = document.getElementById('introOverlay');
  ov.classList.remove('hidden', 'leaving');
}

function hasUnsavedEpisodeWork() {
  const track = currentTrack();
  const active = track.activeEpisode;
  if (!active) return false;
  if (active.saved) return false;
  // Unsaved if approved items exist OR the active draft was modified
  return modeApproved().length > 0 || Boolean(active.dirty);
}

function renderIntroCard() {
  const card = document.getElementById('introCard');
  const track = currentTrack();
  const approved = modeApproved();
  const active = track.activeEpisode;
  const modeLabel = langMode === 'ph' ? '🇵🇭 PH Pinoy Vids' : '🇺🇸 EN Memes';

  if (!track.hasStartedOnce) {
    const preNote = approved.length
      ? `You already have <b>${approved.length} approved item${approved.length === 1 ? '' : 's'}</b> ready — clicking Start will compile them directly into <b>Episode 1 - ${esc(generateLocalSummary(approved))}</b>.`
      : `Starts fresh on <b>Episode 1</b> (${esc(modeLabel)}). Approved clips compile into this episode with automatic summary naming.`;
    card.innerHTML = `
      <div style="text-align:center">
        <div class="pill" style="margin-bottom:10px">${esc(modeLabel)} · FIRST RUN</div>
        <h2 style="font-family:'Space Grotesk',sans-serif;margin:0 0 8px">Ready to Hunt &amp; Compile Episode 1?</h2>
        <p style="color:var(--muted);font-size:0.86rem;line-height:1.5;margin:0 0 18px">${preNote}</p>
        <button type="button" id="introStartBtn" class="btn btn-primary" style="font-size:1rem;padding:13px 34px">
          Start Episode 1 ▶
        </button>
      </div>`;
    return;
  }

  const prevEpNum = active?.number || getNextEpNumClient(track);
  const prevSummary = active?.customSummary ? active.summary : generateLocalSummary(approved);
  const prevName = `Episode ${prevEpNum} - ${prevSummary}`;
  const isSaved = Boolean(active?.saved);
  const nextEpNumPreview = getNextEpNumClient(track);

  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
      <span class="pill">${esc(modeLabel)} · ${(track.savedEpisodes || []).length} SAVED EPISODE${(track.savedEpisodes || []).length === 1 ? '' : 'S'}</span>
      <span class="ep-save-state ${isSaved ? 'saved' : 'unsaved'}">${isSaved ? 'Previous Saved ✓' : 'Previous Unsaved ●'}</span>
    </div>
    <div class="intro-choice-grid">
      <div class="intro-choice-box">
        <div>
          <h3>Continue Previous Episode</h3>
          <p><b>${esc(prevName)}</b><br/>${approved.length} approved clip${approved.length === 1 ? '' : 's'} ready to edit or keep approving.</p>
        </div>
        <button type="button" id="introContinueBtn" class="btn btn-primary">
          Continue with Previous Episode ▶
        </button>
      </div>
      <div class="intro-choice-box">
        <div>
          <h3>Start a New Episode</h3>
          <p>${
            isSaved
              ? `Starts clean on <b>Episode ${nextEpNumPreview}</b> while keeping saved episodes safe.`
              : `Checks if <b>Episode ${prevEpNum}</b> needs saving first — if discarded, stays on <b>Episode ${nextEpNumPreview}</b>.`
          }</p>
        </div>
        <button type="button" id="introNewEpBtn" class="btn btn-approve">
          Start a New Episode +
        </button>
      </div>
    </div>`;
}

async function callEpisodesApi(payload) {
  const res = await fetch('/api/episodes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, langMode }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Episode request failed');
  if (data.episodes) state.episodes = data.episodes;
  if (Array.isArray(data.approvedList)) {
    if (langMode === 'ph') state.approvedPinoy = data.approvedList;
    else state.approved = data.approvedList;
  }
  updateTabCounts();
  return data;
}

function openSaveCheckerModal(origin = 'topbar') {
  pendingSaveCheckerOrigin = origin;
  const track = currentTrack();
  const active = track.activeEpisode;
  const epNum = active?.number || getNextEpNumClient(track);
  const approved = modeApproved();
  const autoSummary = active?.customSummary ? active.summary : generateLocalSummary(approved);
  const totalSplices = approved.reduce((a, it) => a + (it.splices?.length || 1), 0);
  const nextIfDiscard = getNextEpNumClient(track);

  document.getElementById('saveCheckerTitle').textContent = `Episode ${epNum} Is Not Saved Yet!`;
  document.getElementById('saveCheckerDesc').innerHTML =
    `<b>Episode ${epNum} - ${esc(autoSummary)}</b> (${approved.length} clips, ${totalSplices} splices) has <b>not been saved</b>.<br/>` +
    `• <b>Save Now</b> saves Episode ${epNum} to your archive and starts Episode ${Math.max(epNum + 1, nextIfDiscard)}.<br/>` +
    `• <b>Continue New Episode</b> discards unsaved Episode ${epNum} so your new episode stays <b>Episode ${nextIfDiscard}</b> (won't skip a number).`;
  document.getElementById('saveCheckerTitleInput').value = autoSummary;
  document.getElementById('saveCheckerModal').classList.remove('hidden');
}

function closeSaveCheckerModal() {
  document.getElementById('saveCheckerModal').classList.add('hidden');
}

async function requestStartNewEpisode(origin = 'topbar') {
  if (hasUnsavedEpisodeWork()) {
    openSaveCheckerModal(origin);
    return;
  }
  // No unsaved work — start fresh episode directly (numbering uses savedEpisodes.length + 1 so discarded drafts never skip)
  try {
    await callEpisodesApi({ action: 'start_new', resolution: 'normal' });
    hideIntroOverlay();
    const active = currentTrack().activeEpisode;
    showToast(`Started Episode ${active?.number || getNextEpNumClient(currentTrack())} ✓`);
    render();
  } catch (err) {
    showToast(`New episode error: ${err.message}`);
  }
}

document.getElementById('introOverlay').addEventListener('click', async (e) => {
  if (e.target.id === 'introModeEnBtn') {
    langMode = 'en';
    localStorage.setItem('memehunter_lang_mode', 'en');
    applyModeChrome();
    renderIntroCard();
    return;
  }
  if (e.target.id === 'introModePhBtn') {
    langMode = 'ph';
    localStorage.setItem('memehunter_lang_mode', 'ph');
    applyModeChrome();
    renderIntroCard();
    return;
  }
  if (e.target.id === 'introStartBtn') {
    e.target.disabled = true;
    try {
      await callEpisodesApi({ action: 'start_first' });
      hideIntroOverlay();
      showToast('Started Episode 1 ✓');
      render();
    } catch (err) {
      e.target.disabled = false;
      showToast(err.message);
    }
    return;
  }
  if (e.target.id === 'introContinueBtn') {
    hideIntroOverlay();
    render();
    return;
  }
  if (e.target.id === 'introNewEpBtn') {
    requestStartNewEpisode('intro');
  }
});

document.getElementById('scSaveNowBtn').addEventListener('click', async () => {
  const btn = document.getElementById('scSaveNowBtn');
  btn.disabled = true;
  try {
    const customSummary = document.getElementById('saveCheckerTitleInput').value.trim();
    const data = await callEpisodesApi({ action: 'start_new', resolution: 'save_then_new', customSummary });
    closeSaveCheckerModal();
    hideIntroOverlay();
    showToast(`Saved previous episode & started Episode ${data.episodes[langMode]?.activeEpisode?.number} ✓`);
    render();
  } catch (err) {
    showToast(`Save error: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('scContinueApprovingBtn').addEventListener('click', () => {
  closeSaveCheckerModal();
  hideIntroOverlay();
  render();
});

document.getElementById('scContinueNewBtn').addEventListener('click', async () => {
  const btn = document.getElementById('scContinueNewBtn');
  btn.disabled = true;
  try {
    const data = await callEpisodesApi({ action: 'start_new', resolution: 'discard_then_new' });
    closeSaveCheckerModal();
    hideIntroOverlay();
    const epNum = data.episodes[langMode]?.activeEpisode?.number;
    showToast(`Discarded unsaved draft · Ready on Episode ${epNum}`);
    render();
  } catch (err) {
    showToast(`Error: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('brandIntroBtn').addEventListener('click', showIntroOverlay);

document.getElementById('saveEpisodeBtn').addEventListener('click', async () => {
  const approved = modeApproved();
  if (!approved.length) {
    return showToast('Approve at least 1 clip/meme into this episode before saving.');
  }
  const btn = document.getElementById('saveEpisodeBtn');
  btn.disabled = true;
  try {
    const track = currentTrack();
    const customSummary = track.activeEpisode?.customSummary ? track.activeEpisode.summary : '';
    const data = await callEpisodesApi({ action: 'save_episode', customSummary });
    showToast(`Saved "${data.savedEpisode.name}" ✓`);
    render();
  } catch (err) {
    showToast(`Save error: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('newEpisodeBtn').addEventListener('click', () => requestStartNewEpisode('topbar'));

document.getElementById('epEditTitleBtn').addEventListener('click', async () => {
  const track = currentTrack();
  const current = track.activeEpisode?.summary || generateLocalSummary(modeApproved());
  const next = prompt('Edit Episode Summary (keeps Episode number automatic):', current);
  if (next === null || !next.trim()) return;
  try {
    await callEpisodesApi({ action: 'rename_episode', customSummary: next.trim() });
    showToast('Updated episode summary ✓');
    render();
  } catch (err) {
    showToast(err.message);
  }
});

// ---------------- SHARED CARD MEDIA / ROWS ----------------
function buildSpliceRowHtml(sp = { start: 0, end: 12, note: '', muteAudio: false }) {
  const muted = Boolean(sp.muteAudio);
  return `
    <div class="splice-row">
      <input type="text" class="sp-start splice-time" value="${esc(formatTimeSec(sp.start))}" placeholder="0:00" title="Start (e.g. 1:25 or 85)" />
      <span style="text-align:center;color:var(--muted)">→</span>
      <input type="text" class="sp-end splice-time" value="${esc(formatTimeSec(sp.end))}" placeholder="0:12" title="End (e.g. 1:40 or 100)" />
      <input type="text" class="sp-note" value="${esc(sp.note || '')}" placeholder="Splice label/note..." />
      <button type="button" class="btn btn-sm btn-mute sp-mute ${muted ? 'muted' : ''}" data-muted="${muted ? 'true' : 'false'}" title="${muted ? 'Sound Removed (Muted)' : 'Remove Sound'}">${muted ? '🔇' : '🔊'}</button>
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

function renderPlayerHtml(meta, mediaUrl, title = '', idPrefix = '') {
  if (meta.mediaType === 'image') {
    const isStudioProxy = idPrefix === 'studioMediaEl' && typeof mediaUrl === 'string' && mediaUrl.startsWith('http');
    const srcUrl = isStudioProxy ? `/api/image-proxy?url=${encodeURIComponent(mediaUrl)}` : mediaUrl;
    const attrs = isStudioProxy
      ? ` id="${idPrefix}" crossorigin="anonymous" onerror="this.removeAttribute('crossorigin');this.src='${esc(mediaUrl)}'"`
      : idPrefix
      ? ` id="${idPrefix}"`
      : '';
    return `<img${attrs} src="${esc(srcUrl)}" alt="${esc(title)}" />`;
  }
  if (meta.videoProvider === 'youtube' && meta.youtubeId) {
    const originParam = typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
    return `<iframe ${idPrefix ? `id="${idPrefix}"` : ''} src="https://www.youtube.com/embed/${esc(meta.youtubeId)}?start=0&enablejsapi=1&playsinline=1${originParam}" allowfullscreen allow="autoplay; encrypted-media" loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'tiktok' && meta.tiktokId) {
    return `<iframe ${idPrefix ? `id="${idPrefix}"` : ''} src="https://www.tiktok.com/embed/v2/${esc(meta.tiktokId)}" allowfullscreen loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'dailymotion' && meta.dailymotionId) {
    return `<iframe ${idPrefix ? `id="${idPrefix}"` : ''} src="https://www.dailymotion.com/embed/video/${esc(meta.dailymotionId)}?start=0" allowfullscreen allow="autoplay; encrypted-media" loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'direct_mp4') {
    return `<video ${idPrefix ? `id="${idPrefix}"` : ''} controls preload="metadata" src="${esc(mediaUrl)}"></video>`;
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

function sendYtCommand(iframe, func, args = []) {
  if (!iframe || !iframe.contentWindow) return;
  try {
    iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args, id: 'studioMediaEl', channel: 'widget' }), '*');
  } catch {}
}

function getCurrentStudioTimeSec() {
  const vid = document.getElementById('studioMediaEl');
  if (vid && vid.tagName === 'VIDEO') return Math.max(0, Math.floor(vid.currentTime || 0));
  if (vid && vid.tagName === 'IFRAME' && vid.src.includes('youtube.com/embed')) {
    if (ytPlayer && ytPlayerReady && typeof ytPlayer.getCurrentTime === 'function') {
      try { return Math.max(0, Math.floor(ytPlayer.getCurrentTime() || 0)); } catch {}
    }
    if (ytLiveState.connected) return Math.max(0, Math.floor(ytLiveState.time || 0));
  }
  return null;
}

function jumpPlayerTo(container, startSec, endSec = null, muteAudio = null) {
  if (!container) return;
  const s = Math.max(0, Number(startSec || 0));
  const hasEnd = endSec !== null && endSec !== undefined && Number(endSec) > s;
  if (container.id === 'studioPlayerFrame') {
    studioPreviewStopAt = hasEnd ? Number(endSec) : null;
  }
  const iframe = container.querySelector('iframe');
  const video = container.querySelector('video');
  if (iframe) {
    if (iframe.src.includes('youtube.com/embed')) {
      if (iframe.id === 'studioMediaEl' && ytPlayer && ytPlayerReady && typeof ytPlayer.seekTo === 'function') {
        try {
          if (muteAudio === true) ytPlayer.mute?.();
          else if (muteAudio === false) ytPlayer.unMute?.();
          ytPlayer.seekTo(s, true);
          ytPlayer.playVideo();
          return;
        } catch {}
      }
      const base = iframe.src.split('?')[0];
      const originParam = `&origin=${encodeURIComponent(window.location.origin)}`;
      const endParam = hasEnd && container.id !== 'studioPlayerFrame' ? `&end=${Math.floor(Number(endSec))}` : '';
      const muteParam = muteAudio === true ? '&mute=1' : '';
      iframe.src = `${base}?start=${Math.floor(s)}${endParam}${muteParam}&autoplay=1&enablejsapi=1&playsinline=1${originParam}`;
      if (iframe.id === 'studioMediaEl') {
        ytLiveState.connected = false;
        ytPlayerReady = false;
      }
    } else if (iframe.src.includes('dailymotion.com')) {
      const base = iframe.src.split('?')[0];
      iframe.src = `${base}?start=${Math.floor(s)}&autoplay=1`;
    } else {
      const base = iframe.src.split('?')[0];
      iframe.src = base;
    }
  } else if (video) {
    if (muteAudio !== null) video.muted = Boolean(muteAudio);
    video.currentTime = s;
    video.play().catch(() => {});
  }
}

function normalizeCropObj(c) {
  return {
    top: Math.max(0, Math.min(45, Number(c?.top || 0))),
    right: Math.max(0, Math.min(45, Number(c?.right || 0))),
    bottom: Math.max(0, Math.min(45, Number(c?.bottom || 0))),
    left: Math.max(0, Math.min(45, Number(c?.left || 0))),
  };
}

function spliceHasCrop(c) {
  return Boolean(c && (c.top > 0 || c.right > 0 || c.bottom > 0 || c.left > 0));
}

function readSplicesFrom(container) {
  const existing = studioDraft?.item?.splices || [];
  const isStudio = container && container.id === 'stSplicesList';
  return [...container.querySelectorAll('.splice-row, .studio-splice-row')].map((row, idx) => {
    const start = parseTimeSec(row.querySelector('.sp-start').value);
    const rawEnd = parseTimeSec(row.querySelector('.sp-end').value);
    const end = Math.max(start + 1, rawEnd);
    const muteBtn = row.querySelector('.sp-mute, .st-sp-mute');
    return {
      id: `sp_${idx + 1}`,
      start,
      end,
      role: row.querySelector('.sp-role')?.value || 'main',
      muteAudio: muteBtn ? muteBtn.dataset.muted === 'true' : false,
      crop: isStudio ? normalizeCropObj(existing[idx]?.crop) : normalizeCropObj(null),
      watermarks: isStudio && Array.isArray(existing[idx]?.watermarks) ? existing[idx].watermarks : [],
      note: row.querySelector('.sp-note')?.value.trim() || '',
    };
  });
}

function readLinesFrom(container) {
  return [...container.querySelectorAll('.line-row, .studio-line-row')]
    .map((row, idx) => ({
      speaker: `speaker_${idx + 1}`,
      targetSplice: row.querySelector('.ln-splice')?.value || 'all',
      atSec: row.querySelector('.ln-at')?.value?.trim() ? parseTimeSec(row.querySelector('.ln-at').value) : undefined,
      preset: row.querySelector('.ln-preset').value,
      text: row.querySelector('.ln-text').value.trim(),
    }))
    .filter((l) => l.text);
}

// ---------------- FULL SEPARATE STUDIO WORKSPACE ----------------
function normalizeItemForStudio(item) {
  const clone = JSON.parse(JSON.stringify(item));
  clone.mediaType = clone.mediaType || 'video';
  clone.formatTarget = clone.formatTarget || 'both';
  clone.revealMode = clone.revealMode || (clone.mediaType === 'video' ? 'video_clip' : 'crop_reveal');
  clone.archetype = clone.archetype || modeHumors()[0]?.id || (langMode === 'ph' ? 'pinoy_kanto_random' : 'surreal_non_sequitur');
  clone.reactionCutaway = clone.reactionCutaway || 'none';
  clone.cutawayPlacement = clone.cutawayPlacement || 'after_punchline';
  clone.transitionStyle = clone.transitionStyle || (langMode === 'ph' ? 'hard_cut' : 'smpte_static');
  clone.captionStyle = clone.captionStyle || (langMode === 'ph' ? 'pinoy_bold_stroke' : 'caldruki_clean');
  clone.cropMode = clone.cropMode || 'full';
  clone.fxTags = Array.isArray(clone.fxTags) ? clone.fxTags : [];
  clone.sfxTags = Array.isArray(clone.sfxTags) ? clone.sfxTags : [];
  clone.watermarks = Array.isArray(clone.watermarks) ? clone.watermarks : [];
  clone.playbackRate = Number(clone.playbackRate || 1);
  clone.userComment = clone.userComment || '';

  if (clone.mediaType === 'video') {
    clone.splices =
      Array.isArray(clone.splices) && clone.splices.length
        ? clone.splices.map((s, idx) => ({
            id: s.id || `sp_${idx + 1}`,
            start: Number(s.start || 0),
            end: Math.max(Number(s.start || 0) + 1, Number(s.end || 15)),
            role: s.role || 'main',
            muteAudio: Boolean(s.muteAudio),
            crop: normalizeCropObj(s.crop),
            watermarks: Array.isArray(s.watermarks) ? s.watermarks : [],
            note: s.note || '',
          }))
        : [{ id: 'sp_1', start: Number(clone.clipStart || 0), end: Number(clone.clipEnd || 15), role: 'main', muteAudio: false, crop: normalizeCropObj(null), watermarks: [], note: '' }];
  } else {
    clone.splices = Array.isArray(clone.splices) ? clone.splices : [];
  }

  clone.lines =
    Array.isArray(clone.lines) && clone.lines.length
      ? clone.lines.map((l) => ({
          speaker: l.speaker || 'speaker_1',
          targetSplice: l.targetSplice || 'all',
          atSec: l.atSec,
          preset: l.preset || 'narrator_deadpan',
          text: l.text || '',
        }))
      : [{ speaker: 'setup', targetSplice: 'all', preset: 'narrator_deadpan', text: '' }];

  return clone;
}

function createBlankLinkDraft(url = '') {
  return normalizeItemForStudio({
    id: '',
    platform: 'video',
    subsource: 'Pasted Link',
    mediaType: 'video',
    videoProvider: 'external',
    mediaUrl: url,
    sourceUrl: url,
    title: '',
    langMode,
    addedByLink: true,
    splices: [{ id: 'sp_1', start: 0, end: 15, role: 'main', note: '' }],
    lines: [{ speaker: 'setup', targetSplice: 'all', preset: 'narrator_deadpan', text: '' }],
  });
}

function openItemInStudio(item, sourceKind = 'queue') {
  studioDraft = {
    item: normalizeItemForStudio(item),
    sourceKind,
    originalId: item.id || null,
    aspectPreview: item.formatTarget === '9:16' ? '9:16' : item.formatTarget === '16:9' ? '16:9' : 'orig',
    cropZone: 'full',
    activeSpliceIdx: 0,
    subtab: 'clip',
    playbackRate: Number(item.playbackRate || 1),
    dirty: false,
  };
  switchTab('studio');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function ensureStudioDraft() {
  if (!studioDraft) {
    const first = modeQueue()[0] || modeApproved()[0] || modeDeclined()[0];
    if (first) {
      const sk = modeQueue().some((x) => x.id === first.id)
        ? 'queue'
        : modeApproved().some((x) => x.id === first.id)
        ? 'approved'
        : 'declined';
      studioDraft = {
        item: normalizeItemForStudio(first),
        sourceKind: sk,
        originalId: first.id,
        aspectPreview: 'orig',
        cropZone: 'full',
        activeSpliceIdx: 0,
        subtab: 'clip',
        playbackRate: Number(first.playbackRate || 1),
        dirty: false,
      };
    } else {
      studioDraft = {
        item: createBlankLinkDraft(''),
        sourceKind: 'new_link',
        originalId: null,
        aspectPreview: 'orig',
        cropZone: 'full',
        activeSpliceIdx: 0,
        subtab: 'clip',
        playbackRate: 1,
        dirty: false,
      };
    }
  }
}

function previewLineSpeech(preset, text) {
  if (!text) return showToast('Write a line first to preview voice.');
  if (!('speechSynthesis' in window)) return showToast('Browser speech preview not supported here.');
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const tuning = {
    narrator_deadpan: { pitch: 0.9, rate: 0.96 },
    squeaky_kid: { pitch: 1.65, rate: 1.15 },
    booming_chad: { pitch: 0.6, rate: 0.88 },
    unhinged_scream: { pitch: 1.45, rate: 1.3 },
    creepy_whisper: { pitch: 0.75, rate: 0.78 },
    slowed_punchline: { pitch: 0.7, rate: 0.75 },
    phone_radio: { pitch: 1.1, rate: 1.1 },
  }[preset] || { pitch: 1.0, rate: 1.0 };
  u.pitch = tuning.pitch;
  u.rate = tuning.rate;
  window.speechSynthesis.speak(u);
  showToast(`🔊 Auditioning ${preset}...`);
}

function computeTotalCutSeconds(splices) {
  return (splices || []).reduce((sum, s) => sum + Math.max(1, Number(s.end || 0) - Number(s.start || 0)), 0);
}

function getStudioTimelineMax(it) {
  return Math.max(
    ytLiveState.duration || 0,
    Number(it.durationSec || 60),
    ...((it.splices || []).map((s) => Number(s.end || 0)) || [30])
  );
}

function buildStudioTimelineBlocksHtml(it) {
  if (it.mediaType !== 'video') return '';
  const timelineMax = getStudioTimelineMax(it);
  const blocks = (it.splices || [])
    .map((sp, i) => {
      const left = Math.min(98, (sp.start / timelineMax) * 100);
      const width = Math.max(2, ((sp.end - sp.start) / timelineMax) * 100);
      return `<div class="timeline-block ${i === studioDraft.activeSpliceIdx ? 'active-block' : ''}" data-sp-idx="${i}" style="left:${left.toFixed(1)}%;width:${Math.min(100 - left, width).toFixed(1)}%" title="${esc(sp.note || `Splice #${i + 1}`)} (${formatTimeSec(sp.start)}→${formatTimeSec(sp.end)})">#${i + 1}</div>`;
    })
    .join('');

  const curTime = ytPlayerReady ? ytLiveState.time : Number(document.getElementById('studioMediaEl')?.currentTime || 0);
  const curPct = Math.max(0, Math.min(100, (curTime / Math.max(1, timelineMax)) * 100));

  const previewMedia =
    it.videoProvider === 'direct_mp4' && it.mediaUrl
      ? `<video id="scrubPreviewVideo" muted preload="metadata" src="${esc(it.mediaUrl)}"></video>`
      : it.videoProvider === 'youtube' && it.youtubeId
      ? `<img id="scrubPreviewImg" src="https://i.ytimg.com/vi/${esc(it.youtubeId)}/mqdefault.jpg" alt="Frame preview" />`
      : it.thumbUrl
      ? `<img id="scrubPreviewImg" src="${esc(it.thumbUrl)}" alt="Preview" />`
      : `<div style="font-size:0.7rem;color:var(--muted)">Frame preview</div>`;

  return `
    <div class="timeline-fill" id="studioTimelineFill" style="width:${curPct.toFixed(2)}%"></div>
    ${blocks}
    <div class="timeline-playhead" id="studioPlayhead" style="left:${curPct.toFixed(2)}%"></div>
    <div class="timeline-knob" id="studioTimelineKnob" style="left:${curPct.toFixed(2)}%"></div>
    <div class="scrub-preview-card hidden" id="scrubPreviewCard">
      <div class="scrub-preview-thumb">${previewMedia}</div>
      <div class="scrub-preview-meta">
        <span id="scrubPreviewTime">0:00</span>
        <span class="scrub-preview-hint" id="scrubPreviewHint">Instant scrub</span>
      </div>
    </div>`;
}

function buildStudioTimelinePillsHtml(it) {
  if (it.mediaType !== 'video') return '';
  return (it.splices || [])
    .map((sp, i) => `<button type="button" class="timeline-pill ${i === studioDraft.activeSpliceIdx ? 'active-pill' : ''}" data-sp-idx="${i}">#${i + 1} ${esc(formatClock(sp.start))}–${esc(formatClock(sp.end))}${sp.muteAudio ? ' 🔇' : ''}${spliceHasCrop(sp.crop) ? ' ✂️' : ''}</button>`)
    .join('');
}

function buildCropOverlayHtml(sp, applyClip = false) {
  const c = normalizeCropObj(sp?.crop);
  const hasCrop = spliceHasCrop(c);
  if (applyClip && hasCrop) return '';
  const showCls = hasCrop ? '' : 'hidden';
  return `
    <div id="stCropOverlay" class="crop-mask-overlay ${showCls}">
      <div class="crop-shade crop-shade-top" style="height:${c.top}%"></div>
      <div class="crop-shade crop-shade-bottom" style="height:${c.bottom}%"></div>
      <div class="crop-shade crop-shade-left" style="top:${c.top}%;bottom:${c.bottom}%;width:${c.left}%"></div>
      <div class="crop-shade crop-shade-right" style="top:${c.top}%;bottom:${c.bottom}%;width:${c.right}%"></div>
      <div class="crop-keep-box" style="top:${c.top}%;bottom:${c.bottom}%;left:${c.left}%;right:${c.right}%"></div>
    </div>`;
}

function updateStudioCropUi() {
  if (!studioDraft) return;
  const it = studioDraft.item;
  const sp = it.splices?.[studioDraft.activeSpliceIdx];
  const c = normalizeCropObj(sp?.crop);
  const hasCrop = spliceHasCrop(c);
  const applyTrim = Boolean(studioDraft.cropPreviewTrim);

  // Sync sliders & value labels in Clip tab
  const panel = document.getElementById('stCropBoxPanel');
  if (panel) {
    const titleNum = panel.querySelector('#stCropSpliceNum');
    if (titleNum) titleNum.textContent = `#${studioDraft.activeSpliceIdx + 1}`;
    for (const side of ['top', 'bottom', 'left', 'right']) {
      const inp = panel.querySelector(`.st-crop-slider[data-side="${side}"]`);
      const lbl = panel.querySelector(`.st-crop-val[data-side="${side}"]`);
      if (inp && Number(inp.value) !== c[side]) inp.value = String(c[side]);
      if (lbl) lbl.textContent = `${c[side]}%`;
    }
  }

  // Update visual stage overlay & clip-path trim preview
  const mediaEl = document.getElementById('studioMediaEl');
  if (mediaEl) {
    mediaEl.style.clipPath = applyTrim && hasCrop ? `inset(${c.top}% ${c.right}% ${c.bottom}% ${c.left}%)` : '';
  }
  const ov = document.getElementById('stCropOverlay');
  if (ov) {
    ov.classList.toggle('hidden', !hasCrop || applyTrim);
    const t = ov.querySelector('.crop-shade-top');
    const b = ov.querySelector('.crop-shade-bottom');
    const l = ov.querySelector('.crop-shade-left');
    const r = ov.querySelector('.crop-shade-right');
    const k = ov.querySelector('.crop-keep-box');
    if (t) t.style.height = `${c.top}%`;
    if (b) b.style.height = `${c.bottom}%`;
    if (l) { l.style.top = `${c.top}%`; l.style.bottom = `${c.bottom}%`; l.style.width = `${c.left}%`; }
    if (r) { r.style.top = `${c.top}%`; r.style.bottom = `${c.bottom}%`; r.style.width = `${c.right}%`; }
    if (k) { k.style.top = `${c.top}%`; k.style.bottom = `${c.bottom}%`; k.style.left = `${c.left}%`; k.style.right = `${c.right}%`; }
  }
}

function getActiveStudioWatermarks() {
  if (!studioDraft) return [];
  const it = studioDraft.item;
  const whole = (it.watermarks || []).map((w) => ({ ...w, scope: 'whole', _ownerLabel: 'Whole Clip' }));
  const sp = it.splices?.[studioDraft.activeSpliceIdx];
  const spList = sp ? (sp.watermarks || []).map((w) => ({ ...w, scope: 'splice', _ownerLabel: `Splice #${studioDraft.activeSpliceIdx + 1}` })) : [];
  return [...whole, ...spList];
}

function buildWatermarksStageHtml() {
  const all = getActiveStudioWatermarks();
  if (!all.length) return '';
  const showBlend = studioDraft?.wmBlendPreview !== false;
  const showOutline = Boolean(studioDraft?.lassoActive || studioDraft?.pickingCloneWmId);
  const media = typeof document !== 'undefined' ? document.getElementById('studioMediaEl') : null;
  const isIframe = media?.tagName === 'IFRAME';

  const patches = showBlend
    ? all
        .map((w) => {
          const polyPts =
            Array.isArray(w.points) && w.points.length >= 3
              ? w.points.map((p) => `${p.x}% ${p.y}%`).join(', ')
              : `${w.box.x}% ${w.box.y}%, ${w.box.x + w.box.w}% ${w.box.y}%, ${w.box.x + w.box.w}% ${w.box.y + w.box.h}%, ${w.box.x}% ${w.box.y + w.box.h}%`;
          const feather = Math.max(2, Number(w.feather || 8));
          const blurPx = w.blendMode === 'soft_blur_blend' ? Math.round(14 + feather * 1.1) : Math.round(10 + feather * 0.85);
          const coverBg = w.coverColor
            ? `background:${esc(w.coverColor)};opacity:0.93;box-shadow:0 0 ${feather}px ${esc(w.coverColor)};`
            : isIframe
            ? `background:radial-gradient(ellipse at center, rgba(24,27,36,0.88) 45%, rgba(24,27,36,0.58) 100%);`
            : '';
          return `<div class="wm-blend-patch" style="clip-path:polygon(${polyPts});-webkit-clip-path:polygon(${polyPts});backdrop-filter:blur(${blurPx}px) saturate(1.04);-webkit-backdrop-filter:blur(${blurPx}px) saturate(1.04);${coverBg}"></div>`;
        })
        .join('')
    : '';

  const svgShapes = all
    .map((w) => {
      const pts =
        Array.isArray(w.points) && w.points.length >= 3
          ? w.points.map((p) => `${p.x},${p.y}`).join(' ')
          : `${w.box.x},${w.box.y} ${w.box.x + w.box.w},${w.box.y} ${w.box.x + w.box.w},${w.box.y + w.box.h} ${w.box.x},${w.box.y + w.box.h}`;
      const stroke = w.scope === 'splice' ? '#fbbf24' : '#c084fc';
      const cx = w.box.x + w.box.w / 2;
      const cy = w.box.y + w.box.h / 2;
      let cloneOverlay = '';
      if (w.cloneSource && Number.isFinite(w.cloneSource.x)) {
        const sx = w.cloneSource.x;
        const sy = w.cloneSource.y;
        cloneOverlay = `
          <line x1="${sx}" y1="${sy}" x2="${cx}" y2="${cy}" stroke="#4ade80" stroke-width="0.7" stroke-dasharray="1.5,1" />
          <ellipse cx="${sx}" cy="${sy}" rx="${Math.max(2, w.box.w / 2)}" ry="${Math.max(2, w.box.h / 2)}" fill="rgba(74,222,128,0.16)" stroke="#4ade80" stroke-width="0.8" stroke-dasharray="1.2,0.8" />`;
      }
      return `${cloneOverlay}<polygon points="${pts}" fill="${showOutline ? 'rgba(192,132,252,0.20)' : 'rgba(192,132,252,0.06)'}" stroke="${stroke}" stroke-width="${showOutline ? '1.15' : '0.8'}" stroke-dasharray="1.4,1" />`;
    })
    .join('');

  const badges = all
    .map((w, idx) => {
      const stroke = w.scope === 'splice' ? '#fbbf24' : '#c084fc';
      const label = `#${idx + 1} ${w.scope === 'splice' ? `S#${(studioDraft?.activeSpliceIdx ?? 0) + 1}` : 'All'}`;
      const topPct = Math.max(4, Math.min(96, w.box.y));
      const leftPct = Math.max(1, Math.min(82, w.box.x));
      return `<span class="wm-stage-badge" style="position:absolute;left:${leftPct}%;top:${topPct}%;transform:translateY(-100%);background:rgba(15,23,42,0.88);color:#fff;font-size:10px;font-weight:700;padding:1px 5px;border-radius:4px;border:1px solid ${stroke};pointer-events:none;white-space:nowrap;">${esc(label)}</span>`;
    })
    .join('');

  return `${patches}<svg class="wm-svg-overlay" id="stWatermarkSvg" viewBox="0 0 100 100" preserveAspectRatio="none">${svgShapes}</svg>${badges}`;
}

function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-6) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function renderPixelInpaintOverlay() {
  const c = document.getElementById('stWmInpaintCanvas');
  const media = document.getElementById('studioMediaEl');
  const frame = document.getElementById('studioPlayerFrame');
  if (!c || !media || !frame) return;

  const ctx = c.getContext('2d', { willReadFrequently: true });
  const rect = frame.getBoundingClientRect();
  const W = Math.max(100, Math.round(rect.width));
  const H = Math.max(100, Math.round(rect.height));
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  ctx.clearRect(0, 0, W, H);

  const all = getActiveStudioWatermarks();
  c.dataset.pixelPainted = '0';
  if (!all.length || studioDraft?.wmBlendPreview === false) return;
  if (media.tagName !== 'IMG' && media.tagName !== 'VIDEO') return;
  if (media.tagName === 'IMG' && (!media.complete || media.naturalWidth === 0)) return;
  if (media.tagName === 'VIDEO' && media.readyState < 2) return;

  try {
    const tmp = document.createElement('canvas');
    tmp.width = W; tmp.height = H;
    const tCtx = tmp.getContext('2d', { willReadFrequently: true });
    const natW = media.naturalWidth || media.videoWidth || W;
    const natH = media.naturalHeight || media.videoHeight || H;
    const scale = Math.min(W / natW, H / natH);
    const dw = natW * scale;
    const dh = natH * scale;
    const dx = (W - dw) / 2;
    const dy = (H - dh) / 2;
    tCtx.drawImage(media, dx, dy, dw, dh);
    const imgData = tCtx.getImageData(0, 0, W, H);
    const src = imgData.data;
    const out = ctx.createImageData(W, H);
    const dst = out.data;

    for (const w of all) {
      const poly = (Array.isArray(w.points) && w.points.length >= 3
        ? w.points
        : [
            { x: w.box.x, y: w.box.y },
            { x: w.box.x + w.box.w, y: w.box.y },
            { x: w.box.x + w.box.w, y: w.box.y + w.box.h },
            { x: w.box.x, y: w.box.y + w.box.h },
          ]
      ).map((p) => ({ x: (p.x / 100) * W, y: (p.y / 100) * H }));

      const x0 = Math.max(2, Math.floor((w.box.x / 100) * W));
      const y0 = Math.max(2, Math.floor((w.box.y / 100) * H));
      const x1 = Math.min(W - 3, Math.ceil(((w.box.x + w.box.w) / 100) * W));
      const y1 = Math.min(H - 3, Math.ceil(((w.box.y + w.box.h) / 100) * H));

      // Clone-patch transfer OR multi-directional boundary diffusion + grain match
      const hasClone = w.blendMode === 'clone_patch' && w.cloneSource;
      const cloneDx = hasClone ? Math.round(((w.cloneSource.x - (w.box.x + w.box.w / 2)) / 100) * W) : 0;
      const cloneDy = hasClone ? Math.round(((w.cloneSource.y - (w.box.y + w.box.h / 2)) / 100) * H) : 0;

      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          if (!pointInPolygon(px, py, poly)) continue;
          const idx = (py * W + px) * 4;

          if (hasClone) {
            const sx = Math.max(0, Math.min(W - 1, px + cloneDx));
            const sy = Math.max(0, Math.min(H - 1, py + cloneDy));
            const sIdx = (sy * W + sx) * 4;
            dst[idx] = src[sIdx];
            dst[idx + 1] = src[sIdx + 1];
            dst[idx + 2] = src[sIdx + 2];
            dst[idx + 3] = 255;
            continue;
          }

          // Sample 4 directional clean border pixels (2px outside box)
          const lIdx = (py * W + Math.max(0, x0 - 2)) * 4;
          const rIdx = (py * W + Math.min(W - 1, x1 + 2)) * 4;
          const tIdx = (Math.max(0, y0 - 2) * W + px) * 4;
          const bIdx = (Math.min(H - 1, y1 + 2) * W + px) * 4;

          const dl = Math.max(1, px - x0 + 2);
          const dr = Math.max(1, x1 - px + 2);
          const dt = Math.max(1, py - y0 + 2);
          const db = Math.max(1, y1 - py + 2);

          const wl = 1 / (dl * dl), wr = 1 / (dr * dr), wt = 1 / (dt * dt), wb = 1 / (db * db);
          const wSum = wl + wr + wt + wb;
          const grain = ((Math.sin(px * 12.9898 + py * 78.233) * 43758.5453) % 1 - 0.5) * 6;

          dst[idx] = Math.max(0, Math.min(255, Math.round((src[lIdx] * wl + src[rIdx] * wr + src[tIdx] * wt + src[bIdx] * wb) / wSum + grain)));
          dst[idx + 1] = Math.max(0, Math.min(255, Math.round((src[lIdx + 1] * wl + src[rIdx + 1] * wr + src[tIdx + 1] * wt + src[bIdx + 1] * wb) / wSum + grain)));
          dst[idx + 2] = Math.max(0, Math.min(255, Math.round((src[lIdx + 2] * wl + src[rIdx + 2] * wr + src[tIdx + 2] * wt + src[bIdx + 2] * wb) / wSum + grain)));
          dst[idx + 3] = 255;
        }
      }
    }
    ctx.putImageData(out, 0, 0);
    c.dataset.pixelPainted = '1';
  } catch {
    ctx.clearRect(0, 0, W, H);
    c.dataset.pixelPainted = '0';
  }
}

function buildWatermarksListHtml() {
  const all = getActiveStudioWatermarks();
  const media = typeof document !== 'undefined' ? document.getElementById('studioMediaEl') : null;
  const isIframe = media?.tagName === 'IFRAME';
  if (!all.length) {
    return `<div style="font-size:0.75rem;color:var(--muted)">No watermarks lassoed yet. Click <b>🪄 Lasso Watermark</b> and draw (or tap) over any logo/text, then optionally pick <b>📍 Clone Source</b> or tint blend!</div>`;
  }
  const rowsHtml = all
    .map((w, idx) => {
      const bm = w.blendMode || 'content_aware_inpaint';
      const feather = Number(w.feather || 8);
      const picking = studioDraft?.pickingCloneWmId === w.id;
      const coverVal = w.coverColor || '#1e2430';
      return `
      <div class="wm-item-row" data-wm-id="${esc(w.id)}" data-wm-scope="${esc(w.scope)}">
        <div class="wm-row-top">
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <span class="pill" style="${w.scope === 'splice' ? 'color:#fcd34d;background:rgba(245,158,11,0.18)' : ''}">#${idx + 1} · ${esc(w._ownerLabel)}</span>
            <span style="color:var(--muted)">x:${Math.round(w.box.x)}% y:${Math.round(w.box.y)}% (${Math.round(w.box.w)}×${Math.round(w.box.h)}%)</span>
            ${w.cloneSource ? `<span class="pill" style="color:#4ade80;background:rgba(34,197,94,0.16)">🩹 Source ${Math.round(w.cloneSource.x)}%,${Math.round(w.cloneSource.y)}%</span>` : ''}
            ${w.coverColor ? `<span class="pill" style="background:${esc(w.coverColor)};color:#fff">Tint ${esc(w.coverColor)}</span>` : ''}
          </div>
          <button type="button" class="btn btn-sm btn-decline st-wm-del" title="Remove watermark mask">×</button>
        </div>
        <div class="wm-row-controls">
          <select class="st-wm-blend" style="width:auto;padding:4px 7px;font-size:0.72rem">
            <option value="content_aware_inpaint" ${bm === 'content_aware_inpaint' || bm === 'delogo_inpaint' ? 'selected' : ''}>✨ Smart Inpaint + Grain</option>
            <option value="temporal_pixel_clean" ${bm === 'temporal_pixel_clean' ? 'selected' : ''}>🎞️ Temporal Anti-TikTok</option>
            <option value="clone_patch" ${bm === 'clone_patch' ? 'selected' : ''}>🩹 Clone Clean Patch</option>
            <option value="soft_blur_blend" ${bm === 'soft_blur_blend' ? 'selected' : ''}>🫧 Soft Inpaint Blur</option>
          </select>
          <label class="wm-feather-wrap">Feather <input type="range" class="st-wm-feather" min="2" max="24" step="1" value="${feather}" /> <span>${feather}px</span></label>
          <label class="wm-feather-wrap" title="Solid cover tint match for cross-origin embeds">Cover <input type="color" class="st-wm-cover" value="${esc(coverVal)}" style="width:26px;height:22px;padding:0;border:none;background:none;cursor:pointer" /></label>
          ${w.coverColor ? `<button type="button" class="btn btn-sm st-wm-cover-clear" title="Clear cover tint">Clear Tint</button>` : ''}
          <button type="button" class="btn btn-sm st-wm-pick-src ${picking ? 'btn-primary' : ''}" title="Click clean background area to clone onto watermark">${picking ? 'Click Clean Spot...' : '📍 Pick Clone Source'}</button>
        </div>
      </div>`;
    })
    .join('');
  return isIframe
    ? `<div style="font-size:0.71rem;color:var(--muted);margin-bottom:4px">ℹ️ Embedded YouTube/TikTok players show soft cover mask here; true FFmpeg pixel delogo &amp; clone-patch export runs when rendering the episode!</div>${rowsHtml}`
    : rowsHtml;
}

function updateStudioWatermarkUi() {
  if (!studioDraft) return;
  const wrap = document.getElementById('stWmOverlayWrap');
  if (wrap) wrap.innerHTML = buildWatermarksStageHtml();
  const list = document.getElementById('stWmList');
  if (list) list.innerHTML = buildWatermarksListHtml();
  const scope = studioDraft.wmScope === 'splice' && studioDraft.item.mediaType === 'video' ? 'splice' : 'whole';
  const spliceScopeBtn = document.querySelector('.st-wm-scope[data-scope="splice"]');
  if (spliceScopeBtn) spliceScopeBtn.textContent = `✂️ Active Splice #${(studioDraft.activeSpliceIdx || 0) + 1}`;
  document.querySelectorAll('.st-wm-scope').forEach((b) => b.classList.toggle('active', b.dataset.scope === scope));
  const lassoCanvas = document.getElementById('stLassoCanvas');
  const overlayInteractive = Boolean(studioDraft.lassoActive || studioDraft.pickingCloneWmId);
  if (lassoCanvas) lassoCanvas.classList.toggle('hidden', !overlayInteractive);
  const lassoBtn = document.getElementById('stLassoModeBtn');
  if (lassoBtn) {
    lassoBtn.classList.toggle('active', Boolean(studioDraft.lassoActive));
    lassoBtn.textContent = studioDraft.lassoActive ? '🪄 Drawing Lasso (Release to Blend)' : '🪄 Lasso Watermark';
  }
  const panelBtn = document.getElementById('stWmDrawBtn');
  if (panelBtn) {
    panelBtn.classList.toggle('active', Boolean(studioDraft.lassoActive));
    panelBtn.textContent = studioDraft.lassoActive ? 'Cancel Lasso' : '🪄 Draw Watermark Lasso';
  }
  const prevBtn = document.getElementById('stWmPreviewBtn');
  if (prevBtn) {
    const on = studioDraft.wmBlendPreview !== false;
    prevBtn.classList.toggle('btn-primary', on);
    prevBtn.textContent = on ? '✨ Blend Preview On' : '✨ Blend Preview Off';
  }
  renderPixelInpaintOverlay();
}

function buildStudioSpliceRowsHtml(it) {
  return (it.splices || [])
    .map((sp, idx) => {
      const dur = Math.max(1, Math.round(sp.end - sp.start));
      const muted = Boolean(sp.muteAudio);
      return `
        <div class="studio-splice-row ${idx === studioDraft.activeSpliceIdx ? 'active-sp' : ''}" data-sp-idx="${idx}">
          <span class="sp-badge st-select-sp" title="Click to select for Set Start / Set End">#${idx + 1}</span>
          <input type="text" class="sp-start splice-time" value="${esc(formatTimeSec(sp.start))}" title="Start (e.g. 1:25 or 85)" />
          <span style="text-align:center;color:var(--muted)">→</span>
          <input type="text" class="sp-end splice-time" value="${esc(formatTimeSec(sp.end))}" title="End (e.g. 1:40 or 100)" />
          <select class="sp-role" title="Splice role in edit">
            ${SPLICE_ROLES.map((r) => `<option value="${r}" ${sp.role === r ? 'selected' : ''}>${r}</option>`).join('')}
          </select>
          <input type="text" class="sp-note" value="${esc(sp.note || '')}" placeholder="Cut label (${dur}s)..." />
          <button type="button" class="btn btn-sm btn-mute st-sp-mute ${muted ? 'muted' : ''}" data-muted="${muted ? 'true' : 'false'}" title="${muted ? 'Sound Removed (Click to restore)' : 'Remove Sound from this Splice'}">${muted ? '🔇 Muted' : '🔊 Sound'}</button>
          <button type="button" class="btn btn-sm st-sp-play" title="Play splice (${formatTimeSec(sp.start)} → ${formatTimeSec(sp.end)})">▶</button>
          <button type="button" class="btn btn-sm st-sp-dup" title="Duplicate splice">⧉</button>
          <button type="button" class="btn btn-sm st-sp-del" title="Delete splice">×</button>
        </div>`;
    })
    .join('');
}

function buildStudioLinesHtml(it) {
  const spliceSelectOpts = ['all', 'intro', ...(it.splices || []).map((_, i) => `sp_${i + 1}`)];
  return (it.lines || [])
    .map(
      (ln, idx) => `
      <div class="studio-line-row" data-ln-idx="${idx}">
        <select class="ln-splice" title="Attach to splice">
          ${spliceSelectOpts.map((s) => `<option value="${s}" ${ln.targetSplice === s ? 'selected' : ''}>${s === 'all' ? 'All / Main' : s === 'intro' ? 'Hook Intro' : `Splice #${s.replace('sp_', '')}`}</option>`).join('')}
        </select>
        <select class="ln-preset">
          ${PRESETS.map((p) => `<option value="${p}" ${ln.preset === p ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
        <input type="text" class="ln-text" value="${esc(ln.text)}" placeholder="Spoken voiceover or big on-screen caption..." />
        <button type="button" class="btn btn-sm st-ln-speak" title="Test Voice Preview">🔊</button>
        <button type="button" class="btn btn-sm st-ln-up" title="Move Up">↑</button>
        <button type="button" class="btn btn-sm st-ln-down" title="Move Down">↓</button>
        <button type="button" class="btn btn-sm st-ln-del" title="Remove Line">×</button>
      </div>`
    )
    .join('');
}

function updateStudioSplicerUi({ rebuildRows = true } = {}) {
  if (!studioDraft) return;
  const it = studioDraft.item;
  const totalSec = it.mediaType === 'video' ? computeTotalCutSeconds(it.splices) : 0;

  if (rebuildRows) {
    const spList = document.getElementById('stSplicesList');
    if (spList) spList.innerHTML = buildStudioSpliceRowsHtml(it);
    const lnList = document.getElementById('stLinesList');
    if (lnList) lnList.innerHTML = buildStudioLinesHtml(it);
  }
  const track = document.getElementById('studioTimelineTrack');
  if (track) track.innerHTML = buildStudioTimelineBlocksHtml(it);
  const pills = document.getElementById('studioTimelinePills');
  if (pills) pills.innerHTML = buildStudioTimelinePillsHtml(it);
  const activeLbl = document.getElementById('stActiveSpliceNum');
  if (activeLbl) activeLbl.textContent = `#${studioDraft.activeSpliceIdx + 1}`;
  const jumpBtn = document.getElementById('stJumpActiveBtn');
  if (jumpBtn) jumpBtn.textContent = `▶ Play Splice #${studioDraft.activeSpliceIdx + 1}`;
  const totalPill = document.getElementById('stTotalOutputPill');
  if (totalPill) {
    totalPill.textContent = `Total Output: ${totalSec}s (${(it.splices || []).length} cut${(it.splices || []).length === 1 ? '' : 's'})`;
  }
  const dirtyPill = document.getElementById('stUnsavedPill');
  if (dirtyPill) dirtyPill.classList.toggle('hidden', !studioDraft.dirty);
  updateStudioCropUi();
  updateStudioWatermarkUi();
}

function updateStudioLinesUi() {
  if (!studioDraft) return;
  const it = studioDraft.item;
  const lnList = document.getElementById('stLinesList');
  if (lnList) lnList.innerHTML = buildStudioLinesHtml(it);
  const subBtn = document.querySelector('.subtab[data-subtab="voice"]');
  if (subBtn) subBtn.textContent = `🎙️ Voice & Script (${(it.lines || []).length})`;
}

function renderStudioTab() {
  ensureStudioDraft();
  const it = studioDraft.item;
  const isPh = langMode === 'ph';
  const humors = modeHumors();
  const styles = isPh
    ? ['video_clip', 'pinoy_fast_cut', 'pinoy_subtitled_clip', 'pinoy_reaction_duet', 'split_screen_reaction']
    : ['crop_reveal', 'comment_chain', 'text_reveal', 'cursed_cutaway', 'video_clip', 'split_screen_reaction'];

  const listForNav =
    studioDraft.sourceKind === 'queue'
      ? modeQueue()
      : studioDraft.sourceKind === 'approved'
      ? modeApproved()
      : studioDraft.sourceKind === 'declined'
      ? modeDeclined()
      : [];
  const navIdx = listForNav.findIndex((x) => x.id === studioDraft.originalId);

  const aspectCls =
    studioDraft.aspectPreview === '9:16'
      ? 'aspect-9x16'
      : studioDraft.aspectPreview === '16:9'
      ? 'aspect-16x9'
      : '';
  const cropCls =
    it.mediaType === 'image' && studioDraft.cropZone === 'top'
      ? 'crop-top'
      : it.mediaType === 'image' && studioDraft.cropZone === 'bottom'
      ? 'crop-bottom'
      : '';

  const totalSec = it.mediaType === 'video' ? computeTotalCutSeconds(it.splices) : 0;
  const timelineBlocksHtml = buildStudioTimelineBlocksHtml(it);
  const spliceRowsHtml = buildStudioSpliceRowsHtml(it);

  const quickChips = (isPh ? QUICK_COMMENTS_PH : QUICK_COMMENTS_EN)
    .map((c) => `<button type="button" class="prompt-chip st-add-chip" data-chip="${esc(c)}">+ ${esc(c)}</button>`)
    .join('');

  const linesHtml = buildStudioLinesHtml(it);

  const sourceBadgeMap = {
    queue: 'QUEUE ITEM',
    approved: `APPROVED · EPISODE ${currentTrack().activeEpisode?.number || 1}`,
    declined: 'DECLINED ITEM',
    new_link: 'NEW / PASTED LINK',
  };

  return `
    <div class="studio-shell" id="studioShell">
      <div class="studio-topbar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="pill">${esc(sourceBadgeMap[studioDraft.sourceKind] || 'STUDIO')}</span>
          <span class="pill p-${esc(it.platform)}">${esc(it.platform)} · ${esc(it.subsource || '')}</span>
          ${it.mediaType === 'video' ? `<span class="pill video" id="stTotalOutputPill">Total Output: ${totalSec}s (${(it.splices || []).length} cut${(it.splices || []).length === 1 ? '' : 's'})</span>` : ''}
          <span id="stUnsavedPill" class="ep-save-state unsaved ${studioDraft.dirty ? '' : 'hidden'}">Unsaved Studio Edits ●</span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          ${
            listForNav.length > 1
              ? `<button type="button" class="btn btn-sm" id="stPrevItemBtn" ${navIdx <= 0 ? 'disabled' : ''}>← Prev</button>
                 <span style="font-size:0.75rem;color:var(--muted)">${navIdx + 1} / ${listForNav.length}</span>
                 <button type="button" class="btn btn-sm" id="stNextItemBtn" ${navIdx < 0 || navIdx >= listForNav.length - 1 ? 'disabled' : ''}>Next →</button>`
              : ''
          }
          <button type="button" class="btn btn-sm" id="stNewBlankBtn">+ New Link</button>
        </div>
      </div>

      <div class="studio-url-bar">
        <input id="stUrlInput" type="url" value="${esc(it.mediaUrl || it.sourceUrl || '')}" placeholder="Paste any YouTube / TikTok / Facebook / IG / X / direct MP4 or Image URL..." />
        <button type="button" id="stInspectBtn" class="btn btn-sm">Load Preview 🔍</button>
        ${it.sourceUrl ? `<a class="btn btn-sm" href="${esc(it.sourceUrl)}" target="_blank">Open Source ↗</a>` : '<span></span>'}
        <select id="stMediaTypeSel" style="width:auto">
          <option value="video" ${it.mediaType === 'video' ? 'selected' : ''}>Video Mode</option>
          <option value="image" ${it.mediaType === 'image' ? 'selected' : ''}>Image Mode</option>
        </select>
      </div>

      <div class="studio-grid">
        <!-- LEFT VISUAL STAGE -->
        <div class="studio-stage">
          <div class="stage-toolbar">
            <div class="seg-group" title="Simulate target video frame">
              <button type="button" class="seg-btn st-aspect ${studioDraft.aspectPreview === 'orig' ? 'active' : ''}" data-aspect="orig">Original</button>
              <button type="button" class="seg-btn st-aspect ${studioDraft.aspectPreview === '9:16' ? 'active' : ''}" data-aspect="9:16">9:16 Reels</button>
              <button type="button" class="seg-btn st-aspect ${studioDraft.aspectPreview === '16:9' ? 'active' : ''}" data-aspect="16:9">16:9 Comp</button>
            </div>
            ${
              it.mediaType === 'image'
                ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                    <div class="seg-group" title="Simulate Crop-Reveal">
                      <button type="button" class="seg-btn st-crop ${studioDraft.cropZone === 'full' ? 'active' : ''}" data-crop="full">Full Card</button>
                      <button type="button" class="seg-btn st-crop ${studioDraft.cropZone === 'top' ? 'active' : ''}" data-crop="top">Top Setup</button>
                      <button type="button" class="seg-btn st-crop ${studioDraft.cropZone === 'bottom' ? 'active' : ''}" data-crop="bottom">Bottom Punch</button>
                    </div>
                    <button type="button" id="stLassoModeBtn" class="btn btn-sm btn-lasso ${studioDraft.lassoActive ? 'active' : ''}">🪄 Lasso Watermark</button>
                    <button type="button" id="stWmPreviewBtn" class="btn btn-sm ${studioDraft.wmBlendPreview !== false ? 'btn-primary' : ''}">✨ ${studioDraft.wmBlendPreview !== false ? 'Blend Preview On' : 'Blend Preview Off'}</button>
                  </div>`
                : `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                    <div class="seg-group" title="Preview Speed">
                      ${[0.75, 1, 1.25, 1.5, 2].map((r) => `<button type="button" class="seg-btn st-rate ${studioDraft.playbackRate === r ? 'active' : ''}" data-rate="${r}">${r}x</button>`).join('')}
                    </div>
                    <button type="button" id="stCropPreviewTrimBtn" class="btn btn-sm ${studioDraft.cropPreviewTrim ? 'btn-primary' : ''}" title="Toggle live cropped watermark removal preview">✂️ ${studioDraft.cropPreviewTrim ? 'Cropped View On' : 'Preview Crop'}</button>
                    <button type="button" id="stLassoModeBtn" class="btn btn-sm btn-lasso ${studioDraft.lassoActive ? 'active' : ''}">🪄 Lasso Watermark</button>
                    <button type="button" id="stWmPreviewBtn" class="btn btn-sm ${studioDraft.wmBlendPreview !== false ? 'btn-primary' : ''}">✨ ${studioDraft.wmBlendPreview !== false ? 'Blend Preview On' : 'Blend Preview Off'}</button>
                  </div>`
            }
          </div>

          <div class="stage-canvas-wrap">
            <div class="stage-frame ${aspectCls} ${cropCls}" id="studioPlayerFrame">
              ${
                it.mediaUrl
                  ? renderPlayerHtml(it, it.mediaUrl, it.title, 'studioMediaEl')
                  : '<div style="color:var(--muted);padding:40px;text-align:center;font-size:0.86rem">Paste any URL above or pick a meme/video card to load it in the Studio stage.</div>'
              }
              <div class="safe-zone-guide">
                <div class="safe-zone-top"></div>
                <div class="safe-zone-bottom"></div>
              </div>
              ${buildCropOverlayHtml(it.splices?.[studioDraft.activeSpliceIdx], studioDraft.cropPreviewTrim)}
              <canvas id="stWmInpaintCanvas" class="wm-inpaint-canvas"></canvas>
              <div id="stWmOverlayWrap" class="wm-overlay-wrap">${buildWatermarksStageHtml()}</div>
              <canvas id="stLassoCanvas" class="lasso-canvas ${studioDraft.lassoActive ? '' : 'hidden'}"></canvas>
              <div id="stCutawayBadge" class="cutaway-pip-badge ${!it.reactionCutaway || it.reactionCutaway === 'none' ? 'hidden' : ''}">Cutaway: ${esc(it.reactionCutaway)} (${esc(it.cutawayPlacement)})</div>
            </div>
          </div>

          ${
            it.mediaType === 'video'
              ? `<div class="timeline-panel">
                  <div class="timeline-head">
                    <span>✂️ Active Splice: <b id="stActiveSpliceNum">#${studioDraft.activeSpliceIdx + 1}</b></span>
                    <span id="studioClockLabel">${it.videoProvider === 'direct_mp4' || it.videoProvider === 'youtube' ? 'Playhead: 0:00' : 'Type timestamps in Splices below'}</span>
                  </div>
                  <div class="timeline-track" id="studioTimelineTrack">${timelineBlocksHtml}</div>
                  <div class="timeline-pills" id="studioTimelinePills">${buildStudioTimelinePillsHtml(it)}</div>
                  <div class="timeline-controls">
                    <button type="button" class="btn btn-sm" id="stMarkStartBtn">[ Set Start ]</button>
                    <button type="button" class="btn btn-sm" id="stMarkEndBtn">[ Set End ]</button>
                    <button type="button" class="btn btn-sm" id="stJumpActiveBtn">▶ Play Splice #${studioDraft.activeSpliceIdx + 1}</button>
                    <button type="button" class="btn btn-sm" id="stSplitSpliceBtn">⫶ Split Active x2</button>
                  </div>
                </div>`
              : `<div class="timeline-panel">
                  <div class="timeline-head">
                    <span>🖼️ Image Reveal Mode: <b>${esc(it.revealMode)}</b></span>
                    <span>Transition: <b>${esc(it.transitionStyle)}</b></span>
                  </div>
                  <p style="margin:0;font-size:0.75rem;color:var(--muted)">Use <b>Top Setup / Bottom Punch</b> above to verify progressive crop reveals, and attach voice lines in the Voice &amp; Script tab.</p>
                </div>`
          }
        </div>

        <!-- RIGHT INSPECTOR -->
        <div class="studio-inspector">
          <div class="studio-subtabs">
            <button type="button" class="subtab ${studioDraft.subtab === 'clip' ? 'active' : ''}" data-subtab="clip">✂️ Clip &amp; Splices</button>
            <button type="button" class="subtab ${studioDraft.subtab === 'fx' ? 'active' : ''}" data-subtab="fx">🎨 Edit, FX &amp; Prompt</button>
            <button type="button" class="subtab ${studioDraft.subtab === 'voice' ? 'active' : ''}" data-subtab="voice">🎙️ Voice &amp; Script (${(it.lines || []).length})</button>
          </div>

          <!-- SUBTAB 1: CLIP & SPLICES -->
          <div class="${studioDraft.subtab === 'clip' ? '' : 'hidden'}" id="stPaneClip">
            <label class="field" style="margin-bottom:10px">Clip / Episode Entry Title
              <input id="stTitleInput" type="text" value="${esc(it.title || '')}" placeholder="Give this clip a descriptive title..." />
            </label>

            <div class="fields">
              <label class="field">${isPh ? 'Pinoy Humor Style' : 'Humor Archetype'}
                <select id="stArchetypeSel">
                  ${humors.map((h) => `<option value="${esc(h.id)}" ${it.archetype === h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}
                </select>
              </label>
              <label class="field">Edit Style
                <select id="stRevealSel">
                  ${styles.map((r) => `<option value="${r}" ${it.revealMode === r ? 'selected' : ''}>${r}</option>`).join('')}
                </select>
              </label>
              <label class="field">Target Format
                <select id="stFormatSel">
                  ${['both', '9:16', '16:9'].map((f) => `<option value="${f}" ${it.formatTarget === f ? 'selected' : ''}>${f}</option>`).join('')}
                </select>
              </label>
            </div>

            ${
              it.mediaType === 'video'
                ? `<div class="splices-section" style="margin-top:8px">
                    <div class="section-head">
                      <span>✂️ Multi-Splice Cut List (click # to target Mark In/Out &amp; Crop)</span>
                      <button type="button" id="stAddSpliceBtn" class="btn btn-sm">+ Add Splice</button>
                    </div>
                    <div id="stSplicesList" class="splices-list">${spliceRowsHtml}</div>
                  </div>
                  <div class="cropper-panel" id="stCropBoxPanel">
                    <div class="section-head" style="margin-bottom:2px">
                      <span>🖼️ Crop Active Splice <b id="stCropSpliceNum">#${studioDraft.activeSpliceIdx + 1}</b> (Remove Watermarks / Unwanted Edges)</span>
                    </div>
                    <div class="crop-presets">
                      <button type="button" class="btn btn-sm st-crop-preset" data-top="0" data-bottom="0" data-left="0" data-right="0">Full (0%)</button>
                      <button type="button" class="btn btn-sm st-crop-preset" data-top="12" data-bottom="16" data-left="0" data-right="0">No TikTok/Reels WM</button>
                      <button type="button" class="btn btn-sm st-crop-preset" data-top="14" data-bottom="0" data-left="0" data-right="0">Cut Top 14%</button>
                      <button type="button" class="btn btn-sm st-crop-preset" data-top="0" data-bottom="16" data-left="0" data-right="0">Cut Bottom 16%</button>
                      <button type="button" class="btn btn-sm st-crop-preset" data-top="0" data-bottom="0" data-left="12" data-right="12">Trim Sides 12%</button>
                    </div>
                    <div class="crop-sliders">
                      ${['top', 'bottom', 'left', 'right'].map((side) => {
                        const val = normalizeCropObj(it.splices?.[studioDraft.activeSpliceIdx]?.crop)[side];
                        return `<label class="crop-slider-row">
                          <span style="display:flex;justify-content:space-between"><span>Trim ${side.toUpperCase()}</span><span class="st-crop-val" data-side="${side}">${val}%</span></span>
                          <input type="range" class="st-crop-slider" data-side="${side}" min="0" max="42" step="1" value="${val}" />
                        </label>`;
                      }).join('')}
                    </div>
                  </div>`
                : `<div class="panel" style="margin-top:8px;margin-bottom:0">
                    <h3 style="margin:0 0 6px;font-size:0.9rem">Image Crop &amp; Reveal Framing</h3>
                    <div class="fields" style="margin-bottom:0">
                      <label class="field">Crop Framing
                        <select id="stCropModeSel">
                          ${['full', 'top_setup_then_bottom', 'center_punch_zoom', 'blur_pad_9x16'].map((c) => `<option value="${c}" ${it.cropMode === c ? 'selected' : ''}>${c}</option>`).join('')}
                        </select>
                      </label>
                    </div>
                  </div>`
            }
            <div class="wm-panel" id="stWatermarkPanel">
              <div class="section-head" style="margin-bottom:2px">
                <span>🪄 Remove Watermark (Lasso &amp; Blend Away)</span>
                <div style="display:flex;gap:5px;flex-wrap:wrap">
                  <button type="button" id="stWmDrawBtn" class="btn btn-sm btn-lasso ${studioDraft.lassoActive ? 'active' : ''}">🪄 Draw Watermark Lasso</button>
                  <button type="button" id="stWmClearBtn" class="btn btn-sm">Clear</button>
                </div>
              </div>
              ${
                it.mediaType === 'video'
                  ? `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:0.74rem;color:var(--muted)">
                      <span>Apply lasso to:</span>
                      <div class="seg-group">
                        <button type="button" class="seg-btn st-wm-scope ${studioDraft.wmScope !== 'splice' ? 'active' : ''}" data-scope="whole">🎞️ Whole Clip</button>
                        <button type="button" class="seg-btn st-wm-scope ${studioDraft.wmScope === 'splice' ? 'active' : ''}" data-scope="splice">✂️ Active Splice #${studioDraft.activeSpliceIdx + 1}</button>
                      </div>
                    </div>`
                  : ''
              }
              <div id="stWmList" class="wm-list">${buildWatermarksListHtml()}</div>
            </div>
          </div>

          <!-- SUBTAB 2: EDIT, FX & DIRECTION -->
          <div class="${studioDraft.subtab === 'fx' ? '' : 'hidden'}" id="stPaneFx">
            <div class="fields">
              <label class="field">Transition Style
                <select id="stTransitionSel">
                  ${TRANSITIONS.map((t) => `<option value="${t}" ${it.transitionStyle === t ? 'selected' : ''}>${t}</option>`).join('')}
                </select>
              </label>
              <label class="field">Caption Style
                <select id="stCaptionSel">
                  ${CAPTION_STYLES.map((c) => `<option value="${c}" ${it.captionStyle === c ? 'selected' : ''}>${c}</option>`).join('')}
                </select>
              </label>
              <label class="field">Reaction Cutaway
                <select id="stCutawaySel">
                  ${['none', 'elon_stare', 'uncanny_cat', 'stretched_mouth', 'blind_sage', 'bishop_piece'].map((c) => `<option value="${c}" ${it.reactionCutaway === c ? 'selected' : ''}>${c}</option>`).join('')}
                </select>
              </label>
              <label class="field">Cutaway Placement
                <select id="stCutawayPlaceSel">
                  ${['after_punchline', 'pip_corner', 'split_screen', 'mid_reaction'].map((p) => `<option value="${p}" ${it.cutawayPlacement === p ? 'selected' : ''}>${p}</option>`).join('')}
                </select>
              </label>
            </div>

            <div style="margin-bottom:10px">
              <div class="section-head"><span>🎥 Visual FX &amp; Pacing Flags</span></div>
              <div class="tag-cloud" id="stFxCloud">
                ${VISUAL_FX_TAGS.map((t) => `<span class="toggle-pill st-fx-pill ${it.fxTags.includes(t) ? 'active' : ''}" data-tag="${t}">${t}</span>`).join('')}
              </div>
            </div>

            <div style="margin-bottom:10px">
              <div class="section-head"><span>🔊 Sound Effects Pack</span></div>
              <div class="tag-cloud" id="stSfxCloud">
                ${SFX_TAGS.map((t) => `<span class="toggle-pill st-sfx-pill ${it.sfxTags.includes(t) ? 'active' : ''}" data-tag="${t}">${t}</span>`).join('')}
              </div>
            </div>

            <div class="comment-box" style="margin-bottom:0">
              <label class="field">💬 Comment / Director Instructions for Antigravity Editor
                <textarea id="stCommentInput" rows="3" placeholder="Tell the editor exactly how to cut, zoom, caption, or react to this clip...">${esc(it.userComment || '')}</textarea>
              </label>
              <div class="tag-cloud" style="margin-top:6px">${quickChips}</div>
            </div>
          </div>

          <!-- SUBTAB 3: VOICE & SCRIPT -->
          <div class="${studioDraft.subtab === 'voice' ? '' : 'hidden'}" id="stPaneVoice">
            <div class="section-head">
              <span>🎙️ Dialogue, Narration &amp; Voice Synthesis Lines</span>
              <div style="display:flex;gap:6px">
                <button type="button" id="stAutoLineBtn" class="btn btn-sm">✨ Auto Hook</button>
                <button type="button" id="stAddLineBtn" class="btn btn-sm">+ Add Line</button>
              </div>
            </div>
            <div id="stLinesList" class="lines">${linesHtml}</div>
          </div>
        </div>
      </div>

      <div class="studio-footer">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" id="stBackBtn">← Back to ${esc(studioDraft.sourceKind === 'new_link' ? 'Queue' : studioDraft.sourceKind)}</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${studioDraft.sourceKind !== 'approved' ? `<button type="button" class="btn btn-sm" id="stSaveQueueBtn">${studioDraft.sourceKind === 'new_link' ? '+ Send to Queue' : 'Save In Queue 💾'}</button>` : ''}
          ${studioDraft.sourceKind !== 'declined' ? `<button type="button" class="btn btn-decline btn-sm" id="stDeclineBtn">Decline ✕</button>` : `<button type="button" class="btn btn-sm" id="stSaveDeclinedBtn">Save Declined Edits 💾</button>`}
          ${studioDraft.sourceKind === 'approved' ? `<button type="button" class="btn btn-approve" id="stSaveApprovedBtn">Save Episode Clip Edits ✓</button>` : `<button type="button" class="btn btn-approve" id="stApproveBtn">Save &amp; Approve to Episode ${currentTrack().activeEpisode?.number || 1} ✓</button>`}
        </div>
      </div>
    </div>`;
}

function syncStudioDraftFromDom() {
  if (!studioDraft) return;
  const shell = document.getElementById('studioShell');
  if (!shell) return;
  const it = studioDraft.item;
  const titleEl = document.getElementById('stTitleInput');
  if (titleEl) it.title = titleEl.value.trim();
  const urlEl = document.getElementById('stUrlInput');
  if (urlEl && urlEl.value.trim()) {
    it.mediaUrl = urlEl.value.trim();
    it.sourceUrl = it.sourceUrl || urlEl.value.trim();
  }
  const archEl = document.getElementById('stArchetypeSel');
  if (archEl) it.archetype = archEl.value;
  const revEl = document.getElementById('stRevealSel');
  if (revEl) it.revealMode = revEl.value;
  const fmtEl = document.getElementById('stFormatSel');
  if (fmtEl) it.formatTarget = fmtEl.value;
  const cropEl = document.getElementById('stCropModeSel');
  if (cropEl) it.cropMode = cropEl.value;
  const transEl = document.getElementById('stTransitionSel');
  if (transEl) it.transitionStyle = transEl.value;
  const capEl = document.getElementById('stCaptionSel');
  if (capEl) it.captionStyle = capEl.value;
  const cutEl = document.getElementById('stCutawaySel');
  if (cutEl) it.reactionCutaway = cutEl.value;
  const placeEl = document.getElementById('stCutawayPlaceSel');
  if (placeEl) it.cutawayPlacement = placeEl.value;
  const comEl = document.getElementById('stCommentInput');
  if (comEl) it.userComment = comEl.value.trim();
  const splicesList = document.getElementById('stSplicesList');
  if (splicesList && it.mediaType === 'video') {
    it.splices = readSplicesFrom(splicesList);
    if (it.splices.length) {
      it.clipStart = it.splices[0].start;
      it.clipEnd = it.splices[0].end;
    }
  }
  const linesList = document.getElementById('stLinesList');
  if (linesList) it.lines = readLinesFrom(linesList);
  it.playbackRate = studioDraft.playbackRate;
}

window.addEventListener('message', (event) => {
  if (!event.origin || !event.origin.includes('youtube.com')) return;
  try {
    const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
    if (data?.event === 'infoDelivery' && data.info) {
      ytLiveState.connected = true;
      if (typeof data.info.currentTime === 'number') ytLiveState.time = data.info.currentTime;
      if (typeof data.info.duration === 'number' && data.info.duration > 0) {
        const prevDur = ytLiveState.duration;
        ytLiveState.duration = data.info.duration;
        if (studioDraft?.item) studioDraft.item.durationSec = Math.max(studioDraft.item.durationSec || 60, Math.round(data.info.duration));
        if (!prevDur && studioDraft) updateStudioSplicerUi({ rebuildRows: false });
      }
      if (studioPreviewStopAt !== null && ytLiveState.time >= studioPreviewStopAt) {
        const stopAt = studioPreviewStopAt;
        studioPreviewStopAt = null;
        const vid = document.getElementById('studioMediaEl');
        if (vid && vid.tagName === 'IFRAME') sendYtCommand(vid, 'pauseVideo', []);
        showToast(`Reached splice end (${formatTimeSec(stopAt)})`);
      }
    }
  } catch {}
});

function attachVideoClockIfAvailable() {
  if (videoClockTimer) clearInterval(videoClockTimer);
  ytLiveState = { time: 0, duration: 0, connected: false };
  studioPreviewStopAt = null;
  if (ytPlayer) {
    try { ytPlayer.destroy(); } catch {}
    ytPlayer = null;
    ytPlayerReady = false;
  }

  const vid = document.getElementById('studioMediaEl');
  if (!vid) return;

  if (vid.tagName === 'IMG') {
    if (vid.complete && vid.naturalWidth > 0) renderPixelInpaintOverlay();
    else vid.addEventListener('load', () => renderPixelInpaintOverlay(), { once: true });
    return;
  }

  if (vid.tagName === 'VIDEO') {
    vid.playbackRate = studioDraft?.playbackRate || 1;
    vid.addEventListener('loadeddata', () => renderPixelInpaintOverlay());
    vid.addEventListener('seeked', () => renderPixelInpaintOverlay());
    if (vid.readyState >= 2) renderPixelInpaintOverlay();
    videoClockTimer = setInterval(() => {
      const lbl = document.getElementById('studioClockLabel');
      const head = document.getElementById('studioPlayhead');
      if (!lbl || !document.body.contains(vid)) {
        clearInterval(videoClockTimer);
        return;
      }
      if (getActiveStudioWatermarks().length > 0 && !vid.paused) renderPixelInpaintOverlay();
      const curTime = vid.currentTime || 0;
      if (Number.isFinite(vid.duration) && studioDraft?.item) {
        studioDraft.item.durationSec = Math.round(vid.duration);
      }
      lbl.textContent = `Playhead: ${formatClock(curTime)} / ${Number.isFinite(vid.duration) ? formatClock(vid.duration) : '?:??'}`;
      if (!isScrubbingTimeline && head && studioDraft?.item) {
        const max = getStudioTimelineMax(studioDraft.item);
        const pct = Math.min(100, (curTime / max) * 100).toFixed(2);
        head.style.left = `${pct}%`;
        const knob = document.getElementById('studioTimelineKnob');
        const fill = document.getElementById('studioTimelineFill');
        if (knob) knob.style.left = `${pct}%`;
        if (fill) fill.style.width = `${pct}%`;
      }
      if (studioPreviewStopAt !== null && curTime >= studioPreviewStopAt && !vid.paused) {
        const stopAt = studioPreviewStopAt;
        studioPreviewStopAt = null;
        vid.pause();
        showToast(`Reached splice end (${formatTimeSec(stopAt)})`);
      }
    }, 200);
    return;
  }

  if (vid.tagName === 'IFRAME' && vid.src.includes('youtube.com/embed')) {
    loadYouTubeApi().then((YT) => {
      if (!YT || !document.body.contains(vid)) return;
      try {
        ytPlayer = new YT.Player(vid, {
          events: {
            onReady: () => {
              ytPlayerReady = true;
              ytLiveState.connected = true;
              try {
                const dur = ytPlayer.getDuration?.() || 0;
                if (dur > 0) {
                  ytLiveState.duration = dur;
                  if (studioDraft?.item) {
                    studioDraft.item.durationSec = Math.max(studioDraft.item.durationSec || 60, Math.round(dur));
                    updateStudioSplicerUi({ rebuildRows: false });
                  }
                }
                if (studioDraft?.playbackRate && studioDraft.playbackRate !== 1) {
                  ytPlayer.setPlaybackRate?.(studioDraft.playbackRate);
                }
              } catch {}
            },
          },
        });
      } catch {}
    });

    videoClockTimer = setInterval(() => {
      const lbl = document.getElementById('studioClockLabel');
      const head = document.getElementById('studioPlayhead');
      if (!lbl || !document.body.contains(vid)) {
        clearInterval(videoClockTimer);
        return;
      }

      if (ytPlayer && ytPlayerReady && typeof ytPlayer.getCurrentTime === 'function') {
        try {
          const t = ytPlayer.getCurrentTime();
          const d = ytPlayer.getDuration?.() || ytLiveState.duration;
          if (typeof t === 'number' && !Number.isNaN(t)) ytLiveState.time = t;
          if (typeof d === 'number' && d > 0) {
            const prev = ytLiveState.duration;
            ytLiveState.duration = d;
            if (studioDraft?.item) studioDraft.item.durationSec = Math.max(studioDraft.item.durationSec || 60, Math.round(d));
            if (!prev && studioDraft) updateStudioSplicerUi({ rebuildRows: false });
          }
          if (studioPreviewStopAt !== null && ytLiveState.time >= studioPreviewStopAt) {
            const stopAt = studioPreviewStopAt;
            studioPreviewStopAt = null;
            ytPlayer.pauseVideo?.();
            showToast(`Reached splice end (${formatTimeSec(stopAt)})`);
          }
        } catch {}
      }

      const curTime = ytLiveState.time || 0;
      const totTime = ytLiveState.duration || 0;
      if (!isScrubbingTimeline) {
        lbl.textContent =
          ytPlayerReady || ytLiveState.connected
            ? `Playhead: ${formatClock(curTime)} / ${totTime ? formatClock(totTime) : '?:??'}`
            : 'Loading player API...';
        if (head && studioDraft?.item) {
          const max = getStudioTimelineMax(studioDraft.item);
          const pct = Math.min(100, (curTime / max) * 100).toFixed(2);
          head.style.left = `${pct}%`;
          const knob = document.getElementById('studioTimelineKnob');
          const fill = document.getElementById('studioTimelineFill');
          if (knob) knob.style.left = `${pct}%`;
          if (fill) fill.style.width = `${pct}%`;
        }
      }
    }, 250);
  }
}

// ---------------- RENDER CARDS & TABS ----------------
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
          <span>✂️ Splices (<span class="card-splices-count">${splices.length}</span>) · <code>MM:SS</code> or sec</span>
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

  let actionButtons = `<button type="button" class="btn btn-primary btn-sm do-open-studio">Open in Studio 🎛️</button>`;
  if (tabKind === 'queue') {
    actionButtons += `
      <button type="button" class="btn btn-sm add-line">+ Line</button>
      <button type="button" class="btn btn-decline do-decline">Decline ✕</button>
      <button type="button" class="btn btn-approve do-approve">Approve ${isPh ? 'Pinoy Clip' : 'for Edit'} ✓</button>`;
  } else if (tabKind === 'approved') {
    actionButtons += `
      <button type="button" class="btn btn-sm add-line">+ Line</button>
      <button type="button" class="btn btn-approve btn-sm do-save-approved">Save Edits ✓</button>
      <button type="button" class="btn btn-decline btn-sm do-remove">Remove</button>`;
  } else {
    actionButtons += `
      <button type="button" class="btn btn-sm do-restore">Restore to Queue ↺</button>
      <button type="button" class="btn btn-approve btn-sm do-approve-declined">Approve Anyway ✓</button>
      <button type="button" class="btn btn-decline btn-sm do-delete-declined">Delete Permanently ✕</button>`;
  }

  return `
    <div class="card" data-id="${esc(item.id)}">
      ${renderCardMedia(item)}
      <div>
        <div class="meta">
          <span class="pill ${item.mediaType === 'video' ? 'video' : ''}">${esc((item.mediaType || 'video').toUpperCase())}</span>
          <span class="pill p-${esc(item.platform)}">${esc(item.platform)} · ${esc(item.subsource || '')}</span>
          ${item.addedByLink ? '<span class="pill">PASTED LINK</span>' : ''}
          ${(item.fxTags || []).length ? `<span class="pill">FX: ${item.fxTags.length}</span>` : ''}
          ${(item.sfxTags || []).length ? `<span class="pill">SFX: ${item.sfxTags.length}</span>` : ''}
          ${((item.watermarks || []).length || (item.splices || []).some((s) => (s.watermarks || []).length)) ? `<span class="pill">🪄 Watermarks: ${(item.watermarks || []).length + (item.splices || []).reduce((a, s) => a + (s.watermarks?.length || 0), 0)}</span>` : ''}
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
                  ? ['video_clip', 'pinoy_fast_cut', 'pinoy_subtitled_clip', 'pinoy_reaction_duet', 'split_screen_reaction']
                      .map((r) => `<option value="${r}" ${item.revealMode === r ? 'selected' : ''}>${r}</option>`)
                      .join('')
                  : ['crop_reveal', 'comment_chain', 'text_reveal', 'cursed_cutaway', 'video_clip', 'split_screen_reaction']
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
            <textarea class="f-user-comment" placeholder="Tell me what you want on this specific clip/img...">${esc(item.userComment || '')}</textarea>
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

function renderEpisodesTab() {
  const track = currentTrack();
  const saved = [...(track.savedEpisodes || [])].sort((a, b) => b.number - a.number);
  const active = track.activeEpisode;
  const activeNum = active?.number || getNextEpNumClient(track);

  const headerPanel = `
    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div>
          <h2 style="margin:0 0 4px">${langMode === 'ph' ? '🇵🇭 Pinoy Episodes Archive' : '🇺🇸 EN Episodes Archive'}</h2>
          <p style="margin:0">Active Draft: <b>Episode ${activeNum} - ${esc(active?.customSummary ? active.summary : generateLocalSummary(modeApproved()))}</b> (${modeApproved().length} clips, ${active?.saved ? 'Saved' : 'Unsaved'})</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-approve btn-sm" id="epTabSaveBtn">Save Active Episode 💾</button>
          <button type="button" class="btn btn-sm" id="epTabNewBtn">+ Start New Episode</button>
        </div>
      </div>
    </div>`;

  if (!saved.length) {
    return `${headerPanel}<div class="empty">No saved ${langMode === 'ph' ? 'Pinoy' : 'EN'} episodes yet. Approve clips and click <b>Save Episode 💾</b> to compile Episode 1!</div>`;
  }

  const cards = saved
    .map((ep) => {
      const isCurrent = active?.id === ep.id;
      const previewTitles = (ep.items || []).slice(0, 4).map((x) => `• ${esc(x.title)}`).join('<br/>');
      return `
        <div class="episode-card ${isCurrent ? 'current-ep' : ''}" data-ep-id="${esc(ep.id)}">
          <div>
            <div class="meta">
              <span class="pill">EPISODE ${ep.number}</span>
              <span class="pill video">${ep.itemCount} clips · ${ep.spliceCount || ep.itemCount} splices</span>
              ${isCurrent ? '<span class="ep-save-state saved">Active</span>' : ''}
            </div>
            <h3>${esc(ep.name)}</h3>
            <div style="font-size:0.75rem;color:var(--muted);margin-bottom:8px">Saved ${esc(new Date(ep.savedAt || ep.updatedAt).toLocaleString())}</div>
            <div style="font-size:0.78rem;color:var(--muted);line-height:1.45">${previewTitles || 'No clips recorded'}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary btn-sm ep-load-btn">Load in Editor</button>
            <button type="button" class="btn btn-sm ep-rename-btn">Rename</button>
            <button type="button" class="btn btn-sm ep-export-btn">Export JSON</button>
            <button type="button" class="btn btn-decline btn-sm ep-del-btn">Delete</button>
          </div>
        </div>`;
    })
    .join('');

  return `${headerPanel}<div class="episodes-grid">${cards}</div>`;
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
  const hero = document.getElementById('heroConsole');
  hero.classList.toggle('hidden', activeTab === 'studio' || activeTab === 'episodes');

  const el = document.getElementById('content');
  if (activeTab === 'studio') {
    el.innerHTML = renderStudioTab();
    attachVideoClockIfAvailable();
    return;
  }
  if (activeTab === 'episodes') {
    el.innerHTML = renderEpisodesTab();
    return;
  }
  if (activeTab === 'humors') {
    el.innerHTML = renderHumorsTab();
    return;
  }

  const isPh = langMode === 'ph';
  const items = activeTab === 'queue' ? modeQueue() : activeTab === 'approved' ? modeApproved() : modeDeclined();

  let topBar = '';
  if (activeTab === 'approved') {
    const filename = isPh ? 'approved-pinoy.json' : 'approved-memes.json';
    const track = currentTrack();
    const epNum = track.activeEpisode?.number || getNextEpNumClient(track);
    topBar = `
      <div class="alert ${isPh ? 'ph-note' : ''}">
        <b>Episode ${epNum} Compiler:</b> Everything here compiles into <b>Episode ${epNum} - ${esc(track.activeEpisode?.customSummary ? track.activeEpisode.summary : generateLocalSummary(items))}</b> (${isPh ? 'PH Pinoy' : 'EN'}). Click <b>Save Episode 💾</b> in the bar above when done!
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
        ? `<b>${isPh ? 'Pinoy Vid' : 'EN Meme'} queue is empty.</b><br/>Click <b>${isPh ? 'Hunt Pinoy Vids' : 'Hunt Memes'}</b> or drop a link above.`
        : activeTab === 'approved'
        ? `No approved ${isPh ? 'Pinoy videos' : 'EN memes'} in this episode yet. Approve from Review Queue or open 🎛️ Studio.`
        : `No declined ${isPh ? 'Pinoy videos' : 'EN memes'} yet.`;
    el.innerHTML = topBar + `<div class="empty">${emptyMsg}</div>`;
    return;
  }

  el.innerHTML = topBar + items.map((it) => renderMemeCard(it, activeTab)).join('');
}

function switchTab(tabName) {
  activeTab = tabName;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  render();
}

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// ---------------- MODE & TOP CONSOLE EVENTS ----------------
document.getElementById('modeEnBtn').addEventListener('click', () => {
  const switched = langMode !== 'en';
  langMode = 'en';
  studioDraft = null;
  localStorage.setItem('memehunter_lang_mode', 'en');
  applyModeChrome();
  render();
  if (switched) showIntroOverlay();
});

document.getElementById('modePhBtn').addEventListener('click', () => {
  const switched = langMode !== 'ph';
  langMode = 'ph';
  studioDraft = null;
  localStorage.setItem('memehunter_lang_mode', 'ph');
  applyModeChrome();
  render();
  if (switched) showIntroOverlay();
});

document.getElementById('platformChips').addEventListener('change', (e) => {
  const label = e.target.closest('.chip');
  if (label) label.classList.toggle('active', e.target.checked);
});

document.getElementById('quickOpenStudioBtn').addEventListener('click', async () => {
  const url = document.getElementById('quickUrlInput').value.trim();
  if (!url || !/^https?:\/\//i.test(url)) return showToast('Paste a valid http(s) URL first.');
  studioDraft = {
    item: createBlankLinkDraft(url),
    sourceKind: 'new_link',
    originalId: null,
    aspectPreview: 'orig',
    cropZone: 'full',
    activeSpliceIdx: 0,
    subtab: 'clip',
    playbackRate: 1,
    dirty: false,
  };
  document.getElementById('quickUrlInput').value = '';
  switchTab('studio');
  await inspectUrlIntoStudioDraft(url);
});

document.getElementById('quickSaveApprovedBtn').addEventListener('click', async () => {
  const url = document.getElementById('quickUrlInput').value.trim();
  if (!url || !/^https?:\/\//i.test(url)) return showToast('Paste a valid http(s) URL first.');
  const btn = document.getElementById('quickSaveApprovedBtn');
  btn.disabled = true;
  try {
    const res = await fetch('/api/add-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, langMode, destination: 'approved' }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Save failed');
    document.getElementById('quickUrlInput').value = '';
    if (langMode === 'ph') state.approvedPinoy = [data.item, ...(state.approvedPinoy || []).filter((x) => x.id !== data.item.id)];
    else state.approved = [data.item, ...(state.approved || []).filter((x) => x.id !== data.item.id)];
    if (data.episodes) state.episodes = data.episodes;
    updateTabCounts();
    render();
    showToast('Saved link straight into current Episode ✓');
  } catch (err) {
    showToast(`Link error: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
});

async function inspectUrlIntoStudioDraft(url) {
  if (!studioDraft) return;
  try {
    const res = await fetch('/api/add-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'inspect', url }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Inspect failed');
    studioDraft.item = normalizeItemForStudio({
      ...studioDraft.item,
      ...data.meta,
      mediaUrl: url,
      sourceUrl: url,
      title: studioDraft.item.title || data.detectedTitle || `Pasted ${data.meta.platform} find`,
    });
    render();
    showToast('Studio loaded preview ✓');
  } catch (err) {
    showToast(`Preview error: ${err.message}`);
  }
}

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

// ---------------- STUDIO & CONTENT INTERACTIONS ----------------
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
  // -------- STUDIO INTERACTIONS --------
  if (e.target.closest('#studioShell')) {
    const it = studioDraft.item;

    if (e.target.id === 'stPrevItemBtn' || e.target.id === 'stNextItemBtn') {
      syncStudioDraftFromDom();
      const list =
        studioDraft.sourceKind === 'queue'
          ? modeQueue()
          : studioDraft.sourceKind === 'approved'
          ? modeApproved()
          : modeDeclined();
      const curIdx = list.findIndex((x) => x.id === studioDraft.originalId);
      const nextIdx = e.target.id === 'stNextItemBtn' ? curIdx + 1 : curIdx - 1;
      if (nextIdx >= 0 && nextIdx < list.length) {
        openItemInStudio(list[nextIdx], studioDraft.sourceKind);
      }
      return;
    }

    if (e.target.id === 'stNewBlankBtn') {
      studioDraft = {
        item: createBlankLinkDraft(''),
        sourceKind: 'new_link',
        originalId: null,
        aspectPreview: 'orig',
        cropZone: 'full',
        activeSpliceIdx: 0,
        subtab: 'clip',
        playbackRate: 1,
        dirty: false,
      };
      render();
      return;
    }

    if (e.target.id === 'stInspectBtn') {
      syncStudioDraftFromDom();
      const url = document.getElementById('stUrlInput').value.trim();
      if (!url || !/^https?:\/\//i.test(url)) return showToast('Enter a valid http(s) URL');
      await inspectUrlIntoStudioDraft(url);
      return;
    }

    if (e.target.classList.contains('subtab')) {
      syncStudioDraftFromDom();
      const targetTab = e.target.dataset.subtab;
      studioDraft.subtab = targetTab;
      document.querySelectorAll('#studioShell .subtab').forEach((b) => b.classList.toggle('active', b.dataset.subtab === targetTab));
      document.getElementById('stPaneClip')?.classList.toggle('hidden', targetTab !== 'clip');
      document.getElementById('stPaneFx')?.classList.toggle('hidden', targetTab !== 'fx');
      document.getElementById('stPaneVoice')?.classList.toggle('hidden', targetTab !== 'voice');
      return;
    }

    if (e.target.classList.contains('st-aspect')) {
      syncStudioDraftFromDom();
      const asp = e.target.dataset.aspect;
      studioDraft.aspectPreview = asp;
      document.querySelectorAll('#studioShell .st-aspect').forEach((b) => b.classList.toggle('active', b.dataset.aspect === asp));
      const frame = document.getElementById('studioPlayerFrame');
      if (frame) {
        frame.classList.remove('aspect-9x16', 'aspect-16x9');
        if (asp === '9:16') frame.classList.add('aspect-9x16');
        else if (asp === '16:9') frame.classList.add('aspect-16x9');
      }
      return;
    }

    if (e.target.classList.contains('st-crop')) {
      syncStudioDraftFromDom();
      const cz = e.target.dataset.crop;
      studioDraft.cropZone = cz;
      document.querySelectorAll('#studioShell .st-crop').forEach((b) => b.classList.toggle('active', b.dataset.crop === cz));
      const frame = document.getElementById('studioPlayerFrame');
      if (frame) {
        frame.classList.remove('crop-top', 'crop-bottom');
        if (cz === 'top') frame.classList.add('crop-top');
        else if (cz === 'bottom') frame.classList.add('crop-bottom');
      }
      return;
    }

    if (e.target.classList.contains('st-rate')) {
      const rate = Number(e.target.dataset.rate || 1);
      studioDraft.playbackRate = rate;
      document.querySelectorAll('#studioShell .st-rate').forEach((b) => b.classList.toggle('active', Number(b.dataset.rate) === rate));
      const vid = document.getElementById('studioMediaEl');
      if (vid && vid.tagName === 'VIDEO') vid.playbackRate = rate;
      else if (ytPlayer && ytPlayerReady && typeof ytPlayer.setPlaybackRate === 'function') ytPlayer.setPlaybackRate(rate);
      return;
    }

    if (e.target.classList.contains('timeline-pill')) {
      syncStudioDraftFromDom();
      const idx = Number(e.target.dataset.spIdx || 0);
      studioDraft.activeSpliceIdx = idx;
      updateStudioSplicerUi({ rebuildRows: true });
      const sp = it.splices[idx];
      if (sp) {
        const mute = Boolean(sp.muteAudio) || (it.fxTags || []).includes('mute_original_audio');
        jumpPlayerTo(document.getElementById('studioPlayerFrame'), sp.start, sp.end, mute);
        showToast(`▶ Playing Splice #${idx + 1} (${formatTimeSec(sp.start)} → ${formatTimeSec(sp.end)})${sp.muteAudio ? ' 🔇' : ''}`);
      }
      return;
    }

    if (e.target.id === 'studioTimelineTrack' || e.target.classList.contains('timeline-block')) {
      // Handled smoothly by pointerdown / pointerup scrubber listener
      return;
    }

    if (e.target.classList.contains('st-select-sp')) {
      syncStudioDraftFromDom();
      studioDraft.activeSpliceIdx = Number(e.target.closest('.studio-splice-row').dataset.spIdx || 0);
      updateStudioSplicerUi({ rebuildRows: true });
      return;
    }

    if (e.target.id === 'stAddSpliceBtn') {
      syncStudioDraftFromDom();
      const last = it.splices[it.splices.length - 1];
      const s = last ? last.end : 0;
      it.splices.push({ id: `sp_${it.splices.length + 1}`, start: s, end: s + 10, role: 'punchline', note: '' });
      studioDraft.activeSpliceIdx = it.splices.length - 1;
      studioDraft.dirty = true;
      updateStudioSplicerUi({ rebuildRows: true });
      return;
    }

    if (e.target.id === 'stSplitSpliceBtn') {
      syncStudioDraftFromDom();
      const idx = studioDraft.activeSpliceIdx;
      const sp = it.splices[idx];
      if (!sp || sp.end - sp.start < 2) return showToast('Splice needs at least 2 seconds to split.');
      const mid = Math.round((sp.start + sp.end) / 2);
      const origEnd = sp.end;
      sp.end = mid;
      it.splices.splice(idx + 1, 0, { id: `sp_${it.splices.length + 1}`, start: mid, end: origEnd, role: sp.role || 'main', note: sp.note ? `${sp.note} (pt 2)` : '' });
      studioDraft.dirty = true;
      updateStudioSplicerUi({ rebuildRows: true });
      showToast(`Split splice #${idx + 1} at ${formatTimeSec(mid)}s ✓`);
      return;
    }

    if (e.target.id === 'stMarkStartBtn' || e.target.id === 'stMarkEndBtn') {
      syncStudioDraftFromDom();
      const idx = studioDraft.activeSpliceIdx;
      const sp = it.splices[idx];
      if (!sp) return;
      const cur = getCurrentStudioTimeSec();
      if (cur !== null) {
        if (e.target.id === 'stMarkStartBtn') {
          sp.start = cur;
          if (sp.end <= sp.start) sp.end = sp.start + 6;
        } else {
          sp.end = Math.max(sp.start + 1, cur);
        }
        studioDraft.dirty = true;
        updateStudioSplicerUi({ rebuildRows: true });
        showToast(`Marked Splice #${idx + 1}: ${formatTimeSec(sp.start)} → ${formatTimeSec(sp.end)} ✓`);
      } else {
        showToast('Press Play on the video first (or type exact MM:SS timestamps below).');
      }
      return;
    }

    if (e.target.id === 'stJumpActiveBtn') {
      syncStudioDraftFromDom();
      const sp = it.splices[studioDraft.activeSpliceIdx];
      if (sp) {
        const mute = Boolean(sp.muteAudio) || (it.fxTags || []).includes('mute_original_audio');
        jumpPlayerTo(document.getElementById('studioPlayerFrame'), sp.start, sp.end, mute);
        showToast(`▶ Playing Splice #${studioDraft.activeSpliceIdx + 1} (${formatTimeSec(sp.start)} → ${formatTimeSec(sp.end)})${sp.muteAudio ? ' 🔇' : ''}`);
      }
      return;
    }

    const stSpRow = e.target.closest('.studio-splice-row');
    if (stSpRow) {
      const idx = Number(stSpRow.dataset.spIdx || 0);
      if (e.target.classList.contains('st-sp-mute')) {
        syncStudioDraftFromDom();
        const sp = it.splices[idx];
        if (sp) {
          sp.muteAudio = !sp.muteAudio;
          studioDraft.dirty = true;
          updateStudioSplicerUi({ rebuildRows: true });
          const vid = document.getElementById('studioMediaEl');
          if (idx === studioDraft.activeSpliceIdx) {
            if (vid && vid.tagName === 'VIDEO') vid.muted = Boolean(sp.muteAudio);
            else if (ytPlayer && ytPlayerReady) {
              if (sp.muteAudio) ytPlayer.mute?.();
              else ytPlayer.unMute?.();
            }
          }
          showToast(sp.muteAudio ? `🔇 Sound removed on Splice #${idx + 1}` : `🔊 Sound restored on Splice #${idx + 1}`);
        }
        return;
      }
      if (e.target.classList.contains('st-sp-play')) {
        syncStudioDraftFromDom();
        studioDraft.activeSpliceIdx = idx;
        updateStudioSplicerUi({ rebuildRows: false });
        const sp = it.splices[idx];
        if (sp) {
          const mute = Boolean(sp.muteAudio) || (it.fxTags || []).includes('mute_original_audio');
          jumpPlayerTo(document.getElementById('studioPlayerFrame'), sp.start, sp.end, mute);
          showToast(`▶ Playing Splice #${idx + 1} (${formatTimeSec(sp.start)} → ${formatTimeSec(sp.end)})${sp.muteAudio ? ' 🔇' : ''}`);
        }
        return;
      }
      if (e.target.classList.contains('st-sp-dup')) {
        syncStudioDraftFromDom();
        const src = it.splices[idx];
        it.splices.splice(idx + 1, 0, { ...src, id: `sp_${it.splices.length + 1}`, start: src.end, end: src.end + (src.end - src.start) });
        studioDraft.activeSpliceIdx = idx + 1;
        studioDraft.dirty = true;
        updateStudioSplicerUi({ rebuildRows: true });
        return;
      }
      if (e.target.classList.contains('st-sp-del')) {
        syncStudioDraftFromDom();
        if (it.splices.length > 1) {
          it.splices.splice(idx, 1);
          studioDraft.activeSpliceIdx = Math.max(0, Math.min(studioDraft.activeSpliceIdx, it.splices.length - 1));
          studioDraft.dirty = true;
          updateStudioSplicerUi({ rebuildRows: true });
        }
        return;
      }
    }

    if (e.target.classList.contains('st-fx-pill')) {
      syncStudioDraftFromDom();
      const tag = e.target.dataset.tag;
      it.fxTags = it.fxTags.includes(tag) ? it.fxTags.filter((x) => x !== tag) : [...it.fxTags, tag];
      e.target.classList.toggle('active', it.fxTags.includes(tag));
      studioDraft.dirty = true;
      updateStudioSplicerUi({ rebuildRows: false });
      return;
    }
    if (e.target.classList.contains('st-sfx-pill')) {
      syncStudioDraftFromDom();
      const tag = e.target.dataset.tag;
      it.sfxTags = it.sfxTags.includes(tag) ? it.sfxTags.filter((x) => x !== tag) : [...it.sfxTags, tag];
      e.target.classList.toggle('active', it.sfxTags.includes(tag));
      studioDraft.dirty = true;
      updateStudioSplicerUi({ rebuildRows: false });
      return;
    }
    if (e.target.classList.contains('st-add-chip')) {
      const chip = e.target.dataset.chip;
      const comEl = document.getElementById('stCommentInput');
      if (comEl) {
        comEl.value = comEl.value.trim() ? `${comEl.value.trim()}; ${chip}` : chip;
        studioDraft.item.userComment = comEl.value.trim();
        studioDraft.dirty = true;
        updateStudioSplicerUi({ rebuildRows: false });
      }
      return;
    }

    if (e.target.id === 'stAddLineBtn') {
      syncStudioDraftFromDom();
      it.lines.push({ speaker: `speaker_${it.lines.length + 1}`, targetSplice: 'all', preset: 'narrator_deadpan', text: '' });
      studioDraft.dirty = true;
      updateStudioLinesUi();
      return;
    }
    if (e.target.id === 'stAutoLineBtn') {
      syncStudioDraftFromDom();
      const starter = langMode === 'ph' ? `Grabe 'to panoorin hanggang dulo...` : `Wait until you see what happens next...`;
      it.lines.push({ speaker: 'hook', targetSplice: 'intro', preset: 'narrator_deadpan', text: it.title ? `${starter} (${it.title.slice(0, 42)})` : starter });
      studioDraft.dirty = true;
      updateStudioLinesUi();
      return;
    }
    const lnRow = e.target.closest('.studio-line-row');
    if (lnRow) {
      const idx = Number(lnRow.dataset.lnIdx || 0);
      if (e.target.classList.contains('st-ln-speak')) {
        syncStudioDraftFromDom();
        previewLineSpeech(it.lines[idx]?.preset, it.lines[idx]?.text);
        return;
      }
      if (e.target.classList.contains('st-ln-up') && idx > 0) {
        syncStudioDraftFromDom();
        [it.lines[idx - 1], it.lines[idx]] = [it.lines[idx], it.lines[idx - 1]];
        studioDraft.dirty = true;
        updateStudioLinesUi();
        return;
      }
      if (e.target.classList.contains('st-ln-down') && idx < it.lines.length - 1) {
        syncStudioDraftFromDom();
        [it.lines[idx + 1], it.lines[idx]] = [it.lines[idx], it.lines[idx + 1]];
        studioDraft.dirty = true;
        updateStudioLinesUi();
        return;
      }
      if (e.target.classList.contains('st-ln-del')) {
        syncStudioDraftFromDom();
        it.lines.splice(idx, 1);
        studioDraft.dirty = true;
        updateStudioLinesUi();
        return;
      }
    }

    if (e.target.id === 'stBackBtn') {
      switchTab(studioDraft.sourceKind === 'new_link' ? 'queue' : studioDraft.sourceKind);
      return;
    }

    // SAVE / APPROVE / DECLINE FROM STUDIO
    if (['stSaveApprovedBtn', 'stApproveBtn', 'stSaveQueueBtn', 'stDeclineBtn', 'stSaveDeclinedBtn'].includes(e.target.id)) {
      syncStudioDraftFromDom();
      const targetId = e.target.id;

      if (studioDraft.sourceKind === 'new_link') {
        const url = (it.mediaUrl || '').trim();
        if (!url || !/^https?:\/\//i.test(url)) return showToast('Enter a valid http(s) URL first.');
        const dest = targetId === 'stSaveQueueBtn' ? 'queue' : 'approved';
        const btn = e.target;
        btn.disabled = true;
        try {
          const res = await fetch('/api/add-link', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...it, url, langMode, destination: dest }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to save link');
          if (dest === 'approved') {
            if (langMode === 'ph') state.approvedPinoy = [data.item, ...(state.approvedPinoy || []).filter((x) => x.id !== data.item.id)];
            else state.approved = [data.item, ...(state.approved || []).filter((x) => x.id !== data.item.id)];
            if (data.episodes) state.episodes = data.episodes;
            studioDraft.sourceKind = 'approved';
            studioDraft.originalId = data.item.id;
            studioDraft.item = normalizeItemForStudio(data.item);
            studioDraft.dirty = false;
            showToast('Saved link into current Episode ✓');
          } else {
            state.queue = [data.item, ...(state.queue || []).filter((x) => x.id !== data.item.id)];
            studioDraft.sourceKind = 'queue';
            studioDraft.originalId = data.item.id;
            studioDraft.item = normalizeItemForStudio(data.item);
            studioDraft.dirty = false;
            showToast('Added link to Review Queue ✓');
          }
          updateTabCounts();
          render();
        } catch (err) {
          showToast(err.message);
        } finally {
          btn.disabled = false;
        }
        return;
      }

      const id = studioDraft.originalId;
      const updates = { ...it };
      const currentMode = langMode;

      if (targetId === 'stSaveApprovedBtn') {
        const list = modeApproved();
        const idx = list.findIndex((x) => x.id === id);
        if (idx >= 0) list[idx] = { ...list[idx], ...updates };
        studioDraft.dirty = false;
        updateTabCounts();
        render();
        showToast('Saved Studio edits ✓');
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: 'update_approved', langMode: currentMode, updates }),
          }).then(async (r) => {
            const d = await r.json();
            if (d.episodes) { state.episodes = d.episodes; updateTabCounts(); }
          })
        );
      } else if (targetId === 'stSaveQueueBtn') {
        const idx = state.queue.findIndex((x) => x.id === id);
        if (idx >= 0) state.queue[idx] = { ...state.queue[idx], ...updates };
        studioDraft.dirty = false;
        render();
        showToast('Saved edits in Queue ✓');
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: 'update_queue', langMode: currentMode, updates, itemSnapshot: it }),
          })
        );
      } else if (targetId === 'stSaveDeclinedBtn') {
        const idx = state.declined.findIndex((x) => x.id === id);
        if (idx >= 0) state.declined[idx] = { ...state.declined[idx], ...updates };
        studioDraft.dirty = false;
        render();
        showToast('Saved edits in Declined ✓');
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: 'update_declined', langMode: currentMode, updates, itemSnapshot: it }),
          })
        );
      } else if (targetId === 'stApproveBtn') {
        const wasDeclined = studioDraft.sourceKind === 'declined';
        const merged = { ...it, ...updates, langMode: currentMode, approvedAt: new Date().toISOString(), status: 'approved_for_edit' };
        delete merged.declinedAt;
        if (wasDeclined) state.declined = state.declined.filter((x) => x.id !== id);
        else state.queue = state.queue.filter((x) => x.id !== id);
        if (currentMode === 'ph') state.approvedPinoy = [merged, ...(state.approvedPinoy || []).filter((x) => x.id !== id)];
        else state.approved = [merged, ...(state.approved || []).filter((x) => x.id !== id)];
        studioDraft.sourceKind = 'approved';
        studioDraft.dirty = false;
        updateTabCounts();
        render();
        showToast('Saved & Approved into current Episode ✓');
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id,
              action: wasDeclined ? 'approve_declined' : 'approve',
              langMode: currentMode,
              updates,
              itemSnapshot: it,
            }),
          }).then(async (r) => {
            const d = await r.json();
            if (d.episodes) { state.episodes = d.episodes; updateTabCounts(); }
          })
        );
      } else if (targetId === 'stDeclineBtn') {
        const wasApproved = studioDraft.sourceKind === 'approved';
        const declinedItem = { ...it, ...updates, langMode: currentMode, declinedAt: new Date().toISOString() };
        if (wasApproved) {
          if (currentMode === 'ph') state.approvedPinoy = state.approvedPinoy.filter((x) => x.id !== id);
          else state.approved = state.approved.filter((x) => x.id !== id);
        } else {
          state.queue = state.queue.filter((x) => x.id !== id);
        }
        state.declined = [declinedItem, ...(state.declined || []).filter((x) => x.id !== id)];
        studioDraft.sourceKind = 'declined';
        studioDraft.dirty = false;
        updateTabCounts();
        render();
        showToast('Moved to Declined');
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: wasApproved ? 'remove_approved' : 'decline', langMode: currentMode, updates, itemSnapshot: it }),
          })
        );
      }
      return;
    }
    return;
  }

  // -------- EPISODES ARCHIVE TAB --------
  if (e.target.id === 'epTabSaveBtn') {
    document.getElementById('saveEpisodeBtn').click();
    return;
  }
  if (e.target.id === 'epTabNewBtn') {
    requestStartNewEpisode('topbar');
    return;
  }
  const epCard = e.target.closest('.episode-card');
  if (epCard) {
    const epId = epCard.dataset.epId;
    const epObj = (currentTrack().savedEpisodes || []).find((x) => x.id === epId);
    if (!epObj) return;
    if (e.target.classList.contains('ep-load-btn')) {
      try {
        await callEpisodesApi({ action: 'load_episode', episodeId: epId });
        showToast(`Loaded "${epObj.name}" into Approved Pack ✓`);
        switchTab('approved');
      } catch (err) {
        showToast(err.message);
      }
    } else if (e.target.classList.contains('ep-rename-btn')) {
      const next = prompt(`Rename summary for Episode ${epObj.number}:`, epObj.summary);
      if (next === null || !next.trim()) return;
      try {
        await callEpisodesApi({ action: 'rename_episode', episodeId: epId, customSummary: next.trim() });
        showToast('Renamed episode ✓');
        render();
      } catch (err) {
        showToast(err.message);
      }
    } else if (e.target.classList.contains('ep-export-btn')) {
      const blob = new Blob([JSON.stringify(epObj, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `episode-${epObj.number}-${langMode}.json`;
      a.click();
    } else if (e.target.classList.contains('ep-del-btn')) {
      if (!confirm(`Delete ${epObj.name}?`)) return;
      try {
        await callEpisodesApi({ action: 'delete_episode', episodeId: epId });
        showToast(`Deleted Episode ${epObj.number}`);
        render();
      } catch (err) {
        showToast(err.message);
      }
    }
    return;
  }

  // -------- QUEUE / APPROVED / DECLINED / HUMOR TABS --------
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
    const promptVal = document.getElementById('humorPromptInput').value.trim();
    if (!promptVal) return;
    const btn = e.target;
    btn.disabled = true;
    try {
      const res = await fetch('/api/humors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request',
          langMode,
          prompt: promptVal,
          applyDraft: document.getElementById('applyDraftChk').checked,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save humor request');
      showToast('Saved humor request & updated draft profile!');
      await loadState(true);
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
      switchTab('queue');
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

  if (e.target.classList.contains('do-open-studio')) {
    const updates = collectCardEdits(card);
    const list = activeTab === 'queue' ? state.queue : activeTab === 'approved' ? modeApproved() : state.declined;
    const found = list.find((x) => x.id === id);
    if (found) openItemInStudio({ ...found, ...updates }, activeTab);
    return;
  }

  if (e.target.classList.contains('card-add-splice')) {
    const list = card.querySelector('.splices-list');
    const lastEnd = list.querySelector('.splice-row:last-child .sp-end')?.value || '0';
    const startSec = parseTimeSec(lastEnd);
    list.insertAdjacentHTML('beforeend', buildSpliceRowHtml({ start: startSec, end: startSec + 12, note: '' }));
    const cnt = card.querySelector('.card-splices-count');
    if (cnt) cnt.textContent = String(list.querySelectorAll('.splice-row').length);
    return;
  }
  const spRow = e.target.closest('.splice-row');
  if (spRow) {
    if (e.target.classList.contains('sp-del')) {
      if (card.querySelectorAll('.splice-row').length > 1) {
        spRow.remove();
        const cnt = card.querySelector('.card-splices-count');
        if (cnt) cnt.textContent = String(card.querySelectorAll('.splice-row').length);
      }
      return;
    }
    if (e.target.classList.contains('sp-mute')) {
      const next = e.target.dataset.muted !== 'true';
      e.target.dataset.muted = next ? 'true' : 'false';
      e.target.classList.toggle('muted', next);
      e.target.textContent = next ? '🔇' : '🔊';
      e.target.title = next ? 'Sound Removed (Muted)' : 'Remove Sound';
      showToast(next ? '🔇 Splice audio will be removed' : '🔊 Splice audio kept');
      return;
    }
    if (e.target.classList.contains('sp-play')) {
      const startSec = parseTimeSec(spRow.querySelector('.sp-start').value);
      const endSec = parseTimeSec(spRow.querySelector('.sp-end').value);
      const mute = spRow.querySelector('.sp-mute')?.dataset.muted === 'true';
      jumpPlayerTo(card.querySelector('.media-box'), startSec, endSec, mute);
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

    // Optimistically mark episode dirty locally
    if (state.episodes?.[langMode]?.activeEpisode) {
      state.episodes[langMode].activeEpisode.saved = false;
      state.episodes[langMode].activeEpisode.dirty = true;
    }

    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => { card.remove(); if (!modeQueue().length) render(); }, 140);
    showToast(`Approved into Episode ${currentTrack().activeEpisode?.number || 1} ✓`);

    const currentMode = langMode;
    enqueueSync(async () => {
      const res = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'approve', langMode: currentMode, updates, itemSnapshot: queueSnapshot }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || res.status);
      if (d.episodes) { state.episodes = d.episodes; updateTabCounts(); }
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
    if (state.episodes?.[langMode]?.activeEpisode) {
      state.episodes[langMode].activeEpisode.saved = false;
      state.episodes[langMode].activeEpisode.dirty = true;
    }
    updateTabCounts();
    showToast('Saved edits ✓');
    const currentMode = langMode;
    enqueueSync(async () => {
      const res = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'update_approved', langMode: currentMode, updates }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || res.status);
      if (d.episodes) { state.episodes = d.episodes; updateTabCounts(); }
    }, 'Save failed');
  } else if (e.target.classList.contains('do-remove')) {
    if (langMode === 'ph') state.approvedPinoy = state.approvedPinoy.filter((x) => x.id !== id);
    else state.approved = state.approved.filter((x) => x.id !== id);
    if (state.episodes?.[langMode]?.activeEpisode) {
      state.episodes[langMode].activeEpisode.saved = false;
      state.episodes[langMode].activeEpisode.dirty = true;
    }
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
      }).then(async (r) => {
        const d = await r.json();
        if (d.episodes) { state.episodes = d.episodes; updateTabCounts(); }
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
      if (state.episodes?.[langMode]?.activeEpisode) {
        state.episodes[langMode].activeEpisode.saved = false;
        state.episodes[langMode].activeEpisode.dirty = true;
      }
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
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || res.status);
      if (d.episodes) { state.episodes = d.episodes; updateTabCounts(); }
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

// Live sync when editing splice inputs, crop sliders, or switching studio media type
document.getElementById('content').addEventListener('input', (e) => {
  if (!studioDraft || !e.target.closest('#studioShell')) return;
  if (e.target.closest('#stSplicesList')) {
    syncStudioDraftFromDom();
    studioDraft.dirty = true;
    updateStudioSplicerUi({ rebuildRows: false });
    return;
  }
  if (e.target.classList.contains('st-crop-slider')) {
    const sp = studioDraft.item.splices?.[studioDraft.activeSpliceIdx];
    if (!sp) return;
    sp.crop = normalizeCropObj(sp.crop);
    sp.crop[e.target.dataset.side] = Number(e.target.value || 0);
    studioDraft.dirty = true;
    updateStudioCropUi();
    const pills = document.getElementById('studioTimelinePills');
    if (pills) pills.innerHTML = buildStudioTimelinePillsHtml(studioDraft.item);
    document.getElementById('stUnsavedPill')?.classList.remove('hidden');
  }
});

document.getElementById('content').addEventListener('click', (e) => {
  if (!studioDraft || !e.target.closest('#studioShell')) return;
  if (e.target.id === 'stCropPreviewTrimBtn') {
    studioDraft.cropPreviewTrim = !studioDraft.cropPreviewTrim;
    e.target.classList.toggle('btn-primary', studioDraft.cropPreviewTrim);
    e.target.textContent = studioDraft.cropPreviewTrim ? '✂️ Cropped View On' : '✂️ Preview Crop';
    updateStudioCropUi();
    return;
  }
  if (e.target.classList.contains('st-crop-preset')) {
    const sp = studioDraft.item.splices?.[studioDraft.activeSpliceIdx];
    if (!sp) return;
    sp.crop = {
      top: Number(e.target.dataset.top || 0),
      bottom: Number(e.target.dataset.bottom || 0),
      left: Number(e.target.dataset.left || 0),
      right: Number(e.target.dataset.right || 0),
    };
    studioDraft.dirty = true;
    updateStudioCropUi();
    const pills = document.getElementById('studioTimelinePills');
    if (pills) pills.innerHTML = buildStudioTimelinePillsHtml(studioDraft.item);
    document.getElementById('stUnsavedPill')?.classList.remove('hidden');
    showToast(`Applied crop to Splice #${studioDraft.activeSpliceIdx + 1} ✓`);
  }
});

document.getElementById('content').addEventListener('change', (e) => {
  if (e.target.id === 'stMediaTypeSel' && studioDraft) {
    syncStudioDraftFromDom();
    studioDraft.item.mediaType = e.target.value;
    if (e.target.value === 'video' && (!studioDraft.item.splices || !studioDraft.item.splices.length)) {
      studioDraft.item.splices = [{ id: 'sp_1', start: 0, end: 15, role: 'main', note: '' }];
    }
    studioDraft.dirty = true;
    render();
    return;
  }
  if (studioDraft && e.target.closest('#stSplicesList')) {
    syncStudioDraftFromDom();
    studioDraft.dirty = true;
    updateStudioSplicerUi({ rebuildRows: false });
  }
  if (studioDraft && (e.target.id === 'stCutawaySel' || e.target.id === 'stCutawayPlaceSel')) {
    syncStudioDraftFromDom();
    studioDraft.dirty = true;
    const badge = document.getElementById('stCutawayBadge');
    if (badge) {
      const c = studioDraft.item.reactionCutaway;
      const p = studioDraft.item.cutawayPlacement;
      badge.classList.toggle('hidden', !c || c === 'none');
      badge.textContent = `Cutaway: ${c} (${p})`;
    }
    const dirtyPill = document.getElementById('stUnsavedPill');
    if (dirtyPill) dirtyPill.classList.remove('hidden');
  }
});

// ---------------- YOUTUBE-STYLE INSTANT SCRUBBER (PAUSES ON HOLD) ----------------
(function setupSmoothTimelineScrubber() {
  let dragStartX = 0;
  let dragMoved = false;
  let blockIdxDown = null;
  let activeTrack = null;
  let wasPlayingBeforeScrub = false;
  let lastInstantSeekAt = 0;

  function computeScrub(track, clientX) {
    const rect = track.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const max = studioDraft?.item ? getStudioTimelineMax(studioDraft.item) : 60;
    const sec = Math.max(0, Math.round(pct * max));
    return { pct, max, sec };
  }

  function applyInstantSeek(sec) {
    const pVid = document.getElementById('scrubPreviewVideo');
    if (pVid && pVid.tagName === 'VIDEO') {
      try { pVid.currentTime = sec; } catch {}
    }
    const stageVid = document.getElementById('studioMediaEl');
    if (stageVid && stageVid.tagName === 'VIDEO') {
      try { stageVid.currentTime = sec; } catch {}
    } else if (ytPlayer && ytPlayerReady && typeof ytPlayer.seekTo === 'function') {
      try {
        ytPlayer.seekTo(sec, true);
        if (isScrubbingTimeline) ytPlayer.pauseVideo?.();
      } catch {}
    }
  }

  function renderScrubVisuals(track, clientX, immediateSeek = false) {
    const { pct, max, sec } = computeScrub(track, clientX);
    scrubLastSec = sec;
    const pctStr = `${(pct * 100).toFixed(2)}%`;

    const head = document.getElementById('studioPlayhead');
    const knob = document.getElementById('studioTimelineKnob');
    const fill = document.getElementById('studioTimelineFill');
    const lbl = document.getElementById('studioClockLabel');
    const card = document.getElementById('scrubPreviewCard');
    const timeEl = document.getElementById('scrubPreviewTime');
    const hintEl = document.getElementById('scrubPreviewHint');

    if (head) head.style.left = pctStr;
    if (knob) knob.style.left = pctStr;
    if (fill) fill.style.width = pctStr;
    if (isScrubbingTimeline && lbl) {
      lbl.textContent = `Paused @ ${formatClock(sec)} / ${formatClock(max)}`;
    }
    if (card) {
      card.classList.remove('hidden');
      const clampedPct = Math.max(13, Math.min(87, pct * 100));
      card.style.left = `${clampedPct.toFixed(1)}%`;
    }
    if (timeEl) timeEl.textContent = formatClock(sec);
    if (hintEl) hintEl.textContent = isScrubbingTimeline ? `Paused @ ${formatClock(sec)} ✓` : `Frame @ ${formatClock(sec)}`;

    const now = performance.now();
    if (immediateSeek || now - lastInstantSeekAt >= 55) {
      lastInstantSeekAt = now;
      applyInstantSeek(sec);
    } else {
      if (scrubHoldTimer) clearTimeout(scrubHoldTimer);
      scrubHoldTimer = setTimeout(() => applyInstantSeek(sec), 60);
    }
  }

  document.getElementById('content').addEventListener('pointerdown', (e) => {
    const track = e.target.closest('#studioTimelineTrack');
    if (!track || !studioDraft) return;
    e.preventDefault();
    activeTrack = track;
    isScrubbingTimeline = true;
    dragStartX = e.clientX;
    dragMoved = false;
    const blk = e.target.closest('.timeline-block');
    blockIdxDown = blk ? Number(blk.dataset.spIdx) : null;

    // Pause immediately when holding the slider so video doesn't keep playing
    wasPlayingBeforeScrub = false;
    const stageVid = document.getElementById('studioMediaEl');
    if (stageVid && stageVid.tagName === 'VIDEO') {
      wasPlayingBeforeScrub = !stageVid.paused;
      stageVid.pause();
    } else if (ytPlayer && ytPlayerReady) {
      try {
        const st = ytPlayer.getPlayerState?.();
        wasPlayingBeforeScrub = st === 1 || st === 3;
        ytPlayer.pauseVideo?.();
      } catch {}
    }

    track.classList.add('scrubbing');
    try { track.setPointerCapture(e.pointerId); } catch {}
    renderScrubVisuals(track, e.clientX, true);
  });

  document.addEventListener('pointermove', (e) => {
    if (isScrubbingTimeline && activeTrack) {
      if (Math.abs(e.clientX - dragStartX) > 4) dragMoved = true;
      renderScrubVisuals(activeTrack, e.clientX, false);
      return;
    }
    const hoverTrack = e.target.closest?.('#studioTimelineTrack');
    if (hoverTrack && studioDraft) {
      const { pct, sec } = computeScrub(hoverTrack, e.clientX);
      const card = document.getElementById('scrubPreviewCard');
      const timeEl = document.getElementById('scrubPreviewTime');
      const hintEl = document.getElementById('scrubPreviewHint');
      if (card) {
        card.classList.remove('hidden');
        card.style.left = `${Math.max(13, Math.min(87, pct * 100)).toFixed(1)}%`;
      }
      if (timeEl) timeEl.textContent = formatClock(sec);
      if (hintEl) hintEl.textContent = 'Drag to scrub';
      const pVid = document.getElementById('scrubPreviewVideo');
      if (pVid && pVid.tagName === 'VIDEO') {
        const now = performance.now();
        if (now - lastInstantSeekAt >= 80) {
          lastInstantSeekAt = now;
          try { pVid.currentTime = sec; } catch {}
        }
      }
    }
  });

  document.getElementById('content').addEventListener('pointerleave', (e) => {
    if (!isScrubbingTimeline && e.target.id === 'studioTimelineTrack') {
      if (scrubHoldTimer) clearTimeout(scrubHoldTimer);
      document.getElementById('scrubPreviewCard')?.classList.add('hidden');
    }
  }, true);

  function finishScrub() {
    if (!isScrubbingTimeline || !activeTrack) return;
    const track = activeTrack;
    const wasBlockClick = blockIdxDown !== null && !dragMoved;
    const targetBlockIdx = blockIdxDown;
    const resumePlay = wasPlayingBeforeScrub;

    if (scrubHoldTimer) clearTimeout(scrubHoldTimer);
    isScrubbingTimeline = false;
    activeTrack = null;
    blockIdxDown = null;
    wasPlayingBeforeScrub = false;
    track.classList.remove('scrubbing');
    document.getElementById('scrubPreviewCard')?.classList.add('hidden');

    if (wasBlockClick && studioDraft?.item?.splices?.[targetBlockIdx]) {
      syncStudioDraftFromDom();
      studioDraft.activeSpliceIdx = targetBlockIdx;
      updateStudioSplicerUi({ rebuildRows: true });
      const sp = studioDraft.item.splices[targetBlockIdx];
      const mute = Boolean(sp.muteAudio) || (studioDraft.item.fxTags || []).includes('mute_original_audio');
      jumpPlayerTo(document.getElementById('studioPlayerFrame'), sp.start, sp.end, mute);
      showToast(`▶ Playing Splice #${targetBlockIdx + 1} (${formatTimeSec(sp.start)} → ${formatTimeSec(sp.end)})${sp.muteAudio ? ' 🔇' : ''}`);
    } else {
      applyInstantSeek(scrubLastSec);
      const stageVid = document.getElementById('studioMediaEl');
      if (resumePlay) {
        if (stageVid && stageVid.tagName === 'VIDEO') stageVid.play().catch(() => {});
        else if (ytPlayer && ytPlayerReady) ytPlayer.playVideo?.();
      }
      showToast(`Seeked to ${formatClock(scrubLastSec)}${resumePlay ? '' : ' (Paused)'}`);
    }
  }

  document.addEventListener('pointerup', finishScrub);
  document.addEventListener('pointercancel', finishScrub);
})();

// ---------------- INTERACTIVE LASSO WATERMARK REMOVAL ----------------
(function setupWatermarkLassoTool() {
  let drawing = false;
  let pts = [];

  function drawStroke(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (pts.length < 2) return;
    ctx.save();
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.fillStyle = 'rgba(192, 132, 252, 0.22)';
    ctx.beginPath();
    ctx.moveTo((pts[0].x / 100) * canvas.width, (pts[0].y / 100) * canvas.height);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo((pts[i].x / 100) * canvas.width, (pts[i].y / 100) * canvas.height);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function toPctPoint(canvas, clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0.5, Math.min(99.5, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
    const y = Math.max(0.5, Math.min(99.5, ((clientY - rect.top) / Math.max(1, rect.height)) * 100));
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  }

  document.getElementById('content').addEventListener('pointerdown', (e) => {
    const canvas = e.target.closest('#stLassoCanvas');
    if (!canvas || !studioDraft) return;

    // Handle "Pick Clone Source" click directly on the video/image canvas
    if (studioDraft.pickingCloneWmId) {
      e.preventDefault();
      const pt = toPctPoint(canvas, e.clientX, e.clientY);
      const findWm = (list) => (list || []).find((w) => w.id === studioDraft.pickingCloneWmId);
      const targetWm =
        findWm(studioDraft.item.watermarks) ||
        findWm(studioDraft.item.splices?.[studioDraft.activeSpliceIdx]?.watermarks);
      if (targetWm) {
        targetWm.cloneSource = { x: pt.x, y: pt.y };
        targetWm.blendMode = 'clone_patch';
        studioDraft.dirty = true;
        showToast(`🩹 Clone source set (${Math.round(pt.x)}%, ${Math.round(pt.y)}%) ✓`);
      }
      studioDraft.pickingCloneWmId = null;
      updateStudioWatermarkUi();
      document.getElementById('stUnsavedPill')?.classList.remove('hidden');
      return;
    }

    if (!studioDraft.lassoActive) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(100, Math.round(rect.width));
    canvas.height = Math.max(100, Math.round(rect.height));
    drawing = true;
    pts = [toPctPoint(canvas, e.clientX, e.clientY)];
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    drawStroke(canvas);
  });

  document.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const canvas = document.getElementById('stLassoCanvas');
    if (!canvas) return;
    const pt = toPctPoint(canvas, e.clientX, e.clientY);
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 0.8) {
      pts.push(pt);
      drawStroke(canvas);
    }
  });

  function finishLasso() {
    if (!drawing) return;
    drawing = false;
    const canvas = document.getElementById('stLassoCanvas');
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    if (!studioDraft || pts.length < 1) {
      pts = [];
      return;
    }

    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    let minX = Math.min(...xs);
    let maxX = Math.max(...xs);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);

    // Quick click or tiny micro-drag still places an immediately visible 14% x 10% box
    const wasQuickTap = maxX - minX < 2.5 && maxY - minY < 2.5;
    if (maxX - minX < 2.5 || maxY - minY < 2.5) {
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      minX = Math.max(0.5, cx - 7);
      maxX = Math.min(99.5, cx + 7);
      minY = Math.max(0.5, cy - 5);
      maxY = Math.min(99.5, cy + 5);
      pts = [
        { x: minX, y: minY },
        { x: maxX, y: minY },
        { x: maxX, y: maxY },
        { x: minX, y: maxY },
      ];
    }

    // Simplify polygon to <= 48 vertices cleanly
    const step = Math.max(1, Math.floor(pts.length / 48));
    const sampled = pts.filter((_, idx) => idx % step === 0);

    const scope = studioDraft.wmScope === 'splice' && studioDraft.item.mediaType === 'video' ? 'splice' : 'whole';
    const wmObj = {
      id: `wm_${Date.now().toString(36)}`,
      scope,
      blendMode: 'content_aware_inpaint',
      feather: 8,
      box: {
        x: Number(minX.toFixed(1)),
        y: Number(minY.toFixed(1)),
        w: Number(Math.max(2, maxX - minX).toFixed(1)),
        h: Number(Math.max(2, maxY - minY).toFixed(1)),
      },
      points: sampled,
    };

    if (scope === 'splice') {
      const sp = studioDraft.item.splices?.[studioDraft.activeSpliceIdx];
      if (sp) {
        sp.watermarks = [...(sp.watermarks || []), wmObj];
        showToast(
          wasQuickTap
            ? `🪄 Quick watermark box placed on Splice #${studioDraft.activeSpliceIdx + 1} ✓`
            : `🪄 Watermark lassoed & blended on Splice #${studioDraft.activeSpliceIdx + 1} ✓`
        );
      }
    } else {
      studioDraft.item.watermarks = [...(studioDraft.item.watermarks || []), wmObj];
      showToast(
        wasQuickTap
          ? '🪄 Quick watermark box placed on Whole Clip ✓'
          : '🪄 Watermark lassoed & blended on Whole Clip ✓'
      );
    }

    studioDraft.dirty = true;
    studioDraft.lassoActive = false;
    studioDraft.wmBlendPreview = true;
    pts = [];
    if (studioDraft.subtab !== 'clip') {
      studioDraft.subtab = 'clip';
      document.querySelectorAll('#studioShell .subtab').forEach((b) => b.classList.toggle('active', b.dataset.subtab === 'clip'));
      document.getElementById('stPaneClip')?.classList.remove('hidden');
      document.getElementById('stPaneFx')?.classList.add('hidden');
      document.getElementById('stPaneVoice')?.classList.add('hidden');
    }
    document.getElementById('stUnsavedPill')?.classList.remove('hidden');
    updateStudioWatermarkUi();
  }

  document.addEventListener('pointerup', finishLasso);
  document.addEventListener('pointercancel', finishLasso);

  document.getElementById('content').addEventListener('click', (e) => {
    if (!studioDraft || !e.target.closest('#studioShell')) return;
    if (e.target.id === 'stLassoModeBtn' || e.target.id === 'stWmDrawBtn') {
      studioDraft.pickingCloneWmId = null;
      studioDraft.lassoActive = !studioDraft.lassoActive;
      updateStudioWatermarkUi();
      if (studioDraft.lassoActive) showToast('Draw a lasso loop around the watermark over the video!');
      return;
    }
    if (e.target.classList.contains('st-wm-pick-src')) {
      const row = e.target.closest('.wm-item-row');
      if (!row) return;
      const wmId = row.dataset.wmId;
      studioDraft.lassoActive = false;
      studioDraft.pickingCloneWmId = studioDraft.pickingCloneWmId === wmId ? null : wmId;
      updateStudioWatermarkUi();
      if (studioDraft.pickingCloneWmId) showToast('Click ANY clean spot on the video/image to clone over the watermark!');
      return;
    }
    if (e.target.id === 'stWmPreviewBtn') {
      studioDraft.wmBlendPreview = studioDraft.wmBlendPreview === false;
      updateStudioWatermarkUi();
      return;
    }
    if (e.target.classList.contains('st-wm-scope')) {
      studioDraft.wmScope = e.target.dataset.scope === 'splice' ? 'splice' : 'whole';
      updateStudioWatermarkUi();
      return;
    }
    if (e.target.id === 'stWmClearBtn') {
      studioDraft.item.watermarks = [];
      for (const sp of studioDraft.item.splices || []) sp.watermarks = [];
      studioDraft.dirty = true;
      updateStudioWatermarkUi();
      document.getElementById('stUnsavedPill')?.classList.remove('hidden');
      showToast('Cleared all watermark masks.');
      return;
    }
    if (e.target.classList.contains('st-wm-cover-clear')) {
      const row = e.target.closest('.wm-item-row');
      if (!row) return;
      const wmId = row.dataset.wmId;
      const scope = row.dataset.wmScope;
      const targetList =
        scope === 'splice' ? studioDraft.item.splices?.[studioDraft.activeSpliceIdx]?.watermarks || [] : studioDraft.item.watermarks || [];
      const found = targetList.find((w) => w.id === wmId);
      if (found) {
        delete found.coverColor;
        studioDraft.dirty = true;
        updateStudioWatermarkUi();
        document.getElementById('stUnsavedPill')?.classList.remove('hidden');
      }
      return;
    }
    if (e.target.classList.contains('st-wm-del')) {
      const row = e.target.closest('.wm-item-row');
      if (!row) return;
      const wmId = row.dataset.wmId;
      const scope = row.dataset.wmScope;
      if (scope === 'splice') {
        const sp = studioDraft.item.splices?.[studioDraft.activeSpliceIdx];
        if (sp) sp.watermarks = (sp.watermarks || []).filter((w) => w.id !== wmId);
      } else {
        studioDraft.item.watermarks = (studioDraft.item.watermarks || []).filter((w) => w.id !== wmId);
      }
      studioDraft.dirty = true;
      updateStudioWatermarkUi();
      document.getElementById('stUnsavedPill')?.classList.remove('hidden');
    }
  });

  document.getElementById('content').addEventListener('change', (e) => {
    if (!studioDraft) return;
    if (!e.target.classList.contains('st-wm-blend') && !e.target.classList.contains('st-wm-cover')) return;
    const row = e.target.closest('.wm-item-row');
    if (!row) return;
    const wmId = row.dataset.wmId;
    const scope = row.dataset.wmScope;
    const targetList =
      scope === 'splice' ? studioDraft.item.splices?.[studioDraft.activeSpliceIdx]?.watermarks || [] : studioDraft.item.watermarks || [];
    const found = targetList.find((w) => w.id === wmId);
    if (found) {
      if (e.target.classList.contains('st-wm-blend')) found.blendMode = e.target.value;
      if (e.target.classList.contains('st-wm-cover')) found.coverColor = e.target.value;
      studioDraft.dirty = true;
      updateStudioWatermarkUi();
      document.getElementById('stUnsavedPill')?.classList.remove('hidden');
    }
  });

  document.getElementById('content').addEventListener('input', (e) => {
    if (!studioDraft) return;
    if (e.target.classList.contains('st-wm-cover')) {
      const row = e.target.closest('.wm-item-row');
      if (!row) return;
      const wmId = row.dataset.wmId;
      const scope = row.dataset.wmScope;
      const targetList =
        scope === 'splice' ? studioDraft.item.splices?.[studioDraft.activeSpliceIdx]?.watermarks || [] : studioDraft.item.watermarks || [];
      const found = targetList.find((w) => w.id === wmId);
      if (found) {
        found.coverColor = e.target.value;
        studioDraft.dirty = true;
        const wrap = document.getElementById('stWmOverlayWrap');
        if (wrap) wrap.innerHTML = buildWatermarksStageHtml();
        document.getElementById('stUnsavedPill')?.classList.remove('hidden');
      }
      return;
    }
    if (!e.target.classList.contains('st-wm-feather')) return;
    const row = e.target.closest('.wm-item-row');
    if (!row) return;
    const wmId = row.dataset.wmId;
    const scope = row.dataset.wmScope;
    const targetList =
      scope === 'splice' ? studioDraft.item.splices?.[studioDraft.activeSpliceIdx]?.watermarks || [] : studioDraft.item.watermarks || [];
    const found = targetList.find((w) => w.id === wmId);
    if (found) {
      found.feather = Number(e.target.value || 8);
      const valSpan = row.querySelector('.wm-feather-wrap span');
      if (valSpan) valSpan.textContent = `${found.feather}px`;
      studioDraft.dirty = true;
      const wrap = document.getElementById('stWmOverlayWrap');
      if (wrap) wrap.innerHTML = buildWatermarksStageHtml();
      renderPixelInpaintOverlay();
      document.getElementById('stUnsavedPill')?.classList.remove('hidden');
    }
  });

  const mobileFiltersBtn = document.getElementById('mobileFiltersToggleBtn');
  const collapsibleBody = document.getElementById('collapsibleConsoleBody');
  if (mobileFiltersBtn && collapsibleBody) {
    mobileFiltersBtn.addEventListener('click', () => {
      const open = collapsibleBody.classList.toggle('open');
      mobileFiltersBtn.setAttribute('aria-expanded', String(open));
      mobileFiltersBtn.textContent = open ? '⚙️ Hide Filters ▴' : '⚙️ Filters ▾';
    });
  }
})();

async function loadState(skipIntroRender = false) {
  const res = await fetch('/api/state');
  state = await res.json();

  const warn = document.getElementById('cloudWarn');
  if (state.storageMode === 'readonly-cloud') {
    warn.classList.remove('hidden');
    warn.className = 'alert';
    warn.innerHTML =
      '<b>Vercel storage notice:</b> Set <code>GITHUB_TOKEN</code> in Vercel Environment Variables to persist approvals, declined items, episodes &amp; Studio edits.';
  } else {
    warn.classList.add('hidden');
  }

  updateSyncBadge();
  applyModeChrome();
  if (!skipIntroRender && !introDismissed) renderIntroCard();
  render();
}

loadState();
