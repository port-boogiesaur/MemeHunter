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
      prepared.push({ id: item.id, mediaType: 'image', localFile: fs.existsSync(localFile) ? localFile : null });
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
        const suffix = splices.length > 1 ? `_splice_${idx + 1}` : '_cut';
        const clipFile = path.join(dir, `${item.id}${suffix}.mp4`);

        if (!fs.existsSync(clipFile) && hasFfmpeg) {
          const src = item.videoProvider === 'direct_mp4' ? item.mediaUrl : rawVid && fs.existsSync(rawVid) ? rawVid : null;
          if (src) {
            try {
              const ffArgs = muteAudio
                ? ['-y', '-ss', String(start), '-t', String(duration), '-i', src, '-c:v', 'libx264', '-an', clipFile]
                : ['-y', '-ss', String(start), '-t', String(duration), '-i', src, '-c:v', 'libx264', '-c:a', 'aac', clipFile];
              execFileSync(FFMPEG, ffArgs, { stdio: 'pipe' });
            } catch {}
          }
        }
        cutFiles.push({
          spliceId: sp.id || `sp_${idx + 1}`,
          start,
          end,
          muteAudio,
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
