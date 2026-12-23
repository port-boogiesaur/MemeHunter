#!/usr/bin/env node
import { huntMemes } from '../lib/search.js';
import { readData } from '../lib/store.js';

const args = process.argv.slice(2);
const getArg = (k, def = '') => {
  const idx = args.indexOf(`--${k}`);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
};

const humors = await readData('humors', []);
const humorId = getArg('humor');
const humor = humorId ? humors.find((h) => h.id === humorId) : null;

const res = await huntMemes({
  query: getArg('query', ''),
  platforms: getArg('platforms', 'reddit,facebook,tiktok,x,old_archive').split(',').filter(Boolean),
  era: getArg('era', 'any'),
  mediaMode: getArg('mediaMode', 'images_then_video'),
  humor,
  limit: Number(getArg('limit', '10')),
});

console.log(JSON.stringify(res, null, 2));
