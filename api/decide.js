import { readData, writeMultipleData } from '../lib/store.js';
import { touchActiveEpisodeOnStore } from '../lib/episodes.js';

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
      'update_queue',
      'update_declined',
      'clear_queue',
      'restore_declined',
      'approve_declined',
      'delete_declined',
      'restore_deleted_declined',
      'restore_queue_batch',
    ];
    if (!id || !validActions.includes(action)) {
      return res.status(400).json({ error: 'Invalid action or id' });
    }

    let [queue, approvedEn, approvedPinoy, declined, decisions, rawEpisodes] = await Promise.all([
      readData('candidates', []),
      readData('approved-memes', []),
      readData('approved-pinoy', []),
      readData('declined', []),
      readData('decisions', { approvedIds: [], declinedIds: [] }),
      readData('episodes', null),
    ]);

    decisions.approvedIds = decisions.approvedIds || [];
    decisions.declinedIds = decisions.declinedIds || [];

    if (action === 'clear_queue') {
      const targetMode = body.langMode;
      const nextQueue = targetMode ? queue.filter((x) => (x.langMode || 'en') !== targetMode) : [];
      await writeMultipleData({ candidates: nextQueue }, `chore(queue): clear ${targetMode || 'all'} queue`);
      return res.status(200).json({ ok: true, queueCount: nextQueue.length });
    }

    if (action === 'update_queue') {
      const found = queue.find((x) => x.id === id) || itemSnapshot;
      if (!found) return res.status(404).json({ error: 'Queue item not found' });
      const merged = { ...found, ...(updates || {}), updatedAt: new Date().toISOString() };
      const nextQueue = queue.some((x) => x.id === id)
        ? queue.map((x) => (x.id === id ? merged : x))
        : [merged, ...queue];
      await writeMultipleData({ candidates: nextQueue }, `chore(queue): update ${id}`);
      return res.status(200).json({ ok: true, item: merged });
    }

    if (action === 'update_declined') {
      const found = declined.find((x) => x.id === id) || itemSnapshot;
      if (!found) return res.status(404).json({ error: 'Declined item not found' });
      const merged = { ...found, ...(updates || {}), updatedAt: new Date().toISOString() };
      const nextDeclined = declined.some((x) => x.id === id)
        ? declined.map((x) => (x.id === id ? merged : x))
        : [merged, ...declined];
      await writeMultipleData({ declined: nextDeclined }, `chore(declined): update ${id}`);
      return res.status(200).json({ ok: true, item: merged });
    }

    if (action === 'update_approved') {
      const isPh = body.langMode === 'ph' || approvedPinoy.some((x) => x.id === id);
      const itemMode = isPh ? 'ph' : 'en';
      const key = isPh ? 'approved-pinoy' : 'approved-memes';
      const list = isPh ? approvedPinoy : approvedEn;
      const updatedList = list.map((x) => (x.id === id ? { ...x, ...(updates || {}), updatedAt: new Date().toISOString() } : x));
      const nextEpisodes = touchActiveEpisodeOnStore(rawEpisodes, itemMode, updatedList);
      await writeMultipleData({ [key]: updatedList, episodes: nextEpisodes }, `chore(${key}): update ${id}`);
      return res.status(200).json({ ok: true, episodes: nextEpisodes });
    }

    if (action === 'remove_approved') {
      const isPh = body.langMode === 'ph' || approvedPinoy.some((x) => x.id === id);
      const itemMode = isPh ? 'ph' : 'en';
      const patch = { decisions };
      let nextList;
      if (isPh) {
        nextList = approvedPinoy.filter((x) => x.id !== id);
        patch['approved-pinoy'] = nextList;
      } else {
        nextList = approvedEn.filter((x) => x.id !== id);
        patch['approved-memes'] = nextList;
      }
      decisions.approvedIds = decisions.approvedIds.filter((x) => x !== id);
      patch.episodes = touchActiveEpisodeOnStore(rawEpisodes, itemMode, nextList);
      await writeMultipleData(patch, `chore(approved): remove ${id}`);
      return res.status(200).json({ ok: true, episodes: patch.episodes });
    }

    if (action === 'restore_queue_batch') {
      const items = Array.isArray(body.itemsSnapshot)
        ? body.itemsSnapshot
        : Array.isArray(body.items)
        ? body.items
        : [];
      const existingIds = new Set(queue.map((x) => x.id));
      const mergedQueue = [...items.filter((x) => x?.id && !existingIds.has(x.id)), ...queue];
      await writeMultipleData({ candidates: mergedQueue }, `feat(undo): restore ${items.length} queued items`);
      return res.status(200).json({ ok: true, queue: mergedQueue });
    }

    if (action === 'restore_deleted_declined') {
      const item = itemSnapshot;
      if (!item?.id) return res.status(400).json({ error: 'itemSnapshot required' });
      declined = [item, ...declined.filter((x) => x.id !== item.id)];
      if (!decisions.declinedIds.includes(item.id)) decisions.declinedIds.push(item.id);
      await writeMultipleData({ declined, decisions }, `feat(undo): restore deleted declined ${item.id}`);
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
        return res.status(200).json({ ok: true });
      } else {
        merged.approvedAt = new Date().toISOString();
        merged.status = 'approved_for_edit';
        const key = itemMode === 'ph' ? 'approved-pinoy' : 'approved-memes';
        const list = itemMode === 'ph' ? approvedPinoy : approvedEn;
        const nextList = [merged, ...list.filter((x) => x.id !== id)];
        if (!decisions.approvedIds.includes(id)) decisions.approvedIds.push(id);
        const nextEpisodes = touchActiveEpisodeOnStore(rawEpisodes, itemMode, nextList);
        await writeMultipleData(
          { declined, [key]: nextList, decisions, episodes: nextEpisodes },
          `feat(declined->approved): approve ${id}`
        );
        return res.status(200).json({ ok: true, episodes: nextEpisodes });
      }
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
      let nextList;
      if (itemMode === 'ph') {
        nextList = [merged, ...approvedPinoy.filter((x) => x.id !== id)];
        patch['approved-pinoy'] = nextList;
      } else {
        nextList = [merged, ...approvedEn.filter((x) => x.id !== id)];
        patch['approved-memes'] = nextList;
      }
      if (!decisions.approvedIds.includes(id)) decisions.approvedIds.push(id);
      patch.episodes = touchActiveEpisodeOnStore(rawEpisodes, itemMode, nextList);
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
    return res.status(200).json({ ok: true, queueCount: queue.length, ...(patch.episodes ? { episodes: patch.episodes } : {}) });
  } catch (err) {
    return res.status(err.code === 'READONLY_CLOUD' ? 409 : 500).json({ error: err.message, code: err.code });
  }
}
