// Keyframed Watermark Mask Interpolation & Structured Antigravity Brief Builder (v16)

export function clampNum(val, min, max, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function rectPointsFromBox(box) {
  const x = Number(box?.x || 0);
  const y = Number(box?.y || 0);
  const w = Math.max(2, Number(box?.w || 10));
  const h = Math.max(2, Number(box?.h || 8));
  return [
    { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) },
    { x: Number((x + w).toFixed(1)), y: Number(y.toFixed(1)) },
    { x: Number((x + w).toFixed(1)), y: Number((y + h).toFixed(1)) },
    { x: Number(x.toFixed(1)), y: Number((y + h).toFixed(1)) },
  ];
}

export function computeBoxFromPoints(pts = [], fallback = { x: 10, y: 10, w: 12, h: 8 }) {
  if (!Array.isArray(pts) || pts.length < 2) return { ...fallback };
  const xs = pts.map((p) => Number(p.x || 0));
  const ys = pts.map((p) => Number(p.y || 0));
  const minX = clampNum(Math.min(...xs), 0.5, 98, fallback.x);
  const maxX = clampNum(Math.max(...xs), minX + 2, 99.5, minX + fallback.w);
  const minY = clampNum(Math.min(...ys), 0.5, 98, fallback.y);
  const maxY = clampNum(Math.max(...ys), minY + 2, 99.5, minY + fallback.h);
  return {
    x: Number(minX.toFixed(1)),
    y: Number(minY.toFixed(1)),
    w: Number(Math.max(2, maxX - minX).toFixed(1)),
    h: Number(Math.max(2, maxY - minY).toFixed(1)),
  };
}

export function normalizeMaskKeyframe(kf = {}, fallbackBox = null, fallbackPoints = null) {
  const baseBox = fallbackBox || { x: 72, y: 8, w: 18, h: 8 };
  const x = clampNum(kf.x ?? baseBox.x, 0.5, 97, baseBox.x);
  const y = clampNum(kf.y ?? baseBox.y, 0.5, 97, baseBox.y);
  const w = clampNum(kf.w ?? baseBox.w, 2, 99 - x, baseBox.w);
  const h = clampNum(kf.h ?? baseBox.h, 2, 99 - y, baseBox.h);
  const rawPts = Array.isArray(kf.points) && kf.points.length >= 3
    ? kf.points
    : Array.isArray(fallbackPoints) && fallbackPoints.length >= 3
    ? translatePointsToBox(fallbackPoints, baseBox, { x, y, w, h })
    : rectPointsFromBox({ x, y, w, h });
  return {
    id: kf.id || `kf_${Math.random().toString(36).slice(2, 8)}`,
    time: Number(Math.max(0, Number(kf.time || 0)).toFixed(2)),
    x: Number(x.toFixed(1)),
    y: Number(y.toFixed(1)),
    w: Number(w.toFixed(1)),
    h: Number(h.toFixed(1)),
    rotation: Number(clampNum(kf.rotation ?? 0, -180, 180, 0).toFixed(1)),
    feather: Number(clampNum(kf.feather ?? 8, 0, 32, 8).toFixed(0)),
    points: rawPts.map((p) => ({
      x: Number(clampNum(p.x, 0.2, 99.8, x).toFixed(1)),
      y: Number(clampNum(p.y, 0.2, 99.8, y).toFixed(1)),
    })),
  };
}

export function translatePointsToBox(pts = [], oldBox = null, newBox = null) {
  if (!Array.isArray(pts) || pts.length < 3 || !newBox) return rectPointsFromBox(newBox || { x: 72, y: 8, w: 18, h: 8 });
  const ob = oldBox || computeBoxFromPoints(pts);
  const ow = Math.max(1, Number(ob.w || 1));
  const oh = Math.max(1, Number(ob.h || 1));
  return pts.map((p) => ({
    x: Number(clampNum(newBox.x + ((p.x - ob.x) / ow) * newBox.w, 0.2, 99.8, newBox.x).toFixed(1)),
    y: Number(clampNum(newBox.y + ((p.y - ob.y) / oh) * newBox.h, 0.2, 99.8, newBox.y).toFixed(1)),
  }));
}

export function normalizeWatermarkMask(w = {}) {
  const baseBox = w.box || computeBoxFromPoints(w.points);
  const rawKfs = Array.isArray(w.keyframes) && w.keyframes.length
    ? w.keyframes
    : [{ id: 'kf_0', time: 0, ...baseBox, rotation: Number(w.rotation || 0), feather: Number(w.feather ?? 8), points: w.points }];
  const keyframes = rawKfs
    .map((k) => normalizeMaskKeyframe(k, baseBox, w.points))
    .sort((a, b) => a.time - b.time);
  const first = keyframes[0];
  return {
    ...w,
    id: w.id || `wm_${Date.now().toString(36)}`,
    scope: w.scope === 'splice' ? 'splice' : 'whole',
    blendMode: w.blendMode || 'delogo_inpaint',
    interpolation: w.interpolation === 'linear' ? 'linear' : 'easeInOut',
    enabled: w.enabled !== false,
    box: { x: first.x, y: first.y, w: first.w, h: first.h },
    rotation: first.rotation,
    feather: first.feather,
    points: first.points,
    keyframes,
  };
}

function resamplePoints(pts, count = 20) {
  if (!Array.isArray(pts) || pts.length < 3) return [];
  const out = [];
  for (let i = 0; i < count; i++) {
    const pos = (i / count) * pts.length;
    const i0 = Math.floor(pos) % pts.length;
    const i1 = (i0 + 1) % pts.length;
    const f = pos - Math.floor(pos);
    out.push({
      x: pts[i0].x + (pts[i1].x - pts[i0].x) * f,
      y: pts[i0].y + (pts[i1].y - pts[i0].y) * f,
    });
  }
  return out;
}

export function applyEasing(u, mode = 'easeInOut') {
  const t = Math.max(0, Math.min(1, u));
  if (mode === 'linear') return t;
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function interpolateMaskAtTime(rawMask, tSec = 0) {
  const w = normalizeWatermarkMask(rawMask);
  const kfs = w.keyframes;
  const time = Math.max(0, Number(tSec || 0));
  if (!kfs.length) {
    return {
      x: w.box.x,
      y: w.box.y,
      w: w.box.w,
      h: w.box.h,
      rotation: w.rotation || 0,
      feather: w.feather ?? 8,
      points: w.points || rectPointsFromBox(w.box),
      activeKfId: null,
      exact: false,
      interpolation: w.interpolation,
      keyframeCount: 0,
    };
  }

  const near = kfs.find((k) => Math.abs(k.time - time) <= 0.12);
  if (time <= kfs[0].time) {
    const f = kfs[0];
    return { ...f, activeKfId: near?.id || (Math.abs(f.time - time) <= 0.12 ? f.id : null), exact: Boolean(near), interpolation: w.interpolation, keyframeCount: kfs.length };
  }
  const last = kfs[kfs.length - 1];
  if (time >= last.time) {
    return { ...last, activeKfId: near?.id || (Math.abs(last.time - time) <= 0.12 ? last.id : null), exact: Boolean(near), interpolation: w.interpolation, keyframeCount: kfs.length };
  }

  let a = kfs[0];
  let b = last;
  for (let i = 0; i < kfs.length - 1; i++) {
    if (time >= kfs[i].time && time <= kfs[i + 1].time) {
      a = kfs[i];
      b = kfs[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, b.time - a.time);
  const e = applyEasing((time - a.time) / span, w.interpolation);
  const lerp = (v0, v1) => Number((v0 + (v1 - v0) * e).toFixed(1));

  const x = lerp(a.x, b.x);
  const y = lerp(a.y, b.y);
  const width = lerp(a.w, b.w);
  const height = lerp(a.h, b.h);
  const rotation = lerp(a.rotation || 0, b.rotation || 0);
  const feather = Math.round(lerp(a.feather ?? 8, b.feather ?? 8));

  let pts;
  const ptsA = a.points || rectPointsFromBox(a);
  const ptsB = b.points || rectPointsFromBox(b);
  if (ptsA.length === ptsB.length) {
    pts = ptsA.map((pa, idx) => ({
      x: lerp(pa.x, ptsB[idx].x),
      y: lerp(pa.y, ptsB[idx].y),
    }));
  } else {
    const rA = resamplePoints(ptsA, 20);
    const rB = resamplePoints(ptsB, 20);
    pts = rA.map((pa, idx) => ({
      x: lerp(pa.x, rB[idx].x),
      y: lerp(pa.y, rB[idx].y),
    }));
  }

  return {
    id: near?.id || null,
    time: Number(time.toFixed(2)),
    x,
    y,
    w: width,
    h: height,
    rotation,
    feather,
    points: pts,
    activeKfId: near?.id || null,
    exact: Boolean(near),
    interpolation: w.interpolation,
    keyframeCount: kfs.length,
  };
}

export function upsertMaskKeyframe(rawMask, tSec, patch = {}) {
  const wm = normalizeWatermarkMask(rawMask);
  const time = Number(Math.max(0, Number(tSec || 0)).toFixed(2));
  const curPose = interpolateMaskAtTime(wm, time);
  const nextBox = {
    x: clampNum(patch.x ?? curPose.x, 0.5, 97, curPose.x),
    y: clampNum(patch.y ?? curPose.y, 0.5, 97, curPose.y),
    w: clampNum(patch.w ?? curPose.w, 2, 99, curPose.w),
    h: clampNum(patch.h ?? curPose.h, 2, 99, curPose.h),
  };
  const nextPts = Array.isArray(patch.points) && patch.points.length >= 3
    ? patch.points
    : translatePointsToBox(curPose.points, curPose, nextBox);

  const existingIdx = wm.keyframes.findIndex((k) => Math.abs(k.time - time) <= 0.14);
  const nextKf = normalizeMaskKeyframe({
    id: existingIdx >= 0 ? wm.keyframes[existingIdx].id : `kf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    time,
    ...nextBox,
    rotation: patch.rotation ?? curPose.rotation ?? 0,
    feather: patch.feather ?? curPose.feather ?? 8,
    points: nextPts,
  });

  if (existingIdx >= 0) wm.keyframes[existingIdx] = nextKf;
  else wm.keyframes.push(nextKf);
  wm.keyframes.sort((a, b) => a.time - b.time);

  // Sync top-level legacy box when earliest keyframe is updated so backward-compatible static tools still see sensible coords
  const first = wm.keyframes[0];
  if (first) {
    wm.box = { x: first.x, y: first.y, w: first.w, h: first.h };
    wm.points = first.points;
    wm.feather = first.feather;
    wm.rotation = first.rotation;
  }
  return { mask: wm, keyframe: nextKf };
}

export function deleteMaskKeyframe(rawMask, kfId) {
  const wm = normalizeWatermarkMask(rawMask);
  if (wm.keyframes.length <= 1) return wm;
  wm.keyframes = wm.keyframes.filter((k) => k.id !== kfId);
  const first = wm.keyframes[0];
  if (first) {
    wm.box = { x: first.x, y: first.y, w: first.w, h: first.h };
    wm.points = first.points;
  }
  return wm;
}

export function buildStructuredWatermarkSpec(w) {
  const norm = normalizeWatermarkMask(w);
  return {
    id: norm.id,
    scope: norm.scope,
    blendMode: norm.blendMode,
    watermarkMask: {
      enabled: norm.enabled !== false,
      shape: 'lasso',
      interpolation: norm.interpolation,
      keyframes: norm.keyframes.map((k) => ({
        id: k.id,
        time: k.time,
        x: k.x,
        y: k.y,
        width: k.w,
        height: k.h,
        rotation: k.rotation,
        feather: k.feather,
        points: k.points,
      })),
    },
    box: norm.box,
    points: norm.points,
    keyframes: norm.keyframes,
  };
}

export function buildProductionBriefJson({ approvedItems = [], activeEpisode = null, langMode = 'en' } = {}) {
  return {
    schemaVersion: 'memehunter.antigravity.v16',
    generatedAt: new Date().toISOString(),
    langMode,
    episode: {
      id: activeEpisode?.id || null,
      number: activeEpisode?.number || 1,
      name: activeEpisode?.name || `Episode ${activeEpisode?.number || 1}`,
      summary: activeEpisode?.summary || '',
      creativeDirection: activeEpisode?.directionNote || '',
      templateId: activeEpisode?.templateId || null,
      saved: Boolean(activeEpisode?.saved),
    },
    clips: approvedItems.map((it, idx) => ({
      order: idx + 1,
      id: it.id,
      title: it.title || 'Untitled',
      platform: it.platform || 'web',
      mediaType: it.mediaType || 'video',
      sourceUrl: it.sourceUrl || '',
      mediaUrl: it.resolvedMediaUrl || it.mediaUrl || '',
      formatTarget: it.formatTarget || 'both',
      archetype: it.archetype || '',
      revealMode: it.revealMode || 'auto',
      reactionCutaway: it.reactionCutaway || 'none',
      cutawayPlacement: it.cutawayPlacement || 'after_punchline',
      transitionStyle: it.transitionStyle || 'smpte_static',
      captionStyle: it.captionStyle || 'word_pop_bold',
      pacing: it.pacing || 'normal',
      transitionIntent: it.transitionIntent || 'hard_cut',
      duckingIntent: it.duckingIntent || 'light',
      playbackRate: Number(it.playbackRate || 1),
      fxTags: Array.isArray(it.fxTags) ? it.fxTags : [],
      sfxTags: Array.isArray(it.sfxTags) ? it.sfxTags : [],
      markers: Array.isArray(it.markers) ? it.markers : [],
      clipDirection: it.editingNote?.text || it.userComment || '',
      editingNote: it.editingNote || null,
      splices: (it.splices || []).map((sp, si) => ({
        index: si + 1,
        id: sp.id || `sp_${si + 1}`,
        start: Number(sp.start || 0),
        end: Number(sp.end || 12),
        role: sp.role || 'main',
        note: sp.note || '',
        timingNote: sp.timingNote || '',
        muteAudio: Boolean(sp.muteAudio),
        volume: typeof sp.volume === 'number' ? sp.volume : 100,
        speed: Number(sp.speed || it.playbackRate || 1),
        pacing: sp.pacing || it.pacing || 'normal',
        transitionIntent: sp.transitionIntent || it.transitionIntent || 'hard_cut',
        duckingIntent: sp.duckingIntent || it.duckingIntent || 'light',
        crop: sp.crop || { top: 0, right: 0, bottom: 0, left: 0 },
        watermarks: (sp.watermarks || []).map(buildStructuredWatermarkSpec),
      })),
      watermarks: (it.watermarks || []).map(buildStructuredWatermarkSpec),
      attachedAudio: it.attachedAudio || null,
      lines: Array.isArray(it.lines) ? it.lines : [],
      presetApplied: it.studioPresetId || null,
    })),
  };
}
