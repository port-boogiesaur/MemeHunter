import { readData, writeData } from '../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const { id, action, updates, itemSnapshot } = body;

    if (!id || !['approve', 'decline', 'remove_approved', 'clear_queue'].includes(action)) {
      return res.status(400).json({ error: 'Invalid action or id' });
    }

    let [queue, approved, decisions] = await Promise.all([
      readData('candidates', []),
      readData('approved-memes', []),
      readData('decisions', { approvedIds: [], declinedIds: [] }),
    ]);

    decisions.approvedIds = decisions.approvedIds || [];
    decisions.declinedIds = decisions.declinedIds || [];

    if (action === 'clear_queue') {
      await writeData('candidates', [], 'chore(queue): clear review queue');
      return res.status(200).json({ ok: true, queueCount: 0, approvedCount: approved.length });
    }

    if (action === 'remove_approved') {
      approved = approved.filter((x) => x.id !== id);
      decisions.approvedIds = decisions.approvedIds.filter((x) => x !== id);
      await writeData('approved-memes', approved, `chore(approved): remove ${id}`);
      await writeData('decisions', decisions, `chore(decisions): remove ${id}`);
      return res.status(200).json({ ok: true, queueCount: queue.length, approvedCount: approved.length });
    }

    const found = queue.find((x) => x.id === id) || itemSnapshot;
    if (!found) {
      return res.status(404).json({ error: 'Candidate not found' });
    }

    queue = queue.filter((x) => x.id !== id);

    if (action === 'approve') {
      const merged = {
        ...found,
        ...(updates || {}),
        approvedAt: new Date().toISOString(),
        status: 'approved_for_edit',
      };
      approved = [merged, ...approved.filter((x) => x.id !== id)];
      if (!decisions.approvedIds.includes(id)) decisions.approvedIds.push(id);
      await writeData('approved-memes', approved, `feat(approved): approve meme ${id}`);
    } else {
      if (!decisions.declinedIds.includes(id)) decisions.declinedIds.push(id);
    }

    await writeData('candidates', queue, `chore(queue): ${action} ${id}`);
    await writeData('decisions', decisions, `chore(decisions): ${action} ${id}`);

    return res.status(200).json({
      ok: true,
      queueCount: queue.length,
      approvedCount: approved.length,
    });
  } catch (err) {
    return res.status(err.code === 'READONLY_CLOUD' ? 409 : 500).json({ error: err.message, code: err.code });
  }
}
