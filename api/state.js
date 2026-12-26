import { getStorageMode, readData } from '../lib/store.js';
import { normalizeEpisodesStore } from '../lib/episodes.js';
import { normalizeWorkspace } from './workspace.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const [humors, humorRequests, candidates, approvedEn, approvedPinoy, declined, decisions, rawEpisodes, rawWorkspace] = await Promise.all([
      readData('humors', []),
      readData('humor-requests', []),
      readData('candidates', []),
      readData('approved-memes', []),
      readData('approved-pinoy', []),
      readData('declined', []),
      readData('decisions', { approvedIds: [], declinedIds: [] }),
      readData('episodes', null),
      readData('workspace', null),
    ]);

    return res.status(200).json({
      storageMode: getStorageMode(),
      humors: humors.map((h) => ({ langMode: 'en', ...h })),
      humorRequests: humorRequests.map((r) => ({ langMode: 'en', ...r })),
      queue: candidates.map((c) => ({ langMode: 'en', ...c })),
      approved: approvedEn.map((a) => ({ langMode: 'en', ...a })),
      approvedPinoy: approvedPinoy.map((a) => ({ langMode: 'ph', ...a })),
      declined: declined.map((d) => ({ langMode: 'en', ...d })),
      decisions,
      episodes: normalizeEpisodesStore(rawEpisodes),
      workspace: normalizeWorkspace(rawWorkspace),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
