import { readData, writeMultipleData } from '../lib/store.js';
import {
  buildEpisodeName,
  generateEpisodeSummary,
  getNextEpisodeNumber,
  normalizeEpisodesStore,
} from '../lib/episodes.js';

function saveTrackActiveEpisode(track, approvedList, langMode, customSummary) {
  const now = new Date().toISOString();
  const active = track.activeEpisode;
  const targetNum =
    active && track.savedEpisodes.some((e) => e.id === active.id)
      ? active.number
      : getNextEpisodeNumber(track);

  const summary = customSummary
    ? String(customSummary).trim()
    : generateEpisodeSummary(approvedList, langMode);

  const name = buildEpisodeName(targetNum, summary);
  const spliceCount = approvedList.reduce(
    (acc, it) => acc + (Array.isArray(it.splices) && it.splices.length ? it.splices.length : 1),
    0
  );

  const episodeRecord = {
    id: active?.id && track.savedEpisodes.some((e) => e.id === active.id) ? active.id : `ep_${langMode}_${targetNum}`,
    number: targetNum,
    langMode,
    summary,
    customSummary: Boolean(customSummary),
    name,
    itemCount: approvedList.length,
    spliceCount,
    items: approvedList,
    createdAt: active?.createdAt || now,
    savedAt: now,
    updatedAt: now,
    ...(active?.directionNote ? { directionNote: active.directionNote } : {}),
  };

  const existingIdx = track.savedEpisodes.findIndex((e) => e.id === episodeRecord.id || e.number === targetNum);
  if (existingIdx >= 0) {
    track.savedEpisodes[existingIdx] = episodeRecord;
  } else {
    track.savedEpisodes.push(episodeRecord);
  }
  track.savedEpisodes.sort((a, b) => a.number - b.number);

  track.activeEpisode = {
    id: episodeRecord.id,
    number: targetNum,
    langMode,
    summary,
    customSummary: Boolean(customSummary),
    name,
    saved: true,
    dirty: false,
    itemCount: approvedList.length,
    spliceCount,
    createdAt: episodeRecord.createdAt,
    updatedAt: now,
    ...(episodeRecord.directionNote ? { directionNote: episodeRecord.directionNote } : {}),
  };

  return episodeRecord;
}

function createFreshActiveEpisode(track, langMode) {
  const now = new Date().toISOString();
  const nextNum = getNextEpisodeNumber(track);
  const summary = langMode === 'ph' ? 'Pinoy Compilation Draft' : 'Compilation Draft';
  return {
    id: `ep_${langMode}_${nextNum}`,
    number: nextNum,
    langMode,
    summary,
    customSummary: false,
    name: buildEpisodeName(nextNum, summary),
    saved: false,
    dirty: false,
    itemCount: 0,
    spliceCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const { action, langMode: rawMode, customSummary, episodeId } = body;
    const langMode = rawMode === 'ph' ? 'ph' : 'en';
    const approvedKey = langMode === 'ph' ? 'approved-pinoy' : 'approved-memes';

    const [rawEpisodes, approvedList] = await Promise.all([
      readData('episodes', null),
      readData(approvedKey, []),
    ]);

    const store = normalizeEpisodesStore(rawEpisodes);
    const track = store[langMode];
    const now = new Date().toISOString();

    if (action === 'start_first') {
      track.hasStartedOnce = true;
      if (!track.activeEpisode) {
        const num = getNextEpisodeNumber(track);
        const summary = generateEpisodeSummary(approvedList, langMode);
        track.activeEpisode = {
          id: `ep_${langMode}_${num}`,
          number: num,
          langMode,
          summary,
          customSummary: false,
          name: buildEpisodeName(num, summary),
          saved: false,
          dirty: approvedList.length > 0,
          itemCount: approvedList.length,
          spliceCount: approvedList.reduce((a, it) => a + (it.splices?.length || 1), 0),
          createdAt: now,
          updatedAt: now,
        };
      }
      await writeMultipleData({ episodes: store }, `feat(episodes:${langMode}): start episode ${track.activeEpisode.number}`);
      return res.status(200).json({ ok: true, episodes: store, approvedList });
    }

    if (action === 'save_episode') {
      if (!approvedList.length) {
        return res.status(400).json({ error: 'Approve at least 1 clip before saving this episode.' });
      }
      track.hasStartedOnce = true;
      const saved = saveTrackActiveEpisode(track, approvedList, langMode, customSummary);
      await writeMultipleData(
        { episodes: store },
        `feat(episodes:${langMode}): save ${saved.name}`
      );
      return res.status(200).json({ ok: true, episodes: store, savedEpisode: saved });
    }

    if (action === 'rename_episode') {
      const nextSummary = String(customSummary || '').trim();
      if (!nextSummary) return res.status(400).json({ error: 'Summary is required' });
      if (episodeId) {
        const ep = track.savedEpisodes.find((e) => e.id === episodeId);
        if (!ep) return res.status(404).json({ error: 'Episode not found' });
        ep.summary = nextSummary;
        ep.customSummary = true;
        ep.name = buildEpisodeName(ep.number, nextSummary);
        ep.updatedAt = now;
        if (track.activeEpisode?.id === episodeId) {
          track.activeEpisode.summary = nextSummary;
          track.activeEpisode.customSummary = true;
          track.activeEpisode.name = ep.name;
        }
      } else if (track.activeEpisode) {
        track.activeEpisode.summary = nextSummary;
        track.activeEpisode.customSummary = true;
        track.activeEpisode.name = buildEpisodeName(track.activeEpisode.number, nextSummary);
        track.activeEpisode.updatedAt = now;
      }
      await writeMultipleData({ episodes: store }, `chore(episodes:${langMode}): rename episode`);
      return res.status(200).json({ ok: true, episodes: store });
    }

    if (action === 'start_new') {
      // resolution: 'save_then_new' | 'discard_then_new' | 'normal'
      const resolution = body.resolution || 'normal';
      track.hasStartedOnce = true;

      if (resolution === 'save_then_new' && approvedList.length > 0) {
        saveTrackActiveEpisode(track, approvedList, langMode, customSummary);
      }

      // Fresh episode always computes strictly from savedEpisodes (so discarded episode number is reused!)
      track.activeEpisode = createFreshActiveEpisode(track, langMode);

      await writeMultipleData(
        { episodes: store, [approvedKey]: [] },
        `feat(episodes:${langMode}): start new episode ${track.activeEpisode.number}`
      );
      return res.status(200).json({ ok: true, episodes: store, approvedList: [] });
    }

    if (action === 'load_episode') {
      const target = track.savedEpisodes.find((e) => e.id === episodeId);
      if (!target) return res.status(404).json({ error: 'Saved episode not found' });
      track.hasStartedOnce = true;
      const items = Array.isArray(target.items) ? target.items : [];
      track.activeEpisode = {
        id: target.id,
        number: target.number,
        langMode,
        summary: target.summary,
        customSummary: Boolean(target.customSummary),
        name: target.name,
        saved: true,
        dirty: false,
        itemCount: items.length,
        spliceCount: target.spliceCount || items.length,
        createdAt: target.createdAt,
        updatedAt: now,
        ...(target.directionNote ? { directionNote: target.directionNote } : {}),
      };
      await writeMultipleData(
        { episodes: store, [approvedKey]: items },
        `chore(episodes:${langMode}): load ${target.name}`
      );
      return res.status(200).json({ ok: true, episodes: store, approvedList: items });
    }

    if (action === 'add_item_to_episode') {
      const clip = body.item;
      if (!clip || !clip.id) return res.status(400).json({ error: 'clip item with id required' });
      const mergedClip = { ...clip, langMode, approvedAt: clip.approvedAt || now, status: 'approved_for_edit' };

      if (!episodeId || episodeId === 'active' || episodeId === track.activeEpisode?.id) {
        const nextList = [mergedClip, ...approvedList.filter((x) => x.id !== clip.id)];
        if (!track.activeEpisode) {
          const num = getNextEpisodeNumber(track);
          const sum = generateEpisodeSummary(nextList, langMode);
          track.activeEpisode = {
            id: `ep_${langMode}_${num}`,
            number: num,
            langMode,
            summary: sum,
            customSummary: false,
            name: buildEpisodeName(num, sum),
            saved: false,
            dirty: true,
            itemCount: nextList.length,
            spliceCount: nextList.reduce((a, it) => a + (it.splices?.length || 1), 0),
            createdAt: now,
            updatedAt: now,
          };
        } else {
          track.activeEpisode.saved = false;
          track.activeEpisode.dirty = true;
          track.activeEpisode.itemCount = nextList.length;
          track.activeEpisode.spliceCount = nextList.reduce((a, it) => a + (it.splices?.length || 1), 0);
          track.activeEpisode.updatedAt = now;
        }
        if (episodeId && track.savedEpisodes.some((e) => e.id === episodeId)) {
          track.savedEpisodes = track.savedEpisodes.map((e) =>
            e.id === episodeId
              ? { ...e, items: nextList, itemCount: nextList.length, spliceCount: track.activeEpisode.spliceCount, updatedAt: now }
              : e
          );
        }
        await writeMultipleData({ episodes: store, [approvedKey]: nextList }, `feat(episodes:${langMode}): add clip ${clip.id}`);
        return res.status(200).json({ ok: true, episodes: store, approvedList: nextList, targetName: track.activeEpisode.name });
      }

      const target = track.savedEpisodes.find((e) => e.id === episodeId);
      if (!target) return res.status(404).json({ error: 'Target episode not found' });
      const prevItems = Array.isArray(target.items) ? target.items : [];
      target.items = [mergedClip, ...prevItems.filter((x) => x.id !== clip.id)];
      target.itemCount = target.items.length;
      target.spliceCount = target.items.reduce((a, it) => a + (it.splices?.length || 1), 0);
      target.updatedAt = now;
      await writeMultipleData({ episodes: store }, `feat(episodes:${langMode}): append clip ${clip.id} to ${target.name}`);
      return res.status(200).json({ ok: true, episodes: store, targetName: target.name });
    }

    if (action === 'update_episode_note') {
      const text = String(body.note ?? '').trim().slice(0, 1000);
      if (!track.activeEpisode) {
        const num = getNextEpisodeNumber(track);
        const sum = generateEpisodeSummary(approvedList, langMode);
        track.activeEpisode = {
          id: `ep_${langMode}_${num}`,
          number: num,
          langMode,
          summary: sum,
          customSummary: false,
          name: buildEpisodeName(num, sum),
          saved: false,
          dirty: true,
          itemCount: approvedList.length,
          spliceCount: approvedList.reduce((a, it) => a + (it.splices?.length || 1), 0),
          createdAt: now,
          updatedAt: now,
        };
      }
      track.activeEpisode.directionNote = {
        text,
        scope: 'episode',
        episodeId: track.activeEpisode.id,
        updatedAt: now,
      };
      track.activeEpisode.updatedAt = now;
      if (track.activeEpisode.saved) {
        track.savedEpisodes = track.savedEpisodes.map((e) =>
          e.id === track.activeEpisode.id ? { ...e, directionNote: track.activeEpisode.directionNote, updatedAt: now } : e
        );
      }
      await writeMultipleData({ episodes: store }, `chore(episodes:${langMode}): update direction note`);
      return res.status(200).json({ ok: true, episodes: store });
    }

    if (action === 'delete_episode') {
      const removed = track.savedEpisodes.find((e) => e.id === episodeId);
      track.savedEpisodes = track.savedEpisodes.filter((e) => e.id !== episodeId);
      // Re-number active unsaved draft cleanly if it was after the deleted episode or matches deleted
      if (track.activeEpisode && (!track.activeEpisode.saved || track.activeEpisode.id === episodeId)) {
        const nextNum = getNextEpisodeNumber(track);
        const curSummary = removed && track.activeEpisode.id === episodeId ? 'Draft' : track.activeEpisode.summary;
        track.activeEpisode.number = nextNum;
        track.activeEpisode.id = `ep_${langMode}_${nextNum}`;
        track.activeEpisode.name = buildEpisodeName(nextNum, curSummary);
        track.activeEpisode.saved = false;
      }
      await writeMultipleData({ episodes: store }, `chore(episodes:${langMode}): delete episode ${episodeId}`);
      return res.status(200).json({ ok: true, episodes: store });
    }

    return res.status(400).json({ error: 'Invalid episode action' });
  } catch (err) {
    return res.status(err.code === 'READONLY_CLOUD' ? 409 : 500).json({ error: err.message, code: err.code });
  }
}
