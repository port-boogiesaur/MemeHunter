import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');

const DEFAULT_REPO = process.env.GITHUB_REPO || 'port-boogiesaur/MemeHunter';
const DEFAULT_BRANCH = process.env.GITHUB_BRANCH || 'main';

export function getStorageMode() {
  if (process.env.GITHUB_TOKEN) return 'github';
  if (process.env.VERCEL) return 'readonly-cloud';
  return 'local';
}

function ghHeaders() {
  return {
    Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'MemeHunter-App/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function readGitHubFile(relPath) {
  const url = `https://api.github.com/repos/${DEFAULT_REPO}/contents/${relPath}?ref=${encodeURIComponent(DEFAULT_BRANCH)}`;
  const res = await fetch(url, { headers: ghHeaders(), cache: 'no-store' });
  if (!res.ok) throw new Error(`GitHub GET ${relPath} failed (${res.status})`);
  const json = await res.json();
  const content = Buffer.from(json.content, 'base64').toString('utf8');
  return { data: JSON.parse(content), sha: json.sha };
}

async function writeGitHubFile(relPath, data, commitMessage) {
  const url = `https://api.github.com/repos/${DEFAULT_REPO}/contents/${relPath}`;
  const encoded = Buffer.from(JSON.stringify(data, null, 2) + '\n', 'utf8').toString('base64');

  for (let attempt = 0; attempt < 2; attempt++) {
    let sha;
    try {
      const existing = await readGitHubFile(relPath);
      sha = existing.sha;
    } catch {
      sha = undefined;
    }

    const res = await fetch(url, {
      method: 'PUT',
      headers: { ...ghHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: commitMessage || `chore(data): update ${relPath}`,
        content: encoded,
        branch: DEFAULT_BRANCH,
        ...(sha ? { sha } : {}),
      }),
    });

    if (res.status === 409 && attempt === 0) continue;
    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`GitHub PUT ${relPath} failed (${res.status}): ${errTxt}`);
    }
    return await res.json();
  }
}

async function writeGitHubBatch(entries, commitMessage) {
  const base = `https://api.github.com/repos/${DEFAULT_REPO}`;
  const headers = { ...ghHeaders(), 'Content-Type': 'application/json' };

  for (let attempt = 0; attempt < 2; attempt++) {
    const refRes = await fetch(`${base}/git/ref/heads/${encodeURIComponent(DEFAULT_BRANCH)}`, {
      headers: ghHeaders(),
      cache: 'no-store',
    });
    if (!refRes.ok) throw new Error(`GitHub ref GET failed (${refRes.status})`);
    const refJson = await refRes.json();
    const headSha = refJson.object.sha;

    const commitRes = await fetch(`${base}/git/commits/${headSha}`, { headers: ghHeaders(), cache: 'no-store' });
    if (!commitRes.ok) throw new Error(`GitHub commit GET failed (${commitRes.status})`);
    const commitJson = await commitRes.json();
    const baseTreeSha = commitJson.tree.sha;

    const tree = entries.map(([name, data]) => ({
      path: `data/${name}.json`,
      mode: '100644',
      type: 'blob',
      content: JSON.stringify(data, null, 2) + '\n',
    }));

    const treeRes = await fetch(`${base}/git/trees`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ base_tree: baseTreeSha, tree }),
    });
    if (!treeRes.ok) throw new Error(`GitHub tree POST failed (${treeRes.status})`);
    const treeJson = await treeRes.json();

    const newCommitRes = await fetch(`${base}/git/commits`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message: commitMessage || 'chore(data): update MemeHunter state',
        tree: treeJson.sha,
        parents: [headSha],
      }),
    });
    if (!newCommitRes.ok) throw new Error(`GitHub commit POST failed (${newCommitRes.status})`);
    const newCommitJson = await newCommitRes.json();

    const patchRes = await fetch(`${base}/git/refs/heads/${encodeURIComponent(DEFAULT_BRANCH)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ sha: newCommitJson.sha, force: false }),
    });
    if ((patchRes.status === 422 || patchRes.status === 409) && attempt === 0) continue;
    if (!patchRes.ok) {
      const errTxt = await patchRes.text();
      throw new Error(`GitHub ref PATCH failed (${patchRes.status}): ${errTxt}`);
    }
    return newCommitJson;
  }
}

export async function readData(name, fallback = []) {
  const relPath = `data/${name}.json`;
  if (process.env.GITHUB_TOKEN) {
    try {
      const { data } = await readGitHubFile(relPath);
      return data;
    } catch {
      // Fallback to local bundle
    }
  }
  const abs = path.join(DATA_DIR, `${name}.json`);
  try {
    if (fs.existsSync(abs)) return JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch {}
  return fallback;
}

export async function writeData(name, data, commitMessage) {
  const mode = getStorageMode();
  if (mode === 'github') {
    await writeGitHubFile(`data/${name}.json`, data, commitMessage);
    return { mode };
  }
  if (mode === 'readonly-cloud') {
    const err = new Error('GITHUB_TOKEN is not configured on Vercel; changes cannot persist.');
    err.code = 'READONLY_CLOUD';
    throw err;
  }
  const abs = path.join(DATA_DIR, `${name}.json`);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(data, null, 2) + '\n', 'utf8');
  return { mode };
}

export async function writeMultipleData(fileMap, commitMessage) {
  const entries = Object.entries(fileMap);
  const mode = getStorageMode();
  if (mode === 'github') {
    await writeGitHubBatch(entries, commitMessage);
    return { mode };
  }
  if (mode === 'readonly-cloud') {
    const err = new Error('GITHUB_TOKEN is not configured on Vercel; changes cannot persist.');
    err.code = 'READONLY_CLOUD';
    throw err;
  }
  for (const [name, data] of entries) {
    const abs = path.join(DATA_DIR, `${name}.json`);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, JSON.stringify(data, null, 2) + '\n', 'utf8');
  }
  return { mode };
}

export async function createAgentSyncIssue(requestObj) {
  if (!process.env.GITHUB_TOKEN) return null;
  try {
    const res = await fetch(`https://api.github.com/repos/${DEFAULT_REPO}/issues`, {
      method: 'POST',
      headers: { ...ghHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `[Humor Update] ${requestObj.prompt.slice(0, 72)}`,
        body: [
          'Submitted from the MemeHunter web interface for Antigravity searcher updates.',
          '',
          `- **Request ID:** \`${requestObj.id}\``,
          `- **Mode:** \`${requestObj.langMode || 'en'}\``,
          `- **Created:** ${requestObj.createdAt}`,
          `- **Prompt:** ${requestObj.prompt}`,
          `- **Draft Profile ID:** \`${requestObj.draftHumorId || 'none'}\``,
        ].join('\n'),
        labels: ['humor-update'],
      }),
    });
    if (!res.ok) return null;
    const issue = await res.json();
    return issue.html_url || null;
  } catch {
    return null;
  }
}
