#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import stateHandler from './api/state.js';
import huntHandler from './api/hunt.js';
import decideHandler from './api/decide.js';
import humorsHandler from './api/humors.js';
import addLinkHandler from './api/add-link.js';
import episodesHandler from './api/episodes.js';
import workspaceHandler from './api/workspace.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 4321);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};

function wrapRes(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (obj) => {
    if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
  };
  return res;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const ROUTES = {
  '/api/state': stateHandler,
  '/api/hunt': huntHandler,
  '/api/decide': decideHandler,
  '/api/humors': humorsHandler,
  '/api/add-link': addLinkHandler,
  '/api/episodes': episodesHandler,
  '/api/workspace': workspaceHandler,
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const apiFn = ROUTES[url.pathname];
  if (apiFn) {
    if (req.method !== 'GET') {
      try {
        req.body = await readBody(req);
      } catch {
        res.statusCode = 400;
        return res.end('Invalid JSON');
      }
    }
    return apiFn(req, wrapRes(res));
  }

  const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
  const target = path.resolve(PUBLIC_DIR, rel);
  if (!target.startsWith(PUBLIC_DIR) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    res.statusCode = 404;
    return res.end('Not found');
  }
  const ext = path.extname(target).toLowerCase();
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  fs.createReadStream(target).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`MemeHunter local server running at http://localhost:${PORT}`);
});
