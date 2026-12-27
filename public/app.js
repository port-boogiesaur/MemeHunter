import { icon } from './modules/icons.js?v=16';
import {
  COLLECTIONS,
  EPISODE_TEMPLATES,
  SUGGESTED_TAGS,
  buildLibraryCorpus,
  computeEpisodeHealth,
  findDuplicateMatch,
  isSourceUnavailable,
  scoreCandidatePotential,
  searchGlobalLibrary,
} from './modules/intelligence.js?v=16';
import {
  buildTagsCollectionsBarHtml,
  renderEmptyStateHtml,
  renderEpisodeHealthPanel,
  renderFavoritesListInner,
  renderFavoritesView,
  renderGlobalLibraryResultsHtml,
  renderGlobalLibraryView,
  renderHomeDashboard,
  renderRapidReviewView,
  renderSourceRecoveryHtml,
} from './modules/workspace-views.js?v=16';
import { renderUnifiedStudioView } from './modules/studio-view.js?v=16';
import { renderAudioLabView } from './modules/audio-lab.js?v=16';
import {
  DEFAULT_HUMANIZE,
  DEFAULT_POST_PROCESSING,
  POST_PROCESSING_PRESETS,
  VOICE_PRESETS,
  VOICE_STYLES,
  audioEngine,
} from './modules/audio-engine.js?v=16';
import { bindAudioPlayerEvents, globalAudioController } from './modules/audio-player.js?v=16';
import { deleteAudioBlob, saveAudioBlob } from './modules/audio-db.js?v=16';
import {
  buildProductionBriefJson,
  deleteMaskKeyframe,
  interpolateMaskAtTime,
  normalizeWatermarkMask,
  translatePointsToBox,
  upsertMaskKeyframe,
} from './modules/keyframe-utils.js?v=16';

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
  workspace: {
    favorites: [],
    presets: [],
    activity: [],
    episodeSnapshots: {},
    audioLab: { assets: [], pronunciations: [] },
  },
};

function loadSavedAudioDraft() {
  try {
    const raw = JSON.parse(localStorage.getItem('memehunter_audiolab_draft') || 'null');
    if (raw && typeof raw === 'object') return raw;
  } catch {}
  return null;
}
function saveLocalAudioDraft(d) {
  try {
    localStorage.setItem('memehunter_audiolab_draft', JSON.stringify(d));
  } catch {}
}

let studioSelectedSplices = new Set();
let studioOpenAccordions = new Set(['edit']);
let studioActiveWmId = '';
let studioCopiedKeyframe = null;
let studioCopiedMask = null;
let studioPlayheadSec = 0;

let audioLabReturnContext = null;
let audioLabDraft = loadSavedAudioDraft() || {
  id: '',
  title: '',
  script: '',
  voiceId: 'filipino_male',
  presetId: 'natural',
  style: 'conversational',
  humanize: { ...DEFAULT_HUMANIZE },
  postProcessing: { ...DEFAULT_POST_PROCESSING },
  activeVersion: 0,
  versions: [],
  dirty: false,
};
let audioLabLibQuery = '';
let audioLabGenerating = false;
let audioLabAbortController = null;
let audioLabProgress = null;
let audioLabError = null;
let audioLabErrDetailsOpen = false;
let audioLabSamplePlayingId = '';
let audioLabStylePreviewLoading = false;
let audioLabHumanizeOpen = false;
let audioLabPostOpen = false;
let audioLabQualityOpen = false;
let audioLabCompareOpen = false;
let audioLabCompareState = {
  a: { voiceId: 'filipino_male', style: 'conversational' },
  b: { voiceId: 'filipino_male', style: 'storyteller' },
  running: false,
  result_a: null,
  result_b: null,
};

function loadSavedPrefs() {
  try {
    return JSON.parse(localStorage.getItem('memehunter_prefs') || '{}') || {};
  } catch {
    return {};
  }
}
const userPrefs = loadSavedPrefs();
function savePrefs(patch = {}) {
  Object.assign(userPrefs, patch);
  try {
    localStorage.setItem('memehunter_prefs', JSON.stringify(userPrefs));
  } catch {}
}

let activeTab = 'home';
let librarySubview = 'search'; // 'search' | 'declined'
let langMode = localStorage.getItem('memehunter_lang_mode') === 'ph' ? 'ph' : 'en';
let introDismissed = false;
let pendingSaveCheckerOrigin = 'topbar'; // 'intro' | 'topbar'
let listFilterType = 'all'; // 'all' | 'image' | 'video'
let listFilterPlatform = 'all';
let listFilterQuery = '';
let queueSortMode = userPrefs.queueSort || 'recommended';
let focusedCardIdx = -1;
let rapidIdx = 0;
let activePresetId = userPrefs.lastPresetId || '';
let dismissedDupIds = new Set();
let favQuery = '';
let favCol = 'all';
let libQuery = '';
let libBucket = 'all';
let libTag = '';
let libCol = '';
let studioFocusMode = false;
let listDensity = userPrefs.density === 'compact' ? 'compact' : 'comfortable';
let snapshotDebounceTimer = null;
let selectedIds = new Set();
let openPickerId = '';
let queueRenderLimit = 24;
let libRenderLimit = 60;
let syncFailedError = null;
let lastFocusedBeforeModal = null;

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

function showToast(msg, opts = {}) {
  const wrap = document.getElementById('toastContainer');
  const isErr = opts.type === 'error' || /\b(error|failed|could not|invalid|unavailable)\b/i.test(String(msg || ''));
  const t = document.createElement('div');
  t.className = isErr ? 'toast is-err' : 'toast';
  const msgBox = document.createElement('div');
  msgBox.className = 'toast-msg';
  msgBox.innerHTML = `${icon(isErr ? 'alertCircle' : 'checkCircle', 15, 'toast-icon')}<span></span>`;
  msgBox.querySelector('span').textContent = String(msg || '').replace(/\s*[✓✕⚠⭐🪄🎬📦🔎⚡🔊🔇✂️▶↺💾]+/g, '').trim();
  t.appendChild(msgBox);

  const undoFn = opts.onUndo || opts.undo;
  if (typeof undoFn === 'function') {
    const uBtn = document.createElement('button');
    uBtn.type = 'button';
    uBtn.className = 'toast-undo-btn';
    uBtn.textContent = opts.undoLabel || 'Undo';
    uBtn.addEventListener('click', async () => {
      uBtn.disabled = true;
      t.remove();
      try {
        await undoFn();
      } catch (err) {
        showToast(`Undo failed: ${err.message}`, { type: 'error' });
      }
    });
    t.appendChild(uBtn);
  }

  wrap.appendChild(t);
  setTimeout(() => { if (t.isConnected) t.remove(); }, undoFn ? 7500 : 3200);
}

async function callWorkspaceApi(payload, silent = false) {
  try {
    const res = await fetch('/api/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, langMode }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Workspace sync failed');
    if (data.workspace) state.workspace = data.workspace;
    if (data.episodes) state.episodes = data.episodes;
    if (Array.isArray(data.approvedList)) {
      if (langMode === 'ph') state.approvedPinoy = data.approvedList;
      else state.approved = data.approvedList;
    }
    return data;
  } catch (err) {
    if (!silent) showToast(`Sync note: ${err.message}`);
    return null;
  }
}

function recordLocalActivity(text, kind = 'info') {
  const entry = {
    id: `act_${Date.now().toString(36)}`,
    text,
    kind,
    langMode,
    createdAt: new Date().toISOString(),
  };
  if (!state.workspace) state.workspace = { favorites: [], presets: [], activity: [], episodeSnapshots: {} };
  state.workspace.activity = [entry, ...(state.workspace.activity || [])].slice(0, 50);
  enqueueSync(() => callWorkspaceApi({ action: 'log_activity', entry }, true));
}

function scheduleAutosaveSnapshot(reason = 'Autosave checkpoint') {
  if (snapshotDebounceTimer) clearTimeout(snapshotDebounceTimer);
  snapshotDebounceTimer = setTimeout(() => {
    const track = currentTrack();
    const active = track.activeEpisode;
    const approved = modeApproved();
    if (!active?.id || !approved.length) return;
    enqueueSync(() =>
      callWorkspaceApi(
        {
          action: 'save_snapshot',
          episodeId: active.id,
          episodeMeta: active,
          items: JSON.parse(JSON.stringify(approved)),
          reason,
        },
        true
      )
    );
  }, 4000);
}

function isItemFavorite(id) {
  return (state.workspace?.favorites || []).some((f) => f.id === id);
}

async function toggleFavoriteItem(item) {
  if (!item?.id) return;
  if (!state.workspace) state.workspace = { favorites: [], presets: [], activity: [], episodeSnapshots: {} };
  const wasFav = isItemFavorite(item.id);
  if (wasFav) {
    state.workspace.favorites = state.workspace.favorites.filter((f) => f.id !== item.id);
  } else {
    state.workspace.favorites = [{ ...item, langMode: item.langMode || langMode, favoritedAt: new Date().toISOString() }, ...state.workspace.favorites];
  }
  updateTabCounts();
  render();
  showToast(wasFav ? 'Removed from Favorites' : 'Added to Favorites', {
    onUndo: () => toggleFavoriteItem(item),
  });
  enqueueSync(() => callWorkspaceApi({ action: 'toggle_favorite', id: item.id, item }, true));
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
    if (!clean || /^pasted\s+(youtube|tiktok|instagram|facebook|x|link)/i.test(clean)) continue;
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

function humanizeError(err, fallback = 'Action could not complete') {
  const raw = String(err?.message || err || '').trim();
  if (/READONLY_CLOUD|github_token|409/i.test(raw)) {
    return {
      summary: 'Changes are temporary — connect GITHUB_TOKEN on Vercel to persist edits.',
      technical: raw,
    };
  }
  if (/failed to fetch|networkerror|load failed/i.test(raw)) {
    return {
      summary: 'Network connection interrupted while saving. Click Retry to sync again.',
      technical: raw,
    };
  }
  if (/404|not found/i.test(raw)) {
    return {
      summary: 'Requested item or stream could not be found.',
      technical: raw,
    };
  }
  if (/500|internal/i.test(raw)) {
    return {
      summary: 'Server ran into an issue handling that source. Try Retry or open the original URL.',
      technical: raw,
    };
  }
  return { summary: raw || fallback, technical: raw };
}

function updateSyncBadge() {
  const badge = document.getElementById('storageBadge');
  if (pendingSyncCount > 0) {
    badge.textContent = `Syncing (${pendingSyncCount})...`;
    badge.className = 'badge syncing';
    badge.title = 'Saving changes to workspace';
  } else if (syncFailedError) {
    badge.textContent = 'Save Error · Retry';
    badge.className = 'badge error';
    badge.title = `${syncFailedError} — Click to check / reload state`;
  } else if (state.storageMode === 'github') {
    badge.textContent = 'Synced: GitHub Repo';
    badge.className = 'badge ok';
    badge.title = 'Changes commit automatically to GitHub';
  } else if (state.storageMode === 'local') {
    badge.textContent = 'Local Repo Mode';
    badge.className = 'badge ok';
    badge.title = 'Changes save directly to local data/*.json';
  } else {
    badge.textContent = 'Cloud Read-Only';
    badge.className = 'badge warn';
    badge.title = 'Set GITHUB_TOKEN to save edits permanently';
  }
}

function enqueueSync(fn, onErrorMsg) {
  pendingSyncCount++;
  updateSyncBadge();
  syncChain = syncChain
    .then(async () => {
      await fn();
      syncFailedError = null;
    })
    .catch((err) => {
      const nice = humanizeError(err, onErrorMsg || 'Sync failed');
      syncFailedError = nice.technical || nice.summary;
      showToast(`${onErrorMsg || 'Could not save'}: ${nice.summary}`, {
        onUndo: () => loadState(true),
        undoLabel: 'Reload',
      });
    })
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
  saveBadge.textContent = isSaved ? 'Saved' : approved.length || active?.dirty ? 'Unsaved' : 'Draft';
  saveBadge.className = `ep-save-state ${isSaved ? 'saved' : 'unsaved'}`;

  document.getElementById('epStatsLabel').textContent = `${approved.length} clip${approved.length === 1 ? '' : 's'} · ${totalSplices} splice${totalSplices === 1 ? '' : 's'}`;
  const epCountEl = document.querySelector('.nav-count[data-count-for="episodes"]');
  if (epCountEl) epCountEl.textContent = String((track.savedEpisodes || []).length);
}

function updateTabCounts() {
  const modeFavsCount = (state.workspace?.favorites || []).filter((f) => (f.langMode || 'en') === langMode).length;
  const audioCount = (state.workspace?.audioLab?.assets || []).length;
  const map = {
    queue: modeQueue().length,
    approved: modeApproved().length,
    favorites: modeFavsCount,
    audiolab: audioCount,
  };
  for (const [k, v] of Object.entries(map)) {
    const el = document.querySelector(`.nav-count[data-count-for="${k}"]`);
    if (el) el.textContent = String(v);
  }
  const decEl = document.getElementById('tabDeclined');
  if (decEl) decEl.textContent = String(modeDeclined().length);
  updateEpisodeHud();
}

function renderPresetBar() {
  const row = document.getElementById('presetPillsRow');
  if (!row) return;
  const presets = (state.workspace?.presets || []).filter((p) => !p.langMode || p.langMode === langMode);
  row.innerHTML = presets
    .map(
      (p) => `
      <span class="preset-pill ${activePresetId === p.id ? 'active' : ''}" data-preset-id="${esc(p.id)}">
        <span class="run-preset-btn">${esc(p.name)}</span>
        ${!p.builtin ? `<button type="button" class="preset-edit-x preset-rename" data-tooltip="Rename preset" aria-label="Rename preset">${icon('edit', 11)}</button><button type="button" class="preset-edit-x preset-del" data-tooltip="Delete preset" aria-label="Delete preset">${icon('x', 11)}</button>` : ''}
      </span>`
    )
    .join('');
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
    if (bannerTitle) bannerTitle.textContent = 'Pinoy Raw Track · Tagalog & Bisaya Encounters';
    if (bannerSub) bannerSub.textContent = 'Raw clips across TikTok, Facebook, YouTube & Classics · Zero podcasts or EN imports';
    mediaSel.value = 'videos_only';
    mediaSel.disabled = true;
    phLangSel.classList.remove('hidden');
    queryIn.placeholder = "Search Tagalog or Bisaya raw clips (e.g. 'jeepney', 'bisaya binuang', 'kanto')...";
    huntLabel.textContent = 'Hunt Pinoy';
  } else {
    if (bannerTitle) bannerTitle.textContent = 'EN Global Track · Zero-Politics Memes & Cuts';
    if (bannerSub) bannerSub.textContent = 'Images and video cuts across Reddit, TikTok, Instagram, X & Facebook';
    mediaSel.disabled = false;
    if (mediaSel.value === 'videos_only') mediaSel.value = 'images_then_video';
    phLangSel.classList.add('hidden');
    queryIn.placeholder = "Search EN memes (e.g. 'parking ticket', '2014 vine', 'cursed dog')...";
    huntLabel.textContent = 'Hunt';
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

  renderPresetBar();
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
let introUnmountedIframe = false;

function hideIntroOverlay() {
  introDismissed = true;
  document.body.classList.remove('intro-open');
  const ov = document.getElementById('introOverlay');
  ov.classList.add('leaving');
  setTimeout(() => ov.classList.add('hidden'), 320);
  if (introUnmountedIframe) {
    introUnmountedIframe = false;
    render();
  }
}

function showIntroOverlay() {
  introDismissed = false;
  closeMobileSidebar();
  const iframes = document.querySelectorAll('.app-shell iframe');
  if (iframes.length) {
    introUnmountedIframe = true;
    iframes.forEach((f) => f.remove());
  }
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
  const modeLabel = langMode === 'ph' ? 'PH · Pinoy Raw' : 'EN · Global';

  if (!track.hasStartedOnce) {
    const preNote = approved.length
      ? `${approved.length} approved clip${approved.length === 1 ? '' : 's'} ready — starting compiles directly into <b>Episode 1 - ${esc(generateLocalSummary(approved))}</b>.`
      : `Starts on <b>Episode 1</b> (${esc(modeLabel)}). Approved clips compile into this episode with automatic naming.`;
    card.innerHTML = `
      <div style="text-align:center">
        <span class="badge" style="margin-bottom:10px">${esc(modeLabel)} · First Session</span>
        <h2 style="margin:0 0 8px;font-size:18px;font-weight:600">Start Episode 1</h2>
        <p style="color:var(--muted);font-size:13px;line-height:1.5;margin:0 0 18px">${preNote}</p>
        <button type="button" id="introStartBtn" class="btn btn-primary btn-lg">
          ${icon('play', 16)} Start Episode 1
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
      <span class="badge">${esc(modeLabel)} · ${(track.savedEpisodes || []).length} archived</span>
      <span class="ep-save-state ${isSaved ? 'saved' : 'unsaved'}">${isSaved ? 'Previous Saved' : 'Previous Unsaved'}</span>
    </div>
    <div class="intro-choice-grid">
      <div class="intro-choice-box">
        <div>
          <h3>Continue Previous Episode</h3>
          <p><b>${esc(prevName)}</b><br/>${approved.length} approved clip${approved.length === 1 ? '' : 's'} ready to edit or keep hunting.</p>
        </div>
        <button type="button" id="introContinueBtn" class="btn btn-primary">
          ${icon('play', 14)} Continue Episode ${prevEpNum}
        </button>
      </div>
      <div class="intro-choice-box">
        <div>
          <h3>Start New Episode</h3>
          <p>${
            isSaved
              ? `Open a clean draft on <b>Episode ${nextEpNumPreview}</b> while keeping archived episodes safe.`
              : `Checks whether <b>Episode ${prevEpNum}</b> should be saved or discarded cleanly on <b>Episode ${nextEpNumPreview}</b>.`
          }</p>
        </div>
        <button type="button" id="introNewEpBtn" class="btn btn-approve">
          ${icon('plus', 14)} New Episode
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

function syncOverlayBodyState() {
  const anyModalOpen = ['saveCheckerModal', 'cmdPaletteModal', 'preExportModal', 'templateModal', 'versionHistoryModal', 'helpModal', 'lightboxModal', 'audioPickerModal'].some((id) => {
    const el = document.getElementById(id);
    return el && !el.classList.contains('hidden');
  });
  document.body.classList.toggle('overlay-active', anyModalOpen);
}

function openSaveCheckerModal(origin = 'topbar') {
  closeMobileSidebar();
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
  syncOverlayBodyState();
}

function closeSaveCheckerModal() {
  document.getElementById('saveCheckerModal').classList.add('hidden');
  syncOverlayBodyState();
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
    showToast(`Started Episode ${active?.number || getNextEpNumClient(currentTrack())}`);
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
      showToast('Started Episode 1');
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
    showToast(`Saved previous episode & started Episode ${data.episodes[langMode]?.activeEpisode?.number}`);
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
  const prevTrackEp = currentTrack().activeEpisode ? JSON.parse(JSON.stringify(currentTrack().activeEpisode)) : null;
  const prevApproved = JSON.parse(JSON.stringify(modeApproved()));
  const undoMode = langMode;
  try {
    const data = await callEpisodesApi({ action: 'start_new', resolution: 'discard_then_new' });
    closeSaveCheckerModal();
    hideIntroOverlay();
    const epNum = data.episodes[langMode]?.activeEpisode?.number;
    showToast(`Discarded unsaved draft · Ready on Episode ${epNum}`, {
      onUndo: async () => {
        if (langMode !== undoMode) langMode = undoMode;
        await callWorkspaceApi({
          action: 'restore_discarded_episode',
          langMode: undoMode,
          activeEpisode: prevTrackEp,
          approvedList: prevApproved,
        });
        applyModeChrome();
        updateTabCounts();
        render();
        showToast('Restored discarded episode draft');
      },
    });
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
    showToast(`Saved "${data.savedEpisode.name}"`);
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
    showToast('Updated episode summary');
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
      <input type="text" class="sp-start splice-time" value="${esc(formatTimeSec(sp.start))}" placeholder="0:00" title="Start time (MM:SS or seconds)" />
      <span style="text-align:center;color:var(--muted)">&rarr;</span>
      <input type="text" class="sp-end splice-time" value="${esc(formatTimeSec(sp.end))}" placeholder="0:12" title="End time (MM:SS or seconds)" />
      <input type="text" class="sp-note" value="${esc(sp.note || '')}" placeholder="Splice label or note..." />
      <button type="button" class="btn btn-sm btn-mute sp-mute ${muted ? 'muted' : ''}" data-muted="${muted ? 'true' : 'false'}" data-tooltip="${muted ? 'Audio Muted' : 'Mute Splice Audio'}" aria-label="Toggle mute">${icon(muted ? 'volumeX' : 'volume2', 14)}</button>
      <button type="button" class="btn btn-sm sp-play" data-tooltip="Play splice" aria-label="Play splice">${icon('play', 14)}</button>
      <button type="button" class="btn btn-sm sp-del" data-tooltip="Remove splice" aria-label="Remove splice">${icon('x', 14)}</button>
    </div>`;
}

function buildLineRowHtml(ln = { preset: 'narrator_deadpan', text: '' }) {
  return `
    <div class="line-row">
      <select class="ln-preset">
        ${PRESETS.map((p) => `<option value="${p}" ${ln.preset === p ? 'selected' : ''}>${p}</option>`).join('')}
      </select>
      <input class="ln-text" value="${esc(ln.text)}" placeholder="Spoken line or caption..." />
      <button type="button" class="btn btn-sm ln-del" data-tooltip="Remove line" aria-label="Remove line">${icon('x', 14)}</button>
    </div>`;
}

function normalizePastedUrl(raw = '') {
  const txt = String(raw || '').trim();
  const match = txt.match(/https?:\/\/[^\s<>"']+/i);
  if (match) return match[0].replace(/[),.;]+$/, '');
  if (/^(?:www\.|m\.|vt\.|vm\.)?(?:youtube\.com|youtu\.be|tiktok\.com|instagram\.com|facebook\.com|fb\.watch|x\.com|twitter\.com|reddit\.com|redd\.it|i\.redd\.it|v\.redd\.it|dailymotion\.com|imgur\.com)\//i.test(txt)) {
    return `https://${txt.split(/\s+/)[0]}`;
  }
  return '';
}

window.__mhVideoFallback = function (vid) {
  if (!vid || vid.dataset.fbApplied) return;
  vid.dataset.fbApplied = '1';
  const wrap = vid.parentElement;
  if (!wrap) return;
  const fb = vid.dataset.fbProvider || '';
  const ttId = vid.dataset.tiktokId || '';
  const igId = vid.dataset.igId || '';
  const igKind = vid.dataset.igKind || 'reel';
  const twId = vid.dataset.tweetId || '';
  const srcUrl = vid.dataset.sourceUrl || vid.src || '';
  const idAttr = vid.id ? ` id="${vid.id}"` : '';

  if (fb === 'tiktok' && ttId) {
    vid.outerHTML = `<iframe${idAttr} src="https://www.tiktok.com/embed/v2/${encodeURIComponent(ttId)}" allowfullscreen loading="lazy"></iframe>`;
    return;
  }
  if (fb === 'instagram' && igId) {
    vid.outerHTML = `<iframe${idAttr} src="https://www.instagram.com/${encodeURIComponent(igKind)}/${encodeURIComponent(igId)}/embed/" allowfullscreen loading="lazy"></iframe>`;
    return;
  }
  if (fb === 'twitter' && twId) {
    vid.outerHTML = `<iframe${idAttr} src="https://platform.twitter.com/embed/Tweet.html?id=${encodeURIComponent(twId)}&theme=dark" allowfullscreen loading="lazy"></iframe>`;
    return;
  }
  if (fb === 'reddit' && vid.dataset.embedUrl) {
    vid.outerHTML = `<iframe${idAttr} src="${esc(vid.dataset.embedUrl)}" allowfullscreen loading="lazy"></iframe>`;
    return;
  }
  const thumb = vid.dataset.thumbUrl || '';
  vid.outerHTML = `
    <div class="ext-thumb-card">
      ${thumb ? `<img src="${esc(thumb)}" alt="" />` : ''}
      <div class="ext-thumb-overlay">
        <span class="pill video">Stream Blocked — Open Source</span>
        <a class="btn btn-primary btn-sm" href="${esc(srcUrl)}" target="_blank">Open Link ↗</a>
      </div>
    </div>`;
};

function renderPlayerHtml(meta, mediaUrl, title = '', idPrefix = '') {
  if (meta.mediaType === 'image') {
    return `<img src="${esc(mediaUrl)}" alt="${esc(title)}" />`;
  }
  if (meta.videoProvider === 'youtube' && meta.youtubeId) {
    const originParam = typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
    return `<iframe ${idPrefix ? `id="${idPrefix}"` : ''} src="https://www.youtube.com/embed/${esc(meta.youtubeId)}?start=0&enablejsapi=1&playsinline=1${originParam}" allowfullscreen allow="autoplay; encrypted-media" loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'tiktok' && meta.tiktokId) {
    return `<iframe ${idPrefix ? `id="${idPrefix}"` : ''} src="https://www.tiktok.com/embed/v2/${esc(meta.tiktokId)}" allowfullscreen loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'instagram' && meta.instagramId) {
    return `<iframe ${idPrefix ? `id="${idPrefix}"` : ''} src="https://www.instagram.com/${esc(meta.instagramKind || 'reel')}/${esc(meta.instagramId)}/embed/" allowfullscreen loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'facebook' && meta.embedUrl) {
    return `<iframe ${idPrefix ? `id="${idPrefix}"` : ''} src="${esc(meta.embedUrl)}" allowfullscreen allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share" loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'twitter' && meta.tweetId) {
    return `<iframe ${idPrefix ? `id="${idPrefix}"` : ''} src="https://platform.twitter.com/embed/Tweet.html?id=${esc(meta.tweetId)}&theme=dark" allowfullscreen loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'reddit' && meta.embedUrl) {
    return `<iframe ${idPrefix ? `id="${idPrefix}"` : ''} src="${esc(meta.embedUrl)}" allowfullscreen loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'dailymotion' && meta.dailymotionId) {
    return `<iframe ${idPrefix ? `id="${idPrefix}"` : ''} src="https://www.dailymotion.com/embed/video/${esc(meta.dailymotionId)}?start=0" allowfullscreen allow="autoplay; encrypted-media" loading="lazy"></iframe>`;
  }
  if (meta.videoProvider === 'direct_mp4') {
    return `<video ${idPrefix ? `id="${idPrefix}"` : ''} controls playsinline preload="metadata" src="${esc(mediaUrl)}" poster="${esc(meta.thumbUrl || '')}" data-fb-provider="${esc(meta.fallbackVideoProvider || '')}" data-embed-url="${esc(meta.embedUrl || '')}" data-tiktok-id="${esc(meta.tiktokId || '')}" data-ig-id="${esc(meta.instagramId || '')}" data-ig-kind="${esc(meta.instagramKind || 'reel')}" data-tweet-id="${esc(meta.tweetId || '')}" data-thumb-url="${esc(meta.thumbUrl || '')}" data-source-url="${esc(meta.sourceUrl || mediaUrl)}" onerror="window.__mhVideoFallback(this)"></video>`;
  }
  return renderSourceRecoveryHtml(meta, mediaUrl, title, esc, { showRemove: activeTab === 'approved' });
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
  clone.watermarks = Array.isArray(clone.watermarks) ? clone.watermarks.map((w) => normalizeWatermarkMask({ ...w, scope: 'whole' })) : [];
  clone.playbackRate = Number(clone.playbackRate || 1);
  clone.pacing = clone.pacing || 'normal';
  clone.transitionIntent = clone.transitionIntent || 'hard_cut';
  clone.duckingIntent = clone.duckingIntent || 'light';
  clone.markers = Array.isArray(clone.markers) ? clone.markers : [];
  clone.studioPresetId = clone.studioPresetId || '';
  clone.userComment = clone.userComment || '';
  clone.editingNote = clone.editingNote && typeof clone.editingNote === 'object'
    ? { ...clone.editingNote, text: String(clone.editingNote.text ?? clone.userComment ?? '') }
    : { text: clone.userComment || '', scope: 'clip', clipId: clone.id || '', episodeId: currentTrack().activeEpisode?.id || '', updatedAt: clone.updatedAt || null };
  clone.attachedAudio = clone.attachedAudio && typeof clone.attachedAudio === 'object' ? { ...clone.attachedAudio } : null;
  clone.tags = Array.isArray(clone.tags) ? clone.tags : [];
  clone.collections = Array.isArray(clone.collections) ? clone.collections : [];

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
            watermarks: Array.isArray(s.watermarks) ? s.watermarks.map((w) => normalizeWatermarkMask({ ...w, scope: 'splice' })) : [],
            note: s.note || '',
            timingNote: s.timingNote || '',
            pacing: s.pacing || clone.pacing || 'normal',
            transitionIntent: s.transitionIntent || clone.transitionIntent || 'hard_cut',
            duckingIntent: s.duckingIntent || clone.duckingIntent || 'light',
          }))
        : [{ id: 'sp_1', start: Number(clone.clipStart || 0), end: Number(clone.clipEnd || 15), role: 'main', muteAudio: false, crop: normalizeCropObj(null), watermarks: [], note: '', timingNote: '' }];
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
  const defaultAsp =
    item.formatTarget === '9:16'
      ? '9:16'
      : item.formatTarget === '16:9'
      ? '16:9'
      : userPrefs.lastAspect || 'orig';
  studioSelectedSplices = new Set();
  studioPlayheadSec = 0;
  studioActiveWmId = '';
  studioDraft = {
    item: normalizeItemForStudio(item),
    sourceKind,
    originalId: item.id || null,
    aspectPreview: defaultAsp,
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
  showToast(`Auditioning ${preset}...`);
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
    .map((sp, i) => `<button type="button" class="timeline-pill ${i === studioDraft.activeSpliceIdx ? 'active-pill' : ''}" data-sp-idx="${i}">#${i + 1} ${esc(formatClock(sp.start))}–${esc(formatClock(sp.end))}${sp.muteAudio ? ` ${icon('volumeX', 11)}` : ''}${spliceHasCrop(sp.crop) ? ` ${icon('crop', 11)}` : ''}</button>`)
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
  const panel = document.getElementById('stCropBoxPanel') || document.getElementById('studioShell');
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

function findStudioWatermarkById(wmId) {
  if (!studioDraft) return null;
  const it = studioDraft.item;
  const whole = it.watermarks || [];
  const sp = it.splices?.[studioDraft.activeSpliceIdx];
  const spWms = sp?.watermarks || [];
  if (wmId) {
    const w1 = whole.find((w) => w.id === wmId);
    if (w1) return { mask: w1, list: whole, scope: 'whole' };
    const w2 = spWms.find((w) => w.id === wmId);
    if (w2) return { mask: w2, list: spWms, scope: 'splice' };
  }
  if (whole[0]) return { mask: whole[0], list: whole, scope: 'whole' };
  if (spWms[0]) return { mask: spWms[0], list: spWms, scope: 'splice' };
  return null;
}

function buildWatermarksStageHtml() {
  const all = getActiveStudioWatermarks();
  if (!all.length) return '';
  const showBlend = studioDraft?.wmBlendPreview !== false;
  const showOutline = Boolean(studioDraft?.lassoActive);
  const tSec = Number(studioPlayheadSec || 0);

  const poses = all.map((w) => ({ w, pose: interpolateMaskAtTime(w, tSec) }));

  const patches = showBlend
    ? poses
        .map(({ w, pose }) => {
          const polyPts =
            Array.isArray(pose.points) && pose.points.length >= 3
              ? pose.points.map((p) => `${p.x}% ${p.y}%`).join(', ')
              : `${pose.x}% ${pose.y}%, ${pose.x + pose.w}% ${pose.y}%, ${pose.x + pose.w}% ${pose.y + pose.h}%, ${pose.x}% ${pose.y + pose.h}%`;
          const baseBlur = w.blendMode === 'soft_blur_blend' ? 18 : 13;
          const feather = Math.max(0, Number(pose.feather ?? 8));
          const blurPx = Math.round(baseBlur + feather * 0.45);
          return `<div class="wm-blend-patch" style="clip-path:polygon(${polyPts});-webkit-clip-path:polygon(${polyPts});backdrop-filter:blur(${blurPx}px) contrast(0.95) saturate(1.06);-webkit-backdrop-filter:blur(${blurPx}px) contrast(0.95) saturate(1.06);"></div>`;
        })
        .join('')
    : '';

  const svgShapes = poses
    .map(({ w, pose }) => {
      const pts =
        Array.isArray(pose.points) && pose.points.length >= 3
          ? pose.points.map((p) => `${p.x},${p.y}`).join(' ')
          : `${pose.x},${pose.y} ${pose.x + pose.w},${pose.y} ${pose.x + pose.w},${pose.y + pose.h} ${pose.x},${pose.y + pose.h}`;
      const isSelected = studioActiveWmId ? w.id === studioActiveWmId : w.id === all[0]?.id;
      const stroke = w.scope === 'splice' ? '#fbbf24' : '#c084fc';
      return `<polygon points="${pts}" fill="${showOutline || isSelected ? 'rgba(192,132,252,0.14)' : 'none'}" stroke="${stroke}" stroke-width="${showOutline || isSelected ? '0.8' : '0.45'}" stroke-dasharray="1.4,1" />`;
    })
    .join('');

  return `${patches}<svg class="wm-svg-overlay" id="stWatermarkSvg" viewBox="0 0 100 100" preserveAspectRatio="none">${svgShapes}</svg>`;
}

function updateStudioKeyframeStageLive(tSec) {
  studioPlayheadSec = Math.max(0, Number(tSec || 0));
  if (!studioDraft) return;
  const all = getActiveStudioWatermarks();
  if (!all.length) return;
  const wrap = document.getElementById('stWmOverlayWrap');
  if (wrap) wrap.innerHTML = buildWatermarksStageHtml();
  const sel = findStudioWatermarkById(studioActiveWmId)?.mask;
  const badge = document.getElementById('stWmInterpBadge');
  if (badge && sel) {
    const pose = interpolateMaskAtTime(sel, studioPlayheadSec);
    badge.textContent = `KF ${pose.exact ? 'KEY' : 'INTERP'} · x:${pose.x}% y:${pose.y}%`;
  }
  const kfHead = document.getElementById('stKfPlayhead');
  if (kfHead) {
    const max = getStudioTimelineMax(studioDraft.item);
    kfHead.style.left = `${Math.min(100, (studioPlayheadSec / Math.max(1, max)) * 100).toFixed(1)}%`;
  }
}

function seekStudioPlayhead(sec) {
  const t = Math.max(0, Number(sec || 0));
  studioPlayheadSec = t;
  const vid = document.getElementById('studioMediaEl');
  if (vid && vid.tagName === 'VIDEO') {
    try { vid.currentTime = t; } catch {}
  } else if (ytPlayer && ytPlayerReady && typeof ytPlayer.seekTo === 'function') {
    try { ytPlayer.seekTo(t, true); } catch {}
  }
  const max = studioDraft?.item ? getStudioTimelineMax(studioDraft.item) : 60;
  const pct = `${Math.min(100, (t / Math.max(1, max)) * 100).toFixed(2)}%`;
  const head = document.getElementById('studioPlayhead');
  const knob = document.getElementById('studioTimelineKnob');
  const fill = document.getElementById('studioTimelineFill');
  const lbl = document.getElementById('studioClockLabel');
  if (head) head.style.left = pct;
  if (knob) knob.style.left = pct;
  if (fill) fill.style.width = pct;
  if (lbl) lbl.textContent = `Playhead: ${formatClock(t)} / ${studioDraft?.item?.durationSec ? formatClock(studioDraft.item.durationSec) : '?:??'}`;
  updateStudioKeyframeStageLive(t);
}

function buildWatermarksListHtml() {
  const all = getActiveStudioWatermarks();
  if (!all.length) {
    return `<div style="font-size:12px;color:var(--muted)">No watermarks lassoed yet. Select <b>Lasso Watermark</b> on the stage toolbar and draw over any logo or overlay text.</div>`;
  }
  return all
    .map(
      (w) => `
      <div class="wm-item-row" data-wm-id="${esc(w.id)}" data-wm-scope="${esc(w.scope)}">
        <span class="pill" style="${w.scope === 'splice' ? 'color:#fcd34d;background:rgba(245,158,11,0.16)' : ''}">${esc(w._ownerLabel)}</span>
        <span style="color:var(--muted);font-family:var(--font-mono);font-size:11px">x:${Math.round(w.box.x)}% y:${Math.round(w.box.y)}% (${Math.round(w.box.w)}x${Math.round(w.box.h)}%)</span>
        <select class="st-wm-blend" style="width:auto;height:26px;font-size:11.5px">
          <option value="delogo_inpaint" ${w.blendMode === 'delogo_inpaint' ? 'selected' : ''}>Seamless Delogo Blend</option>
          <option value="soft_blur_blend" ${w.blendMode === 'soft_blur_blend' ? 'selected' : ''}>Soft Inpaint Blur</option>
        </select>
        <button type="button" class="btn btn-sm btn-decline st-wm-del" data-tooltip="Remove mask" aria-label="Remove mask">${icon('x', 13)}</button>
      </div>`
    )
    .join('');
}

function updateStudioWatermarkUi() {
  if (!studioDraft) return;
  const wrap = document.getElementById('stWmOverlayWrap');
  if (wrap) wrap.innerHTML = buildWatermarksStageHtml();
  const list = document.getElementById('stWmList');
  if (list) list.innerHTML = buildWatermarksListHtml();
  const scope = studioDraft.wmScope === 'splice' && studioDraft.item.mediaType === 'video' ? 'splice' : 'whole';
  const spliceScopeBtn = document.querySelector('.st-wm-scope[data-scope="splice"]');
  if (spliceScopeBtn) spliceScopeBtn.innerHTML = `${icon('scissors', 12)} Active Splice #${(studioDraft.activeSpliceIdx || 0) + 1}`;
  document.querySelectorAll('.st-wm-scope').forEach((b) => b.classList.toggle('active', b.dataset.scope === scope));
  const lassoCanvas = document.getElementById('stLassoCanvas');
  if (lassoCanvas) lassoCanvas.classList.toggle('hidden', !studioDraft.lassoActive);
  const lassoBtn = document.getElementById('stLassoModeBtn');
  if (lassoBtn) {
    lassoBtn.classList.toggle('active', Boolean(studioDraft.lassoActive));
    lassoBtn.innerHTML = `${icon('wand', 13)} ${studioDraft.lassoActive ? 'Drawing Lasso...' : 'Lasso WM'}`;
  }
  const panelBtn = document.getElementById('stWmDrawBtn');
  if (panelBtn) {
    panelBtn.classList.toggle('active', Boolean(studioDraft.lassoActive));
    panelBtn.innerHTML = studioDraft.lassoActive ? `${icon('x', 13)} Cancel Lasso` : `${icon('wand', 13)} Draw Lasso`;
  }
  const prevBtn = document.getElementById('stWmPreviewBtn');
  if (prevBtn) {
    const on = studioDraft.wmBlendPreview !== false;
    prevBtn.classList.toggle('btn-primary', on);
    prevBtn.innerHTML = `${icon('sparkles', 13)} ${on ? 'Blend On' : 'Blend Off'}`;
  }
}

function buildStudioSpliceRowsHtml(it) {
  return (it.splices || [])
    .map((sp, idx) => {
      const dur = Math.max(1, Math.round(sp.end - sp.start));
      const muted = Boolean(sp.muteAudio);
      return `
        <div class="studio-splice-row ${idx === studioDraft.activeSpliceIdx ? 'active-sp' : ''}" data-sp-idx="${idx}">
          <span class="sp-badge st-select-sp" data-tooltip="Target splice">#${idx + 1}</span>
          <input type="text" class="sp-start splice-time" value="${esc(formatTimeSec(sp.start))}" title="Start time" />
          <span style="text-align:center;color:var(--muted)">&rarr;</span>
          <input type="text" class="sp-end splice-time" value="${esc(formatTimeSec(sp.end))}" title="End time" />
          <select class="sp-role" title="Splice role">
            ${SPLICE_ROLES.map((r) => `<option value="${r}" ${sp.role === r ? 'selected' : ''}>${r}</option>`).join('')}
          </select>
          <input type="text" class="sp-note" value="${esc(sp.note || '')}" placeholder="Cut label (${dur}s)..." />
          <button type="button" class="btn btn-sm btn-mute st-sp-mute ${muted ? 'muted' : ''}" data-muted="${muted ? 'true' : 'false'}" data-tooltip="${muted ? 'Audio Muted' : 'Mute Splice'}" aria-label="Toggle mute">${icon(muted ? 'volumeX' : 'volume2', 13)}</button>
          <button type="button" class="btn btn-sm st-sp-play" data-tooltip="Play splice" aria-label="Play splice">${icon('play', 13)}</button>
          <button type="button" class="btn btn-sm st-sp-dup" data-tooltip="Duplicate splice" aria-label="Duplicate splice">${icon('copy', 13)}</button>
          <button type="button" class="btn btn-sm st-sp-del" data-tooltip="Delete splice" aria-label="Delete splice">${icon('x', 13)}</button>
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
        <input type="text" class="ln-text" value="${esc(ln.text)}" placeholder="Spoken voiceover or caption..." />
        <button type="button" class="btn btn-sm st-ln-speak" data-tooltip="Preview voice" aria-label="Preview voice">${icon('volume2', 13)}</button>
        <button type="button" class="btn btn-sm st-ln-up" data-tooltip="Move up" aria-label="Move up">${icon('arrowUp', 13)}</button>
        <button type="button" class="btn btn-sm st-ln-down" data-tooltip="Move down" aria-label="Move down">${icon('arrowDown', 13)}</button>
        <button type="button" class="btn btn-sm st-ln-del" data-tooltip="Remove line" aria-label="Remove line">${icon('x', 13)}</button>
      </div>`
    )
    .join('');
}

function updateStudioSplicerUi({ rebuildRows = true } = {}) {
  if (!studioDraft) return;
  if (rebuildRows && activeTab === 'studio') {
    const activeElTag = document.activeElement?.className || '';
    // Full lightweight re-render keeps left sequence thumbnails/indicators + right contextual inspector summaries synced cleanly
    if (!/sp-start|sp-end|sp-note|sp-role/.test(activeElTag)) {
      render();
      return;
    }
  }
  const it = studioDraft.item;
  const totalSec = it.mediaType === 'video' ? computeTotalCutSeconds(it.splices) : 0;
  const track = document.getElementById('studioTimelineTrack');
  if (track) track.innerHTML = buildStudioTimelineBlocksHtml(it);
  const pills = document.getElementById('studioTimelinePills');
  if (pills) pills.innerHTML = buildStudioTimelinePillsHtml(it);
  const activeLbl = document.getElementById('stActiveSpliceNum');
  if (activeLbl) activeLbl.textContent = `Clip ${String((studioDraft.activeSpliceIdx || 0) + 1).padStart(2, '0')}`;
  const jumpBtn = document.getElementById('stJumpActiveBtn');
  if (jumpBtn) jumpBtn.innerHTML = `${icon('play', 13)} Play Clip ${String((studioDraft.activeSpliceIdx || 0) + 1).padStart(2, '0')}`;
  const totalPill = document.getElementById('stTotalOutputPill');
  if (totalPill) {
    totalPill.textContent = `Total: ${totalSec}s (${(it.splices || []).length} clip${(it.splices || []).length === 1 ? '' : 's'})`;
  }
  const dirtyPill = document.getElementById('stUnsavedPill');
  if (dirtyPill) dirtyPill.classList.toggle('hidden', !studioDraft.dirty);
  updateStudioCropUi();
  updateStudioWatermarkUi();
}

function updateStudioLinesUi() {
  if (!studioDraft) return;
  const lnList = document.getElementById('stLinesList');
  if (!lnList) return;
  const it = studioDraft.item;
  const spliceOpts = ['all', 'intro', ...(it.splices || []).map((_, i) => `sp_${i + 1}`)];
  lnList.innerHTML = (it.lines || [])
    .map(
      (ln, idx) => `
      <div class="studio-line-row" data-ln-idx="${idx}">
        <select class="ln-splice" title="Target clip">
          ${spliceOpts.map((s) => `<option value="${s}" ${ln.targetSplice === s ? 'selected' : ''}>${s === 'all' ? 'All' : s === 'intro' ? 'Hook' : `Clip ${String(s.replace('sp_', '')).padStart(2, '0')}`}</option>`).join('')}
        </select>
        <select class="ln-preset">
          ${PRESETS.map((p) => `<option value="${p}" ${ln.preset === p ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
        <input type="text" class="ln-text" value="${esc(ln.text)}" placeholder="Spoken line or caption..." />
        <button type="button" class="btn btn-sm st-ln-speak" data-tooltip="Preview">${icon('volume2', 13)}</button>
        <button type="button" class="btn btn-sm st-ln-del" data-tooltip="Remove">${icon('x', 13)}</button>
      </div>`
    )
    .join('');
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
      ? getSortedQueueItems(modeQueue(), buildLibraryCorpus(state, langMode))
      : studioDraft.sourceKind === 'approved'
      ? modeApproved()
      : studioDraft.sourceKind === 'declined'
      ? modeDeclined()
      : [];
  const navIdx = listForNav.findIndex((x) => x.id === studioDraft.originalId);
  const track = currentTrack();

  return renderUnifiedStudioView({
    it,
    studioDraft,
    isPh,
    humors,
    styles,
    transitions: TRANSITIONS,
    captionStyles: CAPTION_STYLES,
    visualFxTags: VISUAL_FX_TAGS,
    sfxTags: SFX_TAGS,
    presets: PRESETS,
    studioPresets: state.workspace?.studioPresets || [],
    quickComments: isPh ? QUICK_COMMENTS_PH : QUICK_COMMENTS_EN,
    activeEpNumber: track.activeEpisode?.number || getNextEpNumClient(track),
    activeEpisode: track.activeEpisode || null,
    isFav: it.id ? isItemFavorite(it.id) : false,
    focusMode: studioFocusMode,
    selectedSpliceIndices: studioSelectedSplices,
    openAccordions: studioOpenAccordions,
    lastCrop: userPrefs.lastCrop || null,
    navIdx,
    navTotal: listForNav.length,
    playheadSec: studioPlayheadSec,
    activeWmId: studioActiveWmId,
    copiedKeyframe: studioCopiedKeyframe,
    copiedMask: studioCopiedMask,
    formatTimeSec,
    formatClock,
    computeTotalCutSeconds,
    normalizeCropObj,
    spliceHasCrop,
    renderPlayerHtml,
    buildStudioTimelineBlocksHtml,
    buildStudioTimelinePillsHtml,
    buildCropOverlayHtml,
    buildWatermarksStageHtml,
    buildWatermarksListHtml,
    buildTagsCollectionsBarHtml,
    esc,
  });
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
    const typed = urlEl.value.trim();
    if (typed !== (it.sourceUrl || '') && typed !== (it.mediaUrl || '')) {
      it.sourceUrl = typed;
      it.mediaUrl = typed;
    }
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
  const pacingEl = document.getElementById('stPacingSel');
  if (pacingEl) it.pacing = pacingEl.value;
  const tIntentEl = document.getElementById('stTransitionIntentSel');
  if (tIntentEl) it.transitionIntent = tIntentEl.value;
  const dIntentEl = document.getElementById('stDuckingIntentSel');
  if (dIntentEl) it.duckingIntent = dIntentEl.value;
  const spTimingEl = document.getElementById('stSpliceTimingNote');
  if (spTimingEl && it.splices?.[studioDraft.activeSpliceIdx]) {
    it.splices[studioDraft.activeSpliceIdx].timingNote = spTimingEl.value.trim();
  }
  const cutEl = document.getElementById('stCutawaySel');
  if (cutEl) it.reactionCutaway = cutEl.value;
  const placeEl = document.getElementById('stCutawayPlaceSel');
  if (placeEl) it.cutawayPlacement = placeEl.value;
  const comEl = document.getElementById('stCommentInput');
  if (comEl) {
    const noteText = comEl.value.trim().slice(0, 500);
    it.userComment = noteText;
    const now = new Date().toISOString();
    it.editingNote = {
      text: noteText,
      scope: 'clip',
      clipId: it.id || '',
      episodeId: currentTrack().activeEpisode?.id || '',
      createdAt: it.editingNote?.createdAt || now,
      updatedAt: now,
    };
  }
  const splicesList = document.getElementById('stSplicesList');
  if (splicesList && it.mediaType === 'video' && Array.isArray(it.splices)) {
    splicesList.querySelectorAll('.studio-splice-row').forEach((row) => {
      const idx = Number(row.dataset.spIdx ?? studioDraft.activeSpliceIdx ?? 0);
      const cur = it.splices[idx];
      if (!cur) return;
      const start = parseTimeSec(row.querySelector('.sp-start')?.value);
      const rawEnd = parseTimeSec(row.querySelector('.sp-end')?.value);
      cur.start = start;
      cur.end = Math.max(start + 1, rawEnd);
      cur.role = row.querySelector('.sp-role')?.value || cur.role || 'main';
      cur.note = row.querySelector('.sp-note')?.value.trim() || '';
    });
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

  if (vid.tagName === 'VIDEO') {
    vid.playbackRate = studioDraft?.playbackRate || 1;
    videoClockTimer = setInterval(() => {
      const lbl = document.getElementById('studioClockLabel');
      const head = document.getElementById('studioPlayhead');
      if (!lbl || !document.body.contains(vid)) {
        clearInterval(videoClockTimer);
        return;
      }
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
      if (!vid.paused && curTime > 0) updateStudioKeyframeStageLive(curTime);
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
      const isYtPlaying = Boolean(ytPlayer && ytPlayerReady && ytPlayer.getPlayerState?.() === 1);
      const displayTime = isYtPlaying || curTime > 0 ? curTime : studioPlayheadSec;
      if (!isScrubbingTimeline) {
        lbl.textContent =
          ytPlayerReady || ytLiveState.connected
            ? `Playhead: ${formatClock(displayTime)} / ${totTime ? formatClock(totTime) : '?:??'}`
            : `Playhead: ${formatClock(displayTime)} / ${studioDraft?.item?.durationSec ? formatClock(studioDraft.item.durationSec) : '?:??'}`;
        if (head && studioDraft?.item) {
          const max = getStudioTimelineMax(studioDraft.item);
          const pct = Math.min(100, (displayTime / max) * 100).toFixed(2);
          head.style.left = `${pct}%`;
          const knob = document.getElementById('studioTimelineKnob');
          const fill = document.getElementById('studioTimelineFill');
          if (knob) knob.style.left = `${pct}%`;
          if (fill) fill.style.width = `${pct}%`;
        }
        if (isYtPlaying && curTime > 0) updateStudioKeyframeStageLive(curTime);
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
          <span>${icon('scissors', 12)} Splices (<span class="card-splices-count">${splices.length}</span>) · <code>MM:SS</code> or sec</span>
          <button type="button" class="btn btn-sm card-add-splice">${icon('plus', 12)} Add Splice</button>
        </div>
        <div class="splices-list">
          ${splices.map((sp) => buildSpliceRowHtml(sp)).join('')}
        </div>
      </div>
    </div>`;
}

function renderMemeCard(item, tabKind, extraCtx = {}) {
  const isPh = langMode === 'ph';
  const humorsList = modeHumors();
  const linesHtml = (item.lines || []).map((ln) => buildLineRowHtml(ln)).join('');
  const isFav = extraCtx.favIds ? extraCtx.favIds.has(item.id) : isItemFavorite(item.id);
  const corpus = extraCtx.corpus || null;

  let prioHtml = '';
  let dupHtml = '';
  if (tabKind === 'queue') {
    const dup = corpus && !dismissedDupIds.has(item.id) ? findDuplicateMatch(item, corpus) : null;
    const prio = scoreCandidatePotential(item, dup);
    const tierCls = prio.score >= 76 ? 'high' : prio.score >= 56 ? 'solid' : 'check';
    const tip = (prio.factors || []).join(' · ') || 'Heuristic signal';
    prioHtml = `<span class="prio-pill ${tierCls}" data-tooltip="${esc(tip)}">${icon('flame', 11)} ${prio.score}</span>`;
    if (dup) {
      const ex = dup.existing || {};
      dupHtml = `
        <div class="dup-banner">
          <span>${icon('alertTriangle', 13)} Possible duplicate (${dup.similarity}% similar · <b>${esc(ex.location || '')}</b>: ${esc((ex.item?.title || '').slice(0, 46))})</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm dup-view-existing" data-bucket="${esc(ex.bucket || '')}" data-ep-id="${esc(ex.episodeId || '')}" data-id="${esc(ex.item?.id || '')}">View Existing</button>
            <button type="button" class="btn btn-sm dup-keep-anyway" data-id="${esc(item.id)}">Keep Anyway</button>
          </div>
        </div>`;
    }
  }

  let actionButtons = `
    <button type="button" class="btn btn-sm btn-star do-toggle-fav ${isFav ? 'active' : ''}" data-tooltip="${isFav ? 'Remove from Favorites' : 'Favorite'}" aria-label="Toggle favorite">${icon('star', 13)}</button>
    <button type="button" class="btn btn-sm do-open-studio">${icon('sliders', 13)} Studio</button>`;
  if (tabKind === 'queue') {
    actionButtons += `
      <button type="button" class="btn btn-sm do-toggle-card-details" aria-expanded="false">Details ${icon('chevronDown', 12)}</button>
      <button type="button" class="btn btn-decline btn-sm do-decline">${icon('x', 13)} Decline</button>
      <button type="button" class="btn btn-approve btn-sm do-approve">${icon('check', 13)} Approve</button>`;
  } else if (tabKind === 'approved') {
    actionButtons += `
      <button type="button" class="btn btn-sm add-line">${icon('plus', 12)} Line</button>
      <button type="button" class="btn btn-approve btn-sm do-save-approved">${icon('check', 13)} Save</button>
      <button type="button" class="btn btn-decline btn-sm do-remove">${icon('trash', 13)} Remove</button>`;
  } else {
    actionButtons += `
      <button type="button" class="btn btn-sm do-restore">${icon('rotateCcw', 13)} Restore</button>
      <button type="button" class="btn btn-approve btn-sm do-approve-declined">${icon('check', 13)} Approve</button>
      <button type="button" class="btn btn-decline btn-sm do-delete-declined">${icon('trash', 13)} Delete</button>`;
  }

  const wmTotal = (item.watermarks || []).length + (item.splices || []).reduce((a, s) => a + (s.watermarks?.length || 0), 0);
  const metaParts = [
    String(item.platform || 'web').toUpperCase(),
    item.subsource || null,
    item.mediaType === 'video' ? 'video' : 'image',
    item.addedByLink ? 'pasted link' : null,
    (item.fxTags || []).length ? `${item.fxTags.length} FX` : null,
    (item.sfxTags || []).length ? `${item.sfxTags.length} SFX` : null,
    wmTotal ? `${wmTotal} WM mask` : null,
  ].filter(Boolean);

  const extraFieldsClass = tabKind === 'queue' ? 'card-extra-fields hidden' : 'card-extra-fields';

  return `
    <div class="card ${listDensity === 'compact' ? 'density-compact' : ''}" data-id="${esc(item.id)}">
      ${renderCardMedia(item)}
      <div>
        ${dupHtml}
        <div class="meta">
          <label class="card-select-wrap" title="Select for batch action">
            <input type="checkbox" class="card-select-chk" data-id="${esc(item.id)}" ${selectedIds.has(item.id) ? 'checked' : ''} />
          </label>
          ${prioHtml}
          <span class="meta-line">${esc(metaParts.join(' · '))}</span>
          ${item.sourceUrl ? `<a class="meta-link" href="${esc(item.sourceUrl)}" target="_blank">${icon('externalLink', 12)} Source</a>` : ''}
        </div>
        <input type="text" class="title-edit f-title" value="${esc(item.title)}" />
        <div class="${extraFieldsClass}">
          <div class="fields" style="margin-top:8px">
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
            <label class="field">Editor Notes
              <textarea class="f-user-comment" placeholder="Notes or instructions for editing this item...">${esc(item.userComment || '')}</textarea>
            </label>
          </div>

          ${buildTagsCollectionsBarHtml(item, esc)}

          <div style="font-size:11.5px;color:var(--muted);margin:6px 0 5px">${
            isPh ? 'Clip Notes / Spoken Hook:' : 'TTS Script & Voice Presets:'
          }</div>
          <div class="lines">${linesHtml}</div>
          ${tabKind === 'queue' ? `<div style="margin-bottom:8px"><button type="button" class="btn btn-sm add-line">${icon('plus', 12)} Add TTS Line</button></div>` : ''}
        </div>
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
          <h2 style="margin:0 0 3px">${langMode === 'ph' ? 'Pinoy Episodes Archive' : 'EN Episodes Archive'}</h2>
          <p style="margin:0">Active Draft: <b>Episode ${activeNum} - ${esc(active?.customSummary ? active.summary : generateLocalSummary(modeApproved()))}</b> · ${modeApproved().length} clips · ${active?.saved ? 'Saved' : 'Unsaved'}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-approve btn-sm" id="epTabSaveBtn">${icon('save', 13)} Save Active Episode</button>
          <button type="button" class="btn btn-sm" id="epTabNewBtn">${icon('plus', 13)} Start New Episode</button>
        </div>
      </div>
    </div>`;

  if (!saved.length) {
    return `${headerPanel}${renderEmptyStateHtml({
      iconName: 'film',
      title: `No Saved ${langMode === 'ph' ? 'Pinoy' : 'EN'} Episodes Yet`,
      subtitle: 'Approve clips into your current Episode Pack and click Save Episode to archive Episode 1.',
      actionsHtml: `<button type="button" id="epEmptyGoApprovedBtn" class="btn btn-primary btn-sm">${icon('layers', 13)} View Episode Pack</button><button type="button" id="epEmptyGoHuntBtn" class="btn btn-sm">${icon('search', 13)} Hunt Clips</button>`,
    })}`;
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

function getFilteredListItems(items) {
  const q = listFilterQuery.trim().toLowerCase();
  return items.filter((it) => {
    if (listFilterType !== 'all' && it.mediaType !== listFilterType) return false;
    if (listFilterPlatform !== 'all' && (it.platform || '').toLowerCase() !== listFilterPlatform) return false;
    if (q) {
      const hay = `${it.title || ''} ${it.subsource || ''} ${it.platform || ''} ${it.userComment || ''} ${(it.lines || []).map((l) => l.text).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function getSortedQueueItems(items, corpus = null) {
  const arr = [...(items || [])];
  const scoreFor = (it) => {
    const dup = corpus && !dismissedDupIds.has(it.id) ? findDuplicateMatch(it, corpus) : null;
    return scoreCandidatePotential(it, dup).score;
  };
  if (queueSortMode === 'newest') return arr;
  if (queueSortMode === 'duration') {
    return arr.sort((a, b) => Number(b.durationSec || 0) - Number(a.durationSec || 0));
  }
  if (queueSortMode === 'source') {
    return arr.sort((a, b) => String(a.platform || '').localeCompare(String(b.platform || '')));
  }
  if (queueSortMode === 'priority') {
    return arr.sort((a, b) => scoreFor(b) - scoreFor(a));
  }
  // 'recommended': priority blended slightly with original order index
  return arr
    .map((it, idx) => ({ it, rank: scoreFor(it) - idx * 0.45 }))
    .sort((a, b) => b.rank - a.rank)
    .map((x) => x.it);
}

function buildCardsListHtml(items, tabKind) {
  const corpus = tabKind === 'queue' ? buildLibraryCorpus(state, langMode) : null;
  const favIds = new Set((state.workspace?.favorites || []).map((f) => f.id));
  const filtered = getFilteredListItems(tabKind === 'queue' ? getSortedQueueItems(items, corpus) : items);
  if (!filtered.length) {
    return `<div class="empty"><b>No items match the current filter.</b><br/><span style="color:var(--muted)">Reset the type/platform pills or search text above.</span><div style="margin-top:10px"><button type="button" id="resetCardFiltersBtn" class="btn btn-sm">Reset Filters</button></div></div>`;
  }
  const visible = filtered.slice(0, queueRenderLimit);
  const cardsHtml = visible.map((it) => renderMemeCard(it, tabKind, { corpus, favIds })).join('');
  const moreHtml =
    filtered.length > queueRenderLimit
      ? `<div style="text-align:center;margin:14px 0"><button type="button" id="cardsShowMoreBtn" class="btn btn-sm">Show More (${filtered.length - queueRenderLimit} remaining)</button></div>`
      : '';
  return cardsHtml + moreHtml;
}

function buildApprovedMarkdownBrief(items) {
  const track = currentTrack();
  const active = track.activeEpisode;
  const epNum = active?.number || getNextEpNumClient(track);
  const summary = active?.customSummary ? active.summary : generateLocalSummary(items);
  const epDir = active?.directionNote ? `Creative Direction: ${active.directionNote}\n` : '';
  const header = `# Episode ${epNum} - ${summary} (${langMode.toUpperCase()})\n${epDir}Total items: ${items.length}\n`;
  const body = items
    .map((it, idx) => {
      const splices = (it.splices || [])
        .map((s, si) => {
          const flags = [
            s.muteAudio ? 'MUTED' : null,
            spliceHasCrop(s.crop) ? `crop(${s.crop.top}/${s.crop.right}/${s.crop.bottom}/${s.crop.left}%)` : null,
            s.pacing ? `pacing:${s.pacing}` : null,
            s.transitionIntent ? `trans:${s.transitionIntent}` : null,
          ]
            .filter(Boolean)
            .join(', ');
          const timing = s.timingNote ? ` [timing: ${s.timingNote}]` : '';
          return `  - Splice #${si + 1}: ${formatTimeSec(s.start)} -> ${formatTimeSec(s.end)} [${s.role || 'main'}]${flags ? ` (${flags})` : ''}${s.note ? ` — ${s.note}` : ''}${timing}`;
        })
        .join('\n');
      const lines = (it.lines || [])
        .filter((l) => l.text)
        .map((l) => `  - [${l.preset}] (${l.targetSplice || 'all'}): ${l.text}`)
        .join('\n');
      const allWms = [...(it.watermarks || []), ...(it.splices || []).flatMap((s) => s.watermarks || [])];
      const kfTotal = allWms.reduce((a, w) => a + (w.keyframes?.length || 1), 0);
      const markersStr = (it.markers || []).map((m) => `${formatTimeSec(m.time)} [${m.type}]${m.label ? ` ${m.label}` : ''}`).join(', ');
      const attachedNote = it.attachedAudio ? `${it.attachedAudio.voiceName} (${it.attachedAudio.style || 'natural'}, ${it.attachedAudio.durationSec}s)` : '';
      return [
        `## ${idx + 1}. ${it.title || 'Untitled'} (${it.platform} · ${it.mediaType})`,
        `- Format: ${it.formatTarget || 'both'} | Style: ${it.revealMode || 'auto'} | Pacing: ${it.pacing || 'normal'} | Transition: ${it.transitionIntent || 'hard_cut'} | Ducking: ${it.duckingIntent || 'light'}`,
        it.sourceUrl ? `- Source: ${it.sourceUrl}` : '',
        allWms.length ? `- Watermark masks: ${allWms.length} (${kfTotal} keyframes)` : '',
        markersStr ? `- Markers: ${markersStr}` : '',
        attachedNote ? `- Narration Audio: ${attachedNote} — "${(it.attachedAudio.script || '').slice(0, 80)}"` : '',
        (it.editingNote?.text || it.userComment) ? `- Clip Direction: ${it.editingNote?.text || it.userComment}` : '',
        splices ? `- Splices:\n${splices}` : '',
        lines ? `- Voice Lines:\n${lines}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n');
  return `${header}\n${body}`;
}

function renderBatchBar() {
  const bar = document.getElementById('batchBar');
  if (!bar) return;
  const ids = [...selectedIds];
  if (!ids.length || ['home', 'studio', 'audiolab', 'review', 'episodes', 'humors'].includes(activeTab)) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }
  const isQueue = activeTab === 'queue';
  const isApproved = activeTab === 'approved';
  bar.classList.remove('hidden');
  bar.innerHTML = `
    <span style="font-size:12.5px;font-weight:600">${ids.length} selected</span>
    ${isQueue ? `<button type="button" id="batchApproveBtn" class="btn btn-approve btn-sm">${icon('check', 13)} Approve (${ids.length})</button>` : ''}
    ${isQueue ? `<button type="button" id="batchDeclineBtn" class="btn btn-decline btn-sm">${icon('x', 13)} Decline</button>` : ''}
    ${!isApproved ? `<button type="button" id="batchEpBtn" class="btn btn-approve btn-sm">${icon('plus', 13)} Add to Ep ${currentTrack().activeEpisode?.number || 1}</button>` : ''}
    <button type="button" id="batchFavBtn" class="btn btn-star btn-sm">${icon('star', 13)} Star</button>
    <button type="button" id="batchTagBtn" class="btn btn-sm">${icon('tag', 13)} Tag</button>
    <button type="button" id="batchClearBtn" class="btn btn-sm">Clear</button>
  `;
}

function getAudioLabAssets() {
  return state.workspace?.audioLab?.assets || [];
}

function getAudioLabPronunciations() {
  return state.workspace?.audioLab?.pronunciations || [];
}

function renderAudioLabTab() {
  return renderAudioLabView({
    voices: audioEngine.getVoices(),
    draft: audioLabDraft,
    assets: getAudioLabAssets(),
    pronunciations: getAudioLabPronunciations(),
    libQuery: audioLabLibQuery,
    generating: audioLabGenerating,
    progress: audioLabProgress,
    genError: audioLabError,
    errorDetailsOpen: audioLabErrDetailsOpen,
    samplePlayingId: audioLabSamplePlayingId,
    stylePreviewLoading: audioLabStylePreviewLoading,
    humanizeOpen: audioLabHumanizeOpen,
    postOpen: audioLabPostOpen,
    qualityOpen: audioLabQualityOpen,
    compareOpen: audioLabCompareOpen,
    compareState: audioLabCompareState,
    studioReturnContext: audioLabReturnContext,
    estDuration: audioEngine.estimateDuration(audioLabDraft.script || '', audioLabDraft.style || 'conversational'),
    modelCached: audioEngine.isModelCachedInMemory(audioLabDraft.voiceId || 'filipino_male'),
    esc,
  });
}

async function persistAudioAssetToWorkspace(asset) {
  if (!asset?.id) return null;
  if (!state.workspace) state.workspace = { favorites: [], presets: [], activity: [], episodeSnapshots: {}, audioLab: { assets: [], pronunciations: [] } };
  if (!state.workspace.audioLab) state.workspace.audioLab = { assets: [], pronunciations: [] };
  const list = state.workspace.audioLab.assets || [];
  const idx = list.findIndex((x) => x.id === asset.id);
  if (idx >= 0) list[idx] = asset;
  else state.workspace.audioLab.assets = [asset, ...list];
  updateTabCounts();
  return callWorkspaceApi({ action: 'save_audio_asset', asset }, true);
}

async function runAudioLabGeneration() {
  if (audioLabGenerating) return;
  const script = String(document.getElementById('alScriptInput')?.value ?? audioLabDraft.script ?? '').trim();
  const title = String(document.getElementById('alTitleInput')?.value ?? audioLabDraft.title ?? '').trim();
  audioLabDraft.script = script;
  if (title) audioLabDraft.title = title;

  if (!script) {
    showToast('Write a script before generating voiceover.');
    document.getElementById('alScriptInput')?.focus();
    return;
  }

  audioLabGenerating = true;
  audioLabError = null;
  audioLabErrDetailsOpen = false;
  audioLabProgress = { phase: 'starting', pct: 6, message: `Preparing ${audioEngine.getVoice(audioLabDraft.voiceId).name}...` };
  audioLabAbortController = new AbortController();
  render();

  try {
    const res = await audioEngine.generate({
      script,
      voiceId: audioLabDraft.voiceId,
      style: audioLabDraft.style || 'conversational',
      humanize: audioLabDraft.humanize || DEFAULT_HUMANIZE,
      postProcessing: audioLabDraft.postProcessing || DEFAULT_POST_PROCESSING,
      pronunciations: getAudioLabPronunciations(),
      signal: audioLabAbortController.signal,
      onProgress: (p) => {
        audioLabProgress = p;
        const txt = document.querySelector('#audioLabShell .al-progress-row span:first-child');
        const fill = document.querySelector('#audioLabShell .al-progress-fill');
        const pctEl = document.querySelector('#audioLabShell .al-progress-row .mono-num');
        if (txt) txt.innerHTML = `${icon('loader', 14, 'mh-spin')} ${esc(p.message)}`;
        if (fill) fill.style.width = `${Number(p.pct || 15)}%`;
        if (pctEl) pctEl.textContent = p.pct ? `${p.pct}%` : '';
      },
    });

    if (!audioLabDraft.id) audioLabDraft.id = `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    if (!audioLabDraft.title) {
      audioLabDraft.title = script.split(/\s+/).slice(0, 5).join(' ').slice(0, 46) || `${res.voiceName} Take`;
    }

    const prevVersions = Array.isArray(audioLabDraft.versions) ? audioLabDraft.versions : [];
    const nextVer = prevVersions.length ? Math.max(...prevVersions.map((v) => Number(v.version || 0))) + 1 : 1;
    const blobKey = `${audioLabDraft.id}_v${nextVer}`;
    if (res.blob) await saveAudioBlob(blobKey, res.blob);

    const newTake = {
      version: nextVer,
      voiceId: res.voiceId,
      voiceName: res.voiceName,
      engine: res.engine,
      style: res.style || audioLabDraft.style || 'conversational',
      genSettings: res.genSettings || null,
      postProcessing: res.postProcessing || null,
      pronunciations: res.pronunciations || getAudioLabPronunciations(),
      qualityMeta: res.qualityMeta || null,
      script: res.script,
      durationSec: res.durationSec,
      blobKey: res.isDeviceSpeech ? '' : blobKey,
      waveformPeaks: res.waveformPeaks || [],
      createdAt: new Date().toISOString(),
    };

    audioLabDraft.versions = [newTake, ...prevVersions].slice(0, 20);
    audioLabDraft.activeVersion = nextVer;
    audioLabDraft.voiceName = res.voiceName;
    audioLabDraft.engine = res.engine;
    audioLabDraft.style = newTake.style;
    audioLabDraft.genSettings = newTake.genSettings;
    audioLabDraft.postProcessing = newTake.postProcessing;
    audioLabDraft.qualityMeta = newTake.qualityMeta;
    audioLabDraft.durationSec = res.durationSec;
    audioLabDraft.dirty = false;
    audioLabDraft.updatedAt = newTake.createdAt;
    audioLabDraft.createdAt = audioLabDraft.createdAt || newTake.createdAt;

    saveLocalAudioDraft(audioLabDraft);
    enqueueSync(() => persistAudioAssetToWorkspace({ ...audioLabDraft }));
    showToast(`Generated Version ${nextVer} (${res.voiceName})`);
  } catch (err) {
    if (err?.code === 'ABORTED' || err?.name === 'AbortError') {
      audioLabError = null;
      showToast('Voice generation cancelled');
    } else {
      audioLabError = {
        code: err?.code || 'ENGINE_LOAD_FAILED',
        userMessage: err?.userMessage || 'Voice generation failed.',
        canUseFallbackEngine: err?.canUseFallbackEngine !== false,
        technical: err?.technical || err?.message || String(err),
      };
    }
  } finally {
    audioLabGenerating = false;
    audioLabAbortController = null;
    audioLabProgress = null;
    render();
  }
}

async function attachAudioToStudio(assetObj, verNum = null) {
  ensureStudioDraft();
  const versions = Array.isArray(assetObj?.versions) ? assetObj.versions : [];
  const take =
    (verNum ? versions.find((v) => Number(v.version) === Number(verNum)) : null) ||
    versions.find((v) => Number(v.version) === Number(assetObj.activeVersion)) ||
    versions[0] ||
    null;

  const attached = {
    audioId: assetObj.id || `aud_${Date.now().toString(36)}`,
    version: Number(take?.version || assetObj.activeVersion || 1),
    title: assetObj.title || take?.voiceName || 'Narration',
    script: take?.script || assetObj.script || '',
    voiceId: take?.voiceId || assetObj.voiceId || 'filipino_male',
    voiceName: take?.voiceName || assetObj.voiceName || 'Filipino Male',
    engine: take?.engine || assetObj.engine || 'transformers-mms-tgl',
    style: take?.style || assetObj.style || 'conversational',
    genSettings: take?.genSettings || assetObj.genSettings || null,
    postProcessing: take?.postProcessing || assetObj.postProcessing || null,
    qualityMeta: take?.qualityMeta || assetObj.qualityMeta || null,
    durationSec: Number(take?.durationSec || assetObj.durationSec || 0),
    blobKey: take?.blobKey || '',
    waveformPeaks: take?.waveformPeaks || [],
    attachedAt: new Date().toISOString(),
  };

  studioDraft.item.attachedAudio = attached;
  studioDraft.dirty = true;
  studioOpenAccordions.add('voice');
  audioLabReturnContext = null;

  // Save directly into item record if item already exists in an archive/queue
  if (studioDraft.originalId && ['approved', 'queue', 'declined'].includes(studioDraft.sourceKind)) {
    const id = studioDraft.originalId;
    const actionMap = { approved: 'update_approved', queue: 'update_queue', declined: 'update_declined' };
    if (studioDraft.sourceKind === 'approved') {
      const list = modeApproved();
      const idx = list.findIndex((x) => x.id === id);
      if (idx >= 0) list[idx] = { ...list[idx], attachedAudio: attached };
    }
    enqueueSync(() =>
      fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: actionMap[studioDraft.sourceKind], langMode, updates: { attachedAudio: attached }, itemSnapshot: studioDraft.item }),
      })
    );
    studioDraft.dirty = false;
  }

  switchTab('studio');
  showToast(`Attached ${attached.voiceName} (v${attached.version}) to Studio`);
}

function openStudioAudioPickerModal() {
  const modal = document.getElementById('audioPickerModal');
  const listEl = document.getElementById('audioPickerList');
  if (!modal || !listEl) return;
  const assets = getAudioLabAssets();
  if (!assets.length) {
    listEl.innerHTML = renderEmptyStateHtml({
      iconName: 'audioLines',
      title: 'No Saved Audio Yet',
      subtitle: 'Create a voiceover in Audio Lab to attach it directly to Studio clips.',
    });
  } else {
    listEl.innerHTML = assets
      .map((a) => {
        const ver = (a.versions || []).find((v) => Number(v.version) === Number(a.activeVersion)) || (a.versions || [])[0];
        return `
          <div class="preexport-row">
            <div style="min-width:0;flex:1">
              <div><b>${esc(a.title || 'Untitled Audio')}</b></div>
              <div style="font-size:11.5px;color:var(--muted)">${esc(a.voiceName || 'Filipino Male')} · ${Math.round((ver?.durationSec || a.durationSec || 0) * 10) / 10}s · v${ver?.version || a.activeVersion || 1}</div>
            </div>
            <button type="button" class="btn btn-primary btn-sm apick-attach-btn" data-asset-id="${esc(a.id)}">Use in Clip</button>
          </div>`;
      })
      .join('');
  }
  closeMobileSidebar();
  modal.classList.remove('hidden');
  syncOverlayBodyState();
}

function render() {
  document.body.classList.toggle('studio-focus', activeTab === 'studio' && studioFocusMode);
  const navTab = activeTab === 'review' ? 'queue' : activeTab;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === navTab));
  const mobMap = { home: 'home', queue: 'queue', review: 'queue', approved: 'approved', studio: 'studio', audiolab: 'studio', favorites: 'favorites', library: 'favorites', episodes: 'episodes' };
  document.querySelectorAll('.mob-nav-btn[data-mob-tab]').forEach((b) => b.classList.toggle('active', b.dataset.mobTab === (mobMap[activeTab] || activeTab)));
  const hero = document.getElementById('heroConsole');
  hero.classList.toggle('hidden', activeTab !== 'queue');
  renderBatchBar();

  const el = document.getElementById('content');
  bindAudioPlayerEvents(el);
  if (activeTab === 'home') {
    const track = currentTrack();
    const queue = modeQueue();
    const approved = modeApproved();
    const declined = modeDeclined();
    const epNum = track.activeEpisode?.number || getNextEpNumClient(track);
    const activeEpName = `Episode ${epNum} - ${track.activeEpisode?.customSummary ? track.activeEpisode.summary : generateLocalSummary(approved)}`;
    const health = computeEpisodeHealth(approved, track.activeEpisode, langMode);
    el.innerHTML = renderHomeDashboard({
      state,
      langMode,
      queue,
      approved,
      declined,
      health,
      track,
      activeEpName,
      isSaved: Boolean(track.activeEpisode?.saved),
      esc,
    });
    return;
  }
  if (activeTab === 'studio') {
    el.innerHTML = renderStudioTab();
    attachVideoClockIfAvailable();
    return;
  }
  if (activeTab === 'audiolab') {
    el.innerHTML = renderAudioLabTab();
    return;
  }
  if (activeTab === 'review') {
    const corpus = buildLibraryCorpus(state, langMode);
    const sortedQueue = getSortedQueueItems(modeQueue(), corpus);
    const safeIdx = Math.max(0, Math.min(rapidIdx, sortedQueue.length - 1));
    const curr = sortedQueue[safeIdx] || null;
    const dup = curr && !dismissedDupIds.has(curr.id) ? findDuplicateMatch(curr, corpus) : null;
    const prio = curr ? scoreCandidatePotential(curr, dup) : null;
    const isFav = curr ? isItemFavorite(curr.id) : false;
    el.innerHTML = renderRapidReviewView({
      item: curr,
      idx: safeIdx,
      total: sortedQueue.length,
      sortMode: queueSortMode,
      isFav,
      prio,
      dup,
      esc,
      renderPlayerHtml: (it, url, title) => renderPlayerHtml(it, url, title, 'rrMediaEl'),
    });
    return;
  }
  if (activeTab === 'favorites') {
    const track = currentTrack();
    const favorites = (state.workspace?.favorites || []).filter((f) => (f.langMode || 'en') === langMode);
    el.innerHTML = renderFavoritesView({
      favorites,
      approvedIds: new Set(modeApproved().map((x) => x.id)),
      query: favQuery,
      colFilter: favCol,
      selectedIds,
      recentEpisodes: [...(track.savedEpisodes || [])].sort((a, b) => b.number - a.number),
      activeEpNumber: track.activeEpisode?.number || getNextEpNumClient(track),
      openPickerId,
      density: listDensity,
      esc,
      renderPlayerHtml,
    });
    return;
  }
  if (activeTab === 'library') {
    const track = currentTrack();
    const declinedItems = modeDeclined();
    const declinedHtml = declinedItems.length
      ? `<div id="cardsListWrap">${buildCardsListHtml(declinedItems, 'declined')}</div>`
      : renderEmptyStateHtml({
          iconName: 'trash',
          title: 'Declined Archive Is Empty',
          subtitle: 'Clips declined during Review appear here so you can recover or permanently delete them.',
          actionsHtml: `<button type="button" id="decEmptyHuntBtn" class="btn btn-sm">${icon('inbox', 13)} Back to Queue</button>`,
        });
    const results =
      librarySubview === 'search'
        ? searchGlobalLibrary(libQuery, { bucket: libBucket, collection: libCol, tag: libTag }, state)
        : [];
    el.innerHTML = renderGlobalLibraryView({
      subview: librarySubview,
      results,
      query: libQuery,
      bucket: libBucket,
      tag: libTag,
      collection: libCol,
      limit: libRenderLimit,
      selectedIds,
      activeEpNumber: track.activeEpisode?.number || getNextEpNumClient(track),
      openPickerId,
      recentEpisodes: [...(track.savedEpisodes || [])].sort((a, b) => b.number - a.number),
      declinedCount: declinedItems.length,
      declinedHtml,
      esc,
    });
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
    const health = computeEpisodeHealth(items, track.activeEpisode, langMode);
    topBar = `
      ${renderEpisodeHealthPanel(health, track.activeEpisode, esc)}
      <div class="view-header-bar">
        <span style="font-size:12.5px;color:var(--muted)"><b>Episode ${epNum} - ${esc(track.activeEpisode?.customSummary ? track.activeEpisode.summary : generateLocalSummary(items))}</b></span>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" id="copyBriefBtn" class="btn btn-sm" ${items.length ? '' : 'disabled'}>${icon('clipboard', 13)} Copy Edit Brief</button>
          <button type="button" id="downloadApprovedBtn" class="btn btn-primary btn-sm">${icon('download', 13)} Export ${filename}</button>
        </div>
      </div>`;
  } else if (activeTab === 'queue' && items.length) {
    topBar = `
      <div class="view-header-bar">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <button type="button" id="openRapidBtn" class="btn btn-primary btn-sm">${icon('zap', 13)} Rapid Review (${items.length})</button>
          <label style="font-size:12px;color:var(--muted);display:flex;align-items:center;gap:6px">
            Sort:
            <select id="queueSortSelect" style="width:auto;height:28px;font-size:12px">
              <option value="recommended" ${queueSortMode === 'recommended' ? 'selected' : ''}>Recommended</option>
              <option value="priority" ${queueSortMode === 'priority' ? 'selected' : ''}>Highest Potential</option>
              <option value="newest" ${queueSortMode === 'newest' ? 'selected' : ''}>Newest</option>
              <option value="duration" ${queueSortMode === 'duration' ? 'selected' : ''}>Duration</option>
              <option value="source" ${queueSortMode === 'source' ? 'selected' : ''}>Source</option>
            </select>
          </label>
        </div>
        <button id="clearQueueBtn" class="btn btn-sm">${icon('trash', 13)} Clear ${isPh ? 'Pinoy' : 'EN'} Queue</button>
      </div>`;
  }

  if (!items.length) {
    const emptyHtml =
      activeTab === 'queue'
        ? renderEmptyStateHtml({
            iconName: 'inbox',
            title: `${isPh ? 'Pinoy Vid' : 'EN Meme'} Queue Is Empty`,
            subtitle: 'Choose a preset above, search with keywords, or paste a social URL to inspect.',
            actionsHtml: `<button type="button" id="emptyQueueHuntBtn" class="btn btn-primary btn-sm">${icon('search', 13)} Hunt ${isPh ? 'Pinoy Vids' : 'Memes'}</button><button type="button" id="emptyQueueFavBtn" class="btn btn-sm">${icon('star', 13)} Favorites</button>`,
          })
        : renderEmptyStateHtml({
            iconName: 'layers',
            title: 'This Episode Has No Clips Yet',
            subtitle: 'Approve candidates from Queue or assign saved keepers from Favorites.',
            actionsHtml: `<button type="button" id="emptyEpQueueBtn" class="btn btn-primary btn-sm">${icon('zap', 13)} Review Queue (${modeQueue().length})</button><button type="button" id="emptyEpFavBtn" class="btn btn-sm">${icon('star', 13)} Add from Favorites</button><button type="button" id="emptyEpStudioBtn" class="btn btn-sm">${icon('sliders', 13)} Open Studio</button>`,
          });
    el.innerHTML = topBar + emptyHtml;
    return;
  }

  const availPlatforms = [...new Set(items.map((x) => (x.platform || '').toLowerCase()).filter(Boolean))];
  if (listFilterPlatform !== 'all' && !availPlatforms.includes(listFilterPlatform)) listFilterPlatform = 'all';

  const toolbarHtml = `
    <div class="list-toolbar">
      <div class="filter-pills">
        ${['all', 'image', 'video']
          .map((t) => `<button type="button" class="filter-pill f-type-pill ${listFilterType === t ? 'active' : ''}" data-ftype="${t}">${t === 'all' ? `All (${items.length})` : t === 'image' ? `${icon('image', 12)} Images` : `${icon('video', 12)} Videos`}</button>`)
          .join('')}
        <span style="width:1px;height:16px;background:var(--border-strong);margin:0 3px"></span>
        <button type="button" class="filter-pill f-plat-pill ${listFilterPlatform === 'all' ? 'active' : ''}" data-fplat="all">Any Source</button>
        ${availPlatforms
          .map((p) => `<button type="button" class="filter-pill f-plat-pill ${listFilterPlatform === p ? 'active' : ''}" data-fplat="${esc(p)}">${esc(p)}</button>`)
          .join('')}
      </div>
      <div class="toolbar-right">
        <input id="listFilterInput" class="toolbar-search" type="search" value="${esc(listFilterQuery)}" placeholder="Filter loaded items..." />
        <div class="segmented" role="group" aria-label="List Density">
          <button type="button" class="seg-btn do-set-density ${listDensity === 'compact' ? 'active' : ''}" data-density="compact" data-tooltip="Compact view" aria-label="Compact density">${icon('list', 13)}</button>
          <button type="button" class="seg-btn do-set-density ${listDensity === 'comfortable' ? 'active' : ''}" data-density="comfortable" data-tooltip="Comfortable view" aria-label="Comfortable density">${icon('grid', 13)}</button>
        </div>
      </div>
    </div>
    ${
      activeTab === 'queue'
        ? `<div class="kbd-hints"><span>Shortcuts:</span><span class="kbd-key">J</span>/<span class="kbd-key">K</span> Next/Prev <span class="kbd-key">A</span> Approve <span class="kbd-key">D</span> Decline <span class="kbd-key">F</span> Favorite <span class="kbd-key">S</span> Studio <span class="kbd-key">?</span> Help</div>`
        : ''
    }`;

  focusedCardIdx = -1;
  el.innerHTML = topBar + toolbarHtml + `<div id="cardsListWrap">${buildCardsListHtml(items, activeTab)}</div>`;
}

function closeMobileSidebar() {
  document.getElementById('appSidebar')?.classList.remove('open');
  document.getElementById('sidebarBackdrop')?.classList.add('hidden');
  document.body.classList.remove('sidebar-open');
}

function switchTab(tabName) {
  let target = tabName;
  if (tabName === 'declined') {
    librarySubview = 'declined';
    target = 'library';
  } else if (tabName === 'library' && librarySubview !== 'search' && librarySubview !== 'declined') {
    librarySubview = 'search';
  }
  openPickerId = '';
  selectedIds.clear();
  queueRenderLimit = 24;
  activeTab = target;
  closeMobileSidebar();
  const navTab = target === 'review' ? 'queue' : target;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === navTab));
  const mobMap = { home: 'home', queue: 'queue', review: 'queue', approved: 'approved', studio: 'studio', audiolab: 'studio', favorites: 'favorites', library: 'favorites', episodes: 'episodes' };
  document.querySelectorAll('.mob-nav-btn[data-mob-tab]').forEach((b) => b.classList.toggle('active', b.dataset.mobTab === (mobMap[target] || target)));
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
  closeMobileSidebar();
  applyModeChrome();
  render();
  if (switched) showIntroOverlay();
});

document.getElementById('modePhBtn').addEventListener('click', () => {
  const switched = langMode !== 'ph';
  langMode = 'ph';
  studioDraft = null;
  localStorage.setItem('memehunter_lang_mode', 'ph');
  closeMobileSidebar();
  applyModeChrome();
  render();
  if (switched) showIntroOverlay();
});

document.getElementById('platformChips').addEventListener('change', (e) => {
  const label = e.target.closest('.chip');
  if (label) label.classList.toggle('active', e.target.checked);
});

document.getElementById('quickOpenStudioBtn').addEventListener('click', async () => {
  const url = normalizePastedUrl(document.getElementById('quickUrlInput').value);
  if (!url) return showToast('Paste a valid YouTube, TikTok, IG, FB, X, MP4 or Image link first.');
  studioDraft = {
    item: createBlankLinkDraft(url),
    sourceKind: 'new_link',
    originalId: null,
    aspectPreview: 'orig',
    cropZone: 'full',
    activeSpliceIdx: 0,
    subtab: 'clip',
    playbackRate: 1,
    inspecting: true,
    dirty: false,
  };
  document.getElementById('quickUrlInput').value = '';
  switchTab('studio');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  await inspectUrlIntoStudioDraft(url);
});

document.getElementById('quickUrlInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    document.getElementById('quickOpenStudioBtn').click();
  }
});

document.getElementById('quickSaveApprovedBtn').addEventListener('click', async () => {
  const url = normalizePastedUrl(document.getElementById('quickUrlInput').value);
  if (!url) return showToast('Paste a valid YouTube, TikTok, IG, FB, X, MP4 or Image link first.');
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
    showToast('Saved link straight into current Episode');
  } catch (err) {
    showToast(`Link error: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
});

async function inspectUrlIntoStudioDraft(url, { forceTitleUpdate = false } = {}) {
  if (!studioDraft) return;
  const normalized = normalizePastedUrl(url) || url.trim();
  const prevSource = studioDraft.item.sourceUrl || '';
  const isSameSource = !forceTitleUpdate && (prevSource === normalized);
  studioDraft.inspecting = true;
  render();
  setStatus('1/2 Inspecting source URL & metadata...');
  try {
    const res = await fetch('/api/add-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'inspect', url: normalized }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Inspect failed');

    setStatus('2/2 Preparing playable preview...');
    const prevTitle = (studioDraft.item.title || '').trim();
    const isGenericPrevTitle = !prevTitle || /^pasted\s+(youtube|tiktok|instagram|facebook|x|reddit|video|link)/i.test(prevTitle);

    const cleanedBase = {
      ...studioDraft.item,
      youtubeId: undefined,
      tiktokId: undefined,
      instagramId: undefined,
      instagramKind: undefined,
      dailymotionId: undefined,
      tweetId: undefined,
      tweetUser: undefined,
      embedUrl: undefined,
      fallbackVideoProvider: undefined,
      resolvedMediaUrl: undefined,
      thumbUrl: '',
      videoProvider: undefined,
      lastError: undefined,
    };

    const resolvedPlayable = data.meta?.resolvedMediaUrl || data.canonicalUrl || normalized;
    studioDraft.item = normalizeItemForStudio({
      ...cleanedBase,
      ...data.meta,
      mediaUrl: resolvedPlayable,
      sourceUrl: data.canonicalUrl || normalized,
      title: forceTitleUpdate || !isSameSource || isGenericPrevTitle ? data.detectedTitle || `Pasted ${data.meta?.platform || 'link'} find` : prevTitle,
    });
    studioDraft.inspecting = false;
    setStatus('Studio preview loaded.');
    render();
    showToast('Studio loaded preview');
  } catch (err) {
    const nice = humanizeError(err, 'Could not inspect link');
    if (studioDraft) {
      studioDraft.inspecting = false;
      studioDraft.item.lastError = nice.technical;
    }
    setStatus(nice.summary);
    render();
    showToast(nice.summary);
  }
}

document.getElementById('huntBtn').addEventListener('click', async () => {
  const btn = document.getElementById('huntBtn');
  btn.disabled = true;
  document.getElementById('huntBtnLabel').textContent = 'Hunting...';
  const phLang = document.getElementById('phLangSelect').value;
  const mediaModeVal = langMode === 'ph' ? 'videos_only' : document.getElementById('mediaModeSelect').value;
  const platList = selectedPlatforms();
  savePrefs({ platforms: platList, mediaMode: mediaModeVal });
  setStatus(
    langMode === 'ph'
      ? `Scanning raw ${phLang === 'mix' ? 'Tagalog & Bisaya' : phLang} sources across ${platList.length} platforms...`
      : `Scanning non-political EN memes across ${platList.length} platforms...`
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
        mediaMode: mediaModeVal,
        platforms: platList,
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
      if (activeTab === 'home') switchTab('queue');
      else render();
    }
    const summary = `Found ${data.addedCount} items (${data.imageCount} images, ${data.videoCount} videos${
      data.videoFallbackTriggered ? ' — video fallback active' : ''
    }).`;
    setStatus(summary);
    showToast(summary);
    recordLocalActivity(`Hunted ${data.addedCount || 0} candidates (${langMode.toUpperCase()})`);
  } catch (err) {
    const nice = humanizeError(err, 'Hunt could not finish');
    setStatus(nice.summary);
    showToast(nice.summary);
  } finally {
    btn.disabled = false;
    document.getElementById('huntBtnLabel').textContent = langMode === 'ph' ? 'Hunt Pinoy' : 'Hunt';
  }
});

// ---------------- STUDIO & CONTENT INTERACTIONS ----------------
function collectCardEdits(card) {
  const splices = readSplicesFrom(card);
  const updates = {};
  const titleEl = card.querySelector('.f-title');
  if (titleEl) updates.title = titleEl.value.trim();
  const archEl = card.querySelector('.f-archetype');
  if (archEl) updates.archetype = archEl.value;
  const revEl = card.querySelector('.f-reveal');
  if (revEl) updates.revealMode = revEl.value;
  const fmtEl = card.querySelector('.f-format');
  if (fmtEl) updates.formatTarget = fmtEl.value;
  const cutEl = card.querySelector('.f-cutaway');
  if (cutEl) updates.reactionCutaway = cutEl.value || 'none';
  const comEl = card.querySelector('.f-user-comment');
  if (comEl) updates.userComment = comEl.value.trim();
  const linesList = card.querySelector('.lines');
  if (linesList && card.querySelector('.line-row')) updates.lines = readLinesFrom(card);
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
          ? getSortedQueueItems(modeQueue(), buildLibraryCorpus(state, langMode))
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
      const prevUrl = studioDraft.item.sourceUrl || studioDraft.item.mediaUrl || '';
      syncStudioDraftFromDom();
      const raw = document.getElementById('stUrlInput').value;
      const url = normalizePastedUrl(raw);
      if (!url) return showToast('Enter a valid http(s) URL');
      await inspectUrlIntoStudioDraft(url, { forceTitleUpdate: url !== prevUrl });
      return;
    }

    if (e.target.classList.contains('st-sec-btn') || e.target.classList.contains('subtab')) {
      syncStudioDraftFromDom();
      let targetSec = e.target.dataset.sec || e.target.dataset.subtab || 'clip';
      if (targetSec === 'voice') targetSec = 'script';
      studioDraft.subtab = targetSec;
      document.querySelectorAll('#studioShell .st-sec-btn').forEach((b) => b.classList.toggle('active', b.dataset.sec === targetSec));
      document.querySelectorAll('#studioShell .st-sec-pane').forEach((p) => p.classList.toggle('hidden', p.dataset.secPane !== targetSec));
      return;
    }

    if (e.target.closest('.insp-acc-head')) {
      const acc = e.target.closest('.insp-acc');
      const key = acc?.dataset?.acc;
      const body = acc?.querySelector('.insp-acc-body');
      const btn = acc?.querySelector('.insp-acc-head');
      if (key && body) {
        const isOpen = body.classList.toggle('hidden') === false;
        acc.classList.toggle('open', isOpen);
        btn?.setAttribute('aria-expanded', String(isOpen));
        if (isOpen) studioOpenAccordions.add(key);
        else studioOpenAccordions.delete(key);
      }
      return;
    }

    const seqItem = e.target.closest('.seq-item');
    if (seqItem && !e.target.classList.contains('seq-chk')) {
      syncStudioDraftFromDom();
      studioDraft.activeSpliceIdx = Number(seqItem.dataset.spIdx || 0);
      render();
      return;
    }

    if (e.target.id === 'stSeqSelectAllBtn') {
      const count = (it.splices || []).length;
      if (studioSelectedSplices.size === count) studioSelectedSplices.clear();
      else {
        for (let i = 0; i < count; i++) studioSelectedSplices.add(i);
      }
      render();
      return;
    }
    if (e.target.id === 'stBulkClearBtn') {
      studioSelectedSplices.clear();
      render();
      return;
    }
    if (e.target.id === 'stBulkCropPresetBtn') {
      syncStudioDraftFromDom();
      for (const idx of studioSelectedSplices) {
        if (it.splices?.[idx]) it.splices[idx].crop = { top: 12, bottom: 16, left: 0, right: 0 };
      }
      studioDraft.dirty = true;
      render();
      showToast(`Applied No-WM crop to ${studioSelectedSplices.size} clip(s)`);
      return;
    }
    if (e.target.id === 'stBulkMuteBtn' || e.target.id === 'stBulkUnmuteBtn') {
      syncStudioDraftFromDom();
      const m = e.target.id === 'stBulkMuteBtn';
      for (const idx of studioSelectedSplices) {
        if (it.splices?.[idx]) it.splices[idx].muteAudio = m;
      }
      studioDraft.dirty = true;
      render();
      showToast(`${m ? 'Muted' : 'Unmuted'} ${studioSelectedSplices.size} selected clip(s)`);
      return;
    }

    if (e.target.closest('.st-open-audiolab-btn')) {
      syncStudioDraftFromDom();
      audioLabReturnContext = {
        clipTitle: it.title || 'Active Studio Clip',
        originalId: studioDraft.originalId,
        sourceKind: studioDraft.sourceKind,
      };
      if (it.attachedAudio?.audioId) {
        const saved = getAudioLabAssets().find((a) => a.id === it.attachedAudio.audioId);
        if (saved) audioLabDraft = JSON.parse(JSON.stringify(saved));
      }
      switchTab('audiolab');
      return;
    }
    if (e.target.closest('.st-browse-audio-btn')) {
      syncStudioDraftFromDom();
      openStudioAudioPickerModal();
      return;
    }
    if (e.target.id === 'stDetachAudioBtn') {
      it.attachedAudio = null;
      studioDraft.dirty = true;
      render();
      showToast('Detached narration track');
      return;
    }

    if (e.target.id === 'stApplyPresetBtn' && studioDraft) {
      const pid = document.getElementById('stPresetSel')?.value;
      const preset = (state.workspace?.studioPresets || []).find((p) => p.id === pid);
      if (!preset?.config) return showToast('Select an edit preset first.');
      syncStudioDraftFromDom();
      const cfg = preset.config;
      if (cfg.pacing) it.pacing = cfg.pacing;
      if (cfg.transitionIntent) it.transitionIntent = cfg.transitionIntent;
      if (cfg.duckingIntent) it.duckingIntent = cfg.duckingIntent;
      if (cfg.revealMode) it.revealMode = cfg.revealMode;
      if (cfg.captionStyle) it.captionStyle = cfg.captionStyle;
      if (cfg.reactionCutaway) it.reactionCutaway = cfg.reactionCutaway;
      if (Array.isArray(cfg.fxTags)) it.fxTags = [...cfg.fxTags];
      if (cfg.playbackRate) { it.playbackRate = cfg.playbackRate; studioDraft.playbackRate = cfg.playbackRate; }
      if (cfg.crop && Array.isArray(it.splices)) {
        const sp = it.splices[studioDraft.activeSpliceIdx];
        if (sp) sp.crop = normalizeCropObj(cfg.crop);
      }
      it.studioPresetId = preset.id;
      studioDraft.dirty = true;
      render();
      showToast(`Applied Studio preset "${preset.name}"`);
      return;
    }

    if (e.target.id === 'stSavePresetBtn' && studioDraft) {
      syncStudioDraftFromDom();
      const name = prompt('Save current clip style/intents as a reusable Studio Edit Preset:', it.title ? `${it.title.slice(0, 18)} Cut` : 'Custom Cut');
      if (!name || !name.trim()) return;
      const sp = it.splices?.[studioDraft.activeSpliceIdx];
      const preset = {
        name: name.trim(),
        desc: `Saved from ${it.title || 'Studio'}`,
        config: {
          pacing: it.pacing || 'normal',
          transitionIntent: it.transitionIntent || 'hard_cut',
          duckingIntent: it.duckingIntent || 'light',
          playbackRate: Number(studioDraft.playbackRate || 1),
          revealMode: it.revealMode || 'video_clip',
          captionStyle: it.captionStyle || 'caldruki_clean',
          reactionCutaway: it.reactionCutaway || 'none',
          fxTags: Array.isArray(it.fxTags) ? [...it.fxTags] : [],
          crop: sp ? normalizeCropObj(sp.crop) : { top: 0, right: 0, bottom: 0, left: 0 },
        },
      };
      const data = await callWorkspaceApi({ action: 'save_studio_preset', preset });
      if (data?.preset) {
        it.studioPresetId = data.preset.id;
        render();
        showToast(`Saved Studio preset "${data.preset.name}"`);
      }
      return;
    }

    if (e.target.id === 'stAddMarkerBtn' && studioDraft) {
      syncStudioDraftFromDom();
      const mType = document.getElementById('stMarkerTypeSel')?.value || 'punchline';
      const mLabel = document.getElementById('stMarkerLabelInput')?.value.trim() || '';
      const t = Number((studioPlayheadSec || 0).toFixed(2));
      it.markers = [
        ...(it.markers || []),
        { id: `mk_${Date.now().toString(36)}`, time: t, type: mType, label: mLabel },
      ].sort((a, b) => a.time - b.time);
      studioDraft.dirty = true;
      render();
      showToast(`Added ${mType} marker @ ${formatClock(t)}`);
      return;
    }

    if (e.target.closest('.st-marker-del') && studioDraft) {
      const mId = e.target.closest('.st-marker-del').dataset.markerId;
      it.markers = (it.markers || []).filter((m) => m.id !== mId);
      studioDraft.dirty = true;
      render();
      return;
    }

    const mkChip = e.target.closest('.st-marker-chip');
    if (mkChip && !e.target.closest('.st-marker-del') && studioDraft) {
      const t = Number(mkChip.dataset.markerTime || 0);
      seekStudioPlayhead(t);
      return;
    }

    if (e.target.id === 'stSaveNoteBtn') {
      syncStudioDraftFromDom();
      studioDraft.dirty = true;
      if (studioDraft.originalId && ['approved', 'queue', 'declined'].includes(studioDraft.sourceKind)) {
        const actionMap = { approved: 'update_approved', queue: 'update_queue', declined: 'update_declined' };
        const id = studioDraft.originalId;
        const notePatch = { userComment: it.userComment, editingNote: it.editingNote };
        if (studioDraft.sourceKind === 'approved') {
          const list = modeApproved();
          const idx = list.findIndex((x) => x.id === id);
          if (idx >= 0) Object.assign(list[idx], notePatch);
        }
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: actionMap[studioDraft.sourceKind], langMode, updates: notePatch, itemSnapshot: it }),
          })
        );
        studioDraft.dirty = false;
      }
      render();
      showToast('Saved clip editing note');
      return;
    }
    if (e.target.id === 'stSaveEpNoteBtn') {
      const note = document.getElementById('stEpNoteInput')?.value.trim() || '';
      enqueueSync(async () => {
        await callEpisodesApi({ action: 'update_episode_note', note });
      });
      showToast('Saved episode direction note');
      return;
    }

    if (e.target.id === 'stFocusBtn') {
      studioFocusMode = !studioFocusMode;
      document.body.classList.toggle('studio-focus', studioFocusMode);
      e.target.classList.toggle('btn-primary', studioFocusMode);
      e.target.innerHTML = `${icon(studioFocusMode ? 'minimize' : 'maximize', 13)} ${studioFocusMode ? 'Exit Focus' : 'Focus'}`;
      showToast(studioFocusMode ? 'Studio Focus Mode on — chrome hidden' : 'Studio Focus Mode off');
      return;
    }

    if (e.target.id === 'stFavBtn') {
      syncStudioDraftFromDom();
      await toggleFavoriteItem(studioDraft.item);
      const favNow = isItemFavorite(studioDraft.item.id);
      e.target.classList.toggle('active', favNow);
      e.target.innerHTML = `${icon('star', 13)} ${favNow ? 'Starred' : 'Favorite'}`;
      return;
    }

    if (e.target.id === 'stMuteAllBtn' || e.target.id === 'stUnmuteAllBtn') {
      syncStudioDraftFromDom();
      const muteAll = e.target.id === 'stMuteAllBtn';
      for (const sp of it.splices || []) sp.muteAudio = muteAll;
      studioDraft.dirty = true;
      render();
      showToast(muteAll ? 'Muted audio on all splices' : 'Restored audio on all splices');
      return;
    }

    if (e.target.classList.contains('st-audio-sp-mute')) {
      syncStudioDraftFromDom();
      const idx = Number(e.target.dataset.spIdx || 0);
      const sp = it.splices?.[idx];
      if (sp) {
        sp.muteAudio = !sp.muteAudio;
        studioDraft.dirty = true;
        e.target.classList.toggle('btn-decline', Boolean(sp.muteAudio));
        e.target.innerHTML = `${icon(sp.muteAudio ? 'volumeX' : 'volume2', 13)} ${sp.muteAudio ? 'Muted' : 'Keep Audio'}`;
        updateStudioSplicerUi({ rebuildRows: true });
      }
      return;
    }

    if (e.target.classList.contains('st-aspect')) {
      syncStudioDraftFromDom();
      const asp = e.target.dataset.aspect;
      studioDraft.aspectPreview = asp;
      savePrefs({ lastAspect: asp });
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
        showToast(`Playing Splice #${idx + 1} (${formatTimeSec(sp.start)} -> ${formatTimeSec(sp.end)})${sp.muteAudio ? ' · muted' : ''}`);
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
      showToast(`Split splice #${idx + 1} at ${formatTimeSec(mid)}s`);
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
        showToast(`Marked Splice #${idx + 1}: ${formatTimeSec(sp.start)} → ${formatTimeSec(sp.end)}`);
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
        showToast(`Playing Splice #${studioDraft.activeSpliceIdx + 1} (${formatTimeSec(sp.start)} -> ${formatTimeSec(sp.end)})${sp.muteAudio ? ' · muted' : ''}`);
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
          showToast(sp.muteAudio ? `Sound removed on Splice #${idx + 1}` : `Sound restored on Splice #${idx + 1}`);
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
          showToast(`Playing Splice #${idx + 1} (${formatTimeSec(sp.start)} -> ${formatTimeSec(sp.end)})${sp.muteAudio ? ' · muted' : ''}`);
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
      studioFocusMode = false;
      document.body.classList.remove('studio-focus');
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
            showToast('Saved link into current Episode');
            recordLocalActivity(`Added link "${data.item.title || 'Clip'}" to Episode`);
            scheduleAutosaveSnapshot('Studio link added');
          } else {
            state.queue = [data.item, ...(state.queue || []).filter((x) => x.id !== data.item.id)];
            studioDraft.sourceKind = 'queue';
            studioDraft.originalId = data.item.id;
            studioDraft.item = normalizeItemForStudio(data.item);
            studioDraft.dirty = false;
            showToast('Added link to Review Queue');
            recordLocalActivity(`Queued link "${data.item.title || 'Clip'}"`);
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
        showToast('Saved Studio edits');
        recordLocalActivity(`Edited Studio clip "${it.title || id}"`);
        scheduleAutosaveSnapshot('Studio clip save');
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
        showToast('Saved edits in Queue');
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
        showToast('Saved edits in Declined');
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: 'update_declined', langMode: currentMode, updates, itemSnapshot: it }),
          })
        );
      } else if (targetId === 'stApproveBtn') {
        const wasDeclined = studioDraft.sourceKind === 'declined';
        const prevSnap = JSON.parse(JSON.stringify(it));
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
        recordLocalActivity(`Approved "${it.title || id}" from Studio`);
        scheduleAutosaveSnapshot('Studio approve');
        showToast('Saved & Approved into current Episode', {
          undo: async () => {
            if (currentMode === 'ph') state.approvedPinoy = state.approvedPinoy.filter((x) => x.id !== id);
            else state.approved = state.approved.filter((x) => x.id !== id);
            if (wasDeclined) state.declined = [prevSnap, ...state.declined.filter((x) => x.id !== id)];
            else state.queue = [prevSnap, ...state.queue.filter((x) => x.id !== id)];
            if (studioDraft?.originalId === id) {
              studioDraft.sourceKind = wasDeclined ? 'declined' : 'queue';
              studioDraft.item = normalizeItemForStudio(prevSnap);
            }
            updateTabCounts();
            render();
            enqueueSync(async () => {
              await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'remove_approved', langMode: currentMode }) });
              if (!wasDeclined) {
                await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'restore_declined', langMode: currentMode, itemSnapshot: prevSnap }) });
              }
            });
          },
        });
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
        const prevSnap = JSON.parse(JSON.stringify(it));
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
        recordLocalActivity(`Declined "${it.title || id}" from Studio`);
        showToast('Moved to Declined', {
          undo: async () => {
            state.declined = state.declined.filter((x) => x.id !== id);
            if (wasApproved) {
              if (currentMode === 'ph') state.approvedPinoy = [prevSnap, ...state.approvedPinoy.filter((x) => x.id !== id)];
              else state.approved = [prevSnap, ...state.approved.filter((x) => x.id !== id)];
            } else {
              state.queue = [prevSnap, ...state.queue.filter((x) => x.id !== id)];
            }
            if (studioDraft?.originalId === id) {
              studioDraft.sourceKind = wasApproved ? 'approved' : 'queue';
              studioDraft.item = normalizeItemForStudio(prevSnap);
            }
            updateTabCounts();
            render();
            enqueueSync(() =>
              fetch('/api/decide', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, action: wasApproved ? 'approve_declined' : 'restore_declined', langMode: currentMode, itemSnapshot: prevSnap }),
              })
            );
          },
        });
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: wasApproved ? 'remove_approved' : 'decline', langMode: currentMode, updates, itemSnapshot: it }),
          }).then(async (r) => {
            const d = await r.json();
            if (d.episodes) { state.episodes = d.episodes; updateTabCounts(); }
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
        showToast(`Loaded "${epObj.name}" into Approved Pack`);
        switchTab('approved');
      } catch (err) {
        showToast(err.message);
      }
    } else if (e.target.classList.contains('ep-rename-btn')) {
      const next = prompt(`Rename summary for Episode ${epObj.number}:`, epObj.summary);
      if (next === null || !next.trim()) return;
      try {
        await callEpisodesApi({ action: 'rename_episode', episodeId: epId, customSummary: next.trim() });
        showToast('Renamed episode');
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

  // -------- DASHBOARD, QUICK ACTIONS, EMPTY CTAs, BATCH & SOURCE RECOVERY --------
  if (e.target.id === 'homeQuickHuntBtn') {
    const val = document.getElementById('homeQuickInput')?.value.trim() || '';
    if (val && /^https?:\/\//i.test(val)) {
      document.getElementById('quickUrlInput').value = val;
      document.getElementById('quickOpenStudioBtn')?.click();
      return;
    }
    if (val) document.getElementById('queryInput').value = val;
    switchTab('queue');
    if (val) document.getElementById('huntBtn')?.click();
    else document.getElementById('queryInput')?.focus();
    return;
  }
  if (e.target.id === 'homeQuickLinkBtn') {
    const val = normalizePastedUrl(document.getElementById('homeQuickInput')?.value || '');
    if (val) {
      document.getElementById('quickUrlInput').value = val;
      document.getElementById('quickOpenStudioBtn')?.click();
    } else {
      switchTab('studio');
    }
    return;
  }

  if (e.target.id === 'rrEmptyHuntBtn' || e.target.id === 'favEmptyHuntBtn' || e.target.id === 'epEmptyGoHuntBtn' || e.target.id === 'decEmptyHuntBtn' || e.target.id === 'emptyQueueHuntBtn' || e.target.id === 'emptyEpQueueBtn') {
    switchTab('queue');
    document.getElementById('queryInput')?.focus();
    return;
  }
  if (e.target.id === 'rrEmptyApprovedBtn' || e.target.id === 'epEmptyGoApprovedBtn') {
    switchTab('approved');
    return;
  }
  if (e.target.id === 'emptyQueueFavBtn' || e.target.id === 'emptyEpFavBtn') {
    switchTab('favorites');
    return;
  }
  if (e.target.id === 'emptyEpStudioBtn') {
    switchTab('studio');
    return;
  }
  if (e.target.id === 'resetCardFiltersBtn') {
    listFilterType = 'all';
    listFilterPlatform = 'all';
    listFilterQuery = '';
    render();
    return;
  }
  if (e.target.id === 'cardsShowMoreBtn') {
    queueRenderLimit += 24;
    render();
    return;
  }
  if (e.target.id === 'libShowMoreBtn') {
    libRenderLimit += 60;
    const corpus = buildLibraryCorpus(state, langMode);
    const results = searchGlobalLibrary(libQuery, { bucket: libBucket, collection: libCol, tag: libTag }, state);
    const box = document.getElementById('libResultsList');
    const track = currentTrack();
    if (box) {
      box.innerHTML = renderGlobalLibraryResultsHtml({
        results,
        limit: libRenderLimit,
        selectedIds,
        activeEpNumber: track.activeEpisode?.number || getNextEpNumClient(track),
        openPickerId,
        recentEpisodes: [...(track.savedEpisodes || [])].sort((a, b) => b.number - a.number),
        esc,
      });
    }
    return;
  }

  // Quick Add-to-Episode dropdown toggle & selection
  if (e.target.classList.contains('do-toggle-ep-menu')) {
    const pid = e.target.dataset.id || '';
    openPickerId = openPickerId === pid ? '' : pid;
    render();
    return;
  }
  if (e.target.classList.contains('do-add-to-target-ep')) {
    const clipId = e.target.dataset.id;
    const targetEpId = e.target.dataset.epId || 'active';
    openPickerId = '';
    const allPools = [...(state.workspace?.favorites || []), ...state.queue, ...modeApproved(), ...(state.declined || [])];
    let clip = allPools.find((x) => x.id === clipId);
    if (!clip) {
      for (const ep of currentTrack().savedEpisodes || []) {
        clip = (ep.items || []).find((x) => x.id === clipId);
        if (clip) break;
      }
    }
    if (!clip) return;
    try {
      const data = await callEpisodesApi({ action: 'add_item_to_episode', episodeId: targetEpId, item: clip });
      if (targetEpId === 'active' || targetEpId === currentTrack().activeEpisode?.id) {
        state.queue = state.queue.filter((x) => x.id !== clipId);
      }
      updateTabCounts();
      render();
      recordLocalActivity(`Added "${clip.title || clipId}" to ${data.targetName || 'Episode'}`);
      showToast(`Added to ${data.targetName || 'Episode'}`);
    } catch (err) {
      showToast(humanizeError(err, 'Could not add clip to episode').summary);
    }
    return;
  }

  if (e.target.id === 'dashQuickHunt' || e.target.id === 'dashGoHuntBtn') {
    switchTab('queue');
    document.getElementById('queryInput')?.focus();
    return;
  }
  if (e.target.id === 'dashQuickReview' || e.target.id === 'dashGoReviewBtn' || e.target.id === 'openRapidBtn') {
    rapidIdx = 0;
    switchTab('review');
    return;
  }
  if (e.target.id === 'dashQuickApproved' || e.target.id === 'dashGoApprovedBtn') {
    switchTab('approved');
    return;
  }
  if (e.target.id === 'dashQuickStudio') {
    switchTab('studio');
    return;
  }
  if (e.target.id === 'dashQuickAudioLab') {
    switchTab('audiolab');
    return;
  }
  if (e.target.id === 'dashQuickLibrary') {
    librarySubview = 'search';
    switchTab('library');
    return;
  }
  if (e.target.id === 'dashQuickBrain') {
    switchTab('humors');
    return;
  }
  if (e.target.id === 'dashGoFavsBtn') {
    switchTab('favorites');
    return;
  }
  if (e.target.id === 'dashSaveEpBtn') {
    document.getElementById('saveEpisodeBtn')?.click();
    return;
  }
  if (e.target.classList.contains('dash-load-ep')) {
    const epId = e.target.dataset.epId;
    if (epId) {
      try {
        await callEpisodesApi({ action: 'load_episode', episodeId: epId });
        showToast('Loaded Episode into workspace');
        switchTab('approved');
      } catch (err) {
        showToast(err.message);
      }
    }
    return;
  }

  if (e.target.classList.contains('open-clip-studio')) {
    const cid = e.target.dataset.clipId;
    const found = modeApproved().find((x) => x.id === cid);
    if (found) openItemInStudio(found, 'approved');
    return;
  }
  if (e.target.id === 'openTemplatesBtn') {
    openTemplateModal();
    return;
  }
  if (e.target.id === 'openHistoryBtn') {
    openVersionHistoryModal();
    return;
  }

  if (e.target.classList.contains('lib-sub-btn')) {
    librarySubview = e.target.dataset.sub || 'search';
    render();
    return;
  }
  if (e.target.classList.contains('lib-open-studio')) {
    const cid = e.target.dataset.id;
    const b = e.target.dataset.bucket;
    const epId = e.target.dataset.epId;
    let found = null;
    let sk = 'queue';
    if (b === 'queue') {
      found = state.queue.find((x) => x.id === cid);
      sk = 'queue';
    } else if (b === 'approved') {
      found = modeApproved().find((x) => x.id === cid);
      sk = 'approved';
    } else if (b === 'favorites') {
      found = (state.workspace?.favorites || []).find((x) => x.id === cid);
      sk = 'queue';
    } else if (b === 'declined') {
      found = state.declined.find((x) => x.id === cid);
      sk = 'declined';
    } else if (b === 'episode' && epId) {
      const ep = (currentTrack().savedEpisodes || []).find((eItem) => eItem.id === epId);
      found = ep?.items?.find((x) => x.id === cid);
      sk = 'approved';
    }
    if (found) openItemInStudio(found, sk);
    else showToast('Clip not found in active bucket.');
    return;
  }

  if (e.target.classList.contains('fav-col-pill')) {
    favCol = e.target.dataset.col || 'all';
    render();
    return;
  }

  if (e.target.classList.contains('dup-keep-anyway') || e.target.classList.contains('rr-keep-dup')) {
    const did = e.target.dataset.id;
    if (did) {
      dismissedDupIds.add(did);
      render();
      showToast('Duplicate warning dismissed for this session.');
    }
    return;
  }
  if (e.target.classList.contains('dup-view-existing')) {
    const b = e.target.dataset.bucket;
    const did = e.target.dataset.id;
    if (b === 'approved') {
      switchTab('approved');
      setTimeout(() => document.querySelector(`.card[data-id="${CSS.escape(did)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    } else if (b === 'queue') {
      listFilterType = 'all';
      listFilterPlatform = 'all';
      listFilterQuery = '';
      switchTab('queue');
      setTimeout(() => document.querySelector(`.card[data-id="${CSS.escape(did)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    } else if (b === 'favorites') {
      switchTab('favorites');
    } else {
      libBucket = 'all';
      libQuery = did || '';
      const corpus = buildLibraryCorpus(state, langMode);
      const matchEntry = corpus.find((c) => c.item?.id === did);
      if (matchEntry?.item?.title) libQuery = matchEntry.item.title;
      librarySubview = 'search';
      switchTab('library');
    }
    return;
  }

  // Tags & Collections toggling across cards, favorites, and Studio CLIP pane
  if (e.target.classList.contains('toggle-tag-btn') || e.target.classList.contains('toggle-col-btn')) {
    const host = e.target.closest('[data-id]');
    const tid = host?.dataset?.id || studioDraft?.item?.id;
    if (!tid) return;
    const isTag = e.target.classList.contains('toggle-tag-btn');
    const val = isTag ? e.target.dataset.tag : e.target.dataset.col;
    if (!val) return;
    await toggleItemTagOrCollection(tid, isTag ? 'tags' : 'collections', val);
    return;
  }

  // Source recovery retry
  if (e.target.classList.contains('do-retry-source')) {
    const url = e.target.dataset.url;
    if (!url) return;
    const btn = e.target;
    btn.disabled = true;
    btn.textContent = 'Resolving source...';
    try {
      const res = await fetch('/api/add-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'inspect', url }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Resolver unavailable');
      const cardEl = e.target.closest('[data-id]');
      const tid = cardEl?.dataset?.id || studioDraft?.originalId;
      const m = data.meta || data;
      const patch = {
        mediaUrl: m.resolvedMediaUrl || data.canonicalUrl || url,
        videoProvider: m.videoProvider || 'direct_mp4',
        embedUrl: m.embedUrl || null,
        durationSec: m.durationSec || undefined,
        thumbUrl: m.thumbUrl || '',
        lastError: undefined,
      };
      if (studioDraft && (!tid || studioDraft.originalId === tid || studioDraft.item.sourceUrl === url)) {
        Object.assign(studioDraft.item, patch);
        studioDraft.dirty = true;
      }
      if (tid) await patchItemAcrossStores(tid, patch);
      render();
      showToast('Re-resolved source media');
    } catch (err) {
      const nice = humanizeError(err, 'Source still unavailable');
      showToast(nice.summary);
      btn.disabled = false;
      btn.innerHTML = `${icon('rotateCcw', 13)} Retry Resolve`;
    }
    return;
  }

  // Rapid Review actions
  if (['rrPrevBtn', 'rrNextBtn', 'rrExitBtn', 'rrFavBtn', 'rrStudioBtn', 'rrApproveBtn', 'rrDeclineBtn'].includes(e.target.id)) {
    const corpus = buildLibraryCorpus(state, langMode);
    const sorted = getSortedQueueItems(modeQueue(), corpus);
    const safeIdx = Math.max(0, Math.min(rapidIdx, sorted.length - 1));
    const curr = sorted[safeIdx];
    if (e.target.id === 'rrExitBtn') {
      switchTab('queue');
      return;
    }
    if (e.target.id === 'rrPrevBtn') {
      rapidIdx = Math.max(0, safeIdx - 1);
      render();
      return;
    }
    if (e.target.id === 'rrNextBtn') {
      rapidIdx = Math.min(Math.max(0, sorted.length - 1), safeIdx + 1);
      render();
      return;
    }
    if (!curr) return;
    if (e.target.id === 'rrFavBtn') {
      await toggleFavoriteItem(curr);
      render();
      return;
    }
    if (e.target.id === 'rrStudioBtn') {
      openItemInStudio(curr, 'queue');
      return;
    }
    const id = curr.id;
    const snap = JSON.parse(JSON.stringify(curr));
    const currentMode = langMode;
    if (e.target.id === 'rrApproveBtn') {
      const approvedItem = { ...snap, langMode: currentMode, approvedAt: new Date().toISOString(), status: 'approved_for_edit' };
      state.queue = state.queue.filter((x) => x.id !== id);
      if (currentMode === 'ph') state.approvedPinoy = [approvedItem, ...(state.approvedPinoy || [])];
      else state.approved = [approvedItem, ...(state.approved || [])];
      if (state.episodes?.[currentMode]?.activeEpisode) {
        state.episodes[currentMode].activeEpisode.saved = false;
        state.episodes[currentMode].activeEpisode.dirty = true;
      }
      rapidIdx = Math.min(safeIdx, Math.max(0, modeQueue().length - 1));
      updateTabCounts();
      render();
      recordLocalActivity(`Rapid Approved "${snap.title || id}"`);
      scheduleAutosaveSnapshot('Rapid review approve');
      showToast(`Approved "${(snap.title || 'clip').slice(0, 32)}"`, {
        undo: async () => {
          if (currentMode === 'ph') state.approvedPinoy = state.approvedPinoy.filter((x) => x.id !== id);
          else state.approved = state.approved.filter((x) => x.id !== id);
          state.queue = [snap, ...state.queue.filter((x) => x.id !== id)];
          updateTabCounts();
          render();
          enqueueSync(async () => {
            await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'remove_approved', langMode: currentMode }) });
            await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'restore_declined', langMode: currentMode, itemSnapshot: snap }) });
          });
        },
      });
      enqueueSync(async () => {
        const res = await fetch('/api/decide', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, action: 'approve', langMode: currentMode, itemSnapshot: snap }),
        });
        const d = await res.json();
        if (d.episodes) { state.episodes = d.episodes; updateTabCounts(); }
      });
      return;
    }
    if (e.target.id === 'rrDeclineBtn') {
      const declinedItem = { ...snap, langMode: currentMode, declinedAt: new Date().toISOString() };
      state.queue = state.queue.filter((x) => x.id !== id);
      state.declined = [declinedItem, ...(state.declined || []).filter((x) => x.id !== id)];
      rapidIdx = Math.min(safeIdx, Math.max(0, modeQueue().length - 1));
      updateTabCounts();
      render();
      recordLocalActivity(`Rapid Declined "${snap.title || id}"`);
      showToast('Moved to Declined', {
        undo: async () => {
          state.declined = state.declined.filter((x) => x.id !== id);
          state.queue = [snap, ...state.queue.filter((x) => x.id !== id)];
          updateTabCounts();
          render();
          enqueueSync(() =>
            fetch('/api/decide', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id, action: 'restore_declined', langMode: currentMode, itemSnapshot: snap }),
            })
          );
        },
      });
      enqueueSync(() =>
        fetch('/api/decide', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, action: 'decline', langMode: currentMode, itemSnapshot: snap }),
        })
      );
      return;
    }
  }

  // -------- AUDIO LAB INTERACTIONS --------
  if (e.target.closest('#audioLabShell')) {
    const syncAlInputs = () => {
      const tEl = document.getElementById('alTitleInput');
      const sEl = document.getElementById('alScriptInput');
      if (tEl) audioLabDraft.title = tEl.value.trim();
      if (sEl) audioLabDraft.script = sEl.value;
      saveLocalAudioDraft(audioLabDraft);
    };

    if (e.target.id === 'alBackToStudioBtn') {
      syncAlInputs();
      audioLabReturnContext = null;
      switchTab('studio');
      return;
    }
    if (e.target.id === 'alNewProjectBtn') {
      globalAudioController.stopAll();
      audioLabDraft = { id: '', title: '', script: '', voiceId: audioLabDraft.voiceId || 'filipino_male', activeVersion: 0, versions: [], dirty: false };
      audioLabError = null;
      saveLocalAudioDraft(audioLabDraft);
      render();
      return;
    }
    if (e.target.classList.contains('al-play-sample-btn')) {
      const vid = e.target.dataset.voiceId;
      if (audioLabSamplePlayingId === vid) {
        audioEngine.cancel();
        audioLabSamplePlayingId = '';
        render();
        return;
      }
      audioLabSamplePlayingId = vid;
      render();
      await audioEngine.playSample(vid, {
        onDone: () => {
          if (audioLabSamplePlayingId === vid) {
            audioLabSamplePlayingId = '';
            if (activeTab === 'audiolab') render();
          }
        },
      });
      return;
    }
    const voiceCard = e.target.closest('.al-voice-card');
    if (voiceCard && !e.target.closest('.al-play-sample-btn')) {
      syncAlInputs();
      audioLabDraft.voiceId = voiceCard.dataset.voiceId || 'filipino_male';
      audioLabError = null;
      saveLocalAudioDraft(audioLabDraft);
      render();
      return;
    }
    if (e.target.classList.contains('al-quick-script')) {
      const txt = e.target.dataset.text || '';
      audioLabDraft.script = txt;
      const box = document.getElementById('alScriptInput');
      if (box) box.value = txt;
      saveLocalAudioDraft(audioLabDraft);
      render();
      return;
    }
    if (e.target.id === 'alTogglePronBtn') {
      document.getElementById('alPronDrawer')?.classList.toggle('hidden');
      return;
    }
    if (e.target.id === 'alAddPronBtn') {
      const wEl = document.getElementById('alPronWordInput');
      const sEl = document.getElementById('alPronSpokenInput');
      const w = (wEl?.value || '').trim();
      const sp = (sEl?.value || '').trim();
      if (!w || !sp) return showToast('Enter both word and phonetic spelling.');
      const next = [...getAudioLabPronunciations().filter((x) => x.word.toLowerCase() !== w.toLowerCase()), { word: w, spoken: sp }];
      if (!state.workspace.audioLab) state.workspace.audioLab = { assets: [], pronunciations: [] };
      state.workspace.audioLab.pronunciations = next;
      if (wEl) wEl.value = '';
      if (sEl) sEl.value = '';
      enqueueSync(() => callWorkspaceApi({ action: 'save_pronunciations', pronunciations: next }, true));
      render();
      showToast(`Added pronunciation: ${w} -> ${sp}`);
      return;
    }
    if (e.target.closest('.al-pron-del')) {
      const idx = Number(e.target.closest('.al-pron-del').dataset.idx);
      const next = getAudioLabPronunciations().filter((_, i) => i !== idx);
      state.workspace.audioLab.pronunciations = next;
      enqueueSync(() => callWorkspaceApi({ action: 'save_pronunciations', pronunciations: next }, true));
      render();
      return;
    }
    if (e.target.id === 'alGenerateBtn' || e.target.id === 'alRetryGenBtn') {
      syncAlInputs();
      await runAudioLabGeneration();
      return;
    }
    if (e.target.id === 'alCancelGenBtn') {
      audioLabAbortController?.abort();
      audioEngine.cancel();
      audioLabGenerating = false;
      audioLabProgress = null;
      audioLabError = null;
      render();
      return;
    }
    if (e.target.id === 'alSwitchFallbackBtn') {
      syncAlInputs();
      audioLabDraft.voiceId = 'web_speech_fil';
      audioLabError = null;
      saveLocalAudioDraft(audioLabDraft);
      await runAudioLabGeneration();
      return;
    }
    if (e.target.id === 'alToggleErrDetailsBtn') {
      audioLabErrDetailsOpen = !audioLabErrDetailsOpen;
      render();
      return;
    }
    if (e.target.closest('[data-al-preset]')) {
      const pid = e.target.closest('[data-al-preset]').dataset.alPreset;
      const p = VOICE_PRESETS.find((x) => x.id === pid);
      if (p) {
        audioLabDraft.presetId = p.id;
        audioLabDraft.style = p.style;
        audioLabDraft.humanize = { ...DEFAULT_HUMANIZE, ...p.humanize };
        audioLabDraft.postProcessing = { ...DEFAULT_POST_PROCESSING, ...p.postProcessing };
        saveLocalAudioDraft(audioLabDraft);
        render();
        showToast(`Applied "${p.name}" preset`);
      }
      return;
    }
    if (e.target.id === 'alToggleHumanizeBtn' || e.target.closest('#alToggleHumanizeBtn')) {
      audioLabHumanizeOpen = !audioLabHumanizeOpen;
      render();
      return;
    }
    if (e.target.id === 'alTogglePostBtn' || e.target.closest('#alTogglePostBtn')) {
      audioLabPostOpen = !audioLabPostOpen;
      render();
      return;
    }
    if (e.target.id === 'alToggleQualityBtn' || e.target.closest('#alToggleQualityBtn')) {
      audioLabQualityOpen = !audioLabQualityOpen;
      render();
      return;
    }
    if (e.target.id === 'alToggleCompareBtn') {
      audioLabCompareOpen = !audioLabCompareOpen;
      if (audioLabCompareOpen && !audioLabCompareState.a?.voiceId) {
        audioLabCompareState.a = { voiceId: audioLabDraft.voiceId || 'filipino_male', style: audioLabDraft.style || 'conversational' };
        audioLabCompareState.b = { voiceId: audioLabDraft.voiceId || 'filipino_male', style: 'storyteller' };
      }
      render();
      return;
    }
    if (e.target.id === 'alStylePreviewBtn') {
      if (audioLabStylePreviewLoading) return;
      audioLabStylePreviewLoading = true;
      render();
      await audioEngine.playSample(audioLabDraft.voiceId || 'filipino_male', {
        style: audioLabDraft.style || 'conversational',
        onDone: () => {
          audioLabStylePreviewLoading = false;
          if (activeTab === 'audiolab') render();
        },
      });
      return;
    }
    if (e.target.id === 'alRunCompareBtn') {
      syncAlInputs();
      const txt = (audioLabDraft.script || '').trim() || audioEngine.getVoice(audioLabDraft.voiceId).sampleText;
      audioLabCompareState.running = true;
      render();
      try {
        for (const slot of ['a', 'b']) {
          const cfg = audioLabCompareState[slot] || { voiceId: 'filipino_male', style: 'conversational' };
          const res = await audioEngine.generate({
            script: txt,
            voiceId: cfg.voiceId,
            style: cfg.style,
            humanize: audioLabDraft.humanize || DEFAULT_HUMANIZE,
            postProcessing: audioLabDraft.postProcessing || DEFAULT_POST_PROCESSING,
            pronunciations: getAudioLabPronunciations(),
          });
          const key = `__cmp_${slot}_${Date.now().toString(36)}`;
          if (res.blob) await saveAudioBlob(key, res.blob);
          audioLabCompareState[`result_${slot}`] = { ...res, blobKey: res.isDeviceSpeech ? '' : key };
        }
        showToast('A/B comparison ready — listen to both takes!');
      } catch (err) {
        showToast(`Compare note: ${err.message}`);
      } finally {
        audioLabCompareState.running = false;
        render();
      }
      return;
    }
    if (e.target.classList.contains('al-ab-choose')) {
      const slot = e.target.dataset.slot;
      const chosen = audioLabCompareState[`result_${slot}`];
      if (chosen) {
        if (!audioLabDraft.id) audioLabDraft.id = `aud_${Date.now().toString(36)}`;
        const prevVers = Array.isArray(audioLabDraft.versions) ? audioLabDraft.versions : [];
        const nextVer = prevVers.length ? Math.max(...prevVers.map((v) => Number(v.version || 0))) + 1 : 1;
        const take = {
          version: nextVer,
          voiceId: chosen.voiceId,
          voiceName: chosen.voiceName,
          engine: chosen.engine,
          style: chosen.style,
          genSettings: chosen.genSettings,
          postProcessing: chosen.postProcessing,
          pronunciations: chosen.pronunciations,
          qualityMeta: chosen.qualityMeta,
          script: chosen.script,
          durationSec: chosen.durationSec,
          blobKey: chosen.blobKey,
          waveformPeaks: chosen.waveformPeaks || [],
          createdAt: new Date().toISOString(),
        };
        audioLabDraft.voiceId = chosen.voiceId;
        audioLabDraft.voiceName = chosen.voiceName;
        audioLabDraft.style = chosen.style;
        audioLabDraft.versions = [take, ...prevVers].slice(0, 20);
        audioLabDraft.activeVersion = nextVer;
        audioLabDraft.durationSec = chosen.durationSec;
        saveLocalAudioDraft(audioLabDraft);
        render();
        showToast(`Selected Take ${slot.toUpperCase()} (${chosen.voiceName} · ${chosen.style}) as Version ${nextVer}`);
      }
      return;
    }
    if (e.target.id === 'alSaveAssetBtn') {
      syncAlInputs();
      if (!audioLabDraft.id) audioLabDraft.id = `aud_${Date.now().toString(36)}`;
      if (!audioLabDraft.title) audioLabDraft.title = (audioLabDraft.script || '').split(/\s+/).slice(0, 5).join(' ') || 'Voiceover';
      saveLocalAudioDraft(audioLabDraft);
      await persistAudioAssetToWorkspace({ ...audioLabDraft });
      showToast(`Saved "${audioLabDraft.title}" to Audio Library`);
      render();
      return;
    }
    if (e.target.closest('.al-use-in-studio')) {
      syncAlInputs();
      await attachAudioToStudio(audioLabDraft, audioLabDraft.activeVersion);
      return;
    }
    if (e.target.classList.contains('al-ver-use')) {
      const vNum = Number(e.target.dataset.ver);
      const take = (audioLabDraft.versions || []).find((x) => Number(x.version) === vNum);
      if (take) {
        audioLabDraft.activeVersion = vNum;
        audioLabDraft.voiceId = take.voiceId || audioLabDraft.voiceId;
        audioLabDraft.voiceName = take.voiceName;
        audioLabDraft.style = take.style || audioLabDraft.style;
        if (take.genSettings?.humanize) audioLabDraft.humanize = { ...DEFAULT_HUMANIZE, ...take.genSettings.humanize };
        if (take.postProcessing) audioLabDraft.postProcessing = { ...DEFAULT_POST_PROCESSING, ...take.postProcessing };
        if (take.script) audioLabDraft.script = take.script;
        audioLabDraft.qualityMeta = take.qualityMeta || audioLabDraft.qualityMeta;
        audioLabDraft.durationSec = take.durationSec;
        saveLocalAudioDraft(audioLabDraft);
        render();
        showToast(`Restored Take v${vNum} (${take.style || 'natural'})`);
      }
      return;
    }
    if (e.target.classList.contains('al-ver-play')) {
      const vNum = Number(e.target.dataset.ver);
      const take = (audioLabDraft.versions || []).find((x) => Number(x.version) === vNum);
      if (take) {
        audioLabDraft.activeVersion = vNum;
        saveLocalAudioDraft(audioLabDraft);
        render();
        setTimeout(() => {
          const mainPl = document.querySelector('#audioLabShell [data-audio-player]');
          if (mainPl) globalAudioController.togglePlay(mainPl);
        }, 30);
      }
      return;
    }
    const assetRow = e.target.closest('.al-asset-row');
    if (assetRow) {
      const aid = assetRow.dataset.assetId;
      const found = getAudioLabAssets().find((a) => a.id === aid);
      if (!found) return;
      if (e.target.closest('.al-asset-del')) {
        const snap = JSON.parse(JSON.stringify(found));
        state.workspace.audioLab.assets = getAudioLabAssets().filter((a) => a.id !== aid);
        if (audioLabDraft.id === aid) {
          audioLabDraft = { id: '', title: '', script: '', voiceId: 'filipino_male', activeVersion: 0, versions: [], dirty: false };
          saveLocalAudioDraft(audioLabDraft);
        }
        updateTabCounts();
        render();
        showToast(`Deleted "${snap.title || 'audio'}"`, {
          onUndo: async () => {
            await persistAudioAssetToWorkspace(snap);
            render();
          },
        });
        enqueueSync(() => callWorkspaceApi({ action: 'delete_audio_asset', id: aid }, true));
        return;
      }
      if (e.target.closest('.al-asset-studio')) {
        await attachAudioToStudio(found);
        return;
      }
      audioLabDraft = JSON.parse(JSON.stringify(found));
      audioLabError = null;
      saveLocalAudioDraft(audioLabDraft);
      render();
      return;
    }
  }

  // -------- QUEUE / APPROVED / DECLINED / HUMOR TABS --------
  if (e.target.id === 'clearQueueBtn') {
    const clearedSnap = JSON.parse(JSON.stringify(modeQueue()));
    const currentMode = langMode;
    state.queue = state.queue.filter((x) => (x.langMode || 'en') !== langMode);
    updateTabCounts();
    render();
    recordLocalActivity(`Cleared ${clearedSnap.length} queue candidates (${currentMode.toUpperCase()})`);
    showToast(`Cleared ${clearedSnap.length} items from queue.`, {
      undo: async () => {
        const existingIds = new Set(state.queue.map((x) => x.id));
        const back = clearedSnap.filter((x) => !existingIds.has(x.id));
        state.queue = [...back, ...state.queue];
        updateTabCounts();
        render();
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: 'batch', action: 'restore_queue_batch', langMode: currentMode, items: back }),
          })
        );
      },
    });
    enqueueSync(() =>
      fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'all', action: 'clear_queue', langMode: currentMode }),
      })
    );
    return;
  }

  if (e.target.classList.contains('f-type-pill')) {
    listFilterType = e.target.dataset.ftype || 'all';
    document.querySelectorAll('.f-type-pill').forEach((b) => b.classList.toggle('active', b.dataset.ftype === listFilterType));
    const wrap = document.getElementById('cardsListWrap');
    const items = activeTab === 'queue' ? modeQueue() : activeTab === 'approved' ? modeApproved() : modeDeclined();
    if (wrap) wrap.innerHTML = buildCardsListHtml(items, activeTab);
    return;
  }

  if (e.target.classList.contains('f-plat-pill')) {
    listFilterPlatform = e.target.dataset.fplat || 'all';
    document.querySelectorAll('.f-plat-pill').forEach((b) => b.classList.toggle('active', b.dataset.fplat === listFilterPlatform));
    const wrap = document.getElementById('cardsListWrap');
    const items = activeTab === 'queue' ? modeQueue() : activeTab === 'approved' ? modeApproved() : modeDeclined();
    if (wrap) wrap.innerHTML = buildCardsListHtml(items, activeTab);
    return;
  }

  if (e.target.id === 'copyBriefBtn') {
    const items = modeApproved();
    if (!items.length) return;
    const text = buildApprovedMarkdownBrief(items);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied Markdown Edit Brief to clipboard');
    } catch {
      showToast('Clipboard blocked — use Download JSON instead.');
    }
    return;
  }

  const zoomImg = e.target.closest('.media-box > img');
  if (zoomImg) {
    const modal = document.getElementById('lightboxModal');
    const lbImg = document.getElementById('lightboxImg');
    const lbTitle = document.getElementById('lightboxTitle');
    if (modal && lbImg) {
      lbImg.src = zoomImg.src;
      lbTitle.textContent = zoomImg.alt || zoomImg.closest('.card')?.querySelector('.f-title')?.value || 'Meme Preview';
      modal.classList.remove('hidden');
    }
    return;
  }

  if (e.target.id === 'downloadApprovedBtn') {
    openPreExportModal();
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

  if (e.target.classList.contains('do-toggle-fav')) {
    const allPools = [...state.queue, ...(state.approved || []), ...(state.approvedPinoy || []), ...(state.declined || []), ...(state.workspace?.favorites || [])];
    const found = allPools.find((x) => x.id === id);
    if (found) {
      await toggleFavoriteItem(found);
      render();
    }
    return;
  }

  if (e.target.classList.contains('do-open-fav-studio')) {
    const found = (state.workspace?.favorites || []).find((x) => x.id === id);
    if (found) {
      const sk = modeApproved().some((x) => x.id === id) ? 'approved' : state.queue.some((x) => x.id === id) ? 'queue' : state.declined.some((x) => x.id === id) ? 'declined' : 'queue';
      openItemInStudio(found, sk);
    }
    return;
  }

  if (e.target.classList.contains('do-add-fav-ep')) {
    const found = (state.workspace?.favorites || []).find((x) => x.id === id);
    if (!found) return;
    if (modeApproved().some((x) => x.id === id)) {
      switchTab('approved');
      return;
    }
    const snap = JSON.parse(JSON.stringify(found));
    const currentMode = langMode;
    const merged = { ...snap, langMode: currentMode, approvedAt: new Date().toISOString(), status: 'approved_for_edit' };
    state.queue = state.queue.filter((x) => x.id !== id);
    state.declined = state.declined.filter((x) => x.id !== id);
    if (currentMode === 'ph') state.approvedPinoy = [merged, ...(state.approvedPinoy || [])];
    else state.approved = [merged, ...(state.approved || [])];
    updateTabCounts();
    render();
    recordLocalActivity(`Added starred clip "${snap.title || id}" to Episode`);
    scheduleAutosaveSnapshot('Added favorite to episode');
    showToast(`Added "${(snap.title || 'Favorite').slice(0, 32)}" to Episode`, {
      undo: async () => {
        if (currentMode === 'ph') state.approvedPinoy = state.approvedPinoy.filter((x) => x.id !== id);
        else state.approved = state.approved.filter((x) => x.id !== id);
        updateTabCounts();
        render();
        enqueueSync(() => fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'remove_approved', langMode: currentMode }) }));
      },
    });
    enqueueSync(async () => {
      const res = await fetch('/api/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'approve', langMode: currentMode, itemSnapshot: snap }),
      });
      const d = await res.json();
      if (d.episodes) { state.episodes = d.episodes; updateTabCounts(); }
    });
    return;
  }

  if (e.target.classList.contains('do-open-studio')) {
    const updates = collectCardEdits(card);
    const list = activeTab === 'queue' ? state.queue : activeTab === 'approved' ? modeApproved() : state.declined;
    const sourceK = activeTab === 'library' ? 'declined' : activeTab;
    const found = list.find((x) => x.id === id);
    if (found) openItemInStudio({ ...found, ...updates }, sourceK);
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
  const densityBtn = e.target.closest('.do-set-density');
  if (densityBtn) {
    listDensity = densityBtn.dataset.density === 'compact' ? 'compact' : 'comfortable';
    savePrefs({ density: listDensity });
    render();
    return;
  }
  const detailsBtn = e.target.closest('.do-toggle-card-details');
  if (detailsBtn) {
    const cardEl = detailsBtn.closest('.card');
    const extraEl = cardEl?.querySelector('.card-extra-fields');
    if (extraEl) {
      const opening = extraEl.classList.toggle('hidden') === false;
      detailsBtn.setAttribute('aria-expanded', String(opening));
      detailsBtn.innerHTML = `${opening ? 'Hide' : 'Details'} ${icon(opening ? 'chevronUp' : 'chevronDown', 12)}`;
    }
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
      e.target.innerHTML = icon(next ? 'volumeX' : 'volume2', 14);
      e.target.setAttribute('data-tooltip', next ? 'Audio Muted' : 'Mute Splice Audio');
      showToast(next ? 'Splice audio muted' : 'Splice audio kept');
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

    const snapCopy = JSON.parse(JSON.stringify(queueSnapshot));
    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => { card.remove(); refreshActiveListCounters(); }, 140);
    recordLocalActivity(`Approved "${snapCopy.title || id}" into Episode`);
    scheduleAutosaveSnapshot('Approved clip');
    const currentMode = langMode;
    showToast(`Approved into Episode ${currentTrack().activeEpisode?.number || 1}`, {
      undo: async () => {
        if (currentMode === 'ph') state.approvedPinoy = state.approvedPinoy.filter((x) => x.id !== id);
        else state.approved = state.approved.filter((x) => x.id !== id);
        state.queue = [snapCopy, ...state.queue.filter((x) => x.id !== id)];
        updateTabCounts();
        render();
        enqueueSync(async () => {
          await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'remove_approved', langMode: currentMode }) });
          await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'restore_declined', langMode: currentMode, itemSnapshot: snapCopy }) });
        });
      },
    });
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
    const snapCopy = JSON.parse(JSON.stringify(queueSnapshot));
    const declinedItem = { ...queueSnapshot, ...updates, langMode, declinedAt: new Date().toISOString() };
    state.queue = state.queue.filter((x) => x.id !== id);
    state.declined = [declinedItem, ...(state.declined || []).filter((x) => x.id !== id)];

    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => { card.remove(); refreshActiveListCounters(); }, 140);
    recordLocalActivity(`Declined "${snapCopy.title || id}"`);
    const currentMode = langMode;
    showToast('Moved to Declined', {
      undo: async () => {
        state.declined = state.declined.filter((x) => x.id !== id);
        state.queue = [snapCopy, ...state.queue.filter((x) => x.id !== id)];
        updateTabCounts();
        render();
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: 'restore_declined', langMode: currentMode, itemSnapshot: snapCopy }),
          })
        );
      },
    });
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
    showToast('Saved edits');
    recordLocalActivity(`Updated clip "${updates.title || id}"`);
    scheduleAutosaveSnapshot('Card edit saved');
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
    const removedSnap = JSON.parse(JSON.stringify(modeApproved().find((x) => x.id === id) || {}));
    if (langMode === 'ph') state.approvedPinoy = state.approvedPinoy.filter((x) => x.id !== id);
    else state.approved = state.approved.filter((x) => x.id !== id);
    if (state.episodes?.[langMode]?.activeEpisode) {
      state.episodes[langMode].activeEpisode.saved = false;
      state.episodes[langMode].activeEpisode.dirty = true;
    }
    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => { card.remove(); refreshActiveListCounters(); }, 140);
    recordLocalActivity(`Removed "${removedSnap.title || id}" from Episode`);
    const currentMode = langMode;
    showToast('Removed from Approved Pack.', {
      undo: async () => {
        state.declined = state.declined.filter((x) => x.id !== id);
        if (currentMode === 'ph') state.approvedPinoy = [removedSnap, ...state.approvedPinoy.filter((x) => x.id !== id)];
        else state.approved = [removedSnap, ...state.approved.filter((x) => x.id !== id)];
        updateTabCounts();
        render();
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: 'approve_declined', langMode: currentMode, itemSnapshot: removedSnap }),
          }).then(async (r) => {
            const d = await r.json();
            if (d.episodes) { state.episodes = d.episodes; updateTabCounts(); }
          })
        );
      },
    });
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
    const prevDecSnap = JSON.parse(JSON.stringify(declinedSnapshot || {}));
    state.declined = state.declined.filter((x) => x.id !== id);
    const merged = { ...declinedSnapshot, ...updates, langMode };
    delete merged.declinedAt;

    const currentMode = langMode;
    if (isApprove) {
      merged.approvedAt = new Date().toISOString();
      merged.status = 'approved_for_edit';
      if (langMode === 'ph') state.approvedPinoy = [merged, ...(state.approvedPinoy || [])];
      else state.approved = [merged, ...(state.approved || [])];
      if (state.episodes?.[langMode]?.activeEpisode) {
        state.episodes[langMode].activeEpisode.saved = false;
        state.episodes[langMode].activeEpisode.dirty = true;
      }
      recordLocalActivity(`Approved "${prevDecSnap.title || id}" from Declined`);
      showToast('Approved from Declined', {
        undo: async () => {
          if (currentMode === 'ph') state.approvedPinoy = state.approvedPinoy.filter((x) => x.id !== id);
          else state.approved = state.approved.filter((x) => x.id !== id);
          state.declined = [prevDecSnap, ...state.declined.filter((x) => x.id !== id)];
          updateTabCounts();
          render();
          enqueueSync(() =>
            fetch('/api/decide', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id, action: 'remove_approved', langMode: currentMode }),
            })
          );
        },
      });
    } else {
      state.queue = [merged, ...state.queue];
      recordLocalActivity(`Restored "${prevDecSnap.title || id}" to Queue`);
      showToast('Restored to Review Queue', {
        undo: async () => {
          state.queue = state.queue.filter((x) => x.id !== id);
          state.declined = [prevDecSnap, ...state.declined.filter((x) => x.id !== id)];
          updateTabCounts();
          render();
          enqueueSync(() =>
            fetch('/api/decide', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id, action: 'decline', langMode: currentMode, itemSnapshot: prevDecSnap }),
            })
          );
        },
      });
    }
    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => { card.remove(); refreshActiveListCounters(); }, 140);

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
    const deletedSnap = JSON.parse(JSON.stringify(declinedSnapshot || {}));
    state.declined = state.declined.filter((x) => x.id !== id);
    updateTabCounts();
    card.classList.add('removing');
    setTimeout(() => { card.remove(); refreshActiveListCounters(); }, 140);
    recordLocalActivity(`Deleted declined "${deletedSnap.title || id}"`);
    showToast('Deleted permanently.', {
      undo: async () => {
        state.declined = [deletedSnap, ...state.declined.filter((x) => x.id !== id)];
        updateTabCounts();
        render();
        enqueueSync(() =>
          fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, action: 'restore_deleted_declined', itemSnapshot: deletedSnap }),
          })
        );
      },
    });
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
    e.target.innerHTML = `${icon('crop', 13)} ${studioDraft.cropPreviewTrim ? 'Cropped' : 'Crop View'}`;
    updateStudioCropUi();
    return;
  }
  if (e.target.id === 'stApplyCropAllBtn') {
    const srcCrop = normalizeCropObj(studioDraft.item.splices?.[studioDraft.activeSpliceIdx]?.crop);
    for (const sp of studioDraft.item.splices || []) sp.crop = { ...srcCrop };
    savePrefs({ lastCrop: srcCrop });
    studioDraft.dirty = true;
    updateStudioCropUi();
    const pills = document.getElementById('studioTimelinePills');
    if (pills) pills.innerHTML = buildStudioTimelinePillsHtml(studioDraft.item);
    document.getElementById('stUnsavedPill')?.classList.remove('hidden');
    showToast(`Applied crop to all ${(studioDraft.item.splices || []).length} splices`);
    return;
  }
  if (e.target.id === 'stReuseLastCropBtn' && userPrefs.lastCrop) {
    const sp = studioDraft.item.splices?.[studioDraft.activeSpliceIdx];
    if (!sp) return;
    sp.crop = normalizeCropObj(userPrefs.lastCrop);
    studioDraft.dirty = true;
    updateStudioCropUi();
    const pills = document.getElementById('studioTimelinePills');
    if (pills) pills.innerHTML = buildStudioTimelinePillsHtml(studioDraft.item);
    document.getElementById('stUnsavedPill')?.classList.remove('hidden');
    showToast(`Applied saved crop to Splice #${studioDraft.activeSpliceIdx + 1}`);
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
    savePrefs({ lastCrop: sp.crop });
    studioDraft.dirty = true;
    updateStudioCropUi();
    const pills = document.getElementById('studioTimelinePills');
    if (pills) pills.innerHTML = buildStudioTimelinePillsHtml(studioDraft.item);
    document.getElementById('stUnsavedPill')?.classList.remove('hidden');
    showToast(`Applied crop to Splice #${studioDraft.activeSpliceIdx + 1}`);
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
    updateStudioKeyframeStageLive(sec);
    if (isScrubbingTimeline && lbl) {
      lbl.textContent = `Paused @ ${formatClock(sec)} / ${formatClock(max)}`;
    }
    if (card) {
      card.classList.remove('hidden');
      const clampedPct = Math.max(13, Math.min(87, pct * 100));
      card.style.left = `${clampedPct.toFixed(1)}%`;
    }
    if (timeEl) timeEl.textContent = formatClock(sec);
    if (hintEl) hintEl.textContent = isScrubbingTimeline ? `Paused @ ${formatClock(sec)}` : `Frame @ ${formatClock(sec)}`;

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
      showToast(`Playing Splice #${targetBlockIdx + 1} (${formatTimeSec(sp.start)} -> ${formatTimeSec(sp.end)})${sp.muteAudio ? ' · muted' : ''}`);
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
    if (!canvas || !studioDraft?.lassoActive) return;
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
    if (!studioDraft || pts.length < 2) {
      pts = [];
      return;
    }

    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    let minX = Math.min(...xs);
    let maxX = Math.max(...xs);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);

    // Ensure tiny quick drags still create a clean box polygon
    if (maxX - minX < 2.5 || maxY - minY < 2.5) {
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      minX = Math.max(0.5, cx - 5);
      maxX = Math.min(99.5, cx + 5);
      minY = Math.max(0.5, cy - 4);
      maxY = Math.min(99.5, cy + 4);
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

    const box = {
      x: Number(minX.toFixed(1)),
      y: Number(minY.toFixed(1)),
      w: Number(Math.max(2, maxX - minX).toFixed(1)),
      h: Number(Math.max(2, maxY - minY).toFixed(1)),
    };
    const scope = studioDraft.wmScope === 'splice' && studioDraft.item.mediaType === 'video' ? 'splice' : 'whole';
    const kfTime = Number((studioPlayheadSec || 0).toFixed(2));
    const wmObj = normalizeWatermarkMask({
      id: `wm_${Date.now().toString(36)}`,
      scope,
      blendMode: 'delogo_inpaint',
      interpolation: 'easeInOut',
      box,
      points: sampled,
      keyframes: [{ id: `kf_${Date.now().toString(36)}`, time: kfTime, ...box, rotation: 0, feather: 8, points: sampled }],
    });
    studioActiveWmId = wmObj.id;
    studioOpenAccordions.add('keyframes');

    if (scope === 'splice') {
      const sp = studioDraft.item.splices?.[studioDraft.activeSpliceIdx];
      if (sp) {
        sp.watermarks = [...(sp.watermarks || []), wmObj];
        showToast(`Watermark masked on Splice #${studioDraft.activeSpliceIdx + 1}`);
      }
    } else {
      studioDraft.item.watermarks = [...(studioDraft.item.watermarks || []), wmObj];
      showToast('Watermark masked on Whole Clip');
    }

    studioDraft.dirty = true;
    studioDraft.lassoActive = false;
    studioDraft.wmBlendPreview = true;
    pts = [];
    document.getElementById('stUnsavedPill')?.classList.remove('hidden');
    if (!document.getElementById('stKfTimelineWrap')) render();
    else {
      updateStudioWatermarkUi();
      const accList = document.querySelector('#studioShell .insp-accordion-list');
      if (accList) render();
    }
  }

  async function trackStudioMaskForward() {
    const vid = document.getElementById('studioMediaEl');
    const found = findStudioWatermarkById(studioActiveWmId);
    if (!vid || vid.tagName !== 'VIDEO' || !found) {
      return showToast('Frame pixel tracking is only available for direct MP4 videos (embeds block pixel readback). Use manual keyframes instead.');
    }
    const { mask, list } = found;
    const idx = list.findIndex((w) => w.id === mask.id);
    const startSec = Number((studioPlayheadSec || vid.currentTime || 0).toFixed(2));
    const basePose = interpolateMaskAtTime(mask, startSec);

    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 160;
    sampleCanvas.height = 90;
    const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return;

    const captureFrame = async (tSec) => {
      await new Promise((resolve) => {
        const onSeeked = () => { vid.removeEventListener('seeked', onSeeked); resolve(); };
        vid.addEventListener('seeked', onSeeked, { once: true });
        try { vid.currentTime = tSec; } catch { resolve(); }
        setTimeout(resolve, 650);
      });
      sCtx.drawImage(vid, 0, 0, sampleCanvas.width, sampleCanvas.height);
      return sCtx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;
    };

    try {
      const wasPaused = vid.paused;
      vid.pause();
      const baseData = await captureFrame(startSec);
      const sw = sampleCanvas.width;
      const sh = sampleCanvas.height;
      const rx = Math.max(0, Math.round((basePose.x / 100) * sw));
      const ry = Math.max(0, Math.round((basePose.y / 100) * sh));
      const rw = Math.max(4, Math.min(sw - rx, Math.round((basePose.w / 100) * sw)));
      const rh = Math.max(4, Math.min(sh - ry, Math.round((basePose.h / 100) * sh)));

      const dur = Number.isFinite(vid.duration) ? vid.duration : getStudioTimelineMax(studioDraft.item);
      let updated = normalizeWatermarkMask(mask);
      let curX = rx;
      let curY = ry;

      for (const dt of [0.6, 1.2, 1.8]) {
        const targetT = Number((startSec + dt).toFixed(2));
        if (targetT >= dur) break;
        const frameData = await captureFrame(targetT);
        let bestDx = 0;
        let bestDy = 0;
        let bestErr = Infinity;
        for (let dy = -12; dy <= 12; dy += 2) {
          for (let dx = -12; dx <= 12; dx += 2) {
            const nx = curX + dx;
            const ny = curY + dy;
            if (nx < 0 || ny < 0 || nx + rw >= sw || ny + rh >= sh) continue;
            let sad = 0;
            for (let py = 0; py < rh; py += 2) {
              for (let px = 0; px < rw; px += 2) {
                const i0 = ((ry + py) * sw + (rx + px)) * 4;
                const i1 = ((ny + py) * sw + (nx + px)) * 4;
                sad += Math.abs(baseData[i0] - frameData[i1]) + Math.abs(baseData[i0 + 1] - frameData[i1 + 1]);
              }
            }
            if (sad < bestErr) {
              bestErr = sad;
              bestDx = dx;
              bestDy = dy;
            }
          }
        }
        curX = Math.max(0, Math.min(sw - rw, curX + bestDx));
        curY = Math.max(0, Math.min(sh - rh, curY + bestDy));
        const pctX = Number(((curX / sw) * 100).toFixed(1));
        const pctY = Number(((curY / sh) * 100).toFixed(1));
        updated = upsertMaskKeyframe(updated, targetT, { x: pctX, y: pctY, w: basePose.w, h: basePose.h, feather: basePose.feather }).mask;
      }

      if (idx >= 0) list[idx] = updated;
      studioDraft.dirty = true;
      seekStudioPlayhead(startSec);
      if (!wasPaused) vid.play().catch(() => {});
      render();
      showToast(`Tracked mask across ${updated.keyframes.length} keyframes`);
    } catch {
      showToast('Cross-origin video blocks pixel tracking — set manual keyframes instead.');
    }
  }

  document.addEventListener('pointerup', finishLasso);
  document.addEventListener('pointercancel', finishLasso);

  document.getElementById('content').addEventListener('click', async (e) => {
    if (!studioDraft || !e.target.closest('#studioShell')) return;
    if (e.target.id === 'stLassoModeBtn' || e.target.id === 'stWmDrawBtn') {
      studioDraft.lassoActive = !studioDraft.lassoActive;
      if (!document.getElementById('stKfTimelineWrap')) render();
      else updateStudioWatermarkUi();
      if (studioDraft.lassoActive) showToast('Draw a lasso loop around the watermark over the video!');
      return;
    }
    if (e.target.id === 'stWmCopyMaskBtn') {
      const found = findStudioWatermarkById(studioActiveWmId);
      if (found) {
        studioCopiedMask = JSON.parse(JSON.stringify(found.mask));
        render();
        showToast('Copied full watermark mask & keyframes');
      }
      return;
    }
    if (e.target.id === 'stWmPasteMaskBtn' && studioCopiedMask) {
      const clone = normalizeWatermarkMask({
        ...JSON.parse(JSON.stringify(studioCopiedMask)),
        id: `wm_${Date.now().toString(36)}`,
        scope: studioDraft.wmScope === 'splice' && studioDraft.item.mediaType === 'video' ? 'splice' : 'whole',
      });
      if (clone.scope === 'splice') {
        const sp = studioDraft.item.splices?.[studioDraft.activeSpliceIdx];
        if (sp) sp.watermarks = [...(sp.watermarks || []), clone];
      } else {
        studioDraft.item.watermarks = [...(studioDraft.item.watermarks || []), clone];
      }
      studioActiveWmId = clone.id;
      studioOpenAccordions.add('keyframes');
      studioDraft.dirty = true;
      render();
      showToast('Pasted watermark mask');
      return;
    }
    if (e.target.id === 'stKfTrackBtn') {
      await trackStudioMaskForward();
      return;
    }
    if (e.target.id === 'stKfAddBtn' || e.target.id === 'stKfAddPanelBtn') {
      const found = findStudioWatermarkById(studioActiveWmId);
      if (!found) return;
      const t = Number((studioPlayheadSec || 0).toFixed(2));
      const curPose = interpolateMaskAtTime(found.mask, t);
      const { mask: nextMask } = upsertMaskKeyframe(found.mask, t, curPose);
      const idx = found.list.findIndex((w) => w.id === found.mask.id);
      if (idx >= 0) found.list[idx] = nextMask;
      studioOpenAccordions.add('keyframes');
      studioDraft.dirty = true;
      render();
      showToast(`Set keyframe @ ${formatClock(t)}`);
      return;
    }
    if (e.target.id === 'stKfPrevBtn' || e.target.id === 'stKfNextBtn') {
      const found = findStudioWatermarkById(studioActiveWmId);
      if (!found) return;
      const kfs = normalizeWatermarkMask(found.mask).keyframes;
      const curT = Number(studioPlayheadSec || 0);
      const target = e.target.id === 'stKfPrevBtn'
        ? [...kfs].reverse().find((k) => k.time < curT - 0.15) || kfs[0]
        : kfs.find((k) => k.time > curT + 0.15) || kfs[kfs.length - 1];
      if (target) {
        seekStudioPlayhead(target.time);
        render();
      }
      return;
    }
    if (e.target.id === 'stKfDupBtn') {
      const found = findStudioWatermarkById(studioActiveWmId);
      if (!found) return;
      const t = Number((studioPlayheadSec || 0).toFixed(2));
      const curPose = interpolateMaskAtTime(found.mask, t);
      const dupT = Number((t + 1.0).toFixed(2));
      const { mask: nextMask } = upsertMaskKeyframe(found.mask, dupT, curPose);
      const idx = found.list.findIndex((w) => w.id === found.mask.id);
      if (idx >= 0) found.list[idx] = nextMask;
      studioDraft.dirty = true;
      seekStudioPlayhead(dupT);
      render();
      showToast(`Duplicated keyframe to ${formatClock(dupT)}`);
      return;
    }
    if (e.target.id === 'stKfCopyBtn') {
      const found = findStudioWatermarkById(studioActiveWmId);
      if (!found) return;
      studioCopiedKeyframe = interpolateMaskAtTime(found.mask, studioPlayheadSec || 0);
      render();
      showToast(`Copied keyframe pose @ ${formatClock(studioPlayheadSec)}`);
      return;
    }
    if (e.target.id === 'stKfPasteBtn' && studioCopiedKeyframe) {
      const found = findStudioWatermarkById(studioActiveWmId);
      if (!found) return;
      const t = Number((studioPlayheadSec || 0).toFixed(2));
      const { mask: nextMask } = upsertMaskKeyframe(found.mask, t, studioCopiedKeyframe);
      const idx = found.list.findIndex((w) => w.id === found.mask.id);
      if (idx >= 0) found.list[idx] = nextMask;
      studioDraft.dirty = true;
      render();
      showToast(`Pasted keyframe pose @ ${formatClock(t)}`);
      return;
    }
    if (e.target.id === 'stKfResetPrevBtn') {
      const found = findStudioWatermarkById(studioActiveWmId);
      if (!found) return;
      const norm = normalizeWatermarkMask(found.mask);
      const t = Number((studioPlayheadSec || 0).toFixed(2));
      const prevKf = [...norm.keyframes].reverse().find((k) => k.time < t - 0.15) || norm.keyframes[0];
      if (!prevKf) return;
      const { mask: nextMask } = upsertMaskKeyframe(norm, t, prevKf);
      const idx = found.list.findIndex((w) => w.id === found.mask.id);
      if (idx >= 0) found.list[idx] = nextMask;
      studioDraft.dirty = true;
      render();
      showToast('Reset mask at playhead to previous keyframe');
      return;
    }
    if (e.target.id === 'stKfDelBtn' || e.target.closest('.st-kf-row-del')) {
      const found = findStudioWatermarkById(studioActiveWmId);
      if (!found) return;
      const norm = normalizeWatermarkMask(found.mask);
      if (norm.keyframes.length <= 1) return showToast('Keep at least 1 keyframe on a mask.');
      const explicitId = e.target.closest('.st-kf-row-del')?.dataset.kfId;
      const pose = interpolateMaskAtTime(norm, studioPlayheadSec || 0);
      const targetId = explicitId || pose.activeKfId || norm.keyframes[norm.keyframes.length - 1].id;
      const nextMask = deleteMaskKeyframe(norm, targetId);
      const idx = found.list.findIndex((w) => w.id === found.mask.id);
      if (idx >= 0) found.list[idx] = nextMask;
      studioDraft.dirty = true;
      render();
      showToast('Deleted keyframe');
      return;
    }
    const diamond = e.target.closest('.st-kf-diamond') || e.target.closest('.st-kf-row');
    if (diamond && !e.target.closest('.st-kf-row-del')) {
      const kt = Number(diamond.dataset.kfTime || 0);
      seekStudioPlayhead(kt);
      render();
      return;
    }
    if (e.target.id === 'stKfTrack') {
      const rect = e.target.getBoundingClientRect();
      const frac = rect.width ? (e.clientX - rect.left) / rect.width : 0;
      const max = getStudioTimelineMax(studioDraft.item);
      seekStudioPlayhead(Number((Math.max(0, Math.min(1, frac)) * max).toFixed(2)));
      render();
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
    if (!studioDraft || !e.target.classList.contains('st-wm-blend')) return;
    const row = e.target.closest('.wm-item-row');
    if (!row) return;
    const wmId = row.dataset.wmId;
    const scope = row.dataset.wmScope;
    const targetList =
      scope === 'splice' ? studioDraft.item.splices?.[studioDraft.activeSpliceIdx]?.watermarks || [] : studioDraft.item.watermarks || [];
    const found = targetList.find((w) => w.id === wmId);
    if (found) {
      found.blendMode = e.target.value;
      studioDraft.dirty = true;
      updateStudioWatermarkUi();
      document.getElementById('stUnsavedPill')?.classList.remove('hidden');
    }
  });
})();

async function patchItemAcrossStores(id, patch) {
  let targetBucket = null;
  let updatedObj = null;
  for (const [bName, arr] of [
    ['queue', state.queue],
    ['approved', modeApproved()],
    ['declined', state.declined],
    ['favorites', state.workspace?.favorites || []],
  ]) {
    const idx = (arr || []).findIndex((x) => x.id === id);
    if (idx >= 0) {
      arr[idx] = { ...arr[idx], ...patch };
      updatedObj = arr[idx];
      if (!targetBucket) targetBucket = bName;
    }
  }
  if (studioDraft?.originalId === id) Object.assign(studioDraft.item, patch);
  if (targetBucket === 'approved') {
    enqueueSync(() => fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'update_approved', langMode, updates: patch }) }));
  } else if (targetBucket === 'queue') {
    enqueueSync(() => fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action: 'update_queue', langMode, updates: patch, itemSnapshot: updatedObj }) }));
  } else if (targetBucket === 'favorites') {
    await callWorkspaceApi({ action: 'update_favorite', id, updates: patch }, true);
  }
}

async function toggleItemTagOrCollection(id, field, value) {
  const cleanVal = String(value || '').trim().toLowerCase().replace(/^#+/, '').slice(0, 32);
  if (!cleanVal) return;

  const isCol = field === 'collections';
  const findFirst =
    (studioDraft?.item?.id === id ? studioDraft.item : null) ||
    modeApproved().find((x) => x.id === id) ||
    state.queue.find((x) => x.id === id) ||
    state.declined.find((x) => x.id === id) ||
    (state.workspace?.favorites || []).find((x) => x.id === id);

  if (!findFirst) return;
  const currentArr = Array.isArray(findFirst[field]) ? [...findFirst[field]] : [];
  const nextVal = isCol ? String(value).trim() : cleanVal;
  const exists = currentArr.some((x) => String(x).toLowerCase() === nextVal.toLowerCase());
  const updatedArr = exists ? currentArr.filter((x) => String(x).toLowerCase() !== nextVal.toLowerCase()) : [...currentArr, nextVal];

  await patchItemAcrossStores(id, { [field]: updatedArr });
  if (studioDraft?.item?.id === id) {
    studioDraft.item[field] = updatedArr;
    studioDraft.dirty = true;
    const host = document.querySelector('#stPaneClip .st-tags-host');
    if (host) host.innerHTML = buildTagsCollectionsBarHtml(studioDraft.item, esc);
  } else {
    const cardBar = document.querySelector(`.card[data-id="${CSS.escape(id)}"] .tags-bar`);
    if (cardBar) {
      const updated = { ...findFirst, [field]: updatedArr };
      cardBar.outerHTML = buildTagsCollectionsBarHtml(updated, esc);
    }
  }
}

function openPreExportModal() {
  const modal = document.getElementById('preExportModal');
  const listEl = document.getElementById('preExportList');
  const titleEl = document.getElementById('preExportTitle');
  const confirmBtn = document.getElementById('preExportConfirmBtn');
  if (!modal || !listEl) return;

  const items = modeApproved();
  const track = currentTrack();
  const active = track.activeEpisode;
  const epNum = active?.number || getNextEpNumClient(track);
  const health = computeEpisodeHealth(items, active, langMode);

  if (titleEl) titleEl.textContent = `Episode ${epNum} Pre-Export Validation (${langMode.toUpperCase()})`;

  const checks = [
    ...(health.preExportChecks || []),
    ...health.warnings.slice(0, 4).map((w) => ({ label: w.text, status: 'warn', detail: 'Non-blocking warning' })),
  ];

  listEl.innerHTML = checks
    .map(
      (c) => `
      <div class="preexport-row ${c.status === 'pass' ? 'ok' : c.status === 'fail' ? 'fail' : 'warn'}">
        ${icon(c.status === 'pass' ? 'checkCircle' : c.status === 'fail' ? 'alertCircle' : 'alertTriangle', 16)}
        <div>
          <div><b>${esc(c.label)}</b></div>
          ${c.detail ? `<div style="font-size:12px;color:var(--muted)">${esc(c.detail)}</div>` : ''}
        </div>
      </div>`
    )
    .join('');

  if (confirmBtn) confirmBtn.disabled = Boolean(health.hasHardBlocker);
  closeMobileSidebar();
  modal.classList.remove('hidden');
  syncOverlayBodyState();
}

function refreshActiveListCounters() {
  const items = activeTab === 'queue' ? modeQueue() : activeTab === 'approved' ? modeApproved() : modeDeclined();
  if (!items.length) {
    render();
    return;
  }
  const rapidBtn = document.getElementById('openRapidBtn');
  if (rapidBtn) rapidBtn.innerHTML = `${icon('zap', 13)} Rapid Review (${modeQueue().length})`;
  const allPill = document.querySelector('.f-type-pill[data-ftype="all"]');
  if (allPill) allPill.textContent = `All (${items.length})`;
  if (activeTab === 'approved') {
    const oldHp = document.querySelector('.ep-health-bar');
    if (oldHp) {
      const track = currentTrack();
      const h = computeEpisodeHealth(items, track.activeEpisode, langMode);
      oldHp.outerHTML = renderEpisodeHealthPanel(h, track.activeEpisode, esc);
    }
  }
}

function openTemplateModal() {
  const modal = document.getElementById('templateModal');
  const listEl = document.getElementById('templateList');
  if (!modal || !listEl) return;

  listEl.innerHTML = EPISODE_TEMPLATES.map(
    (tpl) => `
    <div class="template-card" data-tpl-id="${esc(tpl.id)}">
      <div>
        <b>${esc(tpl.name)}</b>
        <div style="font-size:0.74rem;color:var(--muted);margin-top:2px">${esc(tpl.desc || tpl.description || '')}</div>
        <div class="template-slots">${tpl.slots.map((s) => `<span class="pill">${esc(typeof s === 'string' ? s : (s.label || s.role || ''))}</span>`).join('')}</div>
      </div>
      <button type="button" class="btn btn-primary btn-sm template-pick-btn" data-tpl-id="${esc(tpl.id)}">Apply</button>
    </div>`
  ).join('');
  closeMobileSidebar();
  modal.classList.remove('hidden');
  syncOverlayBodyState();
}

function openVersionHistoryModal() {
  const modal = document.getElementById('versionHistoryModal');
  const listEl = document.getElementById('vhList');
  const titleEl = document.getElementById('vhTitle');
  if (!modal || !listEl) return;

  const track = currentTrack();
  const active = track.activeEpisode;
  const epId = active?.id || `active_${langMode}`;
  const snaps = state.workspace?.episodeSnapshots?.[epId] || [];

  if (titleEl) titleEl.textContent = `Episode ${active?.number || getNextEpNumClient(track)} Version Snapshots`;
  if (!snaps.length) {
    listEl.innerHTML = '<div class="empty" style="padding:16px">No snapshots yet for this episode. Snapshots autosave when you edit clips, or click <b>Save Checkpoint Now</b> below.</div>';
  } else {
    listEl.innerHTML = snaps
      .map(
        (s) => `
        <div class="vh-row">
          <div>
            <b>${esc(s.reason || 'Checkpoint')}</b> · ${s.itemCount || 0} clips (${s.spliceCount || 0} splices)
            <div style="font-size:0.73rem;color:var(--muted)">${esc(new Date(s.createdAt).toLocaleString())}</div>
          </div>
          <button type="button" class="btn btn-sm vh-restore-btn" data-snap-id="${esc(s.id)}" data-ep-id="${esc(epId)}">${icon('rotateCcw', 13)} Restore</button>
        </div>`
      )
      .join('');
  }
  closeMobileSidebar();
  modal.classList.remove('hidden');
  syncOverlayBodyState();
}

let cmdActiveIdx = 0;
let cmdFilteredActions = [];

function getCommandPaletteActions() {
  const items = [
    { id: 'go-home', iconName: 'home', title: 'Go to Home Dashboard', hint: 'Next actions & overview', kbd: '', run: () => switchTab('home') },
    { id: 'hunt', iconName: 'search', title: 'Hunt Memes / Search Queue', hint: 'Focus hunt bar & open queue', kbd: '', run: () => { switchTab('queue'); document.getElementById('queryInput')?.focus(); } },
    { id: 'rapid', iconName: 'zap', title: 'Start Rapid Review Mode', hint: `Review ${modeQueue().length} queue items fast`, kbd: 'A/D', run: () => { rapidIdx = 0; switchTab('review'); } },
    { id: 'paste', iconName: 'link', title: 'Focus Paste Link Box', hint: 'Drop YouTube / TikTok / IG / Reddit / X URL', kbd: '', run: () => { if (!['home', 'queue'].includes(activeTab)) switchTab('queue'); document.getElementById('quickUrlInput')?.focus(); } },
    { id: 'approved', iconName: 'layers', title: `Continue Current Episode (${modeApproved().length})`, hint: 'Open Approved pack & episode health', kbd: '', run: () => switchTab('approved') },
    { id: 'save-ep', iconName: 'save', title: 'Save Current Episode', hint: 'Persist active episode archive', kbd: '', run: () => document.getElementById('saveEpisodeBtn')?.click() },
    { id: 'new-ep', iconName: 'plus', title: 'Start New Episode', hint: 'Runs save checker automatically', kbd: '', run: () => requestStartNewEpisode('topbar') },
    { id: 'studio', iconName: 'sliders', title: 'Open Studio Editor', hint: 'Unified clip sequence, canvas, timeline & inspector', kbd: 'S', run: () => switchTab('studio') },
    { id: 'audiolab', iconName: 'audioLines', title: 'Open Audio Lab', hint: 'Standalone Filipino & English voice generator & library', kbd: '', run: () => switchTab('audiolab') },
    { id: 'focus', iconName: 'maximize', title: 'Toggle Studio Focus Mode', hint: 'Hide secondary navigation during editing', kbd: '', run: () => { studioFocusMode = !studioFocusMode; switchTab('studio'); } },
    { id: 'favs', iconName: 'star', title: 'Open Starred Favorites', hint: 'Browse saved clips not yet in an episode', kbd: '', run: () => switchTab('favorites') },
    { id: 'lib', iconName: 'library', title: 'Search Entire Library', hint: 'Search across Queue, Episodes, Favorites & Declined', kbd: '', run: () => { librarySubview = 'search'; switchTab('library'); setTimeout(() => document.getElementById('libQueryInput')?.focus(), 50); } },
    { id: 'episodes', iconName: 'film', title: 'Open Saved Episodes Archive', hint: 'Load, rename, or export saved episodes', kbd: '', run: () => switchTab('episodes') },
    { id: 'declined', iconName: 'trash', title: 'Open Declined Archive', hint: 'Recover or delete declined items', kbd: '', run: () => { librarySubview = 'declined'; switchTab('library'); } },
    { id: 'brain', iconName: 'brain', title: 'Open Humor Brain', hint: 'View humor profiles & teach Antigravity', kbd: '', run: () => switchTab('humors') },
    { id: 'export', iconName: 'checkCircle', title: 'Run Pre-Export Check & Download JSON', hint: 'Validate formats, crops, watermarks & TTS', kbd: '', run: () => { switchTab('approved'); openPreExportModal(); } },
    { id: 'brief', iconName: 'clipboard', title: 'Copy Markdown Edit Brief', hint: 'Copy formatted instructions for editor', kbd: '', run: () => document.getElementById('copyBriefBtn')?.click() || showToast('Open Episode Pack first') },
    { id: 'templates', iconName: 'layoutTemplate', title: 'Open Episode Structure Templates', hint: 'Apply Hook -> Setup -> Punchline slots', kbd: '', run: () => openTemplateModal() },
    { id: 'snapshots', iconName: 'history', title: 'Open Episode Version Snapshots', hint: 'View checkpoints or restore older version', kbd: '', run: () => openVersionHistoryModal() },
    { id: 'help', iconName: 'helpCircle', title: 'Keyboard Shortcuts & Quick Help', hint: 'View hotkeys, workflow guide & tab roles', kbd: '?', run: () => openHelpModal() },
    { id: 'toggle-mode', iconName: 'globe', title: `Switch Mode to ${langMode === 'ph' ? 'EN Global Memes' : 'PH Pinoy Raw Vids'}`, hint: 'Preserve separate episode tracks', kbd: '', run: () => document.getElementById(langMode === 'ph' ? 'modeEnBtn' : 'modePhBtn')?.click() },
  ];

  const presets = (state.workspace?.presets || []).filter((p) => (p.langMode || 'en') === langMode);
  for (const p of presets) {
    items.push({
      id: `preset_${p.id}`,
      iconName: 'zap',
      title: `Run Preset: ${p.name}`,
      hint: p.query || p.humorId || 'Saved hunt config',
      kbd: 'Preset',
      run: () => applyAndRunPreset(p.id),
    });
  }
  return items;
}

function renderCommandPaletteList() {
  const listEl = document.getElementById('cmdPaletteList');
  const q = (document.getElementById('cmdPaletteInput')?.value || '').trim().toLowerCase();
  if (!listEl) return;
  const all = getCommandPaletteActions();
  cmdFilteredActions = q ? all.filter((a) => `${a.title} ${a.hint}`.toLowerCase().includes(q)) : all;
  if (cmdActiveIdx >= cmdFilteredActions.length) cmdActiveIdx = 0;

  if (!cmdFilteredActions.length) {
    listEl.innerHTML = '<div class="empty" style="padding:18px">No matching commands.</div>';
    return;
  }
  listEl.innerHTML = cmdFilteredActions
    .map(
      (a, idx) => `
      <div class="cmd-item ${idx === cmdActiveIdx ? 'active' : ''}" data-cmd-idx="${idx}" role="option" aria-selected="${idx === cmdActiveIdx}">
        ${icon(a.iconName || 'zap', 15)}
        <div>
          <div style="font-weight:600;font-size:13px">${esc(a.title)}</div>
          <div class="cmd-item-sub">${esc(a.hint)}</div>
        </div>
        ${a.kbd ? `<span class="cmd-kbd">${esc(a.kbd)}</span>` : '<span></span>'}
      </div>`
    )
    .join('');
  listEl.querySelector('.cmd-item.active')?.scrollIntoView({ block: 'nearest' });
}

function openHelpModal() {
  const m = document.getElementById('helpModal');
  if (!m) return;
  closeMobileSidebar();
  lastFocusedBeforeModal = document.activeElement;
  m.classList.remove('hidden');
  syncOverlayBodyState();
  document.getElementById('helpCloseBtn')?.focus();
}

function openCommandPalette() {
  const modal = document.getElementById('cmdPaletteModal');
  const input = document.getElementById('cmdPaletteInput');
  if (!modal || !input) return;
  closeMobileSidebar();
  lastFocusedBeforeModal = document.activeElement;
  modal.classList.remove('hidden');
  syncOverlayBodyState();
  input.value = '';
  cmdActiveIdx = 0;
  renderCommandPaletteList();
  setTimeout(() => input.focus(), 20);
}

function closeCommandPalette() {
  document.getElementById('cmdPaletteModal')?.classList.add('hidden');
  syncOverlayBodyState();
  if (lastFocusedBeforeModal?.focus) lastFocusedBeforeModal.focus();
}

function applyAndRunPreset(presetId) {
  const preset = (state.workspace?.presets || []).find((p) => p.id === presetId);
  if (!preset) return;
  activePresetId = presetId;
  savePrefs({ lastPresetId: presetId });
  const qEl = document.getElementById('queryInput');
  const hEl = document.getElementById('humorSelect');
  const eEl = document.getElementById('eraSelect');
  const mEl = document.getElementById('mediaModeSelect');
  const pEl = document.getElementById('phLangSelect');
  if (qEl) qEl.value = preset.query || '';
  if (hEl) hEl.value = preset.humorId || '';
  if (eEl && preset.era) eEl.value = preset.era;
  if (mEl && preset.mediaMode && langMode !== 'ph') mEl.value = preset.mediaMode;
  if (pEl && preset.phLang) pEl.value = preset.phLang;
  if (Array.isArray(preset.platforms) && preset.platforms.length) {
    document.querySelectorAll('#platformChips input').forEach((inp) => {
      inp.checked = preset.platforms.includes(inp.value);
      inp.closest('.chip')?.classList.toggle('active', inp.checked);
    });
  }
  renderPresetBar();
  document.getElementById('huntBtn')?.click();
}

(() => {
  const mobileFiltersBtn = document.getElementById('mobileFiltersToggleBtn');
  const collapsibleBody = document.getElementById('collapsibleConsoleBody');
  if (mobileFiltersBtn && collapsibleBody) {
    mobileFiltersBtn.addEventListener('click', () => {
      const open = collapsibleBody.classList.toggle('open');
      mobileFiltersBtn.setAttribute('aria-expanded', String(open));
      mobileFiltersBtn.textContent = open ? 'Hide Filters' : 'Filters';
    });
  }

  const openMobileSidebar = () => {
    document.getElementById('appSidebar')?.classList.add('open');
    document.getElementById('sidebarBackdrop')?.classList.remove('hidden');
    document.body.classList.add('sidebar-open');
  };
  document.getElementById('mobileMenuBtn')?.addEventListener('click', openMobileSidebar);
  document.getElementById('mobileMoreBtn')?.addEventListener('click', openMobileSidebar);
  document.getElementById('sidebarCloseBtn')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('sidebarBackdrop')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('mobileCmdBtn')?.addEventListener('click', openCommandPalette);
  document.querySelectorAll('.mob-nav-btn[data-mob-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.mobTab));
  });

  document.getElementById('epHistoryBtn')?.addEventListener('click', openVersionHistoryModal);
  document.getElementById('cmdPaletteBtn')?.addEventListener('click', openCommandPalette);

  const cmdModal = document.getElementById('cmdPaletteModal');
  const cmdInput = document.getElementById('cmdPaletteInput');
  if (cmdModal && cmdInput) {
    cmdModal.addEventListener('click', (e) => {
      if (e.target === cmdModal) closeCommandPalette();
      const row = e.target.closest('.cmd-item');
      if (row) {
        const act = cmdFilteredActions[Number(row.dataset.cmdIdx || 0)];
        closeCommandPalette();
        act?.run?.();
      }
    });
    cmdInput.addEventListener('input', () => {
      cmdActiveIdx = 0;
      renderCommandPaletteList();
    });
    cmdInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        cmdActiveIdx = Math.min(Math.max(0, cmdFilteredActions.length - 1), cmdActiveIdx + 1);
        renderCommandPaletteList();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        cmdActiveIdx = Math.max(0, cmdActiveIdx - 1);
        renderCommandPaletteList();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const act = cmdFilteredActions[cmdActiveIdx];
        closeCommandPalette();
        act?.run?.();
      } else if (e.key === 'Escape') {
        closeCommandPalette();
      }
    });
  }

  // Presets bar save / run / rename / delete
  document.getElementById('savePresetBtn')?.addEventListener('click', async () => {
    const name = prompt('Save current search & filters as preset:', document.getElementById('queryInput')?.value.trim() || 'My Preset');
    if (!name || !name.trim()) return;
    const preset = {
      name: name.trim(),
      langMode,
      query: document.getElementById('queryInput')?.value.trim() || '',
      humorId: document.getElementById('humorSelect')?.value || '',
      phLang: document.getElementById('phLangSelect')?.value || 'mix',
      era: document.getElementById('eraSelect')?.value || 'any',
      mediaMode: document.getElementById('mediaModeSelect')?.value || 'images_then_video',
      platforms: selectedPlatforms(),
      builtin: false,
    };
    const data = await callWorkspaceApi({ action: 'save_preset', preset });
    if (data?.workspace) {
      state.workspace = data.workspace;
      activePresetId = preset.id || '';
      renderPresetBar();
      showToast(`Saved preset "${preset.name}"`);
    }
  });

  document.getElementById('presetPillsRow')?.addEventListener('click', async (e) => {
    const wrap = e.target.closest('[data-preset-id]');
    if (!wrap) return;
    const pid = wrap.dataset.presetId;
    if (e.target.classList.contains('preset-del')) {
      const data = await callWorkspaceApi({ action: 'delete_preset', id: pid });
      if (data?.workspace) { state.workspace = data.workspace; renderPresetBar(); showToast('Deleted preset'); }
      return;
    }
    if (e.target.classList.contains('preset-rename')) {
      const curr = (state.workspace?.presets || []).find((x) => x.id === pid);
      const next = prompt('Rename preset:', curr?.name || '');
      if (!next || !next.trim()) return;
      const data = await callWorkspaceApi({ action: 'rename_preset', id: pid, name: next.trim() });
      if (data?.workspace) { state.workspace = data.workspace; renderPresetBar(); showToast('Renamed preset'); }
      return;
    }
    applyAndRunPreset(pid);
  });

  // Pre-Export Checklist Modal
  const preModal = document.getElementById('preExportModal');
  document.getElementById('preExportCancelBtn')?.addEventListener('click', () => { preModal?.classList.add('hidden'); syncOverlayBodyState(); });
  preModal?.addEventListener('click', (e) => { if (e.target === preModal) { preModal.classList.add('hidden'); syncOverlayBodyState(); } });
  document.getElementById('preExportBriefBtn')?.addEventListener('click', () => {
    document.getElementById('copyBriefBtn')?.click();
  });
  document.getElementById('preExportProdBriefBtn')?.addEventListener('click', () => {
    const track = currentTrack();
    const brief = buildProductionBriefJson({
      approvedItems: modeApproved(),
      activeEpisode: track.activeEpisode,
      langMode,
    });
    const blob = new Blob([JSON.stringify(brief, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `episode-${track.activeEpisode?.number || 1}-${langMode}-production-brief.json`;
    a.click();
    preModal?.classList.add('hidden');
    syncOverlayBodyState();
    recordLocalActivity(`Exported structured Antigravity Production Brief (${brief.clips.length} clips)`);
    showToast('Exported structured Antigravity Production Brief JSON');
  });
  document.getElementById('preExportConfirmBtn')?.addEventListener('click', () => {
    const filename = langMode === 'ph' ? 'approved-pinoy.json' : 'approved-memes.json';
    const blob = new Blob([JSON.stringify(modeApproved(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    preModal?.classList.add('hidden');
    syncOverlayBodyState();
    recordLocalActivity(`Exported ${filename} (${modeApproved().length} clips)`);
    showToast(`Exported ${filename}`);
  });

  // Episode Templates Modal
  const tplModal = document.getElementById('templateModal');
  document.getElementById('templateCloseBtn')?.addEventListener('click', () => { tplModal?.classList.add('hidden'); syncOverlayBodyState(); });
  tplModal?.addEventListener('click', async (e) => {
    if (e.target === tplModal) { tplModal.classList.add('hidden'); syncOverlayBodyState(); }
    if (e.target.classList.contains('template-pick-btn')) {
      const tpl = EPISODE_TEMPLATES.find((t) => t.id === e.target.dataset.tplId);
      if (!tpl) return;
      const approved = modeApproved();
      approved.forEach((it, idx) => {
        const rawSlot = tpl.slots[Math.min(idx, tpl.slots.length - 1)];
        const slot = typeof rawSlot === 'string' ? rawSlot : (rawSlot?.role || 'main');
        if (Array.isArray(it.splices) && it.splices[0]) it.splices[0].role = slot;
        it.tags = [...new Set([...(it.tags || []), slot])];
      });
      if (state.episodes?.[langMode]?.activeEpisode) {
        state.episodes[langMode].activeEpisode.templateId = tpl.id;
        state.episodes[langMode].activeEpisode.dirty = true;
      }
      tplModal.classList.add('hidden');
      syncOverlayBodyState();
      render();
      const slotNames = tpl.slots.map((s) => (typeof s === 'string' ? s : (s.label || s.role || ''))).join(' -> ');
      recordLocalActivity(`Applied "${tpl.name}" template (${slotNames})`);
      showToast(`Applied "${tpl.name}" roles across clips`);
    }
  });

  // Version History Modal
  const vhModal = document.getElementById('versionHistoryModal');
  document.getElementById('vhCloseBtn')?.addEventListener('click', () => { vhModal?.classList.add('hidden'); syncOverlayBodyState(); });
  document.getElementById('vhSaveSnapBtn')?.addEventListener('click', async () => {
    const track = currentTrack();
    const ep = track.activeEpisode;
    const epId = ep?.id || `active_${langMode}`;
    const data = await callWorkspaceApi({
      action: 'save_snapshot',
      episodeId: epId,
      episodeMeta: ep || { number: getNextEpNumClient(track), langMode },
      items: modeApproved(),
      reason: 'Manual checkpoint',
    });
    if (data?.workspace) {
      state.workspace = data.workspace;
      openVersionHistoryModal();
      showToast('Saved episode checkpoint');
    }
  });
  vhModal?.addEventListener('click', async (e) => {
    if (e.target === vhModal) { vhModal.classList.add('hidden'); syncOverlayBodyState(); }
    if (e.target.classList.contains('vh-restore-btn')) {
      const snapId = e.target.dataset.snapId;
      const epId = e.target.dataset.epId;
      const data = await callWorkspaceApi({ action: 'restore_snapshot', episodeId: epId, snapshotId: snapId, langMode });
      if (data?.ok) {
        if (langMode === 'ph') state.approvedPinoy = data.approvedList || [];
        else state.approved = data.approvedList || [];
        if (data.episodes) state.episodes = data.episodes;
        if (data.workspace) state.workspace = data.workspace;
        vhModal.classList.add('hidden');
        syncOverlayBodyState();
        updateTabCounts();
        render();
        showToast('Restored episode snapshot');
      }
    }
  });

  document.getElementById('content').addEventListener('keydown', async (e) => {
    if (e.target.id === 'stUrlInput' && e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('stInspectBtn')?.click();
    }
    if (e.target.id === 'homeQuickInput' && e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('homeQuickHuntBtn')?.click();
    }
    if (e.target.classList.contains('custom-tag-input') && e.key === 'Enter') {
      e.preventDefault();
      const host = e.target.closest('[data-id]');
      const tid = host?.dataset?.id || studioDraft?.item?.id;
      const val = e.target.value.trim();
      if (tid && val) {
        e.target.value = '';
        await toggleItemTagOrCollection(tid, 'tags', val);
      }
    }
  });

  document.getElementById('content').addEventListener('change', (e) => {
    if (e.target.classList.contains('seq-chk')) {
      const idx = Number(e.target.dataset.spIdx);
      if (e.target.checked) studioSelectedSplices.add(idx);
      else studioSelectedSplices.delete(idx);
      render();
      return;
    }
    if (e.target.id === 'stBulkRoleSel' && studioDraft) {
      const role = e.target.value;
      if (!role) return;
      syncStudioDraftFromDom();
      for (const idx of studioSelectedSplices) {
        if (studioDraft.item.splices?.[idx]) studioDraft.item.splices[idx].role = role;
      }
      studioDraft.dirty = true;
      render();
      showToast(`Set role "${role}" on ${studioSelectedSplices.size} clip(s)`);
      return;
    }
    if (e.target.id === 'stBulkPacingSel' && studioDraft) {
      const pacing = e.target.value;
      if (!pacing) return;
      syncStudioDraftFromDom();
      for (const idx of studioSelectedSplices) {
        if (studioDraft.item.splices?.[idx]) studioDraft.item.splices[idx].pacing = pacing;
      }
      studioDraft.dirty = true;
      render();
      showToast(`Set pacing "${pacing}" on ${studioSelectedSplices.size} clip(s)`);
      return;
    }
    if (['stPacingSel', 'stTransitionIntentSel', 'stDuckingIntentSel', 'stSpliceTimingNote'].includes(e.target.id) && studioDraft) {
      syncStudioDraftFromDom();
      studioDraft.dirty = true;
      render();
      return;
    }
    if (e.target.id === 'stKfWmSelect' && studioDraft) {
      studioActiveWmId = e.target.value;
      render();
      return;
    }
    if (e.target.id === 'stKfInterpSel' && studioDraft) {
      const found = findStudioWatermarkById(studioActiveWmId);
      if (found) {
        found.mask.interpolation = e.target.value === 'linear' ? 'linear' : 'easeInOut';
        studioDraft.dirty = true;
        render();
      }
      return;
    }
    if (e.target.id === 'alStyleSelect') {
      audioLabDraft.style = e.target.value;
      saveLocalAudioDraft(audioLabDraft);
      render();
      return;
    }
    if (e.target.id === 'alBreathSel') {
      audioLabDraft.humanize = { ...DEFAULT_HUMANIZE, ...(audioLabDraft.humanize || {}), breathMode: e.target.value };
      saveLocalAudioDraft(audioLabDraft);
      render();
      return;
    }
    if (e.target.id === 'alPostPresetSel') {
      const pKey = e.target.value;
      const preset = POST_PROCESSING_PRESETS[pKey] || POST_PROCESSING_PRESETS.natural_voice;
      audioLabDraft.postProcessing = { ...preset, preset: pKey };
      saveLocalAudioDraft(audioLabDraft);
      render();
      return;
    }
    if (e.target.classList.contains('al-ab-voice')) {
      const slot = e.target.dataset.slot;
      if (audioLabCompareState[slot]) audioLabCompareState[slot].voiceId = e.target.value;
      return;
    }
    if (e.target.classList.contains('al-ab-style')) {
      const slot = e.target.dataset.slot;
      if (audioLabCompareState[slot]) audioLabCompareState[slot].style = e.target.value;
      return;
    }
    if (e.target.classList.contains('card-select-chk')) {
      const cid = e.target.dataset.id;
      if (cid) {
        if (e.target.checked) selectedIds.add(cid);
        else selectedIds.delete(cid);
        renderBatchBar();
      }
      return;
    }
    if (e.target.id === 'queueSortSelect' || e.target.id === 'rrSortSelect') {
      queueSortMode = e.target.value || 'recommended';
      savePrefs({ queueSort: queueSortMode });
      rapidIdx = 0;
      render();
      return;
    }
    if (e.target.id === 'libBucketSel') { libBucket = e.target.value; libRenderLimit = 60; render(); return; }
    if (e.target.id === 'libColSel') { libCol = e.target.value; libRenderLimit = 60; render(); return; }
    if (e.target.id === 'libTagSel') { libTag = e.target.value; libRenderLimit = 60; render(); return; }
  });

  document.getElementById('content').addEventListener('input', (e) => {
    if (e.target.id === 'stCommentInput') {
      const len = Math.min(500, e.target.value.length);
      const cntEl = document.getElementById('stNoteCount');
      if (cntEl) cntEl.textContent = `${len} / 500`;
      if (studioDraft) {
        studioDraft.item.userComment = e.target.value.trim().slice(0, 500);
        studioDraft.dirty = true;
        document.getElementById('stUnsavedPill')?.classList.remove('hidden');
      }
      return;
    }
    if (e.target.id === 'alTitleInput') {
      audioLabDraft.title = e.target.value;
      saveLocalAudioDraft(audioLabDraft);
      return;
    }
    if (e.target.id === 'stKfFeatherRange' && studioDraft) {
      const found = findStudioWatermarkById(studioActiveWmId);
      if (!found) return;
      const t = Number((studioPlayheadSec || 0).toFixed(2));
      const { mask: nextMask } = upsertMaskKeyframe(found.mask, t, { feather: Number(e.target.value || 8) });
      const idx = found.list.findIndex((w) => w.id === found.mask.id);
      if (idx >= 0) found.list[idx] = nextMask;
      const lbl = e.target.closest('.al-slider-item')?.querySelector('.al-slider-top b');
      if (lbl) lbl.textContent = `${e.target.value}px`;
      studioDraft.dirty = true;
      updateStudioKeyframeStageLive(t);
      return;
    }
    if (e.target.classList.contains('st-kf-coord') && studioDraft) {
      const found = findStudioWatermarkById(studioActiveWmId);
      if (!found) return;
      const t = Number((studioPlayheadSec || 0).toFixed(2));
      const coord = e.target.dataset.coord;
      const val = Number(e.target.value || 0);
      const { mask: nextMask } = upsertMaskKeyframe(found.mask, t, { [coord]: val });
      const idx = found.list.findIndex((w) => w.id === found.mask.id);
      if (idx >= 0) found.list[idx] = nextMask;
      studioDraft.dirty = true;
      updateStudioKeyframeStageLive(t);
      return;
    }
    if (e.target.classList.contains('al-humanize-slider')) {
      const param = e.target.dataset.param;
      const val = Number(e.target.value || 0);
      audioLabDraft.humanize = { ...DEFAULT_HUMANIZE, ...(audioLabDraft.humanize || {}), [param]: val };
      const b = e.target.closest('.al-slider-item')?.querySelector('.al-slider-top b');
      if (b) b.textContent = String(val);
      saveLocalAudioDraft(audioLabDraft);
      return;
    }
    if (e.target.classList.contains('al-post-slider')) {
      const param = e.target.dataset.param;
      const val = Number(e.target.value || 0);
      audioLabDraft.postProcessing = { ...DEFAULT_POST_PROCESSING, ...(audioLabDraft.postProcessing || {}), [param]: val };
      const b = e.target.closest('.al-slider-item')?.querySelector('.al-slider-top b');
      if (b) b.textContent = String(val);
      saveLocalAudioDraft(audioLabDraft);
      return;
    }
    if (e.target.id === 'alScriptInput') {
      audioLabDraft.script = e.target.value;
      saveLocalAudioDraft(audioLabDraft);
      const stats = document.querySelector('#audioLabShell .al-meta-stats');
      if (stats) {
        const est = audioEngine.estimateDuration(audioLabDraft.script, audioLabDraft.style || 'conversational');
        stats.innerHTML = `Characters: <b>${audioLabDraft.script.length}</b> · Est. <b>${Math.floor(est / 60).toString().padStart(2, '0')}:${Math.floor(est % 60).toString().padStart(2, '0')}.${Math.floor((est % 1) * 10)}</b>`;
      }
      return;
    }
    if (e.target.id === 'alLibSearchInput') {
      audioLabLibQuery = e.target.value;
      render();
      setTimeout(() => document.getElementById('alLibSearchInput')?.focus(), 0);
      return;
    }
    if (e.target.id === 'listFilterInput') {
      listFilterQuery = e.target.value;
      const wrap = document.getElementById('cardsListWrap');
      if (!wrap) return;
      const items = activeTab === 'queue' ? modeQueue() : activeTab === 'approved' ? modeApproved() : modeDeclined();
      wrap.innerHTML = buildCardsListHtml(items, activeTab === 'library' ? 'declined' : activeTab);
      return;
    }
    if (e.target.id === 'favSearchInput') {
      favQuery = e.target.value;
      const wrap = document.getElementById('favoritesListWrap');
      if (!wrap) { render(); return; }
      const track = currentTrack();
      const favorites = (state.workspace?.favorites || []).filter((f) => (f.langMode || 'en') === langMode);
      wrap.innerHTML = renderFavoritesListInner({
        favorites,
        approvedIds: new Set(modeApproved().map((x) => x.id)),
        query: favQuery,
        colFilter: favCol,
        selectedIds,
        recentEpisodes: [...(track.savedEpisodes || [])].sort((a, b) => b.number - a.number),
        activeEpNumber: track.activeEpisode?.number || getNextEpNumClient(track),
        openPickerId,
        density: listDensity,
        esc,
        renderPlayerHtml,
      });
      return;
    }
    if (e.target.id === 'libQueryInput') {
      libQuery = e.target.value;
      libRenderLimit = 60;
      const box = document.getElementById('libResultsList');
      if (!box) { render(); return; }
      const track = currentTrack();
      const results = searchGlobalLibrary(libQuery, { bucket: libBucket, collection: libCol, tag: libTag }, state);
      box.innerHTML = renderGlobalLibraryResultsHtml({
        results,
        limit: libRenderLimit,
        selectedIds,
        activeEpNumber: track.activeEpisode?.number || getNextEpNumClient(track),
        openPickerId,
        recentEpisodes: [...(track.savedEpisodes || [])].sort((a, b) => b.number - a.number),
        esc,
      });
    }
  });

  // Batch Selection Floating Bar
  document.getElementById('batchBar')?.addEventListener('click', async (e) => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    const findItem = (id) =>
      state.queue.find((x) => x.id === id) ||
      modeApproved().find((x) => x.id === id) ||
      (state.workspace?.favorites || []).find((x) => x.id === id) ||
      state.declined.find((x) => x.id === id);

    if (e.target.id === 'batchClearBtn') {
      selectedIds.clear();
      document.querySelectorAll('.card-select-chk').forEach((c) => { c.checked = false; });
      renderBatchBar();
      return;
    }

    if (e.target.id === 'batchApproveBtn') {
      const snaps = ids.map((id) => state.queue.find((x) => x.id === id)).filter(Boolean);
      if (!snaps.length) return;
      const currentMode = langMode;
      const snapCopies = JSON.parse(JSON.stringify(snaps));
      const idSet = new Set(snaps.map((s) => s.id));
      state.queue = state.queue.filter((x) => !idSet.has(x.id));
      const now = new Date().toISOString();
      const appended = snaps.map((s) => ({ ...s, langMode: currentMode, approvedAt: now, status: 'approved_for_edit' }));
      if (currentMode === 'ph') state.approvedPinoy = [...appended, ...(state.approvedPinoy || [])];
      else state.approved = [...appended, ...(state.approved || [])];
      selectedIds.clear();
      updateTabCounts();
      render();
      recordLocalActivity(`Batch approved ${snaps.length} clips`);
      showToast(`Approved ${snaps.length} selected clips`, {
        onUndo: async () => {
          if (currentMode === 'ph') state.approvedPinoy = state.approvedPinoy.filter((x) => !idSet.has(x.id));
          else state.approved = state.approved.filter((x) => !idSet.has(x.id));
          state.queue = [...snapCopies, ...state.queue.filter((x) => !idSet.has(x.id))];
          updateTabCounts();
          render();
          enqueueSync(async () => {
            for (const s of snapCopies) {
              await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: s.id, action: 'remove_approved', langMode: currentMode }) });
            }
            await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'batch', action: 'restore_queue_batch', langMode: currentMode, itemsSnapshot: snapCopies }) });
          });
        },
      });
      enqueueSync(async () => {
        for (const s of snaps) {
          await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: s.id, action: 'approve', langMode: currentMode, itemSnapshot: s }) });
        }
      }, 'Batch approve sync failed');
      return;
    }

    if (e.target.id === 'batchDeclineBtn') {
      const snaps = ids.map((id) => state.queue.find((x) => x.id === id)).filter(Boolean);
      if (!snaps.length) return;
      const currentMode = langMode;
      const snapCopies = JSON.parse(JSON.stringify(snaps));
      const idSet = new Set(snaps.map((s) => s.id));
      state.queue = state.queue.filter((x) => !idSet.has(x.id));
      const now = new Date().toISOString();
      state.declined = [...snaps.map((s) => ({ ...s, langMode: currentMode, declinedAt: now })), ...(state.declined || []).filter((x) => !idSet.has(x.id))];
      selectedIds.clear();
      updateTabCounts();
      render();
      recordLocalActivity(`Batch declined ${snaps.length} clips`);
      showToast(`Declined ${snaps.length} selected clips`, {
        onUndo: async () => {
          state.declined = state.declined.filter((x) => !idSet.has(x.id));
          state.queue = [...snapCopies, ...state.queue.filter((x) => !idSet.has(x.id))];
          updateTabCounts();
          render();
          enqueueSync(async () => {
            for (const s of snapCopies) {
              await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: s.id, action: 'restore_declined', langMode: currentMode, itemSnapshot: s }) });
            }
          });
        },
      });
      enqueueSync(async () => {
        for (const s of snaps) {
          await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: s.id, action: 'decline', langMode: currentMode, itemSnapshot: s }) });
        }
      }, 'Batch decline sync failed');
      return;
    }

    if (e.target.id === 'batchEpBtn') {
      let added = 0;
      for (const cid of ids) {
        const clip = findItem(cid);
        if (clip) {
          try {
            await callEpisodesApi({ action: 'add_item_to_episode', episodeId: 'active', item: clip });
            state.queue = state.queue.filter((x) => x.id !== cid);
            added++;
          } catch {}
        }
      }
      selectedIds.clear();
      updateTabCounts();
      render();
      showToast(`Added ${added} clip(s) to current Episode`);
      return;
    }

    if (e.target.id === 'batchFavBtn') {
      for (const cid of ids) {
        const clip = findItem(cid);
        if (clip && !isItemFavorite(cid)) await toggleFavoriteItem(clip);
      }
      selectedIds.clear();
      render();
      showToast(`Starred ${ids.length} item(s)`);
      return;
    }

    if (e.target.id === 'batchTagBtn') {
      const rawTag = prompt('Apply tag to selected clips (e.g. reaction, chaos, hook):', userPrefs.recentTag || '');
      const clean = String(rawTag || '').trim().toLowerCase().replace(/^#+/, '').slice(0, 32);
      if (!clean) return;
      savePrefs({ recentTag: clean });
      for (const cid of ids) {
        const clip = findItem(cid);
        if (clip && !(clip.tags || []).includes(clean)) {
          await toggleItemTagOrCollection(cid, 'tags', clean);
        }
      }
      selectedIds.clear();
      render();
      showToast(`Tagged ${ids.length} item(s) with #${clean}`);
    }
  });

  // Audio Picker Modal for Studio
  const apModal = document.getElementById('audioPickerModal');
  document.getElementById('audioPickerCloseBtn')?.addEventListener('click', () => { apModal?.classList.add('hidden'); syncOverlayBodyState(); });
  document.getElementById('audioPickerNewBtn')?.addEventListener('click', () => {
    apModal?.classList.add('hidden');
    syncOverlayBodyState();
    audioLabReturnContext = { clipTitle: studioDraft?.item?.title || 'Active Clip', originalId: studioDraft?.originalId, sourceKind: studioDraft?.sourceKind };
    switchTab('audiolab');
  });
  apModal?.addEventListener('click', async (e) => {
    if (e.target === apModal) { apModal.classList.add('hidden'); syncOverlayBodyState(); }
    const btn = e.target.closest('.apick-attach-btn');
    if (btn) {
      const asset = getAudioLabAssets().find((a) => a.id === btn.dataset.assetId);
      apModal.classList.add('hidden');
      syncOverlayBodyState();
      if (asset) await attachAudioToStudio(asset);
    }
  });

  // Help Modal & Storage Retry
  const helpModal = document.getElementById('helpModal');
  document.getElementById('helpBtn')?.addEventListener('click', openHelpModal);
  document.getElementById('helpCloseBtn')?.addEventListener('click', () => {
    helpModal?.classList.add('hidden');
    syncOverlayBodyState();
    if (lastFocusedBeforeModal?.focus) lastFocusedBeforeModal.focus();
  });
  helpModal?.addEventListener('click', (e) => {
    if (e.target === helpModal) {
      helpModal.classList.add('hidden');
      syncOverlayBodyState();
      if (lastFocusedBeforeModal?.focus) lastFocusedBeforeModal.focus();
    }
  });
  document.getElementById('storageBadge')?.addEventListener('click', () => {
    if (syncFailedError) {
      showToast(`Sync issue: ${syncFailedError}`, { onUndo: () => loadState(true), undoLabel: 'Reload State' });
    } else {
      loadState(true);
      showToast('Refreshed workspace state');
    }
  });

  document.addEventListener('click', (e) => {
    if (openPickerId && !e.target.closest('.ep-add-wrap')) {
      openPickerId = '';
      render();
    }
  });

  // Mobile swipe gestures on Rapid Review stage
  let swipeStartX = 0;
  let swipeStartY = 0;
  document.getElementById('content').addEventListener('touchstart', (e) => {
    if (activeTab !== 'review' || !e.target.closest('#rapidStageCard')) return;
    swipeStartX = e.touches[0].clientX;
    swipeStartY = e.touches[0].clientY;
  }, { passive: true });
  document.getElementById('content').addEventListener('touchend', (e) => {
    if (activeTab !== 'review' || !swipeStartX || !e.target.closest('#rapidStageCard')) return;
    const dx = e.changedTouches[0].clientX - swipeStartX;
    const dy = e.changedTouches[0].clientY - swipeStartY;
    swipeStartX = 0;
    swipeStartY = 0;
    if (Math.abs(dy) > 65 || Math.abs(dx) < 85) return;
    if (dx > 85) document.getElementById('rrApproveBtn')?.click();
    else if (dx < -85) document.getElementById('rrDeclineBtn')?.click();
  }, { passive: true });

  const lbModal = document.getElementById('lightboxModal');
  const lbClose = document.getElementById('lightboxCloseBtn');
  if (lbModal && lbClose) {
    lbClose.addEventListener('click', () => { lbModal.classList.add('hidden'); syncOverlayBodyState(); });
    lbModal.addEventListener('click', (e) => {
      if (e.target === lbModal) { lbModal.classList.add('hidden'); syncOverlayBodyState(); }
    });
  }

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (cmdModal && !cmdModal.classList.contains('hidden')) closeCommandPalette();
      else openCommandPalette();
      return;
    }
    if (e.key === 'Escape') {
      if (cmdModal && !cmdModal.classList.contains('hidden')) { closeCommandPalette(); return; }
      if (helpModal && !helpModal.classList.contains('hidden')) { helpModal.classList.add('hidden'); syncOverlayBodyState(); if (lastFocusedBeforeModal?.focus) lastFocusedBeforeModal.focus(); return; }
      if (preModal && !preModal.classList.contains('hidden')) { preModal.classList.add('hidden'); syncOverlayBodyState(); return; }
      if (tplModal && !tplModal.classList.contains('hidden')) { tplModal.classList.add('hidden'); syncOverlayBodyState(); return; }
      if (vhModal && !vhModal.classList.contains('hidden')) { vhModal.classList.add('hidden'); syncOverlayBodyState(); return; }
      if (lbModal && !lbModal.classList.contains('hidden')) { lbModal.classList.add('hidden'); syncOverlayBodyState(); return; }
      if (apModal && !apModal.classList.contains('hidden')) { apModal.classList.add('hidden'); syncOverlayBodyState(); return; }
    }

    // Simple focus trap when any modal dialog is open
    if (e.key === 'Tab') {
      const openModal = [cmdModal, helpModal, preModal, tplModal, vhModal, apModal].find((m) => m && !m.classList.contains('hidden'));
      if (openModal) {
        const focusables = [...openModal.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]')].filter((el) => el.offsetParent !== null);
        if (focusables.length) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
        return;
      }
    }

    const tag = document.activeElement?.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === '?') {
      e.preventDefault();
      if (helpModal && !helpModal.classList.contains('hidden')) { helpModal.classList.add('hidden'); syncOverlayBodyState(); }
      else openHelpModal();
      return;
    }

    const k = e.key.toLowerCase();
    if (activeTab === 'studio' && studioDraft) {
      const splices = studioDraft.item?.splices || [];
      if (k === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        syncStudioDraftFromDom();
        studioDraft.activeSpliceIdx = Math.min(Math.max(0, splices.length - 1), (studioDraft.activeSpliceIdx || 0) + 1);
        render();
        return;
      }
      if (k === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        syncStudioDraftFromDom();
        studioDraft.activeSpliceIdx = Math.max(0, (studioDraft.activeSpliceIdx || 0) - 1);
        render();
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        const vid = document.getElementById('studioMediaEl');
        if (vid && vid.tagName === 'VIDEO') {
          if (vid.paused) vid.play().catch(() => {});
          else vid.pause();
        } else {
          const pl = document.querySelector('#studioShell [data-audio-player]');
          if (pl) globalAudioController.togglePlay(pl);
        }
        return;
      }
      if (k === 'f') { e.preventDefault(); document.getElementById('stFavBtn')?.click(); return; }
    }
    if (activeTab === 'review') {
      if (k === 'j' || e.key === 'ArrowLeft') { e.preventDefault(); document.getElementById('rrPrevBtn')?.click(); }
      else if (k === 'k' || e.key === 'ArrowRight') { e.preventDefault(); document.getElementById('rrNextBtn')?.click(); }
      else if (k === 'a') { e.preventDefault(); document.getElementById('rrApproveBtn')?.click(); }
      else if (k === 'd') { e.preventDefault(); document.getElementById('rrDeclineBtn')?.click(); }
      else if (k === 'f') { e.preventDefault(); document.getElementById('rrFavBtn')?.click(); }
      else if (k === 's') { e.preventDefault(); document.getElementById('rrStudioBtn')?.click(); }
      return;
    }

    if (!['queue', 'approved', 'declined', 'library'].includes(activeTab)) return;
    const cards = [...document.querySelectorAll('#cardsListWrap > .card')];
    if (!cards.length) return;
    if (k === 'j' || k === 'k') {
      e.preventDefault();
      focusedCardIdx = k === 'j' ? Math.min(cards.length - 1, focusedCardIdx + 1) : Math.max(0, focusedCardIdx <= 0 ? 0 : focusedCardIdx - 1);
      cards.forEach((c, idx) => c.classList.toggle('kb-focused', idx === focusedCardIdx));
      cards[focusedCardIdx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (focusedCardIdx >= 0 && cards[focusedCardIdx]) {
      const card = cards[focusedCardIdx];
      if (k === 'a') card.querySelector('.do-approve, .do-approve-declined')?.click();
      else if (k === 'd') card.querySelector('.do-decline')?.click();
      else if (k === 'f') card.querySelector('.do-toggle-fav')?.click();
      else if (k === 's') card.querySelector('.do-open-studio')?.click();
    }
  });
})();

async function loadState(skipIntroRender = false) {
  try {
    const res = await fetch('/api/state');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state = await res.json();
    syncFailedError = null;
  } catch (err) {
    const nice = humanizeError(err, 'Could not load workspace state');
    syncFailedError = nice.technical;
    updateSyncBadge();
    showToast(nice.summary, { onUndo: () => loadState(true), undoLabel: 'Retry' });
    return;
  }

  const warn = document.getElementById('cloudWarn');
  if (state.storageMode === 'readonly-cloud') {
    warn.classList.remove('hidden');
    warn.className = 'alert';
    warn.innerHTML =
      '<b>Vercel storage notice:</b> Set <code>GITHUB_TOKEN</code> in Vercel Environment Variables to persist approvals, declined items, episodes &amp; Studio edits.';
  } else {
    warn.classList.add('hidden');
  }

  if (Array.isArray(userPrefs.platforms) && userPrefs.platforms.length) {
    document.querySelectorAll('#platformChips input').forEach((inp) => {
      inp.checked = userPrefs.platforms.includes(inp.value);
      inp.closest('.chip')?.classList.toggle('active', inp.checked);
    });
  }
  if (userPrefs.mediaMode && langMode !== 'ph') {
    const mEl = document.getElementById('mediaModeSelect');
    if (mEl) mEl.value = userPrefs.mediaMode;
  }

  updateSyncBadge();
  applyModeChrome();
  if (!skipIntroRender && !introDismissed) renderIntroCard();
  render();
}

loadState();
