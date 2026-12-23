import { huntMemes } from '../lib/search.js';
import { readData, writeData } from '../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const langMode = body.langMode === 'ph' ? 'ph' : 'en';
    const phLang = ['mix', 'tagalog', 'bisaya'].includes(body.phLang) ? body.phLang : 'mix';

    const [humors, queue, decisions] = await Promise.all([
      readData('humors', []),
      readData('candidates', []),
      readData('decisions', { approvedIds: [], declinedIds: [] }),
    ]);

    const humor = body.humorId ? humors.find((h) => h.id === body.humorId) || null : null;
    const defaultPlatforms =
      langMode === 'ph'
        ? ['video', 'tiktok', 'instagram', 'facebook', 'old_archive']
        : ['reddit', 'facebook', 'tiktok', 'instagram', 'x', 'old_archive'];

    const platforms = Array.isArray(body.platforms) && body.platforms.length
      ? body.platforms
      : humor?.platforms || defaultPlatforms;

    const excludeIds = new Set([
      ...queue.map((x) => x.id),
      ...(decisions.approvedIds || []),
      ...(decisions.declinedIds || []),
    ]);

    const result = await huntMemes({
      query: body.query || '',
      langMode,
      phLang,
      platforms,
      era: body.era || humor?.era || 'any',
      mediaMode: langMode === 'ph' ? 'videos_only' : body.mediaMode || 'images_then_video',
      humor,
      limit: Math.min(30, Math.max(4, Number(body.limit || 14))),
      excludeIds,
    });

    const nextQueue = [...result.items, ...queue].slice(0, 200);
    let persisted = true;
    let persistNote = '';
    try {
      await writeData('candidates', nextQueue, `chore(hunt:${langMode}): add ${result.items.length} candidates`);
    } catch (e) {
      if (e.code === 'READONLY_CLOUD') {
        persisted = false;
        persistNote = e.message;
      } else {
        throw e;
      }
    }

    return res.status(200).json({
      langMode,
      phLang,
      addedCount: result.items.length,
      imageCount: result.imageCount,
      videoCount: result.videoCount,
      videoFallbackTriggered: result.videoFallbackTriggered,
      totalPending: nextQueue.length,
      addedItems: result.items,
      persisted,
      persistNote,
      errors: result.errors,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
