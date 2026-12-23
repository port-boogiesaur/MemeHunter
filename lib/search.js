import crypto from 'node:crypto';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SPAM_DOMAINS = [
  'etsystatic.com',
  'etsy.com',
  'creativefabrica.com',
  'redbubble.com',
  'shutterstock.com',
  'istockphoto.com',
  'alamy.com',
  'dreamstime.com',
  'depositphotos.com',
  'vecteezy.com',
  'teepublic.com',
  'amazon.com',
  'ebay.com',
];

// Strict zero-politics regex for English memes
const POLITICAL_RX = /\b(trump|biden|obama|harris|kamala|maga|democrat|democrats|republican|republicans|gop|liberal|conservative|senate|congress|president|presidential|election|elections|ballot|voter|voting|politics|political|politician|leftist|right-wing|antifa|woke|tariff|tariffs|white house|capitol|israel|palestine|palestinian|gaza|hamas|idf|ukraine|putin|nato|prime minister|parliament|governor|mayor|epstein|fascist|fascism|communist|socialist|zionist|brexit|supreme court|ice agent|deport|border wall|duterte|marcos|bbm|leni|senator|dictator)\b/i;

// Strict anti-podcast / anti-studio / anti-news / anti-song-cover regex for raw Filipino street clips
// Strict anti-podcast / anti-studio / anti-TV / anti-news / anti-song-cover regex for raw Filipino street clips
const PODCAST_STUDIO_RX = /\b(podcast|podcasts|interview|interviews|full episode|episode \d+|ep\s*\d+|talk show|dogshow divas|baus rufo|macoy dubs|guesting|koolpals|tonight with|fast talk|showbiz|presscon|media con|live stream|livestream|reacts to|reaction video|unboxing|haul|vlog|mukbang|official mv|music video|lyric video|lyrics|karaoke|videoke|parody song|cover by|spoken poetry|balak|bisrock|guitar cover|teleserye|full movie|trailer|news|balita|tv patrol|24 oras|sona|gma integrated|abs-cbn|kapamilya|showtime|goin'?\s*bulilit|rappler|kmjs|korina|kara david|raffy tulfo|tulfo|documentary|toplist|ipl live)\b/i;

// Every PH mode result MUST match real Filipino / Tagalog / Bisaya linguistic or cultural markers (blocks American/English leaks)
const PINOY_LANG_SIGNAL_RX = /\b(pinoy|filipino|tagalog|bisaya|cebuano|bisdak|laughtrip|kalokohan|binuang|katawa|kanto|jeep|jeepney|multicab|barkada|tropa|lutang|bardagulan|gulat|tambay|yatis|buang|yawa|giatay|manila|cebu|davao|pampanga|kapampangan|ilokano|taga|mga|nako|kuya|ate|nanay|tatay|lolo|lola|tito|tita|pogi|charot|awit|sana all|lodi|petmalu|barangay|brgy|sari-sari|palengke|tricycle|pare|tol|grabe|ampotek|pota|gago|tanga|bobo|astig|sabog|pikon|pasaway|kababayan|pilipinas|bagyo|baha|piyok|bulol|hugot|sampalan|agawan|sequijor|siquijor|peppa pig bisaya|sarge kentoy)\b/i;

const NON_PH_ENGLISH_RX = /\b(y'all|yall|kidz bop|u\.s\. grammar|google maps|barista|stevie t|olivia rodrigo|accentchallenge|common bisaya|vocabulary|lesson|lubricant|bili ka na|tribute|\brip\b|install google chrome|how to install|101|beginner|introduction|slang|explained|useful phrases|for travel|cover song)\b/i;

export function isValidPhCandidate(title = '', url = '', durationSec = 60) {
  const combined = `${title} ${url}`;
  if (durationSec && durationSec > 900) return false;
  if (PODCAST_STUDIO_RX.test(combined)) return false;
  if (NON_PH_ENGLISH_RX.test(combined)) return false;
  return PINOY_LANG_SIGNAL_RX.test(combined);
}

// Non-political subreddits only
const PLATFORM_SUBREDDITS = {
  reddit: {
    any: ['rareinsults', 'cursedcomments', 'comedyheaven', 'technicallythetruth', 'BrandNewSentence', 'TwoSentenceHorror', 'shitposting', 'texts', 'ihadastroke'],
    classic: ['AdviceAnimals', '2010smemes', 'classicmemes', 'fffffffuuuuuuuuuuuu', 'ComedyCemetery'],
  },
  facebook: {
    any: ['terriblefacebookmemes', 'oldpeoplefacebook', 'facebookwins'],
    classic: ['terriblefacebookmemes', 'oldpeoplefacebook'],
  },
  tiktok: {
    any: ['texts', 'tiktokmemes', 'TikTokCringe'],
    classic: ['TikTokCringe'],
  },
  x: {
    any: ['NonPoliticalTwitter', 'meirl'],
    classic: ['ScottishPeopleTwitter', 'me_irl'],
  },
  instagram: {
    any: ['instagram', 'instagramreels', 'shitposting', 'comedyheaven'],
    classic: ['classicmemes', '2010smemes'],
  },
};

// Native Tagalog & Bisaya (Cebuano) slang translation map so English words still hit raw local vids
const PH_TERM_MAP = [
  { rx: /\b(dog|dogs|puppy)\b/gi, tl: 'aso', bis: 'iro' },
  { rx: /\b(cat|cats)\b/gi, tl: 'pusa', bis: 'iring' },
  { rx: /\b(drunk|alcohol|beer)\b/gi, tl: 'lasing tambay', bis: 'hubog tagay' },
  { rx: /\b(fight|fighting|brawl)\b/gi, tl: 'away kanto suntukan', bis: 'sumbagay sinumbagay' },
  { rx: /\b(angry|mad|rage)\b/gi, tl: 'galit beastmode', bis: 'suko yawa' },
  { rx: /\b(kid|kids|child)\b/gi, tl: 'bata makulit', bis: 'bata kiat' },
  { rx: /\b(jeep|jeepney|commute)\b/gi, tl: 'jeepney pasahero', bis: 'jeep multicab' },
  { rx: /\b(motor|motorcycle|bike|rider)\b/gi, tl: 'kamote rider motor', bis: 'motor habal' },
  { rx: /\b(ghost|scary|prank)\b/gi, tl: 'gulat multo takot', bis: 'ungo hadlok' },
  { rx: /\b(teacher|school|class|student)\b/gi, tl: 'klase estudyante guro', bis: 'eskwela maestra' },
  { rx: /\b(grandma|grandpa|old)\b/gi, tl: 'lola lolo matanda', bis: 'lola tiguwang' },
  { rx: /\b(store|shop|vendor)\b/gi, tl: 'tindahan tindera', bis: 'tindahan palit' },
  { rx: /\b(crazy|weird|dumb|stupid)\b/gi, tl: 'kalokohan lutang sabog', bis: 'binuang buang yatis' },
  { rx: /\b(funny|laugh|comedy|meme|memes)\b/gi, tl: 'laughtrip kalokohan', bis: 'katawa binuang' },
];

const PH_SEED_QUERIES = {
  tagalog: ['laughtrip pinoy kalokohan', 'caught on cam pinoy kanto laughtrip', 'lutang moments pinoy tiktok'],
  bisaya: ['bisaya funny binuang katawa', 'yatis bisaya viral laughtrip', 'cebuano binuang caught on cam'],
  mix: ['laughtrip pinoy kalokohan kanto', 'bisaya funny binuang katawa', 'pinoy random encounter caught on cam'],
};

function makeId(prefix, seed) {
  return `${prefix}_${crypto.createHash('md5').update(String(seed)).digest('hex').slice(0, 10)}`;
}

function isSpamUrl(url = '') {
  const lower = url.toLowerCase();
  return SPAM_DOMAINS.some((d) => lower.includes(d));
}

function isPoliticalContent(text = '') {
  return POLITICAL_RX.test(text);
}

function isPodcastOrStudio(text = '') {
  return PODCAST_STUDIO_RX.test(text);
}

function decodeHtmlEntities(str = '') {
  return str
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
}

function parseYouTubeDurationSec(lenText = '') {
  const parts = String(lenText).trim().split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 30;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 30;
}

function translateToPinoyQueries(rawQuery, humor, era, phLang = 'mix') {
  const base = (rawQuery || '').trim() || (humor?.keywords?.[0] || '');
  const eraTag = era === 'classic' ? ' throwback classic' : '';

  if (!base) {
    const seeds = PH_SEED_QUERIES[phLang] || PH_SEED_QUERIES.mix;
    return seeds.map((s) => `${s}${eraTag}`.trim());
  }

  let tlText = base;
  let bisText = base;
  let translatedAny = false;

  for (const rule of PH_TERM_MAP) {
    if (rule.rx.test(tlText)) {
      tlText = tlText.replace(rule.rx, rule.tl);
      bisText = bisText.replace(rule.rx, rule.bis);
      translatedAny = true;
    }
  }

  const out = [];
  if (phLang === 'tagalog' || phLang === 'mix') {
    const tq = translatedAny ? `${tlText} pinoy laughtrip` : `${base} pinoy laughtrip`;
    out.push(`${tq}${eraTag}`.trim());
  }
  if (phLang === 'bisaya' || phLang === 'mix') {
    const bq = translatedAny ? `${bisText} bisaya funny` : `${base} bisaya funny`;
    out.push(`${bq}${eraTag}`.trim());
  }
  return [...new Set(out)];
}

function buildEnglishSearchTerm(query, humor, era) {
  const parts = [];
  if (query && query.trim()) parts.push(query.trim());
  else if (humor?.keywords?.length) parts.push(humor.keywords.slice(0, 2).join(' OR '));
  else parts.push('cursed out of context comment meme');
  if (era === 'classic') parts.push('2012..2018 classic old meme');
  return parts.join(' ');
}

async function fetchRedditMirrors({ platform, query, era, limit, humor }) {
  const subsPool =
    platform === 'reddit' && humor?.subreddits?.length && era !== 'classic'
      ? humor.subreddits
      : PLATFORM_SUBREDDITS[platform]?.[era === 'classic' ? 'classic' : 'any'] || PLATFORM_SUBREDDITS.reddit.any;

  const qLower = (query || '').trim().toLowerCase();
  const out = [];
  const chosenSubs = subsPool.slice(0, 4);

  await Promise.all(
    chosenSubs.map(async (sub) => {
      try {
        const count = qLower ? 35 : Math.min(25, Math.max(8, limit));
        const res = await fetch(`https://meme-api.com/gimme/${encodeURIComponent(sub)}/${count}`, {
          headers: { 'User-Agent': 'MemeHunter/1.0' },
          signal: AbortSignal.timeout(6500),
        });
        if (!res.ok) return;
        const json = await res.json();
        for (const m of json.memes || []) {
          if (m.nsfw || !m.url) continue;
          const title = m.title || '';
          if (isPoliticalContent(title)) continue;
          if (qLower && !title.toLowerCase().includes(qLower) && !sub.toLowerCase().includes(qLower)) continue;
          const isImg = /\.(jpg|jpeg|png|webp|gif)(\?.*)?$/i.test(m.url);
          if (!isImg) continue;
          out.push({
            id: makeId('rd', m.postLink || m.url),
            platform,
            subsource: `r/${sub}`,
            mediaType: 'image',
            title,
            mediaUrl: m.url,
            thumbUrl: m.url,
            sourceUrl: m.postLink || m.url,
            score: m.ups || 0,
            era: era === 'classic' ? 'classic' : 'recent',
          });
        }
      } catch {}
    })
  );

  return out;
}

async function fetchBingImages({ platform, query, era, limit }) {
  const siteMap = {
    facebook: 'facebook comment',
    tiktok: 'tiktok comment',
    instagram: 'instagram meme screenshot',
    x: 'twitter tweet',
    reddit: 'reddit',
    old_archive: 'knowyourmeme classic',
  };
  const eraHint = era === 'classic' ? 'classic old' : '';
  const memeHint = /\b(meme|memes|comment|cursed|screenshot|tweet)\b/i.test(query || '') ? '' : 'meme';
  const fullQuery = `${query || 'cursed funny meme screenshot'} ${siteMap[platform] || ''} ${memeHint} ${eraHint}`.replace(/\s+/g, ' ').trim();
  const url = `https://www.bing.com/images/search?q=${encodeURIComponent(fullQuery)}&form=HDRSC3&mkt=en-US&setlang=en-US&first=1`;

  const out = [];
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return out;
    const html = await res.text();
    const matches = [...html.matchAll(/murl&quot;:&quot;(https?:\/\/[^&]+?)&quot;[^}]*?t&quot;:&quot;([^&]*?)&quot;/g)];
    for (const m of matches) {
      if (out.length >= limit) break;
      const imgUrl = decodeHtmlEntities(m[1]);
      if (isSpamUrl(imgUrl) || /shopee|lazada|carousell/i.test(imgUrl)) continue;
      const title = decodeHtmlEntities(m[2] || `${platform} meme`);
      if (isPoliticalContent(`${title} ${imgUrl}`)) continue;
      out.push({
        id: makeId('bi', imgUrl),
        platform,
        subsource: `web:${platform}`,
        mediaType: 'image',
        title,
        mediaUrl: imgUrl,
        thumbUrl: imgUrl,
        sourceUrl: imgUrl,
        score: 100,
        era: era || 'any',
      });
    }
  } catch {}
  return out;
}

async function fetchArchiveOrg({ query, era, mediaType, limit, langMode }) {
  const out = [];
  const qText = (query || 'meme vine classic').replace(/[^\w\s-]/g, ' ').trim();
  const mt = mediaType === 'video' ? 'movies' : 'image';
  const yearFilter = era === 'classic' ? ' AND year:[2005 TO 2018]' : '';
  const fullQ = `(${qText}) AND mediatype:${mt}${yearFilter}`;
  const searchUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(fullQ)}&fl[]=identifier,title,mediatype,year&rows=${Math.min(10, limit + 3)}&output=json`;

  try {
    const res = await fetch(searchUrl, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return out;
    const json = await res.json();
    const docs = json?.response?.docs || [];

    await Promise.all(
      docs.slice(0, 5).map(async (doc) => {
        try {
          const title = doc.title || doc.identifier;
          if (langMode === 'en' && isPoliticalContent(title)) return;
          if (langMode === 'ph' && isPodcastOrStudio(title)) return;
          const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}/files`, {
            signal: AbortSignal.timeout(5500),
          });
          if (!metaRes.ok) return;
          const meta = await metaRes.json();
          const files = meta?.result || [];
          const extRx = mediaType === 'video' ? /\.(mp4|webm)$/i : /\.(jpg|jpeg|png|webp|gif)$/i;
          const mediaFile = files.find((f) => extRx.test(f.name) && !f.name.startsWith('__'));
          if (!mediaFile) return;

          const encodedName = mediaFile.name.split('/').map(encodeURIComponent).join('/');
          const directUrl = `https://archive.org/download/${doc.identifier}/${encodedName}`;
          const thumbUrl = `https://archive.org/services/img/${doc.identifier}`;
          out.push({
            id: makeId('ia', `${doc.identifier}_${mediaFile.name}`),
            platform: mediaType === 'video' ? 'video' : 'old_archive',
            subsource: `archive.org (${doc.year || 'classic'})`,
            mediaType,
            title,
            mediaUrl: directUrl,
            thumbUrl,
            sourceUrl: `https://archive.org/details/${doc.identifier}`,
            score: 500,
            era: Number(doc.year) <= 2018 ? 'classic' : era || 'any',
            ...(mediaType === 'video' ? { clipStart: 0, clipEnd: 10, durationSec: 30, videoProvider: 'direct_mp4' } : {}),
          });
        } catch {}
      })
    );
  } catch {}
  return out;
}

async function fetchYouTubeClips({ query, era, limit, langMode }) {
  const out = [];
  const negative = langMode === 'ph' ? '-podcast -interview -lyrics' : '-politics';
  const fullQ = `${query} ${era === 'classic' ? 'classic' : ''} ${negative}`.trim();
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(fullQ)}`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(7500),
    });
    if (!res.ok) return out;
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
    if (!match) return out;
    const data = JSON.parse(match[1]);
    const contents =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]
        ?.itemSectionRenderer?.contents || [];

    for (const entry of contents) {
      if (out.length >= limit) break;
      const v = entry.videoRenderer;
      if (!v?.videoId) continue;
      const title = v.title?.runs?.[0]?.text || 'YouTube Meme Clip';
      const lenText = v.lengthText?.simpleText || '0:30';
      const durationSec = parseYouTubeDurationSec(lenText);
      if (langMode === 'en' && isPoliticalContent(title)) continue;
      if (langMode === 'ph' && !isValidPhCandidate(title, `youtube.com/watch?v=${v.videoId}`, durationSec)) continue;

      const watchUrl = `https://www.youtube.com/watch?v=${v.videoId}`;
      out.push({
        id: makeId('yt', v.videoId),
        platform: 'youtube',
        subsource: `YouTube (${lenText})`,
        mediaType: 'video',
        videoProvider: 'youtube',
        youtubeId: v.videoId,
        title,
        mediaUrl: watchUrl,
        thumbUrl: v.thumbnail?.thumbnails?.slice(-1)?.[0]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
        sourceUrl: watchUrl,
        score: durationSec <= 180 ? 1200 : 900,
        era: era || 'any',
        durationSec,
        clipStart: 0,
        clipEnd: Math.min(12, durationSec),
      });
    }
  } catch {}
  return out;
}

async function fetchBingVideos({ query, platformHint = '', era, limit, langMode }) {
  const out = [];
  const siteHint =
    platformHint === 'tiktok'
      ? 'site:tiktok.com'
      : platformHint === 'instagram'
      ? 'site:instagram.com'
      : platformHint === 'facebook'
      ? 'site:facebook.com'
      : '';
  const eraHint = era === 'classic' ? 'classic throwback' : '';
  const fullQ = `${siteHint} ${query} ${eraHint}`.trim();
  const url = `https://www.bing.com/videos/search?q=${encodeURIComponent(fullQ)}&form=HDRSC4`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(7500),
    });
    if (!res.ok) return out;
    const html = await res.text();
    const seen = new Set();
    const blocks = [...html.matchAll(/murl&quot;:&quot;(https?:\/\/[^&]+?)&quot;[^}]*?(?:turl&quot;:&quot;(https?:\/\/[^&]+?)&quot;)?[^}]*?t&quot;:&quot;([^&]*?)&quot;/g)];

    for (const b of blocks) {
      if (out.length >= limit) break;
      const vidUrl = decodeHtmlEntities(b[1]);
      if (seen.has(vidUrl)) continue;
      seen.add(vidUrl);

      const thumbUrl = b[2] ? decodeHtmlEntities(b[2]) : '';
      const title = decodeHtmlEntities(b[3] || 'Video Clip');
      if (langMode === 'en' && isPoliticalContent(`${title} ${vidUrl}`)) continue;
      if (langMode === 'ph' && !isValidPhCandidate(title, vidUrl, 45)) continue;

      const ytMatch = vidUrl.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      const ttMatch = vidUrl.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/);
      const igMatch = vidUrl.match(/instagram\.com\/(reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i);
      const dmMatch = vidUrl.match(/dailymotion\.com\/video\/([a-zA-Z0-9]+)/);

      if (ytMatch) {
        out.push({
          id: makeId('yt', ytMatch[1]),
          platform: 'youtube',
          subsource: 'YouTube',
          mediaType: 'video',
          videoProvider: 'youtube',
          youtubeId: ytMatch[1],
          title,
          mediaUrl: vidUrl,
          thumbUrl: thumbUrl || `https://i.ytimg.com/vi/${ytMatch[1]}/hqdefault.jpg`,
          sourceUrl: vidUrl,
          score: 800,
          era: era || 'any',
          durationSec: 45,
          clipStart: 0,
          clipEnd: 12,
        });
      } else if (ttMatch) {
        out.push({
          id: makeId('tt', ttMatch[1]),
          platform: 'tiktok',
          subsource: 'TikTok Raw Clip',
          mediaType: 'video',
          videoProvider: 'tiktok',
          tiktokId: ttMatch[1],
          title,
          mediaUrl: vidUrl,
          thumbUrl,
          sourceUrl: vidUrl,
          score: 1100,
          era: era || 'any',
          durationSec: 30,
          clipStart: 0,
          clipEnd: 12,
        });
      } else if (igMatch || vidUrl.includes('instagram.com')) {
        const igKindRaw = igMatch?.[1]?.toLowerCase() || 'reel';
        const igKind = igKindRaw === 'reels' ? 'reel' : igKindRaw;
        const igId = igMatch?.[2] || '';
        out.push({
          id: makeId('ig', igId || vidUrl),
          platform: 'instagram',
          subsource: igId ? 'Instagram Reel' : 'Instagram Clip',
          mediaType: 'video',
          videoProvider: igId ? 'instagram' : 'external',
          ...(igId ? { instagramId: igId, instagramKind: igKind } : {}),
          title,
          mediaUrl: vidUrl,
          thumbUrl,
          sourceUrl: vidUrl,
          score: 1050,
          era: era || 'any',
          durationSec: 30,
          clipStart: 0,
          clipEnd: 12,
        });
      } else if (dmMatch) {
        out.push({
          id: makeId('dm', dmMatch[1]),
          platform: 'dailymotion',
          subsource: 'Dailymotion',
          mediaType: 'video',
          videoProvider: 'dailymotion',
          dailymotionId: dmMatch[1],
          title,
          mediaUrl: vidUrl,
          thumbUrl,
          sourceUrl: vidUrl,
          score: 600,
          era: era || 'any',
          durationSec: 60,
          clipStart: 0,
          clipEnd: 12,
        });
      } else if (vidUrl.includes('facebook.com') || vidUrl.includes('fb.watch')) {
        out.push({
          id: makeId('fbv', vidUrl),
          platform: 'facebook',
          subsource: 'Facebook Video',
          mediaType: 'video',
          videoProvider: 'external',
          title,
          mediaUrl: vidUrl,
          thumbUrl,
          sourceUrl: vidUrl,
          score: 950,
          era: era || 'any',
          durationSec: 30,
          clipStart: 0,
          clipEnd: 12,
        });
      }
    }
  } catch {}
  return out;
}

function interleaveByPlatform(items, maxLimit) {
  const buckets = new Map();
  for (const it of items) {
    if (!buckets.has(it.platform)) buckets.set(it.platform, []);
    buckets.get(it.platform).push(it);
  }
  const result = [];
  let added = true;
  while (added && result.length < maxLimit) {
    added = false;
    for (const b of buckets.values()) {
      if (b.length > 0 && result.length < maxLimit) {
        result.push(b.shift());
        added = true;
      }
    }
  }
  return result;
}

function enrichCandidate(raw, humor, langMode, phLang) {
  const defaultLines = humor?.defaultLines || [
    { speaker: 'setup', preset: 'narrator_deadpan', text: raw.title || 'Caption...' },
    ...(langMode === 'ph' ? [] : [{ speaker: 'punchline', preset: 'squeaky_kid', text: 'Reply or twist...' }]),
  ];
  return {
    ...raw,
    langMode,
    phLang: langMode === 'ph' ? phLang : undefined,
    editStyle: langMode === 'ph' ? 'pinoy_vid_cut' : 'caldruki_meme',
    archetype: humor?.id || (langMode === 'ph' ? 'pinoy_kanto_random' : 'surreal_non_sequitur'),
    revealMode: raw.mediaType === 'video' ? 'video_clip' : humor?.defaultRevealMode || 'crop_reveal',
    formatTarget: 'both',
    reactionCutaway: 'none',
    userComment: '',
    ...(raw.mediaType === 'video'
      ? {
          splices: [
            {
              id: 'sp_1',
              start: Number(raw.clipStart || 0),
              end: Number(raw.clipEnd || 12),
              note: '',
            },
          ],
        }
      : {}),
    lines: defaultLines.map((l, idx) =>
      idx === 0 && raw.title && !raw.title.startsWith('http')
        ? { ...l, text: raw.title }
        : { ...l }
    ),
    fetchedAt: new Date().toISOString(),
  };
}

export async function huntMemes({
  query = '',
  langMode = 'en',
  phLang = 'mix', // 'mix' | 'tagalog' | 'bisaya'
  platforms = ['reddit', 'facebook', 'tiktok', 'instagram', 'x', 'old_archive'],
  era = 'any',
  mediaMode = 'images_then_video',
  humor = null,
  limit = 16,
  excludeIds = new Set(),
} = {}) {
  const effectiveMediaMode = langMode === 'ph' ? 'videos_only' : mediaMode;
  const rawImages = [];
  const rawVideos = [];
  const errors = [];

  if (effectiveMediaMode !== 'videos_only') {
    const effectiveEnQuery = buildEnglishSearchTerm(query, humor, era);
    const tasks = [];
    for (const p of platforms) {
      if (['reddit', 'facebook', 'tiktok', 'instagram', 'x'].includes(p)) {
        tasks.push(
          fetchRedditMirrors({ platform: p, query, era, limit: Math.ceil(limit / 2), humor }).catch((e) =>
            errors.push(`${p}-mirror: ${e.message}`)
          )
        );
      }
      if (['facebook', 'tiktok', 'instagram', 'x', 'old_archive', 'reddit'].includes(p) && (query || p !== 'reddit')) {
        tasks.push(
          fetchBingImages({ platform: p, query: effectiveEnQuery, era, limit: 6 }).catch((e) =>
            errors.push(`${p}-web: ${e.message}`)
          )
        );
      }
      if (p === 'old_archive') {
        tasks.push(
          fetchArchiveOrg({ query: query || humor?.keywords?.[0] || 'rage comic classic meme', era: 'classic', mediaType: 'image', limit: 6, langMode }).catch(
            (e) => errors.push(`archive-img: ${e.message}`)
          )
        );
      }
    }
    const groups = await Promise.all(tasks);
    for (const g of groups) {
      if (Array.isArray(g)) rawImages.push(...g);
    }
  }

  const seenUrls = new Set();
  const dedupedImages = [];
  for (const item of rawImages) {
    if (excludeIds.has(item.id) || seenUrls.has(item.mediaUrl)) continue;
    seenUrls.add(item.mediaUrl);
    dedupedImages.push(item);
  }

  let videoFallbackTriggered = false;
  const needVideos =
    effectiveMediaMode === 'videos_only' ||
    (effectiveMediaMode === 'images_then_video' && (dedupedImages.length < Math.min(limit, 5) || platforms.includes('video')));

  if (needVideos) {
    videoFallbackTriggered = effectiveMediaMode === 'images_then_video' && dedupedImages.length < Math.min(limit, 5);
    const vTasks = [];

    if (langMode === 'ph') {
      const phQueries = translateToPinoyQueries(query, humor, era, phLang);
      for (const pq of phQueries) {
        vTasks.push(fetchYouTubeClips({ query: pq, era, limit: 6, langMode: 'ph' }));
        if (platforms.includes('tiktok')) {
          vTasks.push(fetchBingVideos({ query: pq, platformHint: 'tiktok', era, limit: 6, langMode: 'ph' }));
        }
        if (platforms.includes('instagram')) {
          vTasks.push(fetchBingVideos({ query: pq, platformHint: 'instagram', era, limit: 5, langMode: 'ph' }));
        }
        if (platforms.includes('facebook')) {
          vTasks.push(fetchBingVideos({ query: pq, platformHint: 'facebook', era, limit: 4, langMode: 'ph' }));
        }
      }
      if (platforms.includes('old_archive') || era === 'classic') {
        vTasks.push(fetchArchiveOrg({ query: 'pinoy bisaya funny throwback', era, mediaType: 'video', limit: 4, langMode: 'ph' }));
      }
    } else {
      const enQ = buildEnglishSearchTerm(query, humor, era);
      vTasks.push(fetchYouTubeClips({ query: enQ, era, limit: 6, langMode: 'en' }));
      vTasks.push(fetchBingVideos({ query: enQ, platformHint: platforms.includes('tiktok') ? 'tiktok' : '', era, limit: 6, langMode: 'en' }));
      if (platforms.includes('instagram')) {
        vTasks.push(fetchBingVideos({ query: enQ, platformHint: 'instagram', era, limit: 5, langMode: 'en' }));
      }
      if (platforms.includes('old_archive') || era === 'classic') {
        vTasks.push(fetchArchiveOrg({ query: query || 'vine meme compilation', era, mediaType: 'video', limit: 4, langMode: 'en' }));
      }
    }

    const vGroups = await Promise.all(vTasks);
    for (const g of vGroups) {
      if (Array.isArray(g)) rawVideos.push(...g);
    }
  }

  const dedupedVideos = [];
  for (const v of rawVideos) {
    if (excludeIds.has(v.id) || seenUrls.has(v.mediaUrl)) continue;
    seenUrls.add(v.mediaUrl);
    dedupedVideos.push(v);
  }

  const combined =
    effectiveMediaMode === 'videos_only'
      ? interleaveByPlatform(dedupedVideos, limit)
      : [...interleaveByPlatform(dedupedImages, limit), ...interleaveByPlatform(dedupedVideos, Math.max(4, limit - dedupedImages.length))].slice(0, limit);

  return {
    items: combined.map((r) => enrichCandidate(r, humor, langMode, phLang)),
    imageCount: dedupedImages.length,
    videoCount: dedupedVideos.length,
    videoFallbackTriggered,
    errors,
  };
}
