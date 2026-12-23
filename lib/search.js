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

const PLATFORM_SUBREDDITS = {
  reddit: {
    any: ['rareinsults', 'cursedcomments', 'clevercomebacks', 'comedyheaven', 'technicallythetruth', 'BrandNewSentence', 'TwoSentenceHorror', 'shitposting', 'texts'],
    classic: ['AdviceAnimals', '2010smemes', 'classicmemes', 'fffffffuuuuuuuuuuuu', 'terriblefacebookmemes', 'ComedyCemetery'],
  },
  facebook: {
    any: ['insanepeoplefacebook', 'terriblefacebookmemes', 'oldpeoplefacebook', 'facebookwins'],
    classic: ['terriblefacebookmemes', 'oldpeoplefacebook', 'insanepeoplefacebook'],
  },
  tiktok: {
    any: ['TikTokCringe', 'texts', 'tiktokmemes'],
    classic: ['TikTokCringe'],
  },
  x: {
    any: ['NonPoliticalTwitter', 'WhitePeopleTwitter', 'BlackPeopleTwitter', 'meirl'],
    classic: ['ScottishPeopleTwitter', 'me_irl'],
  },
};

function makeId(prefix, seed) {
  return `${prefix}_${crypto.createHash('md5').update(String(seed)).digest('hex').slice(0, 10)}`;
}

function isSpamUrl(url = '') {
  const lower = url.toLowerCase();
  return SPAM_DOMAINS.some((d) => lower.includes(d));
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

function buildSearchTerm(query, humor, era, langMode) {
  const parts = [];
  if (query && query.trim()) parts.push(query.trim());
  else if (humor?.keywords?.length) parts.push(humor.keywords[0]);
  else parts.push(langMode === 'ph' ? 'pinoy funny viral meme video' : 'cursed out of context comment meme');

  if (langMode === 'ph' && !/pinoy|filipino|tagalog|manila|barkada|dogshow/i.test(parts[0])) {
    parts.push('pinoy funny');
  }
  if (era === 'classic') parts.push(langMode === 'ph' ? 'throwback classic' : '2012..2018 classic old meme');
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
        const count = qLower ? 30 : Math.min(25, Math.max(8, limit));
        const res = await fetch(`https://meme-api.com/gimme/${encodeURIComponent(sub)}/${count}`, {
          headers: { 'User-Agent': 'MemeHunter/1.0' },
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) return;
        const json = await res.json();
        for (const m of json.memes || []) {
          if (m.nsfw || !m.url) continue;
          const title = m.title || '';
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
    facebook: 'site:facebook.com OR "facebook comment"',
    tiktok: 'site:tiktok.com OR "tiktok comments"',
    x: 'site:x.com OR site:twitter.com',
    reddit: 'site:reddit.com',
    old_archive: 'site:knowyourmeme.com OR "classic meme"',
  };
  const eraHint = era === 'classic' ? '2010 2012 2015 classic' : '';
  const fullQuery = `${siteMap[platform] || ''} ${query || 'cursed funny meme screenshot'} ${eraHint}`.trim();
  const url = `https://www.bing.com/images/search?q=${encodeURIComponent(fullQuery)}&form=HDRSC3&first=1`;

  const out = [];
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return out;
    const html = await res.text();
    const matches = [...html.matchAll(/murl&quot;:&quot;(https?:\/\/[^&]+?)&quot;[^}]*?t&quot;:&quot;([^&]*?)&quot;/g)];
    for (const m of matches) {
      if (out.length >= limit) break;
      const imgUrl = decodeHtmlEntities(m[1]);
      if (isSpamUrl(imgUrl)) continue;
      const title = decodeHtmlEntities(m[2] || `${platform} meme`);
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

async function fetchArchiveOrg({ query, era, mediaType, limit }) {
  const out = [];
  const qText = (query || 'meme vine classic').replace(/[^\w\s-]/g, ' ').trim();
  const mt = mediaType === 'video' ? 'movies' : 'image';
  const yearFilter = era === 'classic' ? ' AND year:[2005 TO 2018]' : '';
  const fullQ = `(${qText}) AND mediatype:${mt}${yearFilter}`;
  const searchUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(fullQ)}&fl[]=identifier,title,mediatype,year&rows=${Math.min(12, limit + 4)}&output=json`;

  try {
    const res = await fetch(searchUrl, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return out;
    const json = await res.json();
    const docs = json?.response?.docs || [];

    await Promise.all(
      docs.slice(0, 6).map(async (doc) => {
        try {
          const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}/files`, {
            signal: AbortSignal.timeout(6000),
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
            title: doc.title || doc.identifier,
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
  const defaultQ = langMode === 'ph' ? 'pinoy funny viral meme video tagalog' : 'caldruki out of context memes';
  const eraHint = era === 'classic' ? (langMode === 'ph' ? 'classic throwback 2014 2017' : '2014 2016 vine compilation') : '';
  const fullQ = `${query || defaultQ} ${eraHint}`.trim();
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(fullQ)}`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(8000),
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
        score: 1000,
        era: era || 'any',
        durationSec,
        clipStart: 0,
        clipEnd: Math.min(12, durationSec),
      });
    }
  } catch {}
  return out;
}

async function fetchBingVideos({ query, platformHint = '', era, limit }) {
  const out = [];
  const hint = platformHint === 'tiktok' ? 'tiktok' : platformHint === 'facebook' ? 'facebook reels' : '';
  const eraHint = era === 'classic' ? 'classic throwback' : '';
  const fullQ = `${query} ${hint} ${eraHint}`.trim();
  const url = `https://www.bing.com/videos/search?q=${encodeURIComponent(fullQ)}&form=HDRSC4`;

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(8000),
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
      const title = decodeHtmlEntities(b[3] || 'Video Meme Clip');
      const ytMatch = vidUrl.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      const ttMatch = vidUrl.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/);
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
          subsource: 'TikTok Video',
          mediaType: 'video',
          videoProvider: 'tiktok',
          tiktokId: ttMatch[1],
          title,
          mediaUrl: vidUrl,
          thumbUrl,
          sourceUrl: vidUrl,
          score: 850,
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
          score: 700,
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

async function fetchDailymotionVideos({ query, limit, era }) {
  const out = [];
  const url = `https://api.dailymotion.com/videos?search=${encodeURIComponent(query)}&limit=${Math.min(10, limit)}&fields=id,title,duration,thumbnail_480_url,url`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return out;
    const json = await res.json();
    for (const v of json.list || []) {
      out.push({
        id: makeId('dm', v.id),
        platform: 'dailymotion',
        subsource: `Dailymotion (${Math.floor((v.duration || 60) / 60)}m)`,
        mediaType: 'video',
        videoProvider: 'dailymotion',
        dailymotionId: v.id,
        title: v.title || 'Pinoy Meme Video',
        mediaUrl: v.url,
        thumbUrl: v.thumbnail_480_url || '',
        sourceUrl: v.url,
        score: 550,
        era: era || 'any',
        durationSec: v.duration || 60,
        clipStart: 0,
        clipEnd: Math.min(12, v.duration || 60),
      });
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

function enrichCandidate(raw, humor, langMode) {
  const defaultLines = humor?.defaultLines || [
    { speaker: 'setup', preset: 'narrator_deadpan', text: raw.title || 'Caption...' },
    ...(langMode === 'ph' ? [] : [{ speaker: 'punchline', preset: 'squeaky_kid', text: 'Reply or twist...' }]),
  ];
  return {
    ...raw,
    langMode,
    editStyle: langMode === 'ph' ? 'pinoy_vid_cut' : 'caldruki_meme',
    archetype: humor?.id || (langMode === 'ph' ? 'pinoy_dogshow' : 'surreal_non_sequitur'),
    revealMode: raw.mediaType === 'video' ? 'video_clip' : humor?.defaultRevealMode || 'crop_reveal',
    formatTarget: 'both',
    reactionCutaway: 'none',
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
  langMode = 'en', // 'en' | 'ph'
  platforms = ['reddit', 'facebook', 'tiktok', 'x', 'old_archive'],
  era = 'any',
  mediaMode = 'images_then_video', // forced to 'videos_only' when langMode === 'ph'
  humor = null,
  limit = 16,
  excludeIds = new Set(),
} = {}) {
  const effectiveMediaMode = langMode === 'ph' ? 'videos_only' : mediaMode;
  const effectiveQuery = buildSearchTerm(query, humor, era, langMode);
  const rawImages = [];
  const rawVideos = [];
  const errors = [];

  if (effectiveMediaMode !== 'videos_only') {
    const tasks = [];
    for (const p of platforms) {
      if (['reddit', 'facebook', 'tiktok', 'x'].includes(p)) {
        tasks.push(
          fetchRedditMirrors({ platform: p, query, era, limit: Math.ceil(limit / 2), humor }).catch((e) =>
            errors.push(`${p}-mirror: ${e.message}`)
          )
        );
      }
      if (['facebook', 'tiktok', 'x', 'old_archive', 'reddit'].includes(p) && (query || p !== 'reddit')) {
        tasks.push(
          fetchBingImages({ platform: p, query: effectiveQuery, era, limit: 6 }).catch((e) =>
            errors.push(`${p}-web: ${e.message}`)
          )
        );
      }
      if (p === 'old_archive') {
        tasks.push(
          fetchArchiveOrg({ query: query || humor?.keywords?.[0] || 'rage comic classic meme', era: 'classic', mediaType: 'image', limit: 6 }).catch(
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
    const vTasks = [
      fetchYouTubeClips({ query: effectiveQuery, era, limit: 8, langMode }),
      fetchBingVideos({ query: effectiveQuery, platformHint: platforms.includes('tiktok') ? 'tiktok' : '', era, limit: 6 }),
    ];
    if (langMode === 'ph' || platforms.includes('facebook')) {
      vTasks.push(fetchBingVideos({ query: effectiveQuery, platformHint: 'facebook', era, limit: 4 }));
      vTasks.push(fetchDailymotionVideos({ query: effectiveQuery, limit: 4, era }));
    }
    if (platforms.includes('old_archive') || era === 'classic') {
      vTasks.push(
        fetchArchiveOrg({
          query: langMode === 'ph' ? 'filipino meme funny' : query || 'vine meme compilation',
          era,
          mediaType: 'video',
          limit: 4,
        })
      );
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
    items: combined.map((r) => enrichCandidate(r, humor, langMode)),
    imageCount: dedupedImages.length,
    videoCount: dedupedVideos.length,
    videoFallbackTriggered,
    errors,
  };
}
