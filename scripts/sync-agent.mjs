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

async function prepareApprovedMedia() {
  fs.mkdirSync(OUT_MEDIA, { recursive: true });
  const approved = readJson(path.join(DATA_DIR, 'approved-memes.json'), []);
  const ytAvailable = hasYtDlp();
  const hasFfmpeg = fs.existsSync(FFMPEG);

  const prepared = [];
  for (const item of approved) {
    if (item.mediaType === 'image') {
      const extMatch = (item.mediaUrl || '').match(/\.(jpg|jpeg|png|webp|gif)/i);
      const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.jpg';
      const localFile = path.join(OUT_MEDIA, `${item.id}${ext}`);
      if (!fs.existsSync(localFile) && item.mediaUrl?.startsWith('http')) {
        try {
          const r = await fetch(item.mediaUrl, { headers: { 'User-Agent': 'MemeHunter/1.0' } });
          if (r.ok) fs.writeFileSync(localFile, Buffer.from(await r.arrayBuffer()));
        } catch {}
      }
      prepared.push({ id: item.id, mediaType: 'image', localFile: fs.existsSync(localFile) ? localFile : null });
    } else if (item.mediaType === 'video') {
      const clipFile = path.join(OUT_MEDIA, `${item.id}_cut.mp4`);
      const start = Math.max(0, Number(item.clipStart || 0));
      const end = Math.max(start + 1, Number(item.clipEnd || start + 10));
      const duration = end - start;

      if (!fs.existsSync(clipFile) && hasFfmpeg) {
        if (item.videoProvider === 'youtube' && ytAvailable) {
          const rawVid = path.join(OUT_MEDIA, `${item.id}_raw.mp4`);
          try {
            execFileSync('yt-dlp', ['-f', 'best[height<=720][ext=mp4]/best[ext=mp4]/best', '-o', rawVid, item.mediaUrl], { stdio: 'inherit' });
            execFileSync(FFMPEG, ['-y', '-ss', String(start), '-t', String(duration), '-i', rawVid, '-c:v', 'libx264', '-c:a', 'aac', clipFile], { stdio: 'pipe' });
          } catch {}
        } else if (item.videoProvider === 'direct_mp4' && item.mediaUrl?.startsWith('http')) {
          try {
            execFileSync(FFMPEG, ['-y', '-ss', String(start), '-t', String(duration), '-i', item.mediaUrl, '-c:v', 'libx264', '-c:a', 'aac', clipFile], { stdio: 'pipe' });
          } catch {}
        }
      }
      prepared.push({ id: item.id, mediaType: 'video', clipStart: start, clipEnd: end, localFile: fs.existsSync(clipFile) ? clipFile : null });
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
  const approved = readJson(path.join(DATA_DIR, 'approved-memes.json'), []);
  const mediaSummary = await prepareApprovedMedia();

  console.log(
    JSON.stringify(
      {
        pendingHumorRequests: pendingReqs,
        approvedCount: approved.length,
        preparedMedia: mediaSummary,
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
