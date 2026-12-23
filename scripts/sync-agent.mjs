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
const FFPROBE = process.env.FFPROBE_PATH || FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');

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

function probeDimensions(srcPath) {
  try {
    if (fs.existsSync(FFPROBE)) {
      const out = execFileSync(
        FFPROBE,
        ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', srcPath],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      );
      const st = JSON.parse(out)?.streams?.[0];
      if (st?.width > 0 && st?.height > 0) return { width: Number(st.width), height: Number(st.height) };
    }
  } catch {}
  return { width: 1280, height: 720 };
}

function buildWatermarkComplexGraph(watermarks = [], width = 1280, height = 720, cropFilter = '') {
  if (!watermarks.length) {
    return cropFilter ? { filter: null, simpleVf: cropFilter } : { filter: null, simpleVf: null };
  }
  const nodes = [];
  let curLabel = '0:v';

  watermarks.forEach((wm, idx) => {
    if (!wm?.box) return;
    const rawW = Math.max(12, Math.round((Number(wm.box.w || 5) / 100) * width));
    const rawH = Math.max(12, Math.round((Number(wm.box.h || 5) / 100) * height));
    const rawX = Math.max(4, Math.min(width - rawW - 4, Math.round((Number(wm.box.x || 0) / 100) * width)));
    const rawY = Math.max(4, Math.min(height - rawH - 4, Math.round((Number(wm.box.y || 0) / 100) * height)));
    const feather = Math.max(2, Math.min(20, Number(wm.feather || 8)));

    const pad = Math.min(12, Math.max(4, Math.round(feather * 0.8)));
    const cropX = Math.max(2, rawX - pad);
    const cropY = Math.max(2, rawY - pad);
    const cropW = Math.min(width - cropX - 2, rawW + pad * 2);
    const cropH = Math.min(height - cropY - 2, rawH + pad * 2);
    const innerX = rawX - cropX;
    const innerY = rawY - cropY;
    const innerW = Math.max(6, Math.min(cropW - innerX - 2, rawW));
    const innerH = Math.max(6, Math.min(cropH - innerY - 2, rawH));

    const rx = Math.max(4, Math.round(cropW / 2 - 2));
    const ry = Math.max(4, Math.round(cropH / 2 - 2));
    const cx = Math.round(cropW / 2);
    const cy = Math.round(cropH / 2);
    const slope = (2.2 + (24 - feather) * 0.14).toFixed(2);
    const origLbl = `wmOrig${idx}`;
    const srcLbl = `wmSrc${idx}`;
    const patchLbl = `wmPatch${idx}`;
    const outLbl = `wmOut${idx}`;

    let modeOps;
    if (wm.blendMode === 'clone_patch' && wm.cloneSource) {
      const sCx = Math.round((Number(wm.cloneSource.x) / 100) * width);
      const sCy = Math.round((Number(wm.cloneSource.y) / 100) * height);
      const srcX = Math.max(0, Math.min(width - cropW, sCx - cx));
      const srcY = Math.max(0, Math.min(height - cropH, sCy - cy));
      modeOps = `crop=${cropW}:${cropH}:${srcX}:${srcY},format=yuva420p`;
    } else if (wm.blendMode === 'temporal_pixel_clean') {
      modeOps = `crop=${cropW}:${cropH}:${cropX}:${cropY},tmix=frames=5:weights='1 2 4 2 1',delogo=x=${innerX}:y=${innerY}:w=${innerW}:h=${innerH}:show=0,noise=alls=2:allf=t,format=yuva420p`;
    } else if (wm.blendMode === 'soft_blur_blend') {
      modeOps = `crop=${cropW}:${cropH}:${cropX}:${cropY},delogo=x=${innerX}:y=${innerY}:w=${innerW}:h=${innerH}:show=0,gblur=sigma=2.2,noise=alls=3:allf=t,format=yuva420p`;
    } else {
      // content_aware_inpaint: exact localized delogo + subtle grain match + elliptical feathered border mask
      modeOps = `crop=${cropW}:${cropH}:${cropX}:${cropY},delogo=x=${innerX}:y=${innerY}:w=${innerW}:h=${innerH}:show=0,noise=alls=3:allf=t,format=yuva420p`;
    }

    const alphaExpr = `255*max(0,min(1,(1-hypot((X-${cx})/${rx},(Y-${cy})/${ry}))*${slope}))`;
    nodes.push(`[${curLabel}]split=2[${origLbl}][${srcLbl}]`);
    nodes.push(`[${srcLbl}]${modeOps},geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='${alphaExpr}'[${patchLbl}]`);
    nodes.push(`[${origLbl}][${patchLbl}]overlay=${cropX}:${cropY}:shortest=1[${outLbl}]`);
    curLabel = outLbl;
  });

  if (cropFilter) {
    nodes.push(`[${curLabel}]${cropFilter}[finalOut]`);
    curLabel = 'finalOut';
  }
  return { filter: nodes.join(';'), outMap: `[${curLabel}]` };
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
          const { width, height } = probeDimensions(outImg);
          const graph = buildWatermarkComplexGraph(wms, width, height, '');
          if (graph.filter) {
            execFileSync(FFMPEG, ['-y', '-i', outImg, '-filter_complex', graph.filter, '-map', graph.outMap, cleanImg], { stdio: 'pipe' });
            if (fs.existsSync(cleanImg)) outImg = cleanImg;
          }
        } catch {}
      }
      prepared.push({ id: item.id, mediaType: 'image', watermarks: wms, localFile: outImg });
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
              const allWms = [...(Array.isArray(item.watermarks) ? item.watermarks : []), ...(Array.isArray(sp.watermarks) ? sp.watermarks : [])];
              let cropFilter = '';
              if (hasCrop) {
                const wFrac = Math.max(0.1, 1 - (crop.left + crop.right) / 100);
                const hFrac = Math.max(0.1, 1 - (crop.top + crop.bottom) / 100);
                const xFrac = crop.left / 100;
                const yFrac = crop.top / 100;
                cropFilter = `crop=trunc(iw*${wFrac.toFixed(4)}/2)*2:trunc(ih*${hFrac.toFixed(4)}/2)*2:iw*${xFrac.toFixed(4)}:ih*${yFrac.toFixed(4)}`;
              }
              const ffArgs = ['-y', '-ss', String(start), '-t', String(duration), '-i', src];
              if (allWms.length) {
                const { width, height } = probeDimensions(src);
                const graph = buildWatermarkComplexGraph(allWms, width, height, cropFilter);
                if (graph.filter) {
                  ffArgs.push('-filter_complex', graph.filter, '-map', graph.outMap, '-map', '0:a?');
                }
              } else if (cropFilter) {
                ffArgs.push('-vf', cropFilter);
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
          start,
          end,
          muteAudio,
          crop,
          watermarks: [...(Array.isArray(item.watermarks) ? item.watermarks : []), ...(Array.isArray(sp.watermarks) ? sp.watermarks : [])],
          note: sp.note || '',
          localFile: fs.existsSync(clipFile) ? clipFile : null,
        });
      }
      prepared.push({ id: item.id, mediaType: 'video', splices: cutFiles });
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

  const preparedEn = approvedEn.length ? await prepareItems(approvedEn, '') : [];
  const preparedPh = approvedPh.length ? await prepareItems(approvedPh, 'pinoy') : [];

  console.log(
    JSON.stringify(
      {
        mode: targetMode,
        pendingHumorRequests: pendingReqs,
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
