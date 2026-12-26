import crypto from 'node:crypto';
import { readData, writeMultipleData } from '../lib/store.js';
import { touchActiveEpisodeOnStore } from '../lib/episodes.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function makeId(seed) {
  return `link_${crypto.createHash('md5').update(String(seed)).digest('hex').slice(0, 10)}`;
}

function normalizeUrlInput(raw = '') {
  const txt = String(raw || '').trim();
  const match = txt.match(/https?:\/\/[^\s<>"']+/i);
  if (match) return match[0].replace(/[),.;]+$/, '');
  if (/^(?:www\.|m\.|vt\.|vm\.)?(?:youtube\.com|youtu\.be|tiktok\.com|instagram\.com|facebook\.com|fb\.watch|x\.com|twitter\.com|reddit\.com|redd\.it|i\.redd\.it|v\.redd\.it|dailymotion\.com|imgur\.com)\//i.test(txt)) {
    return `https://${txt.split(/\s+/)[0]}`;
  }
  return txt;
}

function decodeHtmlEntities(str = '') {
  return String(str)
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&#x27;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)));
}

function decodeJsonEscapes(str = '') {
  return String(str).replace(/\\u0026/gi, '&').replace(/\\\//g, '/').replace(/\\"/g, '"');
}

function extractMetaTags(html = '') {
  const pick = (rx) => decodeHtmlEntities(html.match(rx)?.[1] || '').trim();
  const ogTitle =
    pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    pick(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i) ||
    pick(/<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)["']/i) ||
    pick(/<title>([^<]+)<\/title>/i);
  const ogImage =
    pick(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
    pick(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
    pick(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
  const ogVideo =
    pick(/<meta[^>]+property=["']og:video(?::secure_url|:url)?["'][^>]+content=["']([^"']+)["']/i) ||
    pick(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:video(?::secure_url|:url)?["']/i) ||
    pick(/<meta[^>]+name=["']twitter:player:stream["'][^>]+content=["']([^"']+)["']/i);
  return {
    title: ogTitle && !/^(log in|login|sign up|instagram|tiktok - make your day|x|vxreddit|rxddit|reddit)$/i.test(ogTitle) ? ogTitle.slice(0, 140) : '',
    image: /^https?:\/\//i.test(ogImage) ? ogImage : '',
    video: /^https?:\/\//i.test(ogVideo) ? ogVideo : '',
  };
}

async function resolveRedirectIfShort(url) {
  const isShort = /(?:vt|vm)\.tiktok\.com|tiktok\.com\/t\/|fb\.watch|fb\.me|facebook\.com\/share\/|instagram\.com\/share\/|reddit\.com\/r\/[^/]+\/s\/|redd\.it\/|v\.redd\.it\/|t\.co\/|bit\.ly\//i.test(url);
  if (!isShort) return url;
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(4000),
    });
    return res.url || url;
  } catch {
    return url;
  }
}

function detectStaticLinkMetadata(rawUrl) {
  const url = rawUrl.trim();
  const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (ytMatch) {
    return {
      platform: 'youtube',
      subsource: 'Pasted Link (YouTube)',
      mediaType: 'video',
      videoProvider: 'youtube',
      youtubeId: ytMatch[1],
      thumbUrl: `https://i.ytimg.com/vi/${ytMatch[1]}/hqdefault.jpg`,
    };
  }

  const ttMatch = url.match(/tiktok\.com\/(?:@[^/?#]+\/video\/|v\/|embed\/v2\/)(\d+)/);
  if (ttMatch || /tiktok\.com/i.test(url)) {
    return {
      platform: 'tiktok',
      subsource: 'Pasted Link (TikTok)',
      mediaType: 'video',
      videoProvider: ttMatch ? 'tiktok' : 'external',
      ...(ttMatch ? { tiktokId: ttMatch[1] } : {}),
      thumbUrl: '',
    };
  }

  const igMatch = url.match(/instagram\.com\/(reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i);
  if (igMatch || /instagram\.com/i.test(url)) {
    const rawKind = igMatch?.[1]?.toLowerCase() || 'reel';
    const igKind = rawKind === 'reels' ? 'reel' : rawKind;
    const igId = igMatch?.[2] || '';
    return {
      platform: 'instagram',
      subsource: 'Pasted Link (Instagram)',
      mediaType: 'video',
      videoProvider: igId ? 'instagram' : 'external',
      ...(igId ? { instagramId: igId, instagramKind: igKind } : {}),
      thumbUrl: '',
    };
  }

  const dmMatch = url.match(/dailymotion\.com\/video\/([a-zA-Z0-9]+)/);
  if (dmMatch) {
    return {
      platform: 'dailymotion',
      subsource: 'Pasted Link (Dailymotion)',
      mediaType: 'video',
      videoProvider: 'dailymotion',
      dailymotionId: dmMatch[1],
      thumbUrl: '',
    };
  }

  const xMatch = url.match(/(?:x\.com|twitter\.com)\/([^/?#]+)\/status\/(\d+)/i);
  if (xMatch || /(?:^|\.)(?:x|twitter)\.com/i.test(url)) {
    return {
      platform: 'x',
      subsource: 'Pasted Link (X/Twitter)',
      mediaType: 'video',
      videoProvider: xMatch ? 'twitter' : 'external',
      ...(xMatch ? { tweetUser: xMatch[1], tweetId: xMatch[2] } : {}),
      thumbUrl: '',
    };
  }

  if (/facebook\.com|fb\.watch/i.test(url)) {
    const isPhotoPost = /\/(?:photo|photos|permalink\.php|story\.php)/i.test(url) && !/\/reel|\/videos|\/watch/i.test(url);
    return {
      platform: 'facebook',
      subsource: 'Pasted Link (Facebook)',
      mediaType: 'video',
      videoProvider: 'facebook',
      embedUrl: isPhotoPost
        ? `https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(url)}&show_text=true&width=500`
        : `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false&t=0`,
      thumbUrl: '',
    };
  }

  if (/i\.redd\.it|preview\.redd\.it/i.test(url)) {
    return {
      platform: 'reddit',
      subsource: 'Pasted Reddit Image',
      mediaType: 'image',
      thumbUrl: url,
    };
  }

  if (/v\.redd\.it/i.test(url)) {
    return {
      platform: 'reddit',
      subsource: 'Pasted Reddit Video',
      mediaType: 'video',
      videoProvider: 'direct_mp4',
      thumbUrl: '',
    };
  }

  if (/reddit\.com|redd\.it/i.test(url)) {
    let embedUrl = '';
    try {
      const uObj = new URL(url);
      if (/\/comments\/|\/video\//i.test(uObj.pathname)) {
        embedUrl = `https://embed.reddit.com${uObj.pathname}?embed=true&theme=dark`;
      }
    } catch {}
    return {
      platform: 'reddit',
      subsource: 'Pasted Link (Reddit)',
      mediaType: 'video',
      videoProvider: embedUrl ? 'reddit' : 'external',
      ...(embedUrl ? { embedUrl } : {}),
      thumbUrl: '',
    };
  }

  if (/\.(png|jpe?g|webp|gif|avif)(?:$|\?)/i.test(url) || /[?&]format=(jpg|jpeg|png|webp)/i.test(url)) {
    return {
      platform: 'reddit',
      subsource: 'Pasted Image Link',
      mediaType: 'image',
      thumbUrl: url,
    };
  }

  if (/\.(mp4|webm|mov|m4v)(?:$|\?)/i.test(url)) {
    return {
      platform: 'video',
      subsource: 'Pasted MP4 Link',
      mediaType: 'video',
      videoProvider: 'direct_mp4',
      thumbUrl: '',
    };
  }

  return {
    platform: 'video',
    subsource: 'Pasted Link',
    mediaType: 'video',
    videoProvider: 'external',
    thumbUrl: '',
  };
}

async function resolveInstagramDetails(url, meta) {
  if (!meta.instagramId) return { meta, title: '' };
  try {
    const res = await fetch(`https://www.instagram.com/${meta.instagramKind || 'reel'}/${meta.instagramId}/embed/captioned/`, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return { meta, title: '' };
    const html = await res.text();
    const rawVid = html.match(/"video_url":"(https?:[^"]+)"/)?.[1];
    const rawImg = html.match(/"(?:thumbnail_src|display_url)":"(https?:[^"]+)"/)?.[1];
    const rawCap = html.match(/class="Caption"[^>]*>.*?<br\s*\/?>([^<]+)/s)?.[1] || '';
    const videoUrl = rawVid ? decodeJsonEscapes(rawVid) : '';
    const imageUrl = rawImg ? decodeJsonEscapes(rawImg) : '';
    const cleanTitle = decodeHtmlEntities(rawCap).replace(/\s+/g, ' ').trim().slice(0, 120);

    if (videoUrl) {
      return {
        meta: {
          ...meta,
          mediaType: 'video',
          videoProvider: 'direct_mp4',
          resolvedMediaUrl: videoUrl,
          fallbackVideoProvider: 'instagram',
          ...(imageUrl ? { thumbUrl: imageUrl } : {}),
        },
        title: cleanTitle,
      };
    }
    if (meta.instagramKind === 'p' && imageUrl) {
      return {
        meta: {
          ...meta,
          mediaType: 'image',
          videoProvider: undefined,
          resolvedMediaUrl: imageUrl,
          thumbUrl: imageUrl,
        },
        title: cleanTitle,
      };
    }
    return {
      meta: { ...meta, ...(imageUrl ? { thumbUrl: imageUrl } : {}) },
      title: cleanTitle,
    };
  } catch {
    return { meta, title: '' };
  }
}

async function resolveTikTokDetails(url, meta) {
  const [tikwmRes, oembedRes] = await Promise.allSettled([
    fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(4000),
    }).then((r) => (r.ok ? r.json() : null)),
    fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, {
      signal: AbortSignal.timeout(3000),
    }).then((r) => (r.ok ? r.json() : null)),
  ]);

  const tw = tikwmRes.status === 'fulfilled' ? tikwmRes.value?.data : null;
  const oe = oembedRes.status === 'fulfilled' ? oembedRes.value : null;
  const playUrl = tw?.play && /^https?:\/\//i.test(tw.play) ? tw.play : '';
  const coverUrl = (tw?.cover && /^https?:\/\//i.test(tw.cover) ? tw.cover : '') || oe?.thumbnail_url || '';
  const title = String(tw?.title || (oe?.title && !/^TikTok/i.test(oe.title) ? oe.title : '') || '').trim().slice(0, 140);
  const tiktokId = meta.tiktokId || tw?.id || oe?.embed_product_id || '';

  if (playUrl) {
    return {
      meta: {
        ...meta,
        ...(tiktokId ? { tiktokId: String(tiktokId) } : {}),
        mediaType: 'video',
        videoProvider: 'direct_mp4',
        resolvedMediaUrl: playUrl,
        ...(tiktokId ? { fallbackVideoProvider: 'tiktok' } : {}),
        ...(coverUrl ? { thumbUrl: coverUrl } : {}),
      },
      title,
    };
  }
  return {
    meta: {
      ...meta,
      ...(tiktokId ? { tiktokId: String(tiktokId), videoProvider: 'tiktok' } : {}),
      ...(coverUrl ? { thumbUrl: coverUrl } : {}),
    },
    title,
  };
}

async function resolveXTwitterDetails(meta) {
  if (!meta.tweetId) return { meta, title: '' };
  try {
    const res = await fetch(`https://api.fxtwitter.com/${encodeURIComponent(meta.tweetUser || 'i')}/status/${meta.tweetId}`, {
      headers: { 'User-Agent': 'MemeHunter/1.0' },
      signal: AbortSignal.timeout(3800),
    });
    if (!res.ok) return { meta, title: '' };
    const json = await res.json();
    const tw = json?.tweet;
    if (!tw) return { meta, title: '' };
    const title = String(tw.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    const vid = tw.media?.videos?.[0];
    const photo = tw.media?.photos?.[0];
    if (vid?.url) {
      return {
        meta: {
          ...meta,
          mediaType: 'video',
          videoProvider: 'direct_mp4',
          resolvedMediaUrl: vid.url,
          fallbackVideoProvider: 'twitter',
          thumbUrl: vid.thumbnail_url || '',
        },
        title,
      };
    }
    if (photo?.url) {
      return {
        meta: {
          ...meta,
          mediaType: 'image',
          videoProvider: undefined,
          resolvedMediaUrl: photo.url,
          thumbUrl: photo.url,
        },
        title,
      };
    }
    return { meta, title };
  } catch {
    return { meta, title: '' };
  }
}

async function resolveRedditDetails(url, meta) {
  if (meta.mediaType === 'image') return { meta, title: '' };
  let pathname = '';
  try {
    pathname = new URL(url).pathname;
  } catch {}

  const [vxRes, oeRes] = await Promise.allSettled([
    pathname && pathname !== '/'
      ? fetch(`https://vxreddit.com${pathname}`, {
          redirect: 'follow',
          headers: { 'User-Agent': 'TelegramBot (like TwitterBot)' },
          signal: AbortSignal.timeout(4200),
        }).then(async (r) => (r.ok ? { html: await r.text(), finalUrl: r.url } : null))
      : Promise.resolve(null),
    fetch(`https://www.reddit.com/oembed?url=${encodeURIComponent(url)}`, {
      headers: { 'User-Agent': 'MemeHunter/1.0' },
      signal: AbortSignal.timeout(3000),
    }).then((r) => (r.ok ? r.json() : null)),
  ]);

  const vxVal = vxRes.status === 'fulfilled' ? vxRes.value : null;
  const oeVal = oeRes.status === 'fulfilled' ? oeRes.value : null;
  const tags = vxVal?.html ? extractMetaTags(vxVal.html) : { title: '', image: '', video: '' };
  const title = tags.title || oeVal?.title || '';

  // Also extract canonical /comments/ path from oEmbed blockquote if link was a /s/ or redd.it shortlink
  let embedUrl = meta.embedUrl || '';
  if (!embedUrl && oeVal?.html) {
    const hrefMatch = oeVal.html.match(/href=["'](https?:\/\/www\.reddit\.com\/r\/[^"']+\/comments\/[^"']+)["']/i)?.[1];
    if (hrefMatch) {
      try {
        embedUrl = `https://embed.reddit.com${new URL(hrefMatch).pathname}?embed=true&theme=dark`;
      } catch {}
    }
  }

  if (tags.video) {
    return {
      meta: {
        ...meta,
        mediaType: 'video',
        videoProvider: 'direct_mp4',
        resolvedMediaUrl: tags.video,
        ...(embedUrl ? { embedUrl, fallbackVideoProvider: 'reddit' } : {}),
        ...(tags.image ? { thumbUrl: tags.image } : {}),
      },
      title,
    };
  }

  if (tags.image) {
    return {
      meta: {
        ...meta,
        mediaType: 'image',
        videoProvider: undefined,
        resolvedMediaUrl: tags.image,
        thumbUrl: tags.image,
        ...(embedUrl ? { embedUrl } : {}),
      },
      title,
    };
  }

  if (embedUrl) {
    return {
      meta: {
        ...meta,
        mediaType: 'video',
        videoProvider: 'reddit',
        embedUrl,
      },
      title,
    };
  }

  return { meta, title };
}

async function resolveGenericOrSocialFallback(url, meta) {
  try {
    if (meta.platform === 'youtube') {
      const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, {
        signal: AbortSignal.timeout(3000),
      });
      if (r.ok) {
        const j = await r.json();
        return { meta, title: j.title || '' };
      }
      return { meta, title: '' };
    }

    if (meta.platform === 'reddit' && meta.videoProvider === 'external') {
      const r = await fetch(`https://www.reddit.com/oembed?url=${encodeURIComponent(url)}`, {
        headers: { 'User-Agent': 'MemeHunter/1.0' },
        signal: AbortSignal.timeout(3000),
      });
      if (r.ok) {
        const j = await r.json();
        const thumb = j.thumbnail_url || '';
        const isDirectImg = /\.(png|jpe?g|webp|gif)(?:$|\?)/i.test(thumb);
        return {
          meta: {
            ...meta,
            ...(isDirectImg ? { mediaType: 'image', videoProvider: undefined, resolvedMediaUrl: thumb } : {}),
            ...(thumb ? { thumbUrl: thumb } : {}),
          },
          title: j.title || '',
        };
      }
    }

    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return { meta, title: '' };
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.startsWith('image/')) {
      return {
        meta: { ...meta, mediaType: 'image', videoProvider: undefined, resolvedMediaUrl: res.url || url, thumbUrl: res.url || url },
        title: '',
      };
    }
    if (ctype.startsWith('video/')) {
      return {
        meta: { ...meta, mediaType: 'video', videoProvider: 'direct_mp4', resolvedMediaUrl: res.url || url },
        title: '',
      };
    }
    if (!ctype.includes('html')) return { meta, title: '' };

    const html = (await res.text()).slice(0, 32000);
    const tags = extractMetaTags(html);
    if (meta.videoProvider === 'external') {
      if (tags.video) {
        return {
          meta: {
            ...meta,
            mediaType: 'video',
            videoProvider: /\.mp4(?:\?|$)/i.test(tags.video) ? 'direct_mp4' : 'external',
            resolvedMediaUrl: /\.mp4(?:\?|$)/i.test(tags.video) ? tags.video : url,
            ...(tags.image ? { thumbUrl: tags.image } : {}),
          },
          title: tags.title,
        };
      }
      if (tags.image) {
        return {
          meta: {
            ...meta,
            mediaType: 'image',
            videoProvider: undefined,
            resolvedMediaUrl: tags.image,
            thumbUrl: tags.image,
          },
          title: tags.title,
        };
      }
    }
    return {
      meta: { ...meta, ...(tags.image && !meta.thumbUrl ? { thumbUrl: tags.image } : {}) },
      title: tags.title,
    };
  } catch {
    return { meta, title: '' };
  }
}

async function resolveLinkFull(rawInput) {
  const cleanUrl = normalizeUrlInput(rawInput);
  const canonicalUrl = await resolveRedirectIfShort(cleanUrl);
  const baseMeta = detectStaticLinkMetadata(canonicalUrl);

  let resolved;
  if (baseMeta.platform === 'tiktok') resolved = await resolveTikTokDetails(canonicalUrl, baseMeta);
  else if (baseMeta.platform === 'instagram') resolved = await resolveInstagramDetails(canonicalUrl, baseMeta);
  else if (baseMeta.platform === 'x') resolved = await resolveXTwitterDetails(baseMeta);
  else if (baseMeta.platform === 'reddit') resolved = await resolveRedditDetails(canonicalUrl, baseMeta);
  else resolved = await resolveGenericOrSocialFallback(canonicalUrl, baseMeta);

  return {
    canonicalUrl,
    meta: resolved.meta,
    detectedTitle: resolved.title || '',
  };
}

function normWatermarkList(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((w) => w && w.box && Number(w.box.w) > 0 && Number(w.box.h) > 0)
    .map((w, idx) => ({
      id: w.id || `wm_${idx + 1}`,
      scope: w.scope === 'splice' ? 'splice' : 'whole',
      blendMode: w.blendMode || 'delogo_inpaint',
      box: {
        x: Math.max(0, Math.min(99, Number(w.box.x || 0))),
        y: Math.max(0, Math.min(99, Number(w.box.y || 0))),
        w: Math.max(1, Math.min(100, Number(w.box.w || 5))),
        h: Math.max(1, Math.min(100, Number(w.box.h || 5))),
      },
      points: Array.isArray(w.points) ? w.points.slice(0, 120) : [],
    }));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const url = normalizeUrlInput(body.url || '');
    if (!url || !/^https?:\/\//i.test(url)) {
      return res.status(400).json({ error: 'Valid http(s) URL is required' });
    }

    const { canonicalUrl, meta, detectedTitle } = await resolveLinkFull(url);

    // Quick inspect mode so the Studio can preview + auto-fill title before saving
    if (body.action === 'inspect') {
      return res.status(200).json({ ok: true, canonicalUrl, meta, detectedTitle });
    }

    const langMode = body.langMode === 'ph' ? 'ph' : 'en';
    const destination = body.destination === 'queue' ? 'queue' : 'approved';
    const title = String(body.title || '').trim() || detectedTitle || `Pasted ${meta.platform} find`;

    const id = makeId(`${langMode}_${canonicalUrl}`);
    const rawSplices = Array.isArray(body.splices) && body.splices.length ? body.splices : null;
    const clipStart = Math.max(0, Number(rawSplices ? rawSplices[0].start : body.clipStart || 0));
    const clipEnd = Math.max(clipStart + 1, Number(rawSplices ? rawSplices[0].end : body.clipEnd || 15));

    const splices = rawSplices
      ? rawSplices.map((s, idx) => ({
          id: s.id || `sp_${idx + 1}`,
          start: Math.max(0, Number(s.start || 0)),
          end: Math.max(Number(s.start || 0) + 1, Number(s.end || 15)),
          role: String(s.role || 'main'),
          muteAudio: Boolean(s.muteAudio),
          crop: {
            top: Math.max(0, Math.min(45, Number(s.crop?.top || 0))),
            right: Math.max(0, Math.min(45, Number(s.crop?.right || 0))),
            bottom: Math.max(0, Math.min(45, Number(s.crop?.bottom || 0))),
            left: Math.max(0, Math.min(45, Number(s.crop?.left || 0))),
          },
          watermarks: normWatermarkList(s.watermarks),
          note: String(s.note || '').trim(),
        }))
      : meta.mediaType === 'video'
      ? [{ id: 'sp_1', start: clipStart, end: clipEnd, role: 'main', muteAudio: false, crop: { top: 0, right: 0, bottom: 0, left: 0 }, watermarks: [], note: '' }]
      : [];

    const userComment = String(body.userComment || '').trim();
    const customLines = Array.isArray(body.lines) && body.lines.length ? body.lines : null;
    const playableUrl = meta.resolvedMediaUrl || canonicalUrl;

    const item = {
      id,
      ...meta,
      ...(body.mediaTypeOverride ? { mediaType: body.mediaTypeOverride } : {}),
      langMode,
      editStyle: langMode === 'ph' ? 'pinoy_vid_cut' : 'caldruki_meme',
      addedByLink: true,
      title,
      mediaUrl: playableUrl,
      sourceUrl: canonicalUrl,
      score: 9999,
      era: 'any',
      archetype: body.archetype || (langMode === 'ph' ? 'pinoy_kanto_random' : 'surreal_non_sequitur'),
      revealMode: body.revealMode || (meta.mediaType === 'video' ? 'video_clip' : 'crop_reveal'),
      formatTarget: body.formatTarget || 'both',
      reactionCutaway: body.reactionCutaway || 'none',
      cutawayPlacement: body.cutawayPlacement || 'after_punchline',
      transitionStyle: body.transitionStyle || (langMode === 'ph' ? 'hard_cut' : 'smpte_static'),
      captionStyle: body.captionStyle || (langMode === 'ph' ? 'pinoy_bold_stroke' : 'caldruki_clean'),
      cropMode: body.cropMode || 'full',
      watermarks: normWatermarkList(body.watermarks),
      fxTags: Array.isArray(body.fxTags) ? body.fxTags : [],
      sfxTags: Array.isArray(body.sfxTags) ? body.sfxTags : [],
      playbackRate: Number(body.playbackRate || 1),
      userComment,
      ...(meta.mediaType === 'video' ? { clipStart, clipEnd, splices, durationSec: Math.max(60, clipEnd) } : {}),
      lines: customLines || (userComment
        ? [{ speaker: 'instruction', preset: 'narrator_deadpan', text: userComment }]
        : [{ speaker: 'setup', preset: 'narrator_deadpan', text: title }]),
      fetchedAt: new Date().toISOString(),
    };

    if (destination === 'queue') {
      const queue = await readData('candidates', []);
      const nextQueue = [item, ...queue.filter((x) => x.id !== id)];
      await writeMultipleData({ candidates: nextQueue }, `feat(link:${langMode}): queue pasted link ${id}`);
      return res.status(200).json({ ok: true, item, destination });
    }

    const approvedKey = langMode === 'ph' ? 'approved-pinoy' : 'approved-memes';
    const [approved, decisions, rawEpisodes] = await Promise.all([
      readData(approvedKey, []),
      readData('decisions', { approvedIds: [], declinedIds: [] }),
      readData('episodes', null),
    ]);

    item.approvedAt = new Date().toISOString();
    item.status = 'approved_for_edit';

    const nextApproved = [item, ...approved.filter((x) => x.id !== id)];
    decisions.approvedIds = decisions.approvedIds || [];
    if (!decisions.approvedIds.includes(id)) decisions.approvedIds.push(id);
    const nextEpisodes = touchActiveEpisodeOnStore(rawEpisodes, langMode, nextApproved);

    await writeMultipleData(
      { [approvedKey]: nextApproved, decisions, episodes: nextEpisodes },
      `feat(link:${langMode}): save pasted link ${id} to ${approvedKey}`
    );

    return res.status(200).json({ ok: true, item, destination, episodes: nextEpisodes });
  } catch (err) {
    return res.status(err.code === 'READONLY_CLOUD' ? 409 : 500).json({ error: err.message, code: err.code });
  }
}
