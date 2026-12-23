import { getStorageMode, readData } from '../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const [humors, humorRequests, candidates, approved, decisions] = await Promise.all([
      readData('humors', []),
      readData('humor-requests', []),
      readData('candidates', []),
      readData('approved-memes', []),
      readData('decisions', { approvedIds: [], declinedIds: [] }),
    ]);

    return res.status(200).json({
      storageMode: getStorageMode(),
      humors,
      humorRequests,
      queue: candidates,
      approved,
      decisions,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
