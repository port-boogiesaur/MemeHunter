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

export async function readData(name, fallback = []) {
  const relPath = `data/${name}.json`;
  if (process.env.GITHUB_TOKEN) {
    try {
      const { data } = await readGitHubFile(relPath);
      return data;
    } catch {
      // Fall back to bundled file copy if GitHub API is unreachable
    }
  }
  const abs = path.join(DATA_DIR, `${name}.json`);
  try {
    if (fs.existsSync(abs)) return JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch {}
  return fallback;
}

export async function writeData(name, data, commitMessage) {
  const relPath = `data/${name}.json`;
  const mode = getStorageMode();
  if (mode === 'github') {
    await writeGitHubFile(relPath, data, commitMessage);
    return { mode };
  }
  if (mode === 'readonly-cloud') {
    const err = new Error('GITHUB_TOKEN is not configured on Vercel; changes cannot persist to GitHub.');
    err.code = 'READONLY_CLOUD';
    throw err;
  }
  const abs = path.join(DATA_DIR, `${name}.json`);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(data, null, 2) + '\n', 'utf8');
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
