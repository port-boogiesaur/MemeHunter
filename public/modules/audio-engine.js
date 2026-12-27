import { extractWaveformPeaks, getAudioBlob, saveAudioBlob } from './audio-db.js';

const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/+esm';
const KOKORO_CDN = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.0/dist/kokoro.web.js';
const MMS_TGL_MODEL_ID = 'bernettorlando/mms-tts-tgl-ONNX-q8';
const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

export const VOICE_STYLES = [
  { id: 'neutral', label: 'Neutral', speedMult: 1.0, pauseMult: 1.0, pitchSpan: 0.7, energyVar: 0.45, empBoostDb: 1.4, note: 'Balanced everyday speech' },
  { id: 'conversational', label: 'Conversational', speedMult: 1.02, pauseMult: 0.92, pitchSpan: 1.0, energyVar: 0.75, empBoostDb: 2.2, note: 'Natural casual phrasing & fluid pacing' },
  { id: 'storyteller', label: 'Storyteller', speedMult: 0.96, pauseMult: 1.18, pitchSpan: 1.1, energyVar: 0.85, empBoostDb: 2.6, note: 'Reflective pauses & warm narrative arc' },
  { id: 'documentary', label: 'Documentary', speedMult: 0.95, pauseMult: 1.12, pitchSpan: 0.65, energyVar: 0.4, empBoostDb: 1.6, note: 'Measured, calm, authoritative cadence' },
  { id: 'casual', label: 'Casual', speedMult: 1.04, pauseMult: 0.88, pitchSpan: 0.95, energyVar: 0.7, empBoostDb: 2.0, note: 'Relaxed banter & natural contractions' },
  { id: 'energetic', label: 'Energetic', speedMult: 1.1, pauseMult: 0.78, pitchSpan: 1.25, energyVar: 1.0, empBoostDb: 3.1, note: 'Faster hooks, punchy short-form cadence' },
  { id: 'calm', label: 'Calm', speedMult: 0.92, pauseMult: 1.22, pitchSpan: 0.55, energyVar: 0.35, empBoostDb: 1.2, note: 'Gentle softer delivery with longer rests' },
  { id: 'serious', label: 'Serious', speedMult: 0.94, pauseMult: 1.08, pitchSpan: 0.5, energyVar: 0.4, empBoostDb: 1.8, note: 'Tighter pitch band, deliberate stops' },
  { id: 'playful', label: 'Playful', speedMult: 1.06, pauseMult: 0.9, pitchSpan: 1.2, energyVar: 0.95, empBoostDb: 2.8, note: 'Light upbeat inflections for reactions' },
  { id: 'dramatic', label: 'Dramatic', speedMult: 0.93, pauseMult: 1.32, pitchSpan: 1.3, energyVar: 1.0, empBoostDb: 3.4, note: 'Extended dramatic holds & strong emphasis' },
];

export const DEFAULT_HUMANIZE = {
  expressiveness: 62,
  prosodyVar: 58,
  pitchVar: 48,
  paceVar: 52,
  pauseNaturalness: 68,
  emphasis: 64,
  breathMode: 'natural', // off | light | natural | strong
};

export const POST_PROCESSING_PRESETS = {
  natural_voice: {
    id: 'natural_voice',
    name: 'Natural Voice',
    warmth: 22,
    presence: 18,
    air: 15,
    compression: 26,
    loudness: 68,
    deesser: 34,
    noiseCleanup: 44,
    reverb: 5,
    stereoWidth: 12,
  },
  warm_mic: {
    id: 'warm_mic',
    name: 'Warm Studio Mic',
    warmth: 42,
    presence: 26,
    air: 22,
    compression: 38,
    loudness: 74,
    deesser: 42,
    noiseCleanup: 50,
    reverb: 9,
    stereoWidth: 18,
  },
  social_punch: {
    id: 'social_punch',
    name: 'Short-Form Broadcast',
    warmth: 28,
    presence: 44,
    air: 30,
    compression: 56,
    loudness: 84,
    deesser: 48,
    noiseCleanup: 60,
    reverb: 4,
    stereoWidth: 22,
  },
  unprocessed: {
    id: 'unprocessed',
    name: 'Raw Output',
    warmth: 0,
    presence: 0,
    air: 0,
    compression: 0,
    loudness: 55,
    deesser: 0,
    noiseCleanup: 15,
    reverb: 0,
    stereoWidth: 0,
  },
};

export const DEFAULT_POST_PROCESSING = { ...POST_PROCESSING_PRESETS.natural_voice, preset: 'natural_voice' };

export const VOICE_PRESETS = [
  {
    id: 'natural',
    name: 'Natural',
    desc: 'Balanced everyday mic speech (default).',
    style: 'conversational',
    humanize: { ...DEFAULT_HUMANIZE },
    postProcessing: { ...POST_PROCESSING_PRESETS.natural_voice, preset: 'natural_voice' },
  },
  {
    id: 'conversational',
    name: 'Conversational',
    desc: 'Relaxed Filipino/English banter with smooth clause flow.',
    style: 'conversational',
    humanize: { expressiveness: 68, prosodyVar: 66, pitchVar: 54, paceVar: 60, pauseNaturalness: 64, emphasis: 66, breathMode: 'natural' },
    postProcessing: { ...POST_PROCESSING_PRESETS.natural_voice, preset: 'natural_voice' },
  },
  {
    id: 'storyteller',
    name: 'Storyteller',
    desc: 'Warm measured storytelling with reflective pauses.',
    style: 'storyteller',
    humanize: { expressiveness: 72, prosodyVar: 70, pitchVar: 56, paceVar: 58, pauseNaturalness: 82, emphasis: 72, breathMode: 'natural' },
    postProcessing: { ...POST_PROCESSING_PRESETS.warm_mic, preset: 'warm_mic' },
  },
  {
    id: 'documentary',
    name: 'Documentary',
    desc: 'Calm, controlled narrative delivery.',
    style: 'documentary',
    humanize: { expressiveness: 44, prosodyVar: 42, pitchVar: 32, paceVar: 35, pauseNaturalness: 74, emphasis: 52, breathMode: 'light' },
    postProcessing: { ...POST_PROCESSING_PRESETS.warm_mic, preset: 'warm_mic', compression: 32, presence: 22 },
  },
  {
    id: 'social_meme',
    name: 'Social / Meme',
    desc: 'Crisp hook timing & playful emphasis for Shorts/Reels.',
    style: 'energetic',
    humanize: { expressiveness: 82, prosodyVar: 78, pitchVar: 68, paceVar: 74, pauseNaturalness: 56, emphasis: 84, breathMode: 'light' },
    postProcessing: { ...POST_PROCESSING_PRESETS.social_punch, preset: 'social_punch' },
  },
  {
    id: 'calm_narration',
    name: 'Calm Narration',
    desc: 'Slower, softer relaxed delivery.',
    style: 'calm',
    humanize: { expressiveness: 48, prosodyVar: 45, pitchVar: 36, paceVar: 38, pauseNaturalness: 84, emphasis: 45, breathMode: 'natural' },
    postProcessing: { ...POST_PROCESSING_PRESETS.warm_mic, preset: 'warm_mic', loudness: 62, compression: 20, air: 10 },
  },
];

export const VOICE_PROFILES = [
  {
    id: 'filipino_male',
    name: 'Filipino Male',
    featured: true,
    age: '21–25',
    gender: 'Male',
    language: 'Filipino · Tagalog · Taglish · Bisaya',
    accent: 'Natural Filipino / Taglish',
    defaultStyle: 'conversational',
    personality: ['Chill', 'Funny', 'Conversational', 'Relaxed', 'Youthful'],
    description:
      'Young Filipino guy (21–25), chill and naturally conversational without stiff announcer energy. Tuned for Tagalog, Taglish, Bisaya banter, meme commentary, and casual stories.',
    sampleText: "Bro, grabe naman 'to. Akala ko seryoso na, yun pala random prank lang.",
    engine: 'transformers-mms-tgl',
    model: MMS_TGL_MODEL_ID,
    availability: 'neural-local',
    sculpt: { baseRate: 1.0, baseDetuneCents: -24 },
  },
  {
    id: 'en_male_chill',
    name: 'English Male (Chill)',
    featured: false,
    age: '21–25',
    gender: 'Male',
    language: 'English (US)',
    accent: 'Youthful Conversational',
    defaultStyle: 'conversational',
    personality: ['Chill', 'Playful', 'Deadpan', 'Storyteller'],
    description:
      'Relaxed conversational narration for meme setups, dry reactions, and short-form stories using Kokoro neural synthesis.',
    sampleText: 'Wait, hold on, pause right there because this comment section actually lost its mind.',
    engine: 'kokoro-82m',
    kokoroVoice: 'am_puck',
    model: KOKORO_MODEL_ID,
    availability: 'neural-local',
    sculpt: { baseRate: 1.0, baseDetuneCents: 0 },
  },
  {
    id: 'en_male_story',
    name: 'English Male (Story)',
    featured: false,
    age: '24–30',
    gender: 'Male',
    language: 'English (US)',
    accent: 'Warm North American',
    defaultStyle: 'storyteller',
    personality: ['Warm', 'Documentary', 'Steady', 'Natural'],
    description:
      'Warm grounded storytelling & documentary voiceover powered locally by Kokoro neural TTS.',
    sampleText: 'Nobody expected the dog to come back. But every morning, he waited outside the same door.',
    engine: 'kokoro-82m',
    kokoroVoice: 'am_michael',
    model: KOKORO_MODEL_ID,
    availability: 'neural-local',
    sculpt: { baseRate: 1.0, baseDetuneCents: 0 },
  },
  {
    id: 'en_female_warm',
    name: 'English Female',
    featured: false,
    age: '22–27',
    gender: 'Female',
    language: 'English (US)',
    accent: 'Conversational American',
    defaultStyle: 'conversational',
    personality: ['Clear', 'Youthful', 'Expressive', 'Natural'],
    description:
      'Natural everyday conversational tone suited for reaction storytelling, context captions, and dialogue.',
    sampleText: 'I honestly thought this clip was edited until the dog looked straight at the camera.',
    engine: 'kokoro-82m',
    kokoroVoice: 'af_heart',
    model: KOKORO_MODEL_ID,
    availability: 'neural-local',
    sculpt: { baseRate: 1.0, baseDetuneCents: 0 },
  },
  {
    id: 'web_speech_fil',
    name: 'Device Voice (Express)',
    featured: false,
    age: 'System',
    gender: 'Adaptive',
    language: 'Filipino / English (OS)',
    accent: 'System Speech Engine',
    defaultStyle: 'neutral',
    personality: ['Instant', 'Zero-Download', 'Offline Fallback'],
    description:
      'Instant system speech preview via your browser/OS voice engine. Useful when neural weights cannot be downloaded.',
    sampleText: 'Bro, grabe. Asa man ka gikan? Akala ko nasa bahay ka na.',
    engine: 'web-speech',
    model: 'window.speechSynthesis',
    availability: 'device-instant',
    sculpt: { baseRate: 1.0, baseDetuneCents: 0 },
  },
];

// Expanded Taglish + Bisaya + Internet slang phonetic normalization for MMS-TTS-TGL VITS
export const TAGLISH_LEXICON = {
  bro: 'bro', bruh: 'brah', dude: 'dud', guys: 'gays', guy: 'gay', man: 'man',
  i: 'ay', we: 'wi', he: 'hi', she: 'syi', it: 'it',
  was: 'was', were: 'wer', are: 'ar', have: 'hab', has: 'has', had: 'had', will: 'wil',
  with: 'wid', without: 'widawt', here: 'hir', from: 'fram', to: 'tu',
  swear: 'swer', thought: 'tot', though: 'dow', through: 'tru', think: 'tingk',
  this: 'dis', that: 'dat', these: 'dis', those: 'dows', the: 'da', there: 'der', their: 'der',
  theyre: 'deyr', they: 'dey', them: 'dem', then: 'den', than: 'dan',
  you: 'yu', your: 'yor', youre: 'yor', youve: 'yuv', youll: 'yul',
  ive: 'ayv', im: 'aym', ill: 'ayl', id: 'ayd',
  dont: 'downt', cant: 'kant', wont: 'wownt', didnt: 'dident', doesnt: 'dasent', isnt: 'isent',
  wasnt: 'wasent', werent: 'werent', could: 'kud', would: 'wud', should: 'syud',
  already: 'olredi', home: 'howm', house: 'haws', today: 'tudey', tonight: 'tunayt', tomorrow: 'tumorow',
  dumbest: 'damest', dumb: 'dam', stupid: 'istyupid', thing: 'ting', things: 'tings',
  seen: 'sin', see: 'si', look: 'luk', looking: 'luking', watch: 'wats', watching: 'watsing',
  literally: 'literali', actually: 'aktwali', really: 'rili', seriously: 'seryosli', serious: 'seryos',
  finally: 'faynali', basically: 'beysikali', honestly: 'onestli', probably: 'probabli',
  cringe: 'krinj', weird: 'wird', funny: 'fani', hilarious: 'hilaryus',
  crazy: 'kreysi', insane: 'inseyn', wild: 'wayld', random: 'random', chaotic: 'keyotik', chaos: 'keyos',
  video: 'bidyo', videos: 'bidyos', clip: 'klip', clips: 'klips', meme: 'mim', memes: 'mims',
  wait: 'weyt', hold: 'howld', stop: 'istap', run: 'ran', running: 'raning', fast: 'fast',
  please: 'plis', pls: 'plis', sorry: 'sori', thank: 'tengk', thanks: 'tengks',
  omg: 'oh em ji', wtf: 'wat da fak', lol: 'lol', lmao: 'el em ey ow', fr: 'for ril',
  ngl: 'not gona lay', pov: 'pi oh vi', brb: 'bi ar bi', tbh: 'ti bi eyts', imo: 'ay em ow',
  people: 'pipol', person: 'person', someone: 'samwan', anyone: 'eniwan', everyone: 'ebriwan',
  nobody: 'nobadi', nothing: 'nating', everything: 'ebriting', something: 'samting',
  what: 'wat', whats: 'wats', when: 'wen', where: 'wer', who: 'hu', why: 'way', how: 'haw',
  because: 'bikos', cause: 'kos', never: 'neber', ever: 'eber', always: 'olweys',
  about: 'abawt', around: 'arawnd', outside: 'awtsayd', inside: 'insayd',
  just: 'jast', like: 'layk', know: 'now', knew: 'nyu', right: 'rayt', now: 'naw',
  okay: 'okey', ok: 'okey', yeah: 'ya', yep: 'yep', nope: 'nowp', sure: 'syur',
  chat: 'tsat', check: 'tsek', chill: 'tsil', vibe: 'bayb', vibes: 'baybs',
  prank: 'prangk', joke: 'jowk', jokes: 'jowks', laugh: 'laf', crying: 'kraying',
  comment: 'koment', comments: 'koments', caption: 'kapsyon',
  edit: 'edit', audio: 'odyo', voice: 'boys', sound: 'sawnd', zoom: 'sum', pause: 'pos',
  dog: 'dog', cat: 'kat', face: 'feys', camera: 'kamera', phone: 'fown',
  door: 'dor', room: 'rum', street: 'istrit', story: 'istori', moment: 'mowmwnt',
  happened: 'hapend', happen: 'hapen', changed: 'tseynjd', expected: 'ekspekted',
  morning: 'mornyng', night: 'nayt', every: 'ebri', same: 'seym',
  crush: 'kras', lods: 'lods', bhie: 'bi', charot: 'tsarot', goods: 'guds',
  gyud: 'giyud', jud: 'giyud', Bitaw: 'bitaw', mga: 'manga', ng: 'nang',
  cebu: 'sebu', davao: 'dabaw', qc: 'kyu si', bgc: 'bi ji si', edsa: 'edsa',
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
    // Lightly map foreign clusters only where Tagalog/Bisaya orthography doesn't conflict
    out = out
      .replace(/ph/gi, 'f')
      .replace(/sh/gi, 'sy')
      .replace(/th/gi, 't')
      .replace(/qu/gi, 'kw')
      .replace(/c([eiy])/gi, 's$1')
      .replace(/c(?![h])/gi, 'k');
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function getVoiceStyle(styleId = 'conversational') {
  return VOICE_STYLES.find((s) => s.id === styleId) || VOICE_STYLES[1];
}

export function normalizeHumanize(h = {}, styleId = 'conversational') {
  const st = getVoiceStyle(styleId);
  const src = { ...DEFAULT_HUMANIZE, ...(h || {}) };
  return {
    expressiveness: Math.max(0, Math.min(100, Number(src.expressiveness ?? 62))),
    prosodyVar: Math.max(0, Math.min(100, Number(src.prosodyVar ?? 58))),
    pitchVar: Math.max(0, Math.min(100, Number(src.pitchVar ?? 48))),
    paceVar: Math.max(0, Math.min(100, Number(src.paceVar ?? 52))),
    pauseNaturalness: Math.max(0, Math.min(100, Number(src.pauseNaturalness ?? 68))),
    emphasis: Math.max(0, Math.min(100, Number(src.emphasis ?? 64))),
    breathMode: ['off', 'light', 'natural', 'strong'].includes(src.breathMode) ? src.breathMode : 'natural',
    _style: st,
  };
}

export function normalizePostProcessing(pp = {}) {
  const presetKey = pp?.preset && POST_PROCESSING_PRESETS[pp.preset] ? pp.preset : 'natural_voice';
  const base = { ...POST_PROCESSING_PRESETS[presetKey], preset: presetKey };
  return {
    ...base,
    ...(pp || {}),
    preset: pp?.preset || base.preset,
  };
}

/**
 * Sentence-aware script parser supporting:
 * - Paragraph breaks -> ~520ms
 * - Explicit pause tags -> [pause:350ms] / [pause:1.2s]
 * - Reflect/conversational punctuation -> ..., —, ., !, ?, ,, ;, :
 * - Emphasis markup -> **word or phrase**
 */
export function parseSpeechUnits(rawScript = '', styleId = 'conversational', humanize = {}) {
  const h = normalizeHumanize(humanize, styleId);
  const style = h._style;
  const pauseFactor = (0.55 + (h.pauseNaturalness / 100) * 0.9) * style.pauseMult;
  const units = [];

  // Normalize paragraph breaks and explicit [pause:...] markers into control tokens
  const cleaned = String(rawScript || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{2,}/g, ' \u0001PARA\u0001 ')
    .replace(/\n/g, ' ')
    .replace(/\[pause:(\d+(?:\.\d+)?)(ms|s)\]/gi, (_, num, unit) => {
      const ms = unit.toLowerCase() === 's' ? Math.round(Number(num) * 1000) : Math.round(Number(num));
      return ` \u0001P:${Math.max(40, Math.min(4000, ms))}\u0001 `;
    });

  // Tokenize around explicit tokens and punctuation boundaries
  const rawTokens = cleaned.split(/(\u0001PARA\u0001|\u0001P:\d+\u0001|\.\.\.|—|--|[.!?,;:])/);
  let currentClause = '';

  const pushClause = (trailingPunct = '') => {
    const t = currentClause.trim();
    currentClause = '';
    if (!t) return;
    // Split emphasis **segments** inside this clause
    const empParts = t.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
    empParts.forEach((part, pIdx) => {
      const isEmph = part.startsWith('**') && part.endsWith('**') && part.length > 4;
      const cleanText = (isEmph ? part.slice(2, -2) : part).replace(/\*+/g, '').trim();
      if (!cleanText) return;
      const clausePos = units.length;
      const paceJitter = ((clausePos % 3 === 0 ? 0.03 : clausePos % 3 === 1 ? -0.025 : 0.01) * (h.paceVar / 100)) * style.energyVar;
      const detuneJitter = ((clausePos % 2 === 0 ? 1 : -1) * (14 * (h.pitchVar / 100)) * style.pitchSpan);
      const isLastPart = pIdx === empParts.length - 1;
      units.push({
        type: 'speech',
        text: isLastPart && /[.!?]/.test(trailingPunct) ? `${cleanText}${trailingPunct}` : cleanText,
        emphasized: isEmph,
        rateFactor: isEmph
          ? Math.max(0.84, 0.96 - (h.emphasis / 100) * 0.06)
          : Math.max(0.84, Math.min(1.22, style.speedMult + paceJitter)),
        detuneDelta: isEmph ? 14 : detuneJitter,
        gainMult: isEmph ? 1 + (h.emphasis / 100) * 0.28 * (style.empBoostDb / 3) : 1 + ((h.expressiveness / 100) * 0.08 * (clausePos % 2 === 0 ? 1 : -0.5)),
        isSentenceEnd: isLastPart && /[.!?]/.test(trailingPunct),
      });
    });

    if (trailingPunct) {
      let baseMs = 0;
      if (trailingPunct === '...') baseMs = 430;
      else if (trailingPunct === '—' || trailingPunct === '--') baseMs = 230;
      else if (trailingPunct === '.' || trailingPunct === '!' || trailingPunct === '?') baseMs = 310;
      else if (trailingPunct === ';' || trailingPunct === ':') baseMs = 190;
      else if (trailingPunct === ',') baseMs = 135;
      if (baseMs > 0) {
        units.push({ type: 'pause', ms: Math.round(baseMs * pauseFactor), boundary: /[.!?]|\.\.\./.test(trailingPunct) });
      }
    }
  };

  for (const tok of rawTokens) {
    if (!tok) continue;
    if (tok === '\u0001PARA\u0001') {
      pushClause('.');
      units.push({ type: 'pause', ms: Math.round(520 * pauseFactor), boundary: true });
    } else if (tok.startsWith('\u0001P:')) {
      pushClause('');
      const ms = Number(tok.slice(3, -1)) || 300;
      units.push({ type: 'pause', ms, boundary: ms >= 250 });
    } else if (/^(\.\.\.|—|--|[.!?,;:])$/.test(tok)) {
      pushClause(tok);
    } else {
      currentClause += tok;
    }
  }
  pushClause('');

  // Ensure sensible non-empty list
  return units.filter((u) => u.type === 'pause' || (u.text && u.text.trim()));
}

export function splitIntoBreathChunks(text, maxChars = 160) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const rawParts = clean.split(/(?<=[.!?])\s+|(?<=[,;—])\s+/);
  const chunks = [];
  let buf = '';
  for (const part of rawParts) {
    if ((buf + ' ' + part).trim().length > maxChars && buf) {
      chunks.push(buf.trim());
      buf = part;
    } else {
      buf = (buf ? `${buf} ` : '') + part;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks.length ? chunks : [clean];
}

export function encodeWavBlob(channelDataList, sampleRate = 44100) {
  const numChannels = Array.isArray(channelDataList) ? channelDataList.length : 1;
  const chans = numChannels === 1 && !(Array.isArray(channelDataList)) ? [channelDataList] : channelDataList;
  const length = chans[0]?.length || 0;
  const blockAlign = chans.length * 2;
  const byteRate = sampleRate * blockAlign;
  const dataBytes = length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (offset, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, chans.length, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < chans.length; ch++, offset += 2) {
      const s = Math.max(-1, Math.min(1, chans[ch][i] || 0));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export function float32ToWavBlob(samples, sampleRate = 16000) {
  return encodeWavBlob([samples], sampleRate);
}

// Smooth Hann fade-in / fade-out and edge trim to remove leading/trailing clicks
function conditionSegmentEdges(raw, sampleRate, gainMult = 1) {
  if (!raw || !raw.length) return new Float32Array(0);
  const thr = 0.003;
  let start = 0;
  let end = raw.length - 1;
  while (start < raw.length - 1 && Math.abs(raw[start]) < thr) start++;
  while (end > start && Math.abs(raw[end]) < thr) end--;
  const pad = Math.min(Math.round(sampleRate * 0.015), start);
  const tailPad = Math.min(Math.round(sampleRate * 0.025), raw.length - 1 - end);
  const slice = raw.slice(Math.max(0, start - pad), Math.min(raw.length, end + tailPad + 1));
  const out = new Float32Array(slice.length);
  const fade = Math.min(Math.round(sampleRate * 0.016), Math.floor(slice.length / 4));
  for (let i = 0; i < slice.length; i++) {
    let env = 1;
    if (i < fade) env = 0.5 * (1 - Math.cos((Math.PI * i) / Math.max(1, fade)));
    else if (i >= slice.length - fade) env = 0.5 * (1 - Math.cos((Math.PI * (slice.length - 1 - i)) / Math.max(1, fade)));
    out[i] = slice[i] * env * gainMult;
  }
  return out;
}

// Gentle acoustic phrase boundary air-onset (ultra-subtle room floor contour only at natural boundaries)
function buildSoftPhraseOnset(sampleRate, mode = 'natural') {
  if (mode === 'off') return new Float32Array(0);
  const amp = mode === 'strong' ? 0.0035 : mode === 'natural' ? 0.002 : 0.0012;
  const dur = mode === 'strong' ? 0.14 : 0.10;
  const len = Math.round(sampleRate * dur);
  const buf = new Float32Array(len);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = Math.sin(Math.PI * u) * Math.sin(Math.PI * u);
    const white = Math.random() * 2 - 1;
    last = (last + 0.05 * white) / 1.05; // soft pink-damped low air
    buf[i] = last * amp * env;
  }
  return buf;
}

function buildDampedRoomIR(ctx, durationSec = 0.18, decay = 3.6) {
  const sr = ctx.sampleRate;
  const len = Math.max(256, Math.round(sr * durationSec));
  const ir = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const n = (Math.random() * 2 - 1) * Math.exp((-i / len) * decay);
      lp = lp * 0.65 + n * 0.35; // damped studio room reflection (no harsh ringing)
      data[i] = lp * (i === 0 ? 0.45 : 0.25);
    }
  }
  return ir;
}

export async function processAudioPipeline(renderedSegments, srcSampleRate, postOpts = {}, breathMode = 'natural') {
  const pp = normalizePostProcessing(postOpts);
  const targetSr = 44100;

  // Assemble timeline buffer with crossfade overlaps and boundary silences
  const assembledParts = [];
  let speechSinceBoundary = 0;
  for (let i = 0; i < renderedSegments.length; i++) {
    const seg = renderedSegments[i];
    if (seg.type === 'pause') {
      const gapSamples = Math.max(160, Math.round((seg.ms / 1000) * srcSampleRate));
      if (seg.boundary && speechSinceBoundary > srcSampleRate * 2.8 && breathMode !== 'off') {
        const pre = Math.round(gapSamples * 0.62);
        const onset = buildSoftPhraseOnset(srcSampleRate, breathMode);
        const post = Math.max(80, gapSamples - pre - onset.length);
        assembledParts.push(new Float32Array(pre), onset, new Float32Array(post));
        speechSinceBoundary = 0;
      } else {
        assembledParts.push(new Float32Array(gapSamples));
      }
      continue;
    }
    const clean = conditionSegmentEdges(seg.samples, srcSampleRate, seg.gainMult || 1);
    assembledParts.push(clean);
    speechSinceBoundary += clean.length;
  }

  const totalSamples = assembledParts.reduce((a, b) => a + b.length, 0);
  if (totalSamples < 100 || typeof OfflineAudioContext === 'undefined') {
    const flat = new Float32Array(Math.max(1, totalSamples));
    let off = 0;
    for (const p of assembledParts) { flat.set(p, off); off += p.length; }
    return { channels: [flat], sampleRate: srcSampleRate };
  }

  const timeline = new Float32Array(totalSamples);
  let off = 0;
  for (const p of assembledParts) {
    timeline.set(p, off);
    off += p.length;
  }

  const outLength = Math.ceil((timeline.length / srcSampleRate) * targetSr) + Math.round(targetSr * 0.22);
  const ctx = new OfflineAudioContext(2, outLength, targetSr);
  const inBuf = ctx.createBuffer(1, timeline.length, srcSampleRate);
  inBuf.copyToChannel(timeline, 0);

  const src = ctx.createBufferSource();
  src.buffer = inBuf;

  // Stage 1: Rumble / Noise Cleanup high-pass
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 65 + (pp.noiseCleanup / 100) * 55;
  hp.Q.value = 0.7;

  // Stage 2: Warmth low-shelf (170 Hz)
  const warmth = ctx.createBiquadFilter();
  warmth.type = 'lowshelf';
  warmth.frequency.value = 175;
  warmth.gain.value = (pp.warmth / 100) * 4.5;

  // Stage 3: Presence (2.8 kHz vocal clarity)
  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2850;
  presence.Q.value = 1.05;
  presence.gain.value = (pp.presence / 100) * 4.2;

  // Stage 4: De-esser (soft 6.4 kHz attenuation)
  const deesser = ctx.createBiquadFilter();
  deesser.type = 'peaking';
  deesser.frequency.value = 6400;
  deesser.Q.value = 2.6;
  deesser.gain.value = -((pp.deesser / 100) * 5.5);

  // Stage 5: Air sheen (9.8 kHz)
  const air = ctx.createBiquadFilter();
  air.type = 'highshelf';
  air.frequency.value = 9800;
  air.gain.value = (pp.air / 100) * 3.8;

  // Stage 6: Gentle vocal glue compressor
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10 - (pp.compression / 100) * 18;
  comp.knee.value = 14;
  comp.ratio.value = 1 + (pp.compression / 100) * 3.8;
  comp.attack.value = 0.008;
  comp.release.value = 0.16;

  // Stage 7: Wet/Dry Room Reverb
  const dryGain = ctx.createGain();
  dryGain.gain.value = 1.0;

  const convolver = ctx.createConvolver();
  convolver.buffer = buildDampedRoomIR(ctx, 0.18, 3.8);
  const wetGain = ctx.createGain();
  wetGain.gain.value = (pp.reverb / 100) * 0.18;

  // Stage 8: Subtle Stereo Width decorrelator (clean stereo mic width without phasey chorus)
  const splitter = ctx.createChannelSplitter(2);
  const merger = ctx.createChannelMerger(2);
  const delayR = ctx.createDelay(0.03);
  delayR.delayTime.value = (pp.stereoWidth / 100) * 0.011;

  src.connect(hp);
  hp.connect(warmth);
  warmth.connect(presence);
  presence.connect(deesser);
  deesser.connect(air);
  air.connect(comp);

  comp.connect(dryGain);
  comp.connect(convolver);
  convolver.connect(wetGain);

  const bus = ctx.createGain();
  bus.gain.value = 1.0;
  dryGain.connect(bus);
  wetGain.connect(bus);

  bus.connect(splitter);
  splitter.connect(merger, 0, 0);
  splitter.connect(delayR, 0);
  delayR.connect(merger, 0, 1);
  merger.connect(ctx.destination);

  src.start(0);
  const rendered = await ctx.startRendering();
  const L = rendered.getChannelData(0);
  const R = rendered.getChannelData(1);

  // Stage 9: Trim trailing room tail below noise floor & apply peak-safe Loudness target
  let peak = 0;
  let sumSq = 0;
  let lastNonZero = L.length - 1;
  for (let i = 0; i < L.length; i++) {
    const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (a > peak) peak = a;
    sumSq += L[i] * L[i];
  }
  while (lastNonZero > Math.round(targetSr * 0.25) && Math.abs(L[lastNonZero]) < 0.0012 && Math.abs(R[lastNonZero]) < 0.0012) {
    lastNonZero--;
  }
  const finalLen = Math.min(L.length, lastNonZero + Math.round(targetSr * 0.06));
  const targetRms = 0.08 + (pp.loudness / 100) * 0.14;
  const curRms = Math.sqrt(sumSq / Math.max(1, L.length));
  let gain = curRms > 1e-4 ? targetRms / curRms : 1.0;
  if (peak * gain > 0.89) gain = 0.89 / Math.max(1e-4, peak);

  const outL = new Float32Array(finalLen);
  const outR = new Float32Array(finalLen);
  for (let i = 0; i < finalLen; i++) {
    // Soft knee ceiling limiter at 0.92
    const vl = L[i] * gain;
    const vr = R[i] * gain;
    outL[i] = Math.abs(vl) > 0.88 ? Math.sign(vl) * (0.88 + 0.04 * Math.tanh((Math.abs(vl) - 0.88) * 8)) : vl;
    outR[i] = Math.abs(vr) > 0.88 ? Math.sign(vr) * (0.88 + 0.04 * Math.tanh((Math.abs(vr) - 0.88) * 8)) : vr;
  }

  return { channels: [outL, outR], sampleRate: targetSr, appliedRmsDb: Number((20 * Math.log10(Math.min(0.89, curRms * gain || 1e-4))).toFixed(1)) };
}

export async function sculptCharacterAudio(rawSamples, sampleRate = 16000, sculpt = {}) {
  const res = await processAudioPipeline(
    [{ type: 'speech', samples: rawSamples, gainMult: 1 }],
    sampleRate,
    POST_PROCESSING_PRESETS.natural_voice,
    'light'
  );
  return { samples: res.channels[0], sampleRate: res.sampleRate };
}

function withAbortSignal(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(Object.assign(new Error('Generation cancelled'), { code: 'ABORTED' }));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(Object.assign(new Error('Generation cancelled'), { code: 'ABORTED' }));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => { signal.removeEventListener('abort', onAbort); resolve(val); },
      (err) => { signal.removeEventListener('abort', onAbort); reject(err); }
    );
  });
}

async function renderResampledClause(rawSamples, srcSr, rateFactor = 1.0, detuneCents = 0) {
  if (
    typeof OfflineAudioContext === 'undefined' ||
    (Math.abs(rateFactor - 1.0) < 0.01 && Math.abs(detuneCents) < 2)
  ) {
    return { samples: rawSamples, sampleRate: srcSr };
  }
  const len = Math.max(200, Math.ceil(rawSamples.length / Math.max(0.7, Math.min(1.35, rateFactor))));
  const ctx = new OfflineAudioContext(1, len, srcSr);
  const buf = ctx.createBuffer(1, rawSamples.length, srcSr);
  buf.copyToChannel(rawSamples, 0);
  const node = ctx.createBufferSource();
  node.buffer = buf;
  node.playbackRate.value = rateFactor;
  node.detune.value = detuneCents;
  node.connect(ctx.destination);
  node.start(0);
  const rendered = await ctx.startRendering();
  return { samples: rendered.getChannelData(0), sampleRate: srcSr };
}

export class MemeHunterAudioEngine {
  constructor() {
    this.models = new Map();
    this.activeSpeech = null;
  }

  getVoices() { return VOICE_PROFILES; }
  getStyles() { return VOICE_STYLES; }
  getPresets() { return VOICE_PRESETS; }
  getPostPresets() { return Object.values(POST_PROCESSING_PRESETS); }
  getVoice(voiceId) { return VOICE_PROFILES.find((v) => v.id === voiceId) || VOICE_PROFILES[0]; }

  isModelCachedInMemory(voiceId) {
    const p = this.getVoice(voiceId);
    return p.engine === 'web-speech' ? true : this.models.has(p.engine);
  }

  estimateDuration(script = '', styleId = 'conversational') {
    const words = String(script || '').replace(/\[pause:\d+(?:ms|s)\]/gi, ' ').trim().split(/\s+/).filter(Boolean).length;
    if (!words) return 0;
    const st = getVoiceStyle(styleId);
    return Number((words / (2.55 * st.speedMult)).toFixed(1));
  }

  cancel() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    if (this.activeSpeech?.stop) {
      try { this.activeSpeech.stop(); } catch {}
      this.activeSpeech = null;
    }
  }

  async _ensureTransformersTgl(onProgress, signal) {
    if (this.models.has('transformers-mms-tgl')) return this.models.get('transformers-mms-tgl');
    if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

    onProgress?.({ phase: 'loading_runtime', pct: 8, message: 'Loading neural audio runtime...' });
    let mod;
    try {
      mod = await withAbortSignal(import(TRANSFORMERS_CDN), signal);
    } catch (err) {
      if (err?.code === 'ABORTED') throw err;
      throw Object.assign(new Error(err?.message || 'Could not load neural runtime CDN'), { code: 'RUNTIME_LOAD_FAILED' });
    }
    if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

    mod.env.allowLocalModels = false;
    onProgress?.({ phase: 'downloading_model', pct: 18, message: 'Downloading & caching Filipino Male voice (~37MB first time)...' });

    try {
      const pipePromise = mod.pipeline('text-to-speech', MMS_TGL_MODEL_ID, {
        dtype: 'q8',
        progress_callback: (ev) => {
          if (signal?.aborted) return;
          if (ev?.status === 'progress' && typeof ev.progress === 'number') {
            const pct = Math.min(82, Math.max(18, Math.round(18 + ev.progress * 0.64)));
            onProgress?.({ phase: 'downloading_model', pct, message: `Preparing Filipino Male voice... ${Math.round(ev.progress)}%` });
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

    onProgress?.({ phase: 'loading_runtime', pct: 10, message: 'Loading Kokoro neural voice runtime...' });
    let KokoroTTS;
    try {
      const mod = await withAbortSignal(import(KOKORO_CDN), signal);
      KokoroTTS = mod.KokoroTTS;
    } catch (err) {
      if (err?.code === 'ABORTED') throw err;
      throw Object.assign(new Error(err?.message || 'Could not load Kokoro CDN'), { code: 'RUNTIME_LOAD_FAILED' });
    }
    if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

    // Only attempt WebGPU if a real GPU adapter responds cleanly within 3s; otherwise use reliable WASM
    let hasRealAdapter = false;
    if (typeof navigator !== 'undefined' && navigator.gpu?.requestAdapter) {
      try {
        const adapter = await Promise.race([
          navigator.gpu.requestAdapter(),
          new Promise((r) => setTimeout(() => r(null), 3000)),
        ]);
        hasRealAdapter = Boolean(adapter);
      } catch {
        hasRealAdapter = false;
      }
    }

    const devices = hasRealAdapter ? ['webgpu', 'wasm'] : ['wasm'];
    for (const dev of devices) {
      try {
        onProgress?.({ phase: 'downloading_model', pct: 25, message: `Preparing English neural voice (${dev.toUpperCase()})...` });
        const initPromise = KokoroTTS.from_pretrained(KOKORO_MODEL_ID, { dtype: 'q8', device: dev });
        const tts = await withAbortSignal(
          dev === 'webgpu'
            ? Promise.race([initPromise, new Promise((_, rej) => setTimeout(() => rej(new Error('WebGPU init timeout')), 15000))])
            : initPromise,
          signal
        );
        this.models.set('kokoro-82m', { tts, device: dev });
        return this.models.get('kokoro-82m');
      } catch (err) {
        if (err?.code === 'ABORTED') throw err;
        if (dev === 'wasm') {
          throw Object.assign(new Error(err?.message || 'Kokoro model load failed'), { code: 'MODEL_LOAD_FAILED' });
        }
      }
    }
    throw Object.assign(new Error('Kokoro voice initialization failed'), { code: 'MODEL_LOAD_FAILED' });
  }

  async generate({
    script,
    voiceId = 'filipino_male',
    style = 'conversational',
    humanize = DEFAULT_HUMANIZE,
    postProcessing = DEFAULT_POST_PROCESSING,
    pronunciations = [],
    onProgress,
    signal,
  } = {}) {
    const cleanScript = String(script || '').trim();
    if (!cleanScript) {
      throw Object.assign(new Error('Write a script first.'), { code: 'EMPTY_SCRIPT', userMessage: 'Write a script before generating audio.' });
    }
    const profile = this.getVoice(voiceId);
    const normHumanize = normalizeHumanize(humanize, style);
    const normPost = normalizePostProcessing(postProcessing);
    const genStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const wasCached = this.isModelCachedInMemory(profile.id);

    if (profile.engine === 'web-speech') {
      return {
        engine: 'web-speech',
        voiceId: profile.id,
        voiceName: profile.name,
        style,
        genSettings: { style, humanize: normHumanize },
        postProcessing: normPost,
        pronunciations,
        qualityMeta: {
          model: 'window.speechSynthesis',
          style,
          speed: normHumanize._style.speedMult,
          genMs: 12,
          processingSummary: 'System OS voice (unprocessed)',
          cachedState: 'instant',
        },
        script: cleanScript,
        normalizedScript: cleanScript,
        durationSec: this.estimateDuration(cleanScript, style),
        blob: null,
        waveformPeaks: Array.from({ length: 48 }, (_, i) => Number((0.25 + Math.abs(Math.sin(i * 0.6)) * 0.65).toFixed(2))),
        isDeviceSpeech: true,
      };
    }

    const units = parseSpeechUnits(cleanScript, style, normHumanize);
    const speechUnits = units.filter((u) => u.type === 'speech');

    try {
      if (profile.engine === 'transformers-mms-tgl') {
        const synth = await this._ensureTransformersTgl(onProgress, signal);
        if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

        onProgress?.({ phase: 'synthesizing', pct: 85, message: `Synthesizing ${speechUnits.length} phrase unit${speechUnits.length === 1 ? '' : 's'} with ${style} cadence...` });

        const rendered = [];
        let sr = 16000;
        let doneCount = 0;
        const baseRate = profile.sculpt?.baseRate || 1.0;
        const baseDetune = profile.sculpt?.baseDetuneCents || -24;

        for (const u of units) {
          if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });
          if (u.type === 'pause') {
            rendered.push(u);
            continue;
          }
          const spokenClause = applyPronunciationOverrides(u.text, pronunciations, 'tgl');
          if (!spokenClause) continue;
          const out = await withAbortSignal(synth(spokenClause), signal);
          sr = Number(out.sampling_rate || 16000);
          const prosodyAdjusted = await renderResampledClause(
            out.audio,
            sr,
            baseRate * u.rateFactor,
            baseDetune + u.detuneDelta
          );
          rendered.push({ type: 'speech', samples: prosodyAdjusted.samples, gainMult: u.gainMult });
          doneCount++;
          onProgress?.({
            phase: 'synthesizing',
            pct: Math.min(94, 85 + Math.round((doneCount / Math.max(1, speechUnits.length)) * 9)),
            message: `Shaping natural prosody (${doneCount}/${Math.max(1, speechUnits.length)})...`,
          });
        }

        onProgress?.({ phase: 'postprocess', pct: 96, message: `Applying ${normPost.name || 'Natural Voice'} studio chain...` });
        const processed = await processAudioPipeline(rendered, sr, normPost, normHumanize.breathMode);
        const blob = encodeWavBlob(processed.channels, processed.sampleRate);
        const durationSec = Number(((processed.channels[0]?.length || 0) / processed.sampleRate).toFixed(2));
        const waveformPeaks = extractWaveformPeaks(processed.channels[0], 48);
        const genMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - genStart);

        onProgress?.({ phase: 'done', pct: 100, message: 'Audio ready.' });
        return {
          engine: profile.engine,
          voiceId: profile.id,
          voiceName: profile.name,
          style,
          genSettings: { style, humanize: normHumanize },
          postProcessing: normPost,
          pronunciations,
          qualityMeta: {
            model: `${MMS_TGL_MODEL_ID} (WASM q8)`,
            style,
            speed: normHumanize._style.speedMult,
            genMs,
            processingSummary: `${normPost.name || 'Natural Voice'} · 44.1kHz Stereo (${processed.appliedRmsDb || -16} dBFS)`,
            cachedState: wasCached ? 'cached' : 'fresh-loaded',
          },
          script: cleanScript,
          normalizedScript: speechUnits.map((u) => applyPronunciationOverrides(u.text, pronunciations, 'tgl')).join(' '),
          durationSec,
          blob,
          waveformPeaks,
          isDeviceSpeech: false,
        };
      }

      if (profile.engine === 'kokoro-82m') {
        const { tts, device } = await this._ensureKokoro(onProgress, signal);
        if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });

        onProgress?.({ phase: 'synthesizing', pct: 85, message: `Generating ${profile.name} (${style})...` });
        const rendered = [];
        let sr = 24000;
        let doneCount = 0;

        for (const u of units) {
          if (signal?.aborted) throw Object.assign(new Error('Aborted'), { code: 'ABORTED' });
          if (u.type === 'pause') {
            rendered.push(u);
            continue;
          }
          const spokenClause = applyPronunciationOverrides(u.text, pronunciations, 'en');
          if (!spokenClause) continue;
          const speedVal = Math.max(0.75, Math.min(1.3, u.rateFactor));
          const audio = await withAbortSignal(
            tts.generate(spokenClause, { voice: profile.kokoroVoice || 'am_puck', speed: speedVal }),
            signal
          );
          sr = Number(audio.sampling_rate || 24000);
          rendered.push({ type: 'speech', samples: audio.audio || new Float32Array(240), gainMult: u.gainMult });
          doneCount++;
          onProgress?.({
            phase: 'synthesizing',
            pct: Math.min(94, 85 + Math.round((doneCount / Math.max(1, speechUnits.length)) * 9)),
            message: `Synthesizing clause ${doneCount}/${Math.max(1, speechUnits.length)}...`,
          });
        }

        onProgress?.({ phase: 'postprocess', pct: 96, message: `Applying ${normPost.name || 'Natural Voice'} studio chain...` });
        const processed = await processAudioPipeline(rendered, sr, normPost, normHumanize.breathMode);
        const blob = encodeWavBlob(processed.channels, processed.sampleRate);
        const durationSec = Number(((processed.channels[0]?.length || 0) / processed.sampleRate).toFixed(2));
        const waveformPeaks = extractWaveformPeaks(processed.channels[0], 48);
        const genMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - genStart);

        onProgress?.({ phase: 'done', pct: 100, message: 'Audio ready.' });
        return {
          engine: profile.engine,
          voiceId: profile.id,
          voiceName: profile.name,
          style,
          genSettings: { style, humanize: normHumanize },
          postProcessing: normPost,
          pronunciations,
          qualityMeta: {
            model: `${KOKORO_MODEL_ID} (${device.toUpperCase()} q8)`,
            style,
            speed: normHumanize._style.speedMult,
            genMs,
            processingSummary: `${normPost.name || 'Natural Voice'} · 44.1kHz Stereo (${processed.appliedRmsDb || -16} dBFS)`,
            cachedState: wasCached ? 'cached' : 'fresh-loaded',
          },
          script: cleanScript,
          normalizedScript: speechUnits.map((u) => applyPronunciationOverrides(u.text, pronunciations, 'en')).join(' '),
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

  async playSample(voiceId, { style = '', onProgress, onDone } = {}) {
    this.cancel();
    const profile = this.getVoice(voiceId);
    const chosenStyle = style || profile.defaultStyle || 'conversational';
    const cacheKey = `__sample_${profile.id}_${chosenStyle}`;

    const existing = await getAudioBlob(cacheKey);
    if (existing) {
      const url = URL.createObjectURL(existing);
      const audioEl = new Audio(url);
      this.activeSpeech = { stop: () => { audioEl.pause(); try { URL.revokeObjectURL(url); } catch {} } };
      audioEl.onended = () => { try { URL.revokeObjectURL(url); } catch {} onDone?.(); };
      await audioEl.play();
      return { source: 'cached_neural', durationSec: audioEl.duration || 4.8 };
    }

    if (this.models.has(profile.engine)) {
      const res = await this.generate({ script: profile.sampleText, voiceId: profile.id, style: chosenStyle, onProgress });
      if (res.blob) {
        await saveAudioBlob(cacheKey, res.blob);
        const url = URL.createObjectURL(res.blob);
        const audioEl = new Audio(url);
        this.activeSpeech = { stop: () => { audioEl.pause(); try { URL.revokeObjectURL(url); } catch {} } };
        audioEl.onended = () => { try { URL.revokeObjectURL(url); } catch {} onDone?.(); };
        await audioEl.play();
        return { source: 'neural_fresh', durationSec: res.durationSec };
      }
    }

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
        const st = getVoiceStyle(chosenStyle);
        u.pitch = profile.id === 'en_female_warm' ? 1.06 : 0.96;
        u.rate = st.speedMult;
        u.onend = () => { onDone?.(); resolve({ source: 'device_preview', durationSec: this.estimateDuration(profile.sampleText) }); };
        u.onerror = () => { onDone?.(); resolve({ source: 'device_preview', durationSec: 4.5 }); };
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
