import { icon } from './icons.js';
import { getAudioBlobUrl } from './audio-db.js';
import { audioEngine } from './audio-engine.js';

export function formatAudioClock(sec) {
  const s = Math.max(0, Number(sec || 0));
  const totalTenths = Math.round(s * 10);
  const tenths = totalTenths % 10;
  const wholeSecs = Math.floor(totalTenths / 10);
  const m = Math.floor(wholeSecs / 60);
  const rem = wholeSecs % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}.${tenths}`;
}

export function renderAudioPlayerHtml({
  playerId = 'mhAudioPlayer',
  blobKey = '',
  script = '',
  voiceId = 'filipino_male',
  voiceName = 'Filipino Male',
  durationSec = 0,
  waveformPeaks = [],
  title = '',
  abBadge = '',
  compact = false,
  isDeviceSpeech = false,
  esc = (s) => String(s ?? ''),
} = {}) {
  const peaks = Array.isArray(waveformPeaks) && waveformPeaks.length
    ? waveformPeaks
    : Array.from({ length: 36 }, (_, i) => Number((0.24 + Math.abs(Math.sin(i * 0.72)) * 0.62).toFixed(2)));

  const barsHtml = peaks
    .map((p, idx) => `<span class="ap-bar" data-idx="${idx}" style="height:${Math.round(Math.max(16, p * 100))}%"></span>`)
    .join('');

  return `
    <div class="mh-audio-player ${compact ? 'is-compact' : ''}" data-audio-player="${esc(playerId)}" data-blob-key="${esc(blobKey)}" data-voice-id="${esc(voiceId)}" data-duration="${Number(durationSec || 0)}" data-device-speech="${isDeviceSpeech ? '1' : '0'}" data-script="${esc(script)}" data-speed="1" data-loop="0">
      <div class="ap-main-row">
        <button type="button" class="btn btn-primary btn-sm ap-play-btn" aria-label="Play audio" data-tooltip="Play / Pause">
          ${icon('play', 13)}
        </button>
        <div class="ap-meta-wrap">
          <div class="ap-top-meta">
            <span class="ap-title">${abBadge ? `<span class="ap-ab-pill">${esc(abBadge)}</span> ` : ''}${esc(title || voiceName)}</span>
            <span class="ap-clock"><b class="ap-cur">00:00.0</b> / <span class="ap-dur">${formatAudioClock(durationSec)}</span></span>
          </div>
          <div class="ap-wave-track" role="slider" aria-label="Audio timeline" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0">
            <div class="ap-wave-bars">${barsHtml}</div>
            <div class="ap-wave-progress" style="width:0%"></div>
          </div>
        </div>
        <div class="ap-vol-group">
          ${compact ? '' : `<button type="button" class="btn btn-xs ap-speed-btn" aria-label="Playback speed" data-tooltip="Cycle playback speed">1x</button>`}
          ${compact ? '' : `<button type="button" class="icon-btn ap-loop-btn" aria-label="Loop playback" data-tooltip="Loop">${icon('repeat', 13)}</button>`}
          <button type="button" class="icon-btn ap-mute-btn" aria-label="Mute" data-tooltip="Mute">${icon('volume2', 14)}</button>
          ${compact ? '' : '<input type="range" class="ap-vol-slider" min="0" max="1" step="0.05" value="1" aria-label="Volume" />'}
          ${blobKey && !isDeviceSpeech ? `<button type="button" class="icon-btn ap-dl-btn" aria-label="Download WAV" data-tooltip="Download WAV">${icon('download', 14)}</button>` : ''}
        </div>
      </div>
    </div>`;
}

class GlobalAudioPlayerController {
  constructor() {
    this.audio = typeof Audio !== 'undefined' ? new Audio() : null;
    this.activeEl = null;
    this.activeKey = '';
    this.raf = null;
    this.muted = false;
    this.volume = 1;
    this.playbackRate = 1;
    this.loop = false;
    this.playingSpeech = false;

    if (this.audio) {
      this.audio.addEventListener('ended', () => {
        if (this.loop && this.activeEl?.dataset.loop === '1') {
          this.audio.currentTime = 0;
          this.audio.play().catch(() => this._stopUi());
          return;
        }
        this._stopUi();
      });
      this.audio.addEventListener('pause', () => this._syncPlayIcon(false));
      this.audio.addEventListener('play', () => {
        this._syncPlayIcon(true);
        this._tick();
      });
    }
  }

  _syncPlayIcon(playing) {
    if (!this.activeEl) return;
    const btn = this.activeEl.querySelector('.ap-play-btn');
    if (btn) btn.innerHTML = icon(playing ? 'pause' : 'play', 13);
  }

  _stopUi() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.playingSpeech = false;
    if (this.activeEl) {
      this._syncPlayIcon(false);
      const cur = this.activeEl.querySelector('.ap-cur');
      const prog = this.activeEl.querySelector('.ap-wave-progress');
      if (cur) cur.textContent = '00:00.0';
      if (prog) prog.style.width = '0%';
      this.activeEl.querySelectorAll('.ap-bar').forEach((b) => b.classList.remove('played'));
    }
  }

  _tick() {
    if (!this.audio || !this.activeEl || this.audio.paused || !document.body.contains(this.activeEl)) {
      this._stopUi();
      return;
    }
    const dur = this.audio.duration || Number(this.activeEl.dataset.duration || 1);
    const cur = this.audio.currentTime || 0;
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;

    const curEl = this.activeEl.querySelector('.ap-cur');
    const durEl = this.activeEl.querySelector('.ap-dur');
    const prog = this.activeEl.querySelector('.ap-wave-progress');
    if (curEl) curEl.textContent = formatAudioClock(cur);
    if (durEl && Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
      durEl.textContent = formatAudioClock(this.audio.duration);
    }
    if (prog) prog.style.width = `${pct.toFixed(1)}%`;

    const bars = this.activeEl.querySelectorAll('.ap-bar');
    const playedCount = Math.round((pct / 100) * bars.length);
    bars.forEach((b, i) => b.classList.toggle('played', i < playedCount));

    this.raf = requestAnimationFrame(() => this._tick());
  }

  async togglePlay(playerEl) {
    if (!playerEl) return;
    const blobKey = playerEl.dataset.blobKey || '';
    const isDeviceSpeech = playerEl.dataset.deviceSpeech === '1';
    const script = playerEl.dataset.script || '';
    const voiceId = playerEl.dataset.voiceId || 'filipino_male';

    // Pause if same player active
    if (this.activeEl === playerEl) {
      if (this.playingSpeech) {
        audioEngine.cancel();
        this._stopUi();
        return;
      }
      if (this.audio && !this.audio.paused) {
        this.audio.pause();
        return;
      }
    }

    audioEngine.cancel();
    if (this.audio && !this.audio.paused) this.audio.pause();
    this._stopUi();
    this.activeEl = playerEl;

    if (isDeviceSpeech || !blobKey) {
      if (!script) return;
      this.playingSpeech = true;
      this._syncPlayIcon(true);
      audioEngine.speakText(script, voiceId, { onEnd: () => this._stopUi() });
      return;
    }

    const url = await getAudioBlobUrl(blobKey);
    if (!url) {
      // Fallback: if blob was cleared across browser sessions, offer speech preview gracefully
      if (script) {
        this.playingSpeech = true;
        this._syncPlayIcon(true);
        audioEngine.speakText(script, voiceId, { onEnd: () => this._stopUi() });
      }
      return;
    }

    if (this.activeKey !== blobKey) {
      this.audio.src = url;
      this.activeKey = blobKey;
    }
    this.audio.muted = this.muted;
    this.audio.volume = this.volume;
    this.playbackRate = Number(playerEl.dataset.speed || 1);
    this.loop = playerEl.dataset.loop === '1';
    this.audio.playbackRate = this.playbackRate;
    this.audio.loop = this.loop;
    await this.audio.play();
  }

  cycleSpeed(playerEl) {
    if (!playerEl) return;
    const speeds = [0.75, 1, 1.25, 1.5];
    const cur = Number(playerEl.dataset.speed || 1);
    const next = speeds[(speeds.indexOf(cur) + 1) % speeds.length];
    playerEl.dataset.speed = String(next);
    const btn = playerEl.querySelector('.ap-speed-btn');
    if (btn) btn.textContent = `${next}x`;
    if (this.activeEl === playerEl && this.audio) {
      this.playbackRate = next;
      this.audio.playbackRate = next;
    }
  }

  toggleLoop(playerEl) {
    if (!playerEl) return;
    const next = playerEl.dataset.loop !== '1';
    playerEl.dataset.loop = next ? '1' : '0';
    const btn = playerEl.querySelector('.ap-loop-btn');
    if (btn) btn.classList.toggle('active', next);
    if (this.activeEl === playerEl && this.audio) {
      this.loop = next;
      this.audio.loop = next;
    }
  }

  seekByFraction(playerEl, frac) {
    if (!playerEl || !this.audio) return;
    const f = Math.max(0, Math.min(1, frac));
    if (this.activeEl !== playerEl || !this.audio.src) {
      this.togglePlay(playerEl).then(() => {
        if (this.audio.duration) this.audio.currentTime = f * this.audio.duration;
      });
      return;
    }
    if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
      this.audio.currentTime = f * this.audio.duration;
      const pct = (f * 100).toFixed(1);
      const prog = playerEl.querySelector('.ap-wave-progress');
      const curEl = playerEl.querySelector('.ap-cur');
      if (prog) prog.style.width = `${pct}%`;
      if (curEl) curEl.textContent = formatAudioClock(this.audio.currentTime);
    }
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val)));
    if (this.audio) this.audio.volume = this.volume;
    this.muted = this.volume === 0;
    if (this.audio) this.audio.muted = this.muted;
  }

  toggleMute(playerEl) {
    this.muted = !this.muted;
    if (this.audio) this.audio.muted = this.muted;
    const btn = playerEl?.querySelector('.ap-mute-btn');
    if (btn) btn.innerHTML = icon(this.muted ? 'volumeX' : 'volume2', 14);
  }

  async downloadWav(playerEl) {
    const blobKey = playerEl?.dataset?.blobKey;
    if (!blobKey) return;
    const url = await getAudioBlobUrl(blobKey);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(playerEl.querySelector('.ap-title')?.textContent || 'memehunter-voice').replace(/[^a-z0-9-_]+/gi, '_').toLowerCase()}.wav`;
    a.click();
  }

  stopAll() {
    audioEngine.cancel();
    if (this.audio && !this.audio.paused) this.audio.pause();
    this._stopUi();
  }
}

export const globalAudioController = new GlobalAudioPlayerController();

export function bindAudioPlayerEvents(container) {
  if (!container || container.dataset.apBound) return;
  container.dataset.apBound = '1';

  container.addEventListener('click', (e) => {
    const playerEl = e.target.closest('[data-audio-player]');
    if (!playerEl) return;
    if (e.target.closest('.ap-play-btn')) {
      globalAudioController.togglePlay(playerEl);
      return;
    }
    if (e.target.closest('.ap-speed-btn')) {
      globalAudioController.cycleSpeed(playerEl);
      return;
    }
    if (e.target.closest('.ap-loop-btn')) {
      globalAudioController.toggleLoop(playerEl);
      return;
    }
    if (e.target.closest('.ap-mute-btn')) {
      globalAudioController.toggleMute(playerEl);
      return;
    }
    if (e.target.closest('.ap-dl-btn')) {
      globalAudioController.downloadWav(playerEl);
      return;
    }
    const track = e.target.closest('.ap-wave-track');
    if (track) {
      const rect = track.getBoundingClientRect();
      const frac = rect.width ? (e.clientX - rect.left) / rect.width : 0;
      globalAudioController.seekByFraction(playerEl, frac);
    }
  });

  container.addEventListener('input', (e) => {
    if (e.target.classList.contains('ap-vol-slider')) {
      globalAudioController.setVolume(e.target.value);
    }
  });
}
