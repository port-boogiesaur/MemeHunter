import { readData, writeMultipleData } from '../lib/store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const { id, action, updates, itemSnapshot } = body;

    const validActions = [
      'approve',
      'decline',
      'remove_approved',
      'update_approved',
      'clear_queue',
      'restore_declined',
      'approve_declined',
      'delete_declined',
    ];
    if (!id || !validActions.includes(action)) {
      return res.status(400).json({ error: 'Invalid action or id' });
    }

    let [queue, approvedEn, approvedPinoy, declined, decisions] = await Promise.all([
      readData('candidates', []),
      readData('approved-memes', []),
      readData('approved-pinoy', []),
      readData('declined', []),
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
      const updatedList = list.map((x) => (x.id === id ? { ...x, ...(updates || {}), updatedAt: new Date().toISOString() } : x));
      await writeMultipleData({ [key]: updatedList }, `chore(${key}): update ${id}`);
      return res.status(200).json({ ok: true });
    }

    if (action === 'remove_approved') {
      const isPh = body.langMode === 'ph' || approvedPinoy.some((x) => x.id === id);
      const patch = { decisions };
      if (isPh) patch['approved-pinoy'] = approvedPinoy.filter((x) => x.id !== id);
      else patch['approved-memes'] = approvedEn.filter((x) => x.id !== id);
      decisions.approvedIds = decisions.approvedIds.filter((x) => x !== id);
      await writeMultipleData(patch, `chore(approved): remove ${id}`);
      return res.status(200).json({ ok: true });
    }

    if (action === 'delete_declined') {
      declined = declined.filter((x) => x.id !== id);
      decisions.declinedIds = decisions.declinedIds.filter((x) => x !== id);
      await writeMultipleData({ declined, decisions }, `chore(declined): delete ${id}`);
      return res.status(200).json({ ok: true });
    }

    if (action === 'restore_declined' || action === 'approve_declined') {
      const item = declined.find((x) => x.id === id) || itemSnapshot;
      if (!item) return res.status(404).json({ error: 'Declined item not found' });
      const itemMode = body.langMode || item.langMode || 'en';
      declined = declined.filter((x) => x.id !== id);
      decisions.declinedIds = decisions.declinedIds.filter((x) => x !== id);
      const merged = { ...item, ...(updates || {}), langMode: itemMode };
      delete merged.declinedAt;

      if (action === 'restore_declined') {
        queue = [merged, ...queue.filter((x) => x.id !== id)];
        await writeMultipleData({ declined, candidates: queue, decisions }, `chore(declined): restore ${id}`);
      } else {
        merged.approvedAt = new Date().toISOString();
        merged.status = 'approved_for_edit';
        const key = itemMode === 'ph' ? 'approved-pinoy' : 'approved-memes';
        const list = itemMode === 'ph' ? approvedPinoy : approvedEn;
        if (!decisions.approvedIds.includes(id)) decisions.approvedIds.push(id);
        await writeMultipleData(
          { declined, [key]: [merged, ...list.filter((x) => x.id !== id)], decisions },
          `feat(declined->approved): approve ${id}`
        );
      }
      return res.status(200).json({ ok: true });
    }

    // Standard queue approve / decline
    const found = queue.find((x) => x.id === id) || itemSnapshot;
    if (!found) {
      return res.status(404).json({ error: 'Candidate not found' });
    }

    const itemMode = body.langMode || found.langMode || 'en';
    queue = queue.filter((x) => x.id !== id);

    const patch = { candidates: queue, decisions };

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
      const declinedItem = {
        ...found,
        ...(updates || {}),
        langMode: itemMode,
        declinedAt: new Date().toISOString(),
      };
      patch.declined = [declinedItem, ...declined.filter((x) => x.id !== id)].slice(0, 250);
      if (!decisions.declinedIds.includes(id)) decisions.declinedIds.push(id);
    }

    await writeMultipleData(patch, `chore(decide:${itemMode}): ${action} ${id}`);
    return res.status(200).json({ ok: true, queueCount: queue.length });
  } catch (err) {
    return res.status(err.code === 'READONLY_CLOUD' ? 409 : 500).json({ error: err.message, code: err.code });
  }
}
