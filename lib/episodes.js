export function createEmptyTrack() {
  return {
    hasStartedOnce: false,
    activeEpisode: null,
    savedEpisodes: [],
  };
}

export function normalizeEpisodesStore(raw) {
  if (!raw || typeof raw !== 'object') {
    return { en: createEmptyTrack(), ph: createEmptyTrack() };
  }
  return {
    en: { ...createEmptyTrack(), ...(raw.en || {}), savedEpisodes: Array.isArray(raw.en?.savedEpisodes) ? raw.en.savedEpisodes : [] },
    ph: { ...createEmptyTrack(), ...(raw.ph || {}), savedEpisodes: Array.isArray(raw.ph?.savedEpisodes) ? raw.ph.savedEpisodes : [] },
  };
}

const STOP_WORDS = new Set([
  'pasted', 'youtube', 'tiktok', 'facebook', 'reddit', 'video', 'clip', 'meme',
  'find', 'shorts', 'short', 'reel', 'reels', 'fyp', 'viral', 'funny', 'memes',
  'compilation', 'watch', 'part', 'the', 'and', 'for', 'with', 'this', 'that',
  'from', 'what', 'when', 'how', 'you', 'your', 'just', 'like', 'mga', 'ang', 'yung',
]);

function cleanTitleSnippet(title) {
  return String(title || '')
    .replace(/#\S+/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, '')
    .replace(/[|•·—–]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function generateEpisodeSummary(items = [], langMode = 'en') {
  if (!items.length) {
    return langMode === 'ph' ? 'Empty Pinoy Draft' : 'Empty Draft';
  }

  const snippets = [];
  const seen = new Set();

  for (const item of items) {
    const raw = cleanTitleSnippet(item.title || '');
    if (!raw || /^pasted\s+(youtube|tiktok|facebook|link)/i.test(raw)) continue;
    const words = raw
      .split(/\s+/)
      .filter((w) => w.length > 1)
      .slice(0, 4);
    if (!words.length) continue;
    const phrase = words.join(' ').replace(/[,:;!?]+$/, '');
    const key = phrase.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      snippets.push(phrase);
    }
    if (snippets.length >= 2) break;
  }

  if (!snippets.length) {
    const archCounts = {};
    for (const it of items) {
      const a = String(it.archetype || '').replace(/_/g, ' ').trim();
      if (a) archCounts[a] = (archCounts[a] || 0) + 1;
    }
    const topArch = Object.entries(archCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (topArch) {
      const label = topArch.replace(/\b\w/g, (c) => c.toUpperCase());
      return `${items.length} ${label} Clips`;
    }
    return langMode === 'ph' ? `${items.length} Raw Pinoy Vids` : `${items.length} Brainrot Cuts`;
  }

  const remaining = items.length - snippets.length;
  let joined = snippets.join(' & ');
  if (remaining > 0) joined += ` + ${remaining} More`;
  if (joined.length > 62) joined = `${joined.slice(0, 59).trim()}...`;
  return joined;
}

export function getNextEpisodeNumber(track) {
  const saved = Array.isArray(track?.savedEpisodes) ? track.savedEpisodes : [];
  if (!saved.length) return 1;
  // Find sequential max + 1 so unsaved discarded episodes NEVER cause gaps
  const nums = saved.map((e) => Number(e.number || 0)).filter((n) => Number.isFinite(n) && n > 0);
  if (!nums.length) return 1;
  return Math.max(...nums) + 1;
}

export function buildEpisodeName(number, summary) {
  return `Episode ${number} - ${summary || 'Draft'}`;
}

export function touchActiveEpisodeOnStore(rawEpisodes, langMode, approvedList) {
  const store = normalizeEpisodesStore(rawEpisodes);
  const mode = langMode === 'ph' ? 'ph' : 'en';
  const track = store[mode];
  const now = new Date().toISOString();

  const existingNum = track.activeEpisode?.number || getNextEpisodeNumber(track);
  const summary = track.activeEpisode?.customSummary
    ? track.activeEpisode.summary
    : generateEpisodeSummary(approvedList, mode);

  track.hasStartedOnce = true;
  track.activeEpisode = {
    id: track.activeEpisode?.id || `ep_${mode}_${existingNum}`,
    number: existingNum,
    langMode: mode,
    summary,
    customSummary: Boolean(track.activeEpisode?.customSummary),
    name: buildEpisodeName(existingNum, summary),
    saved: false,
    dirty: true,
    itemCount: approvedList.length,
    spliceCount: approvedList.reduce(
      (acc, it) => acc + (Array.isArray(it.splices) && it.splices.length ? it.splices.length : 1),
      0
    ),
    createdAt: track.activeEpisode?.createdAt || now,
    updatedAt: now,
    ...(track.activeEpisode?.directionNote ? { directionNote: track.activeEpisode.directionNote } : {}),
  };
  return store;
}
