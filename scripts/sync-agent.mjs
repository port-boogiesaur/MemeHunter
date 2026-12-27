#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const OUT_MEDIA = path.join(ROOT, 'approved_media');
const FFMPEG = process.env.FFMPEG_PATH || 'C:\\Users\\Dave\\Documents\\ffmpeg.exe';

const args = process.argv.slice(2);
const modeIdx = args.indexOf('--mode');
const targetMode = modeIdx >= 0 && args[modeIdx + 1] === 'ph' ? 'ph' : modeIdx >= 0 && args[modeIdx + 1] === 'en' ? 'en' : 'all';

function readJson(file, fallback) {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}
  return fallback;
}

function hasYtDlp() {
  const res = spawnSync('yt-dlp', ['--version'], { stdio: 'ignore' });
  return res.status === 0;
}

function buildDelogoFilters(watermarks = [], startSec = 0, endSec = 999) {
  const filters = [];
  for (const wm of watermarks) {
    const kfs = Array.isArray(wm?.keyframes) && wm.keyframes.length
      ? wm.keyframes
      : Array.isArray(wm?.watermarkMask?.keyframes) && wm.watermarkMask.keyframes.length
      ? wm.watermarkMask.keyframes.map((k) => ({ time: k.time, x: k.x, y: k.y, w: k.width ?? k.w, h: k.height ?? k.h }))
      : null;
    if (kfs && kfs.length > 1) {
      const sorted = [...kfs].sort((a, b) => Number(a.time || 0) - Number(b.time || 0));
      const mode = wm.interpolation || wm.watermarkMask?.interpolation || 'easeInOut';
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        const segStart = Math.max(startSec, Number(a.time || 0));
        const segEnd = Math.min(endSec, Number(b.time || endSec));
        if (segEnd <= segStart) continue;
        const steps = Math.max(1, Math.min(10, Math.ceil(segEnd - segStart)));
        for (let s = 0; s < steps; s++) {
          const u = (s + 0.5) / steps;
          const e = mode === 'linear' ? u : u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
          const ix = Number(a.x) + (Number(b.x) - Number(a.x)) * e;
          const iy = Number(a.y) + (Number(b.y) - Number(a.y)) * e;
          const iw = Number(a.w) + (Number(b.w) - Number(a.w)) * e;
          const ih = Number(a.h) + (Number(b.h) - Number(a.h)) * e;
          const t0 = Math.max(0, segStart - startSec + ((segEnd - segStart) * s) / steps).toFixed(2);
          const t1 = Math.max(0.05, segStart - startSec + ((segEnd - segStart) * (s + 1)) / steps).toFixed(2);
          const bx = Math.max(0.5, Math.min(96, ix)) / 100;
          const by = Math.max(0.5, Math.min(96, iy)) / 100;
          const bw = Math.max(1, Math.min(95, iw)) / 100;
          const bh = Math.max(1, Math.min(95, ih)) / 100;
          filters.push(
            `delogo=x='max(2,min(iw-10,iw*${bx.toFixed(4)}))':y='max(2,min(ih-10,ih*${by.toFixed(4)}))':w='max(6,min(iw-4-max(2,iw*${bx.toFixed(4)}),iw*${bw.toFixed(4)}))':h='max(6,min(ih-4-max(2,ih*${by.toFixed(4)}),ih*${bh.toFixed(4)}))':show=0:enable='between(t,${t0},${t1})'`
          );
        }
      }
      continue;
    }
    const b = kfs?.[0] || wm?.box;
    if (!b) continue;
    const bx = Math.max(0.5, Math.min(96, Number(b.x || 0))) / 100;
    const by = Math.max(0.5, Math.min(96, Number(b.y || 0))) / 100;
    const bw = Math.max(1, Math.min(95, Number(b.w || 5))) / 100;
    const bh = Math.max(1, Math.min(95, Number(b.h || 5))) / 100;
    filters.push(
      `delogo=x='max(2,min(iw-10,iw*${bx.toFixed(4)}))':y='max(2,min(ih-10,ih*${by.toFixed(4)}))':w='max(6,min(iw-4-max(2,iw*${bx.toFixed(4)}),iw*${bw.toFixed(4)}))':h='max(6,min(ih-4-max(2,ih*${by.toFixed(4)}),ih*${bh.toFixed(4)}))':show=0`
    );
  }
  return filters;
}

async function prepareItems(items, outSubdir) {
  const dir = path.join(OUT_MEDIA, outSubdir);
  fs.mkdirSync(dir, { recursive: true });
  const ytAvailable = hasYtDlp();
  const hasFfmpeg = fs.existsSync(FFMPEG);

  const prepared = [];
  for (const item of items) {
    if (item.mediaType === 'image') {
      const extMatch = (item.mediaUrl || '').match(/\.(jpg|jpeg|png|webp|gif)/i);
      const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.jpg';
      const localFile = path.join(dir, `${item.id}${ext}`);
      if (!fs.existsSync(localFile) && item.mediaUrl?.startsWith('http')) {
        try {
          const r = await fetch(item.mediaUrl, { headers: { 'User-Agent': 'MemeHunter/1.0' } });
          if (r.ok) fs.writeFileSync(localFile, Buffer.from(await r.arrayBuffer()));
        } catch {}
      }
      let outImg = fs.existsSync(localFile) ? localFile : null;
      const wms = Array.isArray(item.watermarks) ? item.watermarks : [];
      if (outImg && wms.length && hasFfmpeg && ext !== '.gif') {
        const cleanImg = path.join(dir, `${item.id}_clean${ext}`);
        try {
          const filters = buildDelogoFilters(wms);
          if (filters.length) {
            execFileSync(FFMPEG, ['-y', '-i', outImg, '-vf', filters.join(','), cleanImg], { stdio: 'pipe' });
            if (fs.existsSync(cleanImg)) outImg = cleanImg;
          }
        } catch {}
      }
      prepared.push({
        id: item.id,
        title: item.title || '',
        mediaType: 'image',
        pacing: item.pacing || 'normal',
        transitionIntent: item.transitionIntent || 'hard_cut',
        duckingIntent: item.duckingIntent || 'light',
        fxTags: item.fxTags || [],
        sfxTags: item.sfxTags || [],
        markers: item.markers || [],
        clipDirection: item.editingNote?.text || item.userComment || '',
        attachedAudio: item.attachedAudio || null,
        lines: item.lines || [],
        watermarks: wms,
        localFile: outImg,
      });
    } else if (item.mediaType === 'video') {
      const splices =
        Array.isArray(item.splices) && item.splices.length
          ? item.splices
          : [{ id: 'sp_1', start: Number(item.clipStart || 0), end: Number(item.clipEnd || 12), note: '' }];

      let rawVid = null;
      if (item.videoProvider !== 'direct_mp4' && ytAvailable && item.mediaUrl?.startsWith('http')) {
        rawVid = path.join(dir, `${item.id}_raw.mp4`);
        if (!fs.existsSync(rawVid)) {
          try {
            execFileSync('yt-dlp', ['-f', 'best[height<=720][ext=mp4]/best[ext=mp4]/best', '-o', rawVid, item.mediaUrl], {
              stdio: 'inherit',
            });
          } catch {}
        }
      }

      const cutFiles = [];
      for (let idx = 0; idx < splices.length; idx++) {
        const sp = splices[idx];
        const start = Math.max(0, Number(sp.start || 0));
        const end = Math.max(start + 1, Number(sp.end || start + 10));
        const duration = end - start;
        const muteAudio = Boolean(sp.muteAudio) || (Array.isArray(item.fxTags) && item.fxTags.includes('mute_original_audio'));
        const crop = {
          top: Math.max(0, Math.min(45, Number(sp.crop?.top || 0))),
          right: Math.max(0, Math.min(45, Number(sp.crop?.right || 0))),
          bottom: Math.max(0, Math.min(45, Number(sp.crop?.bottom || 0))),
          left: Math.max(0, Math.min(45, Number(sp.crop?.left || 0))),
        };
        const hasCrop = crop.top > 0 || crop.right > 0 || crop.bottom > 0 || crop.left > 0;
        const suffix = splices.length > 1 ? `_splice_${idx + 1}` : '_cut';
        const clipFile = path.join(dir, `${item.id}${suffix}.mp4`);

        if (!fs.existsSync(clipFile) && hasFfmpeg) {
          const src = item.videoProvider === 'direct_mp4' ? item.mediaUrl : rawVid && fs.existsSync(rawVid) ? rawVid : null;
          if (src) {
            try {
              const ffArgs = ['-y', '-ss', String(start), '-t', String(duration), '-i', src];
              const allWms = [...(Array.isArray(item.watermarks) ? item.watermarks : []), ...(Array.isArray(sp.watermarks) ? sp.watermarks : [])];
              const vfFilters = buildDelogoFilters(allWms, start, end);
              if (hasCrop) {
                const wFrac = Math.max(0.1, 1 - (crop.left + crop.right) / 100);
                const hFrac = Math.max(0.1, 1 - (crop.top + crop.bottom) / 100);
                const xFrac = crop.left / 100;
                const yFrac = crop.top / 100;
                vfFilters.push(
                  `crop=trunc(iw*${wFrac.toFixed(4)}/2)*2:trunc(ih*${hFrac.toFixed(4)}/2)*2:iw*${xFrac.toFixed(4)}:ih*${yFrac.toFixed(4)}`
                );
              }
              if (vfFilters.length) {
                ffArgs.push('-vf', vfFilters.join(','));
              }
              ffArgs.push('-c:v', 'libx264');
              if (muteAudio) ffArgs.push('-an');
              else ffArgs.push('-c:a', 'aac');
              ffArgs.push(clipFile);
              execFileSync(FFMPEG, ffArgs, { stdio: 'pipe' });
            } catch {}
          }
        }
        cutFiles.push({
          spliceId: sp.id || `sp_${idx + 1}`,
          role: sp.role || 'main',
          start,
          end,
          muteAudio,
          volume: typeof sp.volume === 'number' ? sp.volume : 100,
          speed: Number(sp.speed || item.playbackRate || 1),
          pacing: sp.pacing || item.pacing || 'normal',
          transitionIntent: sp.transitionIntent || item.transitionIntent || 'hard_cut',
          duckingIntent: sp.duckingIntent || item.duckingIntent || 'light',
          crop,
          watermarks: [...(Array.isArray(item.watermarks) ? item.watermarks : []), ...(Array.isArray(sp.watermarks) ? sp.watermarks : [])],
          note: sp.note || '',
          timingNote: sp.timingNote || '',
          localFile: fs.existsSync(clipFile) ? clipFile : null,
        });
      }
      prepared.push({
        id: item.id,
        title: item.title || '',
        mediaType: 'video',
        pacing: item.pacing || 'normal',
        transitionIntent: item.transitionIntent || 'hard_cut',
        duckingIntent: item.duckingIntent || 'light',
        fxTags: item.fxTags || [],
        sfxTags: item.sfxTags || [],
        markers: item.markers || [],
        clipDirection: item.editingNote?.text || item.userComment || '',
        attachedAudio: item.attachedAudio || null,
        lines: item.lines || [],
        splices: cutFiles,
      });
    }
  }
  return prepared;
}

async function main() {
  try {
    execFileSync('git', ['-C', ROOT, 'pull', '--rebase'], { stdio: 'inherit' });
  } catch {
    console.log('Note: git pull skipped (offline or remote not pushed yet).');
  }

  const pendingReqs = readJson(path.join(DATA_DIR, 'humor-requests.json'), []).filter((r) => r.status !== 'applied');
  const approvedEn = targetMode === 'ph' ? [] : readJson(path.join(DATA_DIR, 'approved-memes.json'), []);
  const approvedPh = targetMode === 'en' ? [] : readJson(path.join(DATA_DIR, 'approved-pinoy.json'), []);
  const episodesData = readJson(path.join(DATA_DIR, 'episodes.json'), { en: {}, ph: {} });

  const preparedEn = approvedEn.length ? await prepareItems(approvedEn, '') : [];
  const preparedPh = approvedPh.length ? await prepareItems(approvedPh, 'pinoy') : [];

  console.log(
    JSON.stringify(
      {
        mode: targetMode,
        pendingHumorRequests: pendingReqs,
        episodes: {
          en: episodesData.en?.activeEpisode || null,
          ph: episodesData.ph?.activeEpisode || null,
        },
        approvedEnCount: approvedEn.length,
        approvedPinoyCount: approvedPh.length,
        preparedEn,
        preparedPh,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
