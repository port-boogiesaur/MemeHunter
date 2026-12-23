import crypto from 'node:crypto';
import { createAgentSyncIssue, readData, writeData } from '../lib/store.js';

function inferDraftProfile(prompt) {
  const lower = prompt.toLowerCase();
  const platforms = [];
  if (lower.includes('facebook') || lower.includes('fb')) platforms.push('facebook');
  if (lower.includes('tiktok')) platforms.push('tiktok');
  if (lower.includes('twitter') || /\bx\b/.test(lower)) platforms.push('x');
  if (lower.includes('reddit')) platforms.push('reddit');
  if (lower.includes('old') || lower.includes('vine') || /20(0\d|1\d)/.test(lower)) platforms.push('old_archive');
  if (lower.includes('video') || lower.includes('clip') || lower.includes('youtube')) platforms.push('video');
  if (!platforms.length) platforms.push('reddit', 'facebook', 'tiktok', 'x', 'old_archive');

  const era = /old|classic|vintage|retro|vine|200\d|201[0-8]/.test(lower) ? 'classic' : 'any';
  const stopWords = new Set(['find', 'search', 'meme', 'memes', 'humor', 'that', 'with', 'from', 'like', 'about', 'where', 'this', 'more', 'please', 'want', 'add', 'on', 'the', 'and', 'for']);
  const tokens = prompt
    .replace(/[^\w\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 2 && !stopWords.has(w.toLowerCase()));

  const slug = tokens.slice(0, 3).join('_').toLowerCase() || `custom_${crypto.randomBytes(3).toString('hex')}`;
  return {
    id: `${slug}_${Date.now().toString(36).slice(-4)}`,
    name: prompt.slice(0, 48) + (prompt.length > 48 ? '...' : ''),
    description: prompt,
    keywords: [tokens.slice(0, 5).join(' ') || prompt.slice(0, 40)],
    platforms,
    subreddits: ['comedyheaven', 'rareinsults', 'cursedcomments', 'shitposting'],
    era,
    defaultRevealMode: platforms.includes('video') ? 'video_clip' : 'crop_reveal',
    defaultLines: [
      { speaker: 'op', preset: 'narrator_deadpan', text: 'Setup line...' },
      { speaker: 'reply', preset: 'squeaky_kid', text: 'Punchline reply...' },
    ],
    source: 'user_request_draft',
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const action = body.action || 'request';

    let [humors, requests] = await Promise.all([
      readData('humors', []),
      readData('humor-requests', []),
    ]);

    if (action === 'request') {
      const prompt = String(body.prompt || '').trim();
      if (!prompt) return res.status(400).json({ error: 'Prompt is required' });

      const draft = body.applyDraft !== false ? inferDraftProfile(prompt) : null;
      if (draft) {
        humors = [draft, ...humors];
        await writeData('humors', humors, `feat(humors): add live draft profile ${draft.id}`);
      }

      const reqObj = {
        id: `req_${Date.now().toString(36)}`,
        prompt,
        draftHumorId: draft?.id || null,
        status: 'pending_agent_update',
        createdAt: new Date().toISOString(),
        issueUrl: null,
      };
      reqObj.issueUrl = await createAgentSyncIssue(reqObj);
      requests = [reqObj, ...requests];
      await writeData('humor-requests', requests, `feat(humor-request): ${prompt.slice(0, 50)}`);

      return res.status(200).json({ ok: true, request: reqObj, draftHumor: draft, humors, requests });
    }

    if (action === 'delete_humor') {
      const nextHumors = humors.filter((h) => h.id !== body.id);
      await writeData('humors', nextHumors, `chore(humors): delete ${body.id}`);
      return res.status(200).json({ ok: true, humors: nextHumors });
    }

    if (action === 'mark_applied') {
      const nextReqs = requests.map((r) => (r.id === body.id ? { ...r, status: 'applied', appliedAt: new Date().toISOString() } : r));
      await writeData('humor-requests', nextReqs, `chore(humor-request): mark ${body.id} applied`);
      return res.status(200).json({ ok: true, requests: nextReqs });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (err) {
    return res.status(err.code === 'READONLY_CLOUD' ? 409 : 500).json({ error: err.message, code: err.code });
  }
}
