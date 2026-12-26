import { extractWaveformPeaks, getAudioBlob, saveAudioBlob } from './audio-db.js';

const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/+esm';
const KOKORO_CDN = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.0/dist/kokoro.web.js';
const MMS_TGL_MODEL_ID = 'bernettorlando/mms-tts-tgl-ONNX-q8';
const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

export const VOICE_PROFILES = [
  {
    id: 'filipino_male',
    name: 'Filipino Male',
    featured: true,
    age: '21–25',
    gender: 'Male',
    language: 'Filipino · Tagalog · Taglish · Bisaya',
    accent: 'Natural Filipino / Taglish',
    personality: ['Chill', 'Funny', 'Conversational', 'Relaxed', 'Youthful'],
    description:
      'Young Filipino guy (21–25), chill and naturally conversational without stiff announcer energy. Tuned for Tagalog, Taglish, Bisaya banter, meme commentary, and casual stories.',
    sampleText: "Bro, grabe naman 'to. Akala ko seryoso na, yun pala random prank lang pala.",
    engine: 'transformers-mms-tgl',
    model: MMS_TGL_MODEL_ID,
    availability: 'neural-local',
    sculpt: { playbackRate: 0.94, pitchCents: -90, warmthDb: 2.5 },
  },
  {
    id: 'en_male_chill',
    name: 'English Male',
    featured: false,
    age: '22–28',
    gender: 'Male',
    language: 'English (US)',
    accent: 'Natural North American',
    personality: ['Deadpan', 'Calm', 'Dry Humor', 'Direct'],
    description:
      'Dry conversational narration for EN meme compilations, setup hooks, and sarcastic commentary.',
    sampleText: 'Wait, hold on, pause right there because this comment section actually lost its mind.',
    engine: 'kokoro-82m',
    kokoroVoice: 'am_michael',
    model: KOKORO_MODEL_ID,
    availability: 'neural-local',
  },
  {
    id: 'en_female_warm',
    name: 'English Female',
    featured: false,
    age: '22–27',
    gender: 'Female',
    language: 'English (US)',
    accent: 'Conversational American',
    personality: ['Clear', 'Youthful', 'Expressive', 'Natural'],
    description:
      'Natural everyday conversational tone suited for reaction storytelling, context captions, and dialogue.',
    sampleText: 'I honestly thought this clip was edited until the dog looked straight at the camera.',
    engine: 'kokoro-82m',
    kokoroVoice: 'af_heart',
    model: KOKORO_MODEL_ID,
    availability: 'neural-local',
  },
  {
    id: 'web_speech_fil',
    name: 'Device Voice (Express)',
    featured: false,
    age: 'System',
    gender: 'Adaptive',
    language: 'Filipino / English (OS)',
    accent: 'System Speech Engine',
    personality: ['Instant', 'Zero-Download', 'Offline Fallback'],
    description:
      'Instant system speech preview via your browser/OS voice engine. Useful when neural weights cannot be downloaded or for rapid timing checks.',
    sampleText: 'Bro, grabe. Asa man ka gikan? Akala ko nasa bahay ka na.',
    engine: 'web-speech',
    model: 'window.speechSynthesis',
    availability: 'device-instant',
  },
];

// Phonetic dictionary so Tagalog neural VITS reads English/Taglish/internet words cleanly
const TAGLISH_LEXICON = {
  bro: 'bro',
  bruh: 'brah',
  swear: 'swer',
  this: 'dis',
  that: 'dat',
  the: 'da',
  these: 'dis',
  those: 'dows',
  thought: 'tot',
  though: 'dow',
  through: 'tru',
  you: 'yu',
  your: 'yor',
  youre: 'yor',
  already: 'olredi',
  home: 'howm',
  today: 'tudey',
  dumbest: 'damest',
  thing: 'ting',
  ive: 'ayv',
  seen: 'sin',
  literally: 'literali',
  actually: 'aktwali',
  really: 'rili',
  seriously: 'seryosli',
  serious: 'seryos',
  cringe: 'krinj',
  weird: 'wird',
  funny: 'fani',
  hilarious: 'hilaryus',
  crazy: 'kreysi',
  insane: 'inseyn',
  wild: 'wayld',
  random: 'random',
  video: 'bidyo',
  videos: 'bidyos',
  clip: 'klip',
  clips: 'klips',
  meme: 'mim',
  memes: 'mims',
  wait: 'weyt',
  hold: 'howld',
  guys: 'gays',
  guy: 'gay',
  dude: 'dud',
  man: 'man',
  please: 'plis',
  pls: 'plis',
  omg: 'oh em ji',
  wtf: 'wat da fak',
  lol: 'lol',
  lmao: 'el em ey ow',
  fr: 'for ril',
  ngl: 'not gona lay',
  pov: 'pi oh vi',
  literally: 'literali',
  people: 'pipol',
  someone: 'samwan',
  everyone: 'ebriwan',
  what: 'wat',
  why: 'way',
  when: 'wen',
  where: 'wer',
  who: 'hu',
  how: 'haw',
  because: 'bikos',
  never: 'neber',
  always: 'olweys',
  about: 'abawt',
  just: 'jast',
  like: 'layk',
  know: 'now',
  right: 'rayt',
  now: 'naw',
  okay: 'okey',
  ok: 'okey',
  chat: 'tsat',
  check: 'tsek',
  chill: 'tsil',
  vibe: 'bayb',
  prank: 'prangk',
  comment: 'koment',
  comments: 'koments',
  edit: 'edit',
  audio: 'odyo',
  voice: 'boys',
  sound: 'sawnd',
  zoom: 'sum',
  pause: 'pos',
};

const TL_ONES = ['', 'isa', 'dalawa', 'tatlo', 'apat', 'lima', 'anim', 'pito', 'walo', 'siyam'];
function numberToTagalogWords(nStr) {
  const n = Number(nStr);
  if (!Number.isFinite(n) || n < 0 || n > 9999) return nStr;
  if (n === 0) return 'sero';
  if (n < 10) return TL_ONES[n];
  if (n === 10) return 'sampu';
  if (n < 20) return `labing ${TL_ONES[n - 10]}`;
  if (n < 100) {
    const t = Math.floor(n / 10);
    const o = n % 10;
    const prefix = t === 2 ? 'dalawampu' : t === 4 ? 'apatnapu' : t === 6 ? 'animnapu' : t === 9 ? 'siyamnapu' : `${TL_ONES[t]}mpu`;
    return o ? `${prefix}'t ${TL_ONES[o]}` : prefix;
  }
  if (n < 1000) {
    const h = Math.floor(n / 100);
    const r = n % 100;
    const hWord = h === 4 ? 'apat na raan' : h === 6 ? 'anim na raan' : h === 9 ? 'siyam na raan' : `${TL_ONES[h]}ng daan`;
    return r ? `${hWord} at ${numberToTagalogWords(r)}` : hWord;
  }
  return String(n).split('').map((d) => TL_ONES[Number(d)] || 'sero').join(' ');
}

export function applyPronunciationOverrides(text, overrides = [], mode = 'tgl') {
  let out = String(text || '').trim();
  if (!out) return '';

  // Apply custom user pronunciation overrides first
  for (const entry of overrides || []) {
    const word = String(entry?.word || '').trim();
    const spoken = String(entry?.spoken || '').trim();
    if (!word || !spoken) continue;
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), spoken);
  }

  if (mode === 'tgl') {
    out = out.replace(/\b\d{1,4}\b/g, (m) => numberToTagalogWords(m));
    out = out.replace(/\b([A-Za-z']+)\b/g, (full, word) => {
      const key = word.toLowerCase().replace(/'/g, '');
      return TAGLISH_LEXICON[key] || full;
    });
    // Tagalog VITS reads common English digraphs cleaner when mapped lightly
    out = out.replace(/ph/gi, 'f').replace(/sh/gi, 'sy').replace(/th/gi, 't');
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function float32ToWavBlob(samples, sampleRate = 16000) {
  const len = samples.length;
  const buffer = new ArrayBuffer(44 + len * 2);
  const view = new DataView(buffer);
  const writeStr = (offset, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + len * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, len * 2, true);

  let offset = 44;
  for (let i = 0; i < len; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([view], { type: 'audio/wav' });
}

async function sculptCharacterAudio(samples, sampleRate, sculpt) {
  if (!sculpt || typeof OfflineAudioContext === 'undefined') {
    return { samples, sampleRate };
  }
  try {
    const rateFactor = Number(sculpt.playbackRate || 1);
    const targetRate = 22050;
    const outLength = Math.max(256, Math.ceil((samples.length / sampleRate / rateFactor) * targetRate) + 1024);
    const ctx = new OfflineAudioContext(1, outLength, targetRate);

    const srcBuf = ctx.createBuffer(1, samples.length, sampleRate);
    srcBuf.copyToChannel(samples instanceof Float32Array ? samples : Float32Array.from(samples), 0);

    const src = ctx.createBufferSource();
    src.buffer = srcBuf;
    src.playbackRate.value = rateFactor;
    if (typeof src.detune !== 'undefined' && sculpt.pitchCents) {
      src.detune.value = Number(sculpt.pitchCents);
    }

    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 165;
    lowShelf.gain.value = Number(sculpt.warmthDb || 2);

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 2800;
    presence.Q.value = 1.1;
    presence.gain.value = 1.8;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 12;
    comp.ratio.value = 3.2;

    src.connect(lowShelf);
    lowShelf.connect(presence);
    presence.connect(comp);
    comp.connect(ctx.destination);
    src.start(0);

    const rendered = await ctx.startRendering();
    const out = rendered.getChannelData(0);
    // Trim trailing render silence & normalize softly
    let peak = 0.001;
    let lastNonZero = out.length - 1;
    while (lastNonZero > targetRate * 0.25 && Math.abs(out[lastNonZero]) < 0.0008) lastNonZero--;
    const sliced = out.slice(0, Math.min(out.length, lastNonZero + Math.round(targetRate * 0.08)));
    for (let i = 0; i < sliced.length; i++) {
      const a = Math.abs(sliced[i]);
      if (a > peak) peak = a;
    }
    const gain = Math.min(2.2, 0.88 / peak);
    for (let i = 0; i < sliced.length; i++) sliced[i] *= gain;
    return { samples: sliced, sampleRate: targetRate };
  } catch {
    return { samples, sampleRate };
  }
}

function splitIntoBreathChunks(text) {
  const parts = String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) return [];
  const merged = [];
  for (const p of parts) {
    if (merged.length && merged[merged.length - 1].length + p.length < 95) {
      merged[merged.length - 1] += ` ${p}`;
    } else {
      merged.push(p);
    }
  }
  return merged;
}

function withAbortSignal(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(Object.assign(new Error('Aborted'), { code: 'ABORTED' }));
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(Object.assign(new Error('Aborted'), { code: 'ABORTED' }));
    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(promise).then(
      (val) => { signal.removeEventListener('abort', onAbort); resolve(val); },
      (err) => { signal.removeEventListener('abort', onAbort); reject(err); }
    );
  });
}

class MemeHunterAudioEngine {
  constructor() {
    this.models = new Map();
    this.activeSpeech = null;
  }

  getVoices() {
    return VOICE_PROFILES;
  }

  getVoice(voiceId) {
    return VOICE_PROFILES.find((v) => v.id === voiceId) || VOICE_PROFILES[0];
  }

  getCapabilities() {
    return {
      webgpu: typeof navigator !== 'undefined' && Boolean(navigator.gpu),
      wasm: typeof WebAssembly !== 'undefined',
      indexedDb: typeof indexedDB !== 'undefined',
      speechSynthesis: typeof window !== 'undefined' && 'speechSynthesis' in window,
    };
  }

  estimateDuration(script, wordsPerSecond = 2.65) {
    const clean = String(script || '').trim();
    if (!clean) return 0;
    const words = clean.split(/\s+/).filter(Boolean).length;
    return Number(Math.max(1.2, words / wordsPerSecond).toFixed(1));
  }

  isVoiceCachedInSession(voiceId) {
    const p = this.getVoice(voiceId);
    return this.models.has(p.engine) || p.engine === 'web-speech';
  }

  cancel() {
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {}
    if (this.activeSpeech?.stop) {
      try { this.activeSpeech.stop(); } catch {}
    }
    this.activeSpeech = null;
  }

  async _ensureTransformersTgl(onProgress, signal) {
    if (this.models.has('transformers-mms-tgl')) return this.models.get('transformers-mms-tgl');
    if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

    onProgress?.({ phase: 'loading_runtime', pct: 8, message: 'Preparing Filipino Male voice runtime...' });
    let mod;
    try {
      mod = await withAbortSignal(import(TRANSFORMERS_CDN), signal);
    } catch (err) {
      if (err?.code === 'ABORTED') throw err;
      throw Object.assign(new Error(err?.message || 'Could not load neural runtime CDN'), { code: 'RUNTIME_LOAD_FAILED' });
    }
    if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

    mod.env.allowLocalModels = false;
    onProgress?.({ phase: 'downloading_model', pct: 18, message: 'Downloading & caching Filipino Male neural voice (~38MB first time)...' });

    try {
      const pipePromise = mod.pipeline('text-to-speech', MMS_TGL_MODEL_ID, {
        dtype: 'q8',
        progress_callback: (ev) => {
          if (signal?.aborted) return;
          if (ev?.status === 'progress' && typeof ev.progress === 'number') {
            const pct = Math.min(82, Math.max(18, Math.round(18 + ev.progress * 0.64)));
            onProgress?.({
              phase: 'downloading_model',
              pct,
              message: `Preparing Filipino Male voice... ${Math.round(ev.progress)}%`,
            });
          } else if (ev?.status === 'ready') {
            onProgress?.({ phase: 'ready', pct: 84, message: 'Filipino Male voice model cached locally.' });
          }
        },
      });
      const synth = await withAbortSignal(pipePromise, signal);
      this.models.set('transformers-mms-tgl', synth);
      return synth;
    } catch (err) {
      if (err?.code === 'ABORTED') throw err;
      throw Object.assign(new Error(err?.message || 'Model initialization failed'), { code: 'MODEL_LOAD_FAILED' });
    }
  }

  async _ensureKokoro(onProgress, signal) {
    if (this.models.has('kokoro-82m')) return this.models.get('kokoro-82m');
    if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

    onProgress?.({ phase: 'loading_runtime', pct: 10, message: 'Loading Kokoro local voice runtime...' });
    let KokoroTTS;
    try {
      const mod = await withAbortSignal(import(KOKORO_CDN), signal);
      KokoroTTS = mod.KokoroTTS;
    } catch (err) {
      if (err?.code === 'ABORTED') throw err;
      throw Object.assign(new Error(err?.message || 'Could not load Kokoro CDN'), { code: 'RUNTIME_LOAD_FAILED' });
    }
    if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

    const preferredDevice = typeof navigator !== 'undefined' && navigator.gpu ? 'webgpu' : 'wasm';
    for (const dev of preferredDevice === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm']) {
      try {
        onProgress?.({
          phase: 'downloading_model',
          pct: 25,
          message: `Preparing English neural voice (${dev.toUpperCase()})...`,
        });
        const tts = await withAbortSignal(KokoroTTS.from_pretrained(KOKORO_MODEL_ID, { dtype: 'q8', device: dev }), signal);
        this.models.set('kokoro-82m', tts);
        return tts;
      } catch (err) {
        if (err?.code === 'ABORTED') throw err;
        if (dev === 'wasm') {
          throw Object.assign(new Error(err?.message || 'Kokoro model load failed'), { code: 'MODEL_LOAD_FAILED' });
        }
      }
    }
    throw Object.assign(new Error('Kokoro voice initialization failed'), { code: 'MODEL_LOAD_FAILED' });
  }

  async generate({ script, voiceId = 'filipino_male', pronunciations = [], onProgress, signal } = {}) {
    const cleanScript = String(script || '').trim();
    if (!cleanScript) {
      throw Object.assign(new Error('Write a script first.'), { code: 'EMPTY_SCRIPT', userMessage: 'Write a script before generating audio.' });
    }
    const profile = this.getVoice(voiceId);

    if (profile.engine === 'web-speech') {
      return {
        engine: 'web-speech',
        voiceId: profile.id,
        voiceName: profile.name,
        script: cleanScript,
        normalizedScript: cleanScript,
        durationSec: this.estimateDuration(cleanScript),
        blob: null,
        waveformPeaks: Array.from({ length: 48 }, (_, i) => Number((0.25 + Math.abs(Math.sin(i * 0.6)) * 0.65).toFixed(2))),
        isDeviceSpeech: true,
      };
    }

    try {
      if (profile.engine === 'transformers-mms-tgl') {
        const synth = await this._ensureTransformersTgl(onProgress, signal);
        if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

        const normalizedText = applyPronunciationOverrides(cleanScript, pronunciations, 'tgl');
        const chunks = splitIntoBreathChunks(normalizedText);
        onProgress?.({ phase: 'synthesizing', pct: 86, message: `Synthesizing ${chunks.length} phrase${chunks.length === 1 ? '' : 's'}...` });

        const pieces = [];
        let sr = 16000;
        const gapSamples = Math.round(sr * 0.14);
        for (let i = 0; i < chunks.length; i++) {
          if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });
          const out = await withAbortSignal(synth(chunks[i]), signal);
          sr = Number(out.sampling_rate || 16000);
          pieces.push(out.audio);
          if (i < chunks.length - 1) pieces.push(new Float32Array(gapSamples));
          onProgress?.({
            phase: 'synthesizing',
            pct: Math.min(95, 86 + Math.round(((i + 1) / chunks.length) * 9)),
            message: `Synthesizing locally (${i + 1}/${chunks.length})...`,
          });
        }

        const totalLen = pieces.reduce((acc, arr) => acc + arr.length, 0);
        const combined = new Float32Array(totalLen);
        let offset = 0;
        for (const p of pieces) {
          combined.set(p, offset);
          offset += p.length;
        }

        const sculpted = await sculptCharacterAudio(combined, sr, profile.sculpt);
        const blob = float32ToWavBlob(sculpted.samples, sculpted.sampleRate);
        const durationSec = Number((sculpted.samples.length / sculpted.sampleRate).toFixed(2));
        const waveformPeaks = extractWaveformPeaks(sculpted.samples, 48);

        onProgress?.({ phase: 'done', pct: 100, message: 'Audio ready.' });
        return {
          engine: profile.engine,
          voiceId: profile.id,
          voiceName: profile.name,
          script: cleanScript,
          normalizedScript: normalizedText,
          durationSec,
          blob,
          waveformPeaks,
          isDeviceSpeech: false,
        };
      }

      if (profile.engine === 'kokoro-82m') {
        const tts = await this._ensureKokoro(onProgress, signal);
        if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

        const normalizedText = applyPronunciationOverrides(cleanScript, pronunciations, 'en');
        onProgress?.({ phase: 'synthesizing', pct: 86, message: `Generating ${profile.name} audio...` });

        const audio = await tts.generate(normalizedText, { voice: profile.kokoroVoice || 'am_michael' });
        if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

        const blob = audio.toBlob ? audio.toBlob() : float32ToWavBlob(audio.audio, audio.sampling_rate || 24000);
        const samples = audio.audio || new Float32Array(2400);
        const sr = Number(audio.sampling_rate || 24000);
        const durationSec = Number((samples.length / sr).toFixed(2));
        const waveformPeaks = extractWaveformPeaks(samples, 48);

        onProgress?.({ phase: 'done', pct: 100, message: 'Audio ready.' });
        return {
          engine: profile.engine,
          voiceId: profile.id,
          voiceName: profile.name,
          script: cleanScript,
          normalizedScript: normalizedText,
          durationSec,
          blob,
          waveformPeaks,
          isDeviceSpeech: false,
        };
      }

      throw new Error(`Unsupported engine "${profile.engine}"`);
    } catch (err) {
      if (err?.code === 'ABORTED' || err?.name === 'AbortError' || signal?.aborted) {
        throw Object.assign(new Error('Generation cancelled'), {
          code: 'ABORTED',
          userMessage: 'Voice generation cancelled.',
          canUseFallbackEngine: false,
          technical: 'User aborted active generation.',
        });
      }
      throw Object.assign(new Error(err?.message || 'Generation failed'), {
        code: err?.code || 'ENGINE_LOAD_FAILED',
        userMessage: `${profile.name} voice engine could not be loaded.`,
        canUseFallbackEngine: true,
        technical: err?.message || String(err),
      });
    }
  }

  async playSample(voiceId, { onProgress, onDone } = {}) {
    this.cancel();
    const profile = this.getVoice(voiceId);
    const cacheKey = `__sample_${profile.id}`;

    // 1. Play cached sample WAV from IndexedDB if available
    const existing = await getAudioBlob(cacheKey);
    if (existing) {
      const url = URL.createObjectURL(existing);
      const audioEl = new Audio(url);
      this.activeSpeech = {
        stop: () => {
          audioEl.pause();
          try { URL.revokeObjectURL(url); } catch {}
        },
      };
      audioEl.onended = () => {
        try { URL.revokeObjectURL(url); } catch {}
        onDone?.();
      };
      await audioEl.play();
      return { source: 'cached_neural', durationSec: audioEl.duration || 4.8 };
    }

    // 2. If neural model is already warm in memory, synthesize & cache real 5s sample
    if (this.models.has(profile.engine)) {
      const res = await this.generate({ script: profile.sampleText, voiceId: profile.id, onProgress });
      if (res.blob) {
        await saveAudioBlob(cacheKey, res.blob);
        const url = URL.createObjectURL(res.blob);
        const audioEl = new Audio(url);
        this.activeSpeech = {
          stop: () => {
            audioEl.pause();
            try { URL.revokeObjectURL(url); } catch {}
          },
        };
        audioEl.onended = () => {
          try { URL.revokeObjectURL(url); } catch {}
          onDone?.();
        };
        await audioEl.play();
        return { source: 'neural_fresh', durationSec: res.durationSec };
      }
    }

    // 3. Otherwise use instant local device preview without stalling 40-80MB download just for a sample listen
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      return new Promise((resolve) => {
        const u = new SpeechSynthesisUtterance(profile.sampleText);
        const voices = window.speechSynthesis.getVoices() || [];
        const match =
          profile.id === 'filipino_male'
            ? voices.find((v) => /fil|tl|en-ph/i.test(v.lang)) || voices.find((v) => /angelo|male/i.test(v.name))
            : profile.id === 'en_female_warm'
            ? voices.find((v) => /female|aria|jenny|samantha|zira/i.test(v.name))
            : voices.find((v) => /male|guy|daniel|david|mark/i.test(v.name));
        if (match) u.voice = match;
        u.pitch = profile.id === 'en_female_warm' ? 1.06 : 0.94;
        u.rate = profile.id === 'filipino_male' ? 0.98 : 1.0;
        u.onend = () => {
          onDone?.();
          resolve({ source: 'device_preview', durationSec: this.estimateDuration(profile.sampleText) });
        };
        u.onerror = () => {
          onDone?.();
          resolve({ source: 'device_preview', durationSec: 4.5 });
        };
        window.speechSynthesis.speak(u);
      });
    }

    onDone?.();
    return { source: 'unavailable', durationSec: 4.5 };
  }

  speakText(text, voiceId = 'filipino_male', { onEnd } = {}) {
    this.cancel();
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onEnd?.();
      return;
    }
    const u = new SpeechSynthesisUtterance(String(text || ''));
    const profile = this.getVoice(voiceId);
    const voices = window.speechSynthesis.getVoices() || [];
    const match =
      profile.id.includes('fil') || profile.engine === 'web-speech'
        ? voices.find((v) => /fil|tl|en-ph/i.test(v.lang))
        : voices.find((v) => /en/i.test(v.lang));
    if (match) u.voice = match;
    u.pitch = 0.96;
    u.rate = 0.98;
    u.onend = () => onEnd?.();
    u.onerror = () => onEnd?.();
    window.speechSynthesis.speak(u);
  }
}

export const audioEngine = new MemeHunterAudioEngine();
