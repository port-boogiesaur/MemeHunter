import { readData, writeMultipleData } from '../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const { id, action, updates, itemSnapshot } = body;

    if (!id || !['approve', 'decline', 'remove_approved', 'update_approved', 'clear_queue'].includes(action)) {
      return res.status(400).json({ error: 'Invalid action or id' });
    }

    let [queue, approvedEn, approvedPinoy, decisions] = await Promise.all([
      readData('candidates', []),
      readData('approved-memes', []),
      readData('approved-pinoy', []),
      readData('decisions', { approvedIds: [], declinedIds: [] }),
    ]);

    decisions.approvedIds = decisions.approvedIds || [];
    decisions.declinedIds = decisions.declinedIds || [];

    if (action === 'clear_queue') {
      const targetMode = body.langMode;
      const nextQueue = targetMode ? queue.filter((x) => (x.langMode || 'en') !== targetMode) : [];
      await writeMultipleData({ candidates: nextQueue }, `chore(queue): clear ${targetMode || 'all'} queue`);
      return res.status(200).json({ ok: true, queueCount: nextQueue.length });
    }

    if (action === 'update_approved') {
      const isPh = body.langMode === 'ph' || approvedPinoy.some((x) => x.id === id);
      const key = isPh ? 'approved-pinoy' : 'approved-memes';
      const list = isPh ? approvedPinoy : approvedEn;
      const updatedList = list.map((x) => (x.id === id ? { ...x, ...(updates || {}) } : x));
      await writeMultipleData({ [key]: updatedList }, `chore(${key}): update comment/cut on ${id}`);
      return res.status(200).json({ ok: true });
    }

    if (action === 'remove_approved') {
      const isPh = body.langMode === 'ph' || approvedPinoy.some((x) => x.id === id);
      const patch = { decisions };
      if (isPh) {
        patch['approved-pinoy'] = approvedPinoy.filter((x) => x.id !== id);
      } else {
        patch['approved-memes'] = approvedEn.filter((x) => x.id !== id);
      }
      decisions.approvedIds = decisions.approvedIds.filter((x) => x !== id);
      await writeMultipleData(patch, `chore(approved): remove ${id}`);
      return res.status(200).json({ ok: true });
    }

    const found = queue.find((x) => x.id === id) || itemSnapshot;
    if (!found) {
      return res.status(404).json({ error: 'Candidate not found' });
    }

    const itemMode = body.langMode || found.langMode || 'en';
    queue = queue.filter((x) => x.id !== id);

    const patch = {
      candidates: queue,
      decisions,
    };

    if (action === 'approve') {
      const merged = {
        ...found,
        ...(updates || {}),
        langMode: itemMode,
        approvedAt: new Date().toISOString(),
        status: 'approved_for_edit',
      };
      if (itemMode === 'ph') {
        patch['approved-pinoy'] = [merged, ...approvedPinoy.filter((x) => x.id !== id)];
      } else {
        patch['approved-memes'] = [merged, ...approvedEn.filter((x) => x.id !== id)];
      }
      if (!decisions.approvedIds.includes(id)) decisions.approvedIds.push(id);
    } else {
      if (!decisions.declinedIds.includes(id)) decisions.declinedIds.push(id);
    }

    await writeMultipleData(patch, `chore(decide:${itemMode}): ${action} ${id}`);

    return res.status(200).json({
      ok: true,
      queueCount: queue.length,
    });
  } catch (err) {
    return res.status(err.code === 'READONLY_CLOUD' ? 409 : 500).json({ error: err.message, code: err.code });
  }
}
