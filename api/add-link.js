import crypto from 'node:crypto';
import { readData, writeMultipleData } from '../lib/store.js';
import { touchActiveEpisodeOnStore } from '../lib/episodes.js';

function makeId(seed) {
  return `link_${crypto.createHash('md5').update(String(seed)).digest('hex').slice(0, 10)}`;
}

function detectLinkMetadata(rawUrl) {
  const url = rawUrl.trim();
  const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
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

  const ttMatch = url.match(/tiktok\.com\/(?:@[^/]+\/video\/|v\/)(\d+)/);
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

  if (/\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(url)) {
    return {
      platform: 'reddit',
      subsource: 'Pasted Image Link',
      mediaType: 'image',
      thumbUrl: url,
    };
  }

  if (/\.(mp4|webm|mov)(\?.*)?$/i.test(url)) {
    return {
      platform: 'video',
      subsource: 'Pasted MP4 Link',
      mediaType: 'video',
      videoProvider: 'direct_mp4',
      thumbUrl: '',
    };
  }

  if (/facebook\.com|fb\.watch/i.test(url)) {
    return {
      platform: 'facebook',
      subsource: 'Pasted Link (Facebook)',
      mediaType: 'video',
      videoProvider: 'external',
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

  if (/x\.com|twitter\.com/i.test(url)) {
    return {
      platform: 'x',
      subsource: 'Pasted Link (X/Twitter)',
      mediaType: 'video',
      videoProvider: 'external',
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

async function fetchOEmbedTitle(url, provider) {
  try {
    let ep = null;
    if (provider === 'youtube') ep = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    else if (provider === 'tiktok') ep = `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`;
    if (ep) {
      const res = await fetch(ep, { signal: AbortSignal.timeout(2500) });
      if (!res.ok) return null;
      const json = await res.json();
      return json.title || null;
    }
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MemeHunter/1.0)' },
      signal: AbortSignal.timeout(2800),
    });
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 24000);
    const og =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<title>([^<]+)<\/title>/i)?.[1];
    return og ? og.replace(/\s+/g, ' ').trim().slice(0, 140) : null;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const url = String(body.url || '').trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      return res.status(400).json({ error: 'Valid http(s) URL is required' });
    }

    const meta = detectLinkMetadata(url);

    // Quick inspect mode so the Paste Link Studio can preview + auto-fill title before saving
    if (body.action === 'inspect') {
      const detectedTitle = (await fetchOEmbedTitle(url, meta.videoProvider)) || '';
      return res.status(200).json({ ok: true, meta, detectedTitle });
    }

    const langMode = body.langMode === 'ph' ? 'ph' : 'en';
    const destination = body.destination === 'queue' ? 'queue' : 'approved';

    let title = String(body.title || '').trim();
    if (!title) {
      title = (await fetchOEmbedTitle(url, meta.videoProvider)) || `Pasted ${meta.platform} find`;
    }

    const id = makeId(`${langMode}_${url}`);
    const rawSplices = Array.isArray(body.splices) && body.splices.length ? body.splices : null;
    const clipStart = Math.max(0, Number(rawSplices ? rawSplices[0].start : body.clipStart || 0));
    const clipEnd = Math.max(clipStart + 1, Number(rawSplices ? rawSplices[0].end : body.clipEnd || 15));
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

    const item = {
      id,
      ...meta,
      ...(body.mediaTypeOverride ? { mediaType: body.mediaTypeOverride } : {}),
      langMode,
      editStyle: langMode === 'ph' ? 'pinoy_vid_cut' : 'caldruki_meme',
      addedByLink: true,
      title,
      mediaUrl: url,
      sourceUrl: url,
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
