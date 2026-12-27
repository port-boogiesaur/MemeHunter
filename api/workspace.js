import { readData, writeData, writeMultipleData } from '../lib/store.js';
import { normalizeEpisodesStore, touchActiveEpisodeOnStore } from '../lib/episodes.js';

export const DEFAULT_PRESETS = [
  {
    id: 'preset_viral_reaction',
    name: 'Viral Reaction',
    langMode: 'en',
    query: 'reaction caught on cam',
    humorId: 'surreal_non_sequitur',
    phLang: 'mix',
    era: 'recent',
    mediaMode: 'images_then_video',
    platforms: ['reddit', 'tiktok', 'instagram', 'x'],
    builtin: true,
  },
  {
    id: 'preset_animal_chaos',
    name: 'Animal Chaos',
    langMode: 'en',
    query: 'cursed cat dog animal',
    humorId: 'cursed_visual',
    phLang: 'mix',
    era: 'any',
    mediaMode: 'images_then_video',
    platforms: ['reddit', 'tiktok', 'instagram', 'facebook'],
    builtin: true,
  },
  {
    id: 'preset_weird_internet',
    name: 'Weird Internet',
    langMode: 'en',
    query: 'unhinged facebook marketplace comment',
    humorId: 'cursed_visual',
    phLang: 'mix',
    era: 'any',
    mediaMode: 'images_then_video',
    platforms: ['reddit', 'facebook', 'x', 'old_archive'],
    builtin: true,
  },
  {
    id: 'preset_classic_internet',
    name: 'Classic Internet',
    langMode: 'en',
    query: '2014 vine rage comic throwback',
    humorId: '',
    phLang: 'mix',
    era: 'classic',
    mediaMode: 'images_then_video',
    platforms: ['old_archive', 'reddit', 'facebook', 'video'],
    builtin: true,
  },
  {
    id: 'preset_gaming_brainrot',
    name: 'Gaming Chaos',
    langMode: 'en',
    query: 'gaming rage mic fail',
    humorId: 'surreal_non_sequitur',
    phLang: 'mix',
    era: 'any',
    mediaMode: 'images_then_video',
    platforms: ['reddit', 'tiktok', 'instagram', 'video'],
    builtin: true,
  },
  {
    id: 'preset_pinoy_chaos',
    name: 'Pinoy Chaos',
    langMode: 'ph',
    query: 'kanto laughtrip bisaya binuang',
    humorId: 'pinoy_kanto_random',
    phLang: 'mix',
    era: 'any',
    mediaMode: 'videos_only',
    platforms: ['video', 'tiktok', 'instagram', 'facebook'],
    builtin: true,
  },
];

export const DEFAULT_STUDIO_PRESETS = [
  {
    id: 'st_preset_meme_fast',
    name: 'Meme Fast',
    desc: 'Fast viral pacing, smash cuts, light ducking, tight no-bar crop.',
    builtin: true,
    config: {
      pacing: 'fast',
      transitionIntent: 'smash_cut',
      duckingIntent: 'light',
      playbackRate: 1.05,
      revealMode: 'video_clip',
      captionStyle: 'word_pop_bold',
      fxTags: ['zoom_punch'],
      crop: { top: 8, bottom: 10, left: 0, right: 0 },
    },
  },
  {
    id: 'st_preset_clean_doc',
    name: 'Clean Documentary',
    desc: 'Measured pacing, smooth crossfade intent, medium ducking, natural full frame.',
    builtin: true,
    config: {
      pacing: 'slow',
      transitionIntent: 'crossfade',
      duckingIntent: 'medium',
      playbackRate: 1,
      revealMode: 'text_reveal',
      captionStyle: 'clean_bottom_subtitle',
      fxTags: [],
      crop: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  },
  {
    id: 'st_preset_reaction',
    name: 'Reaction',
    desc: 'Reaction hold timing, punch-in crop, cutaway reaction & match cut.',
    builtin: true,
    config: {
      pacing: 'fast',
      transitionIntent: 'match_cut',
      duckingIntent: 'heavy',
      playbackRate: 1,
      revealMode: 'split_screen_reaction',
      reactionCutaway: 'elon_stare',
      captionStyle: 'word_pop_bold',
      fxTags: ['face_zoom_snap'],
      crop: { top: 6, bottom: 12, left: 6, right: 6 },
    },
  },
];

export function normalizeWorkspace(raw) {
  const ws = raw && typeof raw === 'object' ? raw : {};
  const presets = Array.isArray(ws.presets) && ws.presets.length ? ws.presets : DEFAULT_PRESETS;
  const studioPresets = Array.isArray(ws.studioPresets) && ws.studioPresets.length ? ws.studioPresets : DEFAULT_STUDIO_PRESETS;
  const rawAudio = ws.audioLab && typeof ws.audioLab === 'object' ? ws.audioLab : {};
  return {
    favorites: Array.isArray(ws.favorites) ? ws.favorites : [],
    presets,
    studioPresets,
    activity: Array.isArray(ws.activity) ? ws.activity.slice(0, 50) : [],
    episodeSnapshots: ws.episodeSnapshots && typeof ws.episodeSnapshots === 'object' ? ws.episodeSnapshots : {},
    audioLab: {
      assets: Array.isArray(rawAudio.assets) ? rawAudio.assets : [],
      pronunciations: Array.isArray(rawAudio.pronunciations) ? rawAudio.pronunciations : [],
    },
  };
}

function pushActivity(ws, entry) {
  if (!entry || !entry.text) return;
  const item = {
    id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    text: String(entry.text).slice(0, 140),
    kind: entry.kind || 'info',
    langMode: entry.langMode || 'en',
    createdAt: new Date().toISOString(),
  };
  ws.activity = [item, ...(ws.activity || [])].slice(0, 50);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const { action } = body;

    const rawWs = await readData('workspace', null);
    const ws = normalizeWorkspace(rawWs);

    if (action === 'toggle_favorite') {
      const item = body.item;
      const id = body.id || item?.id;
      if (!id) return res.status(400).json({ error: 'Item id required' });
      const exists = ws.favorites.some((f) => f.id === id);
      if (exists) {
        ws.favorites = ws.favorites.filter((f) => f.id !== id);
        pushActivity(ws, { text: `Removed "${item?.title || id}" from Favorites`, kind: 'favorite', langMode: body.langMode });
      } else if (item) {
        const favItem = {
          ...item,
          langMode: item.langMode || body.langMode || 'en',
          favoritedAt: new Date().toISOString(),
        };
        ws.favorites = [favItem, ...ws.favorites];
        pushActivity(ws, { text: `Starred "${item.title || id}" in Favorites`, kind: 'favorite', langMode: favItem.langMode });
      }
      await writeData('workspace', ws, `chore(workspace): ${exists ? 'unstar' : 'star'} ${id}`);
      return res.status(200).json({ ok: true, favorited: !exists, workspace: ws });
    }

    if (action === 'update_favorite') {
      const { id, updates } = body;
      if (!id) return res.status(400).json({ error: 'id required' });
      ws.favorites = ws.favorites.map((f) => (f.id === id ? { ...f, ...(updates || {}), updatedAt: new Date().toISOString() } : f));
      await writeData('workspace', ws, `chore(workspace): update favorite ${id}`);
      return res.status(200).json({ ok: true, workspace: ws });
    }

    if (action === 'save_preset') {
      const p = body.preset;
      if (!p || !p.name) return res.status(400).json({ error: 'Preset name required' });
      const presetObj = {
        id: p.id || `preset_${Date.now().toString(36)}`,
        name: String(p.name).trim().slice(0, 48),
        langMode: p.langMode === 'ph' ? 'ph' : 'en',
        query: String(p.query || ''),
        humorId: String(p.humorId || ''),
        phLang: p.phLang || 'mix',
        era: p.era || 'any',
        mediaMode: p.mediaMode || 'images_then_video',
        platforms: Array.isArray(p.platforms) ? p.platforms : [],
        builtin: Boolean(p.builtin),
      };
      const idx = ws.presets.findIndex((x) => x.id === presetObj.id);
      if (idx >= 0) ws.presets[idx] = presetObj;
      else ws.presets = [presetObj, ...ws.presets];
      pushActivity(ws, { text: `Saved hunt preset "${presetObj.name}"`, kind: 'preset', langMode: presetObj.langMode });
      await writeData('workspace', ws, `feat(presets): save ${presetObj.name}`);
      return res.status(200).json({ ok: true, preset: presetObj, workspace: ws });
    }

    if (action === 'rename_preset') {
      const { id, name } = body;
      if (!id || !String(name || '').trim()) return res.status(400).json({ error: 'id and name required' });
      ws.presets = ws.presets.map((p) => (p.id === id ? { ...p, name: String(name).trim().slice(0, 48) } : p));
      await writeData('workspace', ws, `chore(presets): rename ${id}`);
      return res.status(200).json({ ok: true, workspace: ws });
    }

    if (action === 'delete_preset') {
      const { id } = body;
      ws.presets = ws.presets.filter((p) => p.id !== id);
      await writeData('workspace', ws, `chore(presets): delete ${id}`);
      return res.status(200).json({ ok: true, workspace: ws });
    }

    if (action === 'log_activity') {
      const entries = Array.isArray(body.entries) ? body.entries : body.entry ? [body.entry] : [];
      for (const e of entries) pushActivity(ws, e);
      await writeData('workspace', ws, 'chore(activity): update history');
      return res.status(200).json({ ok: true, workspace: ws });
    }

    if (action === 'save_snapshot') {
      const { episodeId, episodeMeta, items, reason } = body;
      if (!episodeId || !Array.isArray(items)) return res.status(400).json({ error: 'episodeId and items required' });
      const list = Array.isArray(ws.episodeSnapshots[episodeId]) ? ws.episodeSnapshots[episodeId] : [];
      const snap = {
        id: `snap_${Date.now().toString(36)}`,
        createdAt: new Date().toISOString(),
        reason: reason || 'Autosave',
        itemCount: items.length,
        spliceCount: items.reduce((a, it) => a + (it.splices?.length || 1), 0),
        episodeMeta: episodeMeta || null,
        items,
      };
      ws.episodeSnapshots[episodeId] = [snap, ...list].slice(0, 12);
      await writeData('workspace', ws, `chore(snapshots): ${episodeId}`);
      return res.status(200).json({ ok: true, snapshot: snap, workspace: ws });
    }

    if (action === 'restore_snapshot') {
      const { episodeId, snapshotId, langMode: rawMode } = body;
      const langMode = rawMode === 'ph' ? 'ph' : 'en';
      const approvedKey = langMode === 'ph' ? 'approved-pinoy' : 'approved-memes';
      const list = Array.isArray(ws.episodeSnapshots[episodeId]) ? ws.episodeSnapshots[episodeId] : [];
      const snap = list.find((s) => s.id === snapshotId);
      if (!snap) return res.status(404).json({ error: 'Snapshot not found' });

      const rawEp = await readData('episodes', null);
      const nextEpisodes = touchActiveEpisodeOnStore(rawEp, langMode, snap.items || []);
      pushActivity(ws, { text: `Restored snapshot (${new Date(snap.createdAt).toLocaleTimeString()})`, kind: 'episode', langMode });
      await writeMultipleData(
        { [approvedKey]: snap.items || [], episodes: nextEpisodes, workspace: ws },
        `feat(snapshots): restore ${episodeId} @ ${snapshotId}`
      );
      return res.status(200).json({ ok: true, approvedList: snap.items || [], episodes: nextEpisodes, workspace: ws });
    }

    if (action === 'restore_discarded_episode') {
      const { langMode: rawMode, activeEpisode, approvedList } = body;
      const langMode = rawMode === 'ph' ? 'ph' : 'en';
      const approvedKey = langMode === 'ph' ? 'approved-pinoy' : 'approved-memes';
      const rawEp = await readData('episodes', null);
      const store = normalizeEpisodesStore(rawEp);
      if (activeEpisode) store[langMode].activeEpisode = activeEpisode;
      pushActivity(ws, { text: `Undid discard of Episode ${activeEpisode?.number || ''}`, kind: 'undo', langMode });
      await writeMultipleData(
        { [approvedKey]: Array.isArray(approvedList) ? approvedList : [], episodes: store, workspace: ws },
        `feat(undo): restore discarded ${langMode} episode`
      );
      return res.status(200).json({ ok: true, approvedList: approvedList || [], episodes: store, workspace: ws });
    }

    if (action === 'save_audio_asset') {
      const a = body.asset;
      if (!a || !a.id) return res.status(400).json({ error: 'Audio asset with id required' });
      const now = new Date().toISOString();
      const versions = Array.isArray(a.versions) ? a.versions.slice(0, 20) : [];
      const cleanAsset = {
        id: String(a.id).slice(0, 64),
        title: String(a.title || 'Untitled Voiceover').trim().slice(0, 120),
        script: String(a.script || '').slice(0, 5000),
        voiceId: String(a.voiceId || 'filipino_male'),
        voiceName: String(a.voiceName || 'Filipino Male'),
        engine: String(a.engine || 'transformers-mms-tgl'),
        style: String(a.style || 'natural'),
        genSettings: a.genSettings && typeof a.genSettings === 'object' ? a.genSettings : null,
        postProcessing: a.postProcessing && typeof a.postProcessing === 'object' ? a.postProcessing : null,
        pronunciations: Array.isArray(a.pronunciations) ? a.pronunciations.slice(0, 100) : [],
        qualityMeta: a.qualityMeta && typeof a.qualityMeta === 'object' ? a.qualityMeta : null,
        durationSec: Number(a.durationSec || 0),
        activeVersion: Number(a.activeVersion || versions[0]?.version || 1),
        versions: versions.map((v) => ({
          version: Number(v.version || 1),
          voiceId: String(v.voiceId || a.voiceId || 'filipino_male'),
          voiceName: String(v.voiceName || a.voiceName || 'Filipino Male'),
          engine: String(v.engine || a.engine || 'transformers-mms-tgl'),
          style: String(v.style || a.style || 'natural'),
          genSettings: v.genSettings && typeof v.genSettings === 'object' ? v.genSettings : null,
          postProcessing: v.postProcessing && typeof v.postProcessing === 'object' ? v.postProcessing : null,
          pronunciations: Array.isArray(v.pronunciations) ? v.pronunciations.slice(0, 100) : [],
          qualityMeta: v.qualityMeta && typeof v.qualityMeta === 'object' ? v.qualityMeta : null,
          script: String(v.script || a.script || '').slice(0, 5000),
          durationSec: Number(v.durationSec || 0),
          blobKey: String(v.blobKey || ''),
          waveformPeaks: Array.isArray(v.waveformPeaks) ? v.waveformPeaks.slice(0, 64) : [],
          createdAt: v.createdAt || now,
        })),
        tags: Array.isArray(a.tags) ? a.tags.slice(0, 12) : [],
        createdAt: a.createdAt || now,
        updatedAt: now,
      };
      const prevIdx = ws.audioLab.assets.findIndex((x) => x.id === cleanAsset.id);
      if (prevIdx >= 0) ws.audioLab.assets[prevIdx] = cleanAsset;
      else ws.audioLab.assets = [cleanAsset, ...ws.audioLab.assets].slice(0, 120);
      pushActivity(ws, { text: `Saved audio "${cleanAsset.title}" (${cleanAsset.voiceName})`, kind: 'audio', langMode: body.langMode || 'en' });
      await writeData('workspace', ws, `feat(audio-lab): save ${cleanAsset.title}`);
      return res.status(200).json({ ok: true, asset: cleanAsset, workspace: ws });
    }

    if (action === 'delete_audio_asset') {
      const { id } = body;
      if (!id) return res.status(400).json({ error: 'Audio asset id required' });
      ws.audioLab.assets = ws.audioLab.assets.filter((x) => x.id !== id);
      pushActivity(ws, { text: `Deleted audio asset ${id}`, kind: 'audio', langMode: body.langMode || 'en' });
      await writeData('workspace', ws, `chore(audio-lab): delete ${id}`);
      return res.status(200).json({ ok: true, workspace: ws });
    }

    if (action === 'save_pronunciations') {
      const list = Array.isArray(body.pronunciations) ? body.pronunciations : [];
      ws.audioLab.pronunciations = list
        .filter((p) => p && p.word && p.spoken)
        .slice(0, 200)
        .map((p) => ({
          word: String(p.word).trim().slice(0, 48),
          spoken: String(p.spoken).trim().slice(0, 64),
        }));
      await writeData('workspace', ws, 'chore(audio-lab): update pronunciation overrides');
      return res.status(200).json({ ok: true, workspace: ws });
    }

    if (action === 'save_studio_preset') {
      const p = body.preset;
      if (!p || !p.name || !p.config) return res.status(400).json({ error: 'Studio preset name and config required' });
      const id = String(p.id || `st_preset_${Date.now().toString(36)}`).slice(0, 64);
      const clean = {
        id,
        name: String(p.name).trim().slice(0, 48),
        desc: String(p.desc || 'Custom Studio edit preset').trim().slice(0, 160),
        builtin: false,
        config: p.config,
      };
      const idx = ws.studioPresets.findIndex((x) => x.id === id);
      if (idx >= 0) ws.studioPresets[idx] = clean;
      else ws.studioPresets = [clean, ...ws.studioPresets].slice(0, 40);
      pushActivity(ws, { text: `Saved Studio edit preset "${clean.name}"`, kind: 'studio', langMode: body.langMode || 'en' });
      await writeData('workspace', ws, `feat(studio): save preset ${clean.name}`);
      return res.status(200).json({ ok: true, preset: clean, workspace: ws });
    }

    if (action === 'delete_studio_preset') {
      const { id } = body;
      if (!id) return res.status(400).json({ error: 'Preset id required' });
      ws.studioPresets = ws.studioPresets.filter((x) => x.id !== id || x.builtin);
      await writeData('workspace', ws, `chore(studio): delete preset ${id}`);
      return res.status(200).json({ ok: true, workspace: ws });
    }

    return res.status(400).json({ error: 'Unknown workspace action' });
  } catch (err) {
    return res.status(err.code === 'READONLY_CLOUD' ? 409 : 500).json({ error: err.message, code: err.code });
  }
}
