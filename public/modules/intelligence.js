export const SUGGESTED_TAGS = [
  'reaction',
  'animal',
  'chaos',
  'gaming',
  'pinoy',
  'oldinternet',
  'hook',
  'punchline',
];

export const COLLECTIONS = [
  'Animals',
  'Reactions',
  'Pinoy',
  'Gaming',
  'Old Internet',
  'Weird',
  'S-Tier',
];

export const EPISODE_TEMPLATES = [
  {
    id: 'standard',
    name: 'Standard Viral Cut',
    desc: 'Balanced arc: Hook → Setup → Main → Reaction Cutaway → Punchline → Outro.',
    slots: [
      { role: 'hook', label: 'Hook (0–5s Grab)' },
      { role: 'setup', label: 'Setup Context' },
      { role: 'main', label: 'Main Clip' },
      { role: 'b_roll', label: 'Reaction / Cutaway' },
      { role: 'punchline', label: 'Punchline Payoff' },
      { role: 'bonus', label: 'Outro Tag' },
    ],
  },
  {
    id: 'fast_comp',
    name: 'Fast Compilation',
    desc: 'Rapid-fire brainrot pacing: Hook → 3 Back-to-Back Clips → Hard Punchline.',
    slots: [
      { role: 'hook', label: 'Hook' },
      { role: 'main', label: 'Clip #1' },
      { role: 'main', label: 'Clip #2' },
      { role: 'main', label: 'Clip #3' },
      { role: 'punchline', label: 'Punchline' },
    ],
  },
  {
    id: 'pinoy_kanto',
    name: 'Pinoy Kanto Chaos',
    desc: 'Short raw Filipino encounters: Instant Hook → Incident → Kanto Reaction → Cut.',
    slots: [
      { role: 'hook', label: 'Instant Hook' },
      { role: 'main', label: 'Raw Encounter' },
      { role: 'punchline', label: 'Chaos Payoff' },
    ],
  },
];

function normUrlKey(raw = '') {
  try {
    const u = new URL(String(raw).trim());
    u.hash = '';
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const path = u.pathname.replace(/\/+$/, '');
    const vParam = u.searchParams.get('v') || u.searchParams.get('story_fbid') || '';
    return `${host}${path}${vParam ? `?v=${vParam}` : ''}`;
  } catch {
    return String(raw || '').trim().toLowerCase();
  }
}

function getPlatformUid(it) {
  if (!it) return '';
  if (it.youtubeId) return `yt:${it.youtubeId}`;
  if (it.tiktokId) return `tt:${it.tiktokId}`;
  if (it.instagramId) return `ig:${it.instagramId}`;
  if (it.tweetId) return `tw:${it.tweetId}`;
  if (it.dailymotionId) return `dm:${it.dailymotionId}`;
  return '';
}

const STOP = new Set(['the', 'and', 'for', 'with', 'this', 'that', 'from', 'when', 'what', 'your', 'just', 'like', 'video', 'meme', 'memes', 'pasted', 'find', 'clip', 'reel', 'shorts']);

function tokenizeTitle(str = '') {
  return String(str)
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[^a-z0-9\u00c0-\u024f\s]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

export function buildLibraryCorpus(state, langMode) {
  const entries = [];
  const approved = langMode === 'ph' ? state.approvedPinoy || [] : state.approved || [];
  const track = state.episodes?.[langMode];
  const epNum = track?.activeEpisode?.number || 1;

  approved.forEach((it, idx) => {
    entries.push({ item: it, location: `Episode ${epNum} (Active) · #${idx + 1}`, bucket: 'approved', tokens: tokenizeTitle(it.title) });
  });
  (state.workspace?.favorites || []).forEach((it) => {
    entries.push({ item: it, location: 'Favorites', bucket: 'favorites', tokens: tokenizeTitle(it.title) });
  });
  (track?.savedEpisodes || []).forEach((ep) => {
    (ep.items || []).forEach((it, idx) => {
      entries.push({ item: it, location: `Episode ${ep.number} · Clip #${idx + 1}`, bucket: 'episode', epId: ep.id, tokens: tokenizeTitle(it.title) });
    });
  });
  (state.declined || []).slice(0, 120).forEach((it) => {
    entries.push({ item: it, location: 'Declined', bucket: 'declined', tokens: tokenizeTitle(it.title) });
  });

  return entries.map((e) => ({
    ...e,
    uid: getPlatformUid(e.item),
    urlKey: normUrlKey(e.item.sourceUrl || e.item.mediaUrl || ''),
    mediaKey: normUrlKey(e.item.mediaUrl || ''),
  }));
}

export function findDuplicateMatch(candidate, corpus = []) {
  if (!candidate || !corpus.length) return null;
  const cUid = getPlatformUid(candidate);
  const cUrl = normUrlKey(candidate.sourceUrl || candidate.mediaUrl || '');
  const cMedia = normUrlKey(candidate.mediaUrl || '');
  const cTokens = tokenizeTitle(candidate.title);

  let best = null;

  for (const entry of corpus) {
    if (entry.item?.id && entry.item.id === candidate.id && (entry.bucket === 'queue' || entry.bucket === 'favorites')) continue;
    if (entry.item?.id && entry.item.id === candidate.id && entry.bucket === 'approved') {
      return { similarity: 100, reason: 'Already in active episode', existing: entry };
    }
    if (cUid && entry.uid && cUid === entry.uid) {
      return { similarity: 100, reason: 'Same platform video ID', existing: entry };
    }
    if (cUrl && (cUrl === entry.urlKey || (cMedia && cMedia === entry.mediaKey))) {
      return { similarity: 98, reason: 'Matching media/source URL', existing: entry };
    }
    if (cTokens.length >= 3 && entry.tokens.length >= 3) {
      const setA = new Set(cTokens);
      const setB = new Set(entry.tokens);
      let inter = 0;
      for (const w of setA) if (setB.has(w)) inter++;
      const union = setA.size + setB.size - inter;
      const sim = union > 0 ? inter / union : 0;
      if (sim >= 0.65) {
        const pct = Math.min(96, Math.round(sim * 100));
        if (!best || pct > best.similarity) {
          best = { similarity: pct, reason: 'Similar title phrasing', existing: entry };
        }
      }
    }
  }
  return best;
}

export function scoreCandidatePotential(item, dupMatch = null) {
  let score = 46;
  const factors = [];

  if (item.mediaType === 'image' || item.videoProvider === 'direct_mp4') {
    score += 18;
    factors.push('Direct playable media');
  } else if (['youtube', 'tiktok', 'instagram', 'facebook', 'twitter', 'reddit', 'dailymotion'].includes(item.videoProvider)) {
    score += 13;
    factors.push('Native embed ready');
  } else {
    score -= 14;
    factors.push('External link only');
  }

  const dur = Number(item.durationSec || 0);
  if (item.mediaType === 'image') {
    score += 8;
  } else if (dur > 0 && dur <= 45) {
    score += 12;
    factors.push(`Tight runtime (${dur}s)`);
  } else if (dur > 45 && dur <= 180) {
    score += 6;
    factors.push(`Spliceable (${Math.round(dur)}s)`);
  } else if (dur > 180) {
    score -= 5;
    factors.push(`Long source (${Math.round(dur / 60)}m)`);
  }

  const rawScore = Number(item.score || 0);
  if (rawScore >= 800) {
    score += 10;
    factors.push('Strong source rank');
  } else if (rawScore >= 150) {
    score += 5;
    factors.push('Solid engagement');
  }

  const titleLen = String(item.title || '').trim().length;
  if (titleLen >= 10 && titleLen <= 110 && !/^pasted\s/i.test(item.title || '')) {
    score += 6;
    factors.push('Descriptive title');
  }

  const wmCount = (item.watermarks || []).length + (item.splices || []).reduce((a, s) => a + (s.watermarks?.length || 0), 0);
  if (wmCount > 0) {
    score += 4;
    factors.push('Watermarks masked');
  }

  if (dupMatch) {
    score -= 22;
    factors.push(`Possible duplicate (${dupMatch.similarity}%)`);
  }

  const finalScore = Math.max(12, Math.min(99, Math.round(score)));
  const tier = finalScore >= 76 ? 'HIGH POTENTIAL' : finalScore >= 56 ? 'SOLID' : 'NEEDS CHECK';
  return { score: finalScore, tier, factors: factors.slice(0, 4) };
}

export function isSourceUnavailable(it) {
  if (!it) return true;
  if (it.sourceStatus === 'failed') return true;
  if (it.mediaType === 'video' && (!it.videoProvider || it.videoProvider === 'external') && !it.embedUrl) {
    return true;
  }
  return !it.mediaUrl && !it.sourceUrl;
}

function estimateSpeechSeconds(lines = []) {
  const words = (lines || [])
    .map((l) => String(l.text || '').trim())
    .filter(Boolean)
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;
  return words ? Math.ceil(words / 2.5) : 0;
}

export function computeEpisodeHealth(approvedItems = [], activeEpisode = null, langMode = 'en') {
  const items = Array.isArray(approvedItems) ? approvedItems : [];
  const warnings = [];
  const rolesFound = new Set();
  let hasReaction = false;
  let hasAudioReady = items.length > 0;
  let hasTtsValid = true;
  let hasCropsConfigured = true;
  let hasWatermarksHandled = true;
  let allSourcesOk = true;
  const incompleteIds = new Set();

  items.forEach((it, idx) => {
    const clipLabel = `Clip #${idx + 1}`;
    const splices = Array.isArray(it.splices) && it.splices.length ? it.splices : [];
    splices.forEach((sp) => rolesFound.add(sp.role || 'main'));
    if (it.mediaType === 'image') rolesFound.add('main');
    if (it.reactionCutaway && it.reactionCutaway !== 'none') hasReaction = true;
    if (splices.some((s) => s.role === 'b_roll')) hasReaction = true;

    if (isSourceUnavailable(it)) {
      allSourcesOk = false;
      incompleteIds.add(it.id);
      warnings.push({ clipIdx: idx, clipId: it.id, severity: 'warn', text: `${clipLabel} ("${(it.title || 'Untitled').slice(0, 28)}") needs source resolution/preview` });
    }

    if (it.mediaType === 'video') {
      const totalCutSec = splices.reduce((a, s) => a + Math.max(1, Number(s.end || 0) - Number(s.start || 0)), 0);
      const anyCrop = splices.some((s) => s.crop && (s.crop.top > 0 || s.crop.right > 0 || s.crop.bottom > 0 || s.crop.left > 0));
      if (!anyCrop && ['tiktok', 'instagram'].includes(it.platform)) {
        hasCropsConfigured = false;
        incompleteIds.add(it.id);
        warnings.push({ clipIdx: idx, clipId: it.id, severity: 'info', text: `${clipLabel} (${it.platform}) has no edge crop or watermark mask yet` });
      }
      const ttsSec = Number(it.attachedAudio?.durationSec || 0) || estimateSpeechSeconds(it.lines);
      if (ttsSec > 0 && totalCutSec > 0 && ttsSec > totalCutSec + 2) {
        hasTtsValid = false;
        incompleteIds.add(it.id);
        warnings.push({ clipIdx: idx, clipId: it.id, severity: 'warn', text: `${clipLabel} narration (~${Math.round(ttsSec)}s) is longer than cut (${totalCutSec}s)` });
      }
    }

    const totalWms = (it.watermarks || []).length + splices.reduce((a, s) => a + (s.watermarks?.length || 0), 0);
    if (it.sourceStatus === 'wm_flagged' && !totalWms) {
      hasWatermarksHandled = false;
    }
  });

  const isSaved = Boolean(activeEpisode?.saved);
  const templateReq = activeEpisode?.templateId === 'fast_comp'
    ? ['hook', 'main', 'punchline']
    : langMode === 'ph'
    ? ['hook', 'main']
    : ['hook', 'setup', 'main', 'punchline'];

  const checklist = [
    { key: 'clips', label: `${items.length} clip${items.length === 1 ? '' : 's'}`, ok: items.length >= 1 },
    { key: 'hook', label: 'Hook', ok: rolesFound.has('hook') || items.some((x) => (x.lines || []).some((l) => l.targetSplice === 'intro')) },
    { key: 'main', label: 'Main clip', ok: rolesFound.has('main') || items.length > 0 },
    ...(langMode === 'en' ? [{ key: 'reaction', label: 'Reaction cutaway', ok: hasReaction }] : []),
    { key: 'punchline', label: 'Punchline', ok: rolesFound.has('punchline') || items.some((x) => (x.lines || []).length > 1) },
    { key: 'sources', label: 'Sources ready', ok: items.length > 0 && allSourcesOk },
    { key: 'crops', label: 'Crops/Framing', ok: items.length > 0 && hasCropsConfigured },
    { key: 'tts', label: 'TTS timing', ok: hasTtsValid },
    { key: 'saved', label: 'Saved', ok: isSaved },
  ];

  const okCount = checklist.filter((c) => c.ok).length;
  const pct = items.length === 0 ? 0 : Math.round((okCount / checklist.length) * 100);

  if (items.length > 0 && langMode === 'en' && !hasReaction) {
    warnings.unshift({ clipIdx: -1, severity: 'info', text: 'Missing reaction cutaway (Elon stare / uncanny cat / etc.)' });
  }
  if (items.length > 0 && !isSaved) {
    warnings.unshift({ clipIdx: -1, severity: 'warn', text: 'Episode has unsaved changes' });
  }

  const formatsOk = items.every((x) => ['9:16', '16:9', 'both'].includes(x.formatTarget || 'both'));
  const preExportChecks = [
    { label: 'Clips present in episode', status: items.length > 0 ? 'pass' : 'fail', detail: `${items.length} clips` },
    { label: 'Target format framing', status: formatsOk ? 'pass' : 'warn', detail: '9:16 / 16:9 valid' },
    { label: 'All clip sources available', status: allSourcesOk ? 'pass' : 'warn', detail: allSourcesOk ? 'Playable/embeddable' : 'Some external-only URLs' },
    { label: 'Audio & mute flags configured', status: hasAudioReady ? 'pass' : 'warn', detail: 'Checked' },
    { label: 'Crops & vertical framing', status: hasCropsConfigured ? 'pass' : 'warn', detail: hasCropsConfigured ? 'Configured' : 'Optional crop recommended for TikTok/IG' },
    { label: 'Watermark regions handled', status: hasWatermarksHandled ? 'pass' : 'warn', detail: 'Ready' },
    { label: 'TTS timing vs splice duration', status: hasTtsValid ? 'pass' : 'warn', detail: hasTtsValid ? 'Fits cleanly' : 'Some lines run long' },
    { label: 'Episode saved to archive', status: isSaved ? 'pass' : 'warn', detail: isSaved ? 'Saved' : 'Will export current draft' },
  ];

  return {
    pct,
    checklist,
    warnings: warnings.slice(0, 8),
    incompleteCount: incompleteIds.size,
    missingRoles: templateReq.filter((r) => !rolesFound.has(r)),
    preExportChecks,
    hasHardBlocker: items.length === 0,
  };
}

export function searchGlobalLibrary(rawQuery = '', filters = {}, state = {}) {
  const q = String(rawQuery || '').trim().toLowerCase();
  const bucketFilter = filters.bucket || 'all';
  const tagFilter = filters.tag || '';
  const collectionFilter = filters.collection || '';

  const results = [];
  const pushEntry = (item, location, bucket, extra = {}) => {
    if (bucketFilter !== 'all' && bucket !== bucketFilter) return;
    if (tagFilter && !(item.tags || []).includes(tagFilter)) return;
    if (collectionFilter && !(item.collections || []).includes(collectionFilter)) return;
    if (q) {
      const hay = [
        item.title,
        item.userComment,
        item.platform,
        item.subsource,
        item.archetype,
        item.sourceUrl,
        location,
        extra.episodeName || '',
        item.attachedAudio?.script || '',
        ...(item.markers || []).map((m) => `${m.type} ${m.label}`),
        ...(item.tags || []),
        ...(item.collections || []),
        ...(item.lines || []).map((l) => l.text),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return;
    }
    results.push({ item, location, bucket, ...extra });
  };

  (state.queue || []).forEach((it) => pushEntry(it, `Queue (${(it.langMode || 'en').toUpperCase()})`, 'queue'));
  const enEp = state.episodes?.en?.activeEpisode?.number || 1;
  (state.approved || []).forEach((it) => pushEntry(it, `Approved · Ep ${enEp} (EN)`, 'approved', { langMode: 'en' }));
  const phEp = state.episodes?.ph?.activeEpisode?.number || 1;
  (state.approvedPinoy || []).forEach((it) => pushEntry(it, `Approved · Ep ${phEp} (PH)`, 'approved', { langMode: 'ph' }));
  (state.workspace?.favorites || []).forEach((it) => pushEntry(it, `Favorite (${(it.langMode || 'en').toUpperCase()})`, 'favorites'));
  (state.declined || []).forEach((it) => pushEntry(it, 'Declined', 'declined'));
  for (const mode of ['en', 'ph']) {
    for (const ep of state.episodes?.[mode]?.savedEpisodes || []) {
      (ep.items || []).forEach((it, idx) =>
        pushEntry(it, `Episode ${ep.number} (${mode.toUpperCase()}) · #${idx + 1}`, 'episode', {
          episodeId: ep.id,
          episodeName: ep.name,
          langMode: mode,
        })
      );
    }
  }
  return results;
}
