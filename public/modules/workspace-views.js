import { COLLECTIONS, SUGGESTED_TAGS } from './intelligence.js';

function timeAgo(iso) {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function buildTagsCollectionsBarHtml(item, esc) {
  const tags = Array.isArray(item.tags) ? item.tags : [];
  const cols = Array.isArray(item.collections) ? item.collections : [];
  const tagChips = tags
    .map((t) => `<button type="button" class="tag-chip active toggle-tag-btn" data-tag="${esc(t)}" title="Remove tag">#${esc(t)} ×</button>`)
    .join('');
  const quickTags = SUGGESTED_TAGS.filter((t) => !tags.includes(t))
    .slice(0, 4)
    .map((t) => `<button type="button" class="tag-chip toggle-tag-btn" data-tag="${esc(t)}">+#${esc(t)}</button>`)
    .join('');
  const colChips = COLLECTIONS.map(
    (c) => `<button type="button" class="tag-chip col ${cols.includes(c) ? 'active' : ''} toggle-col-btn" data-col="${esc(c)}">${esc(c)}</button>`
  ).join('');

  return `
    <div class="tags-bar">
      <span style="font-size:0.71rem;color:var(--muted);font-weight:700">Tags:</span>
      ${tagChips}${quickTags}
      <input type="text" class="tag-input-inline custom-tag-input" placeholder="+ #custom tag" />
    </div>
    <div class="tags-bar" style="margin-bottom:10px">
      <span style="font-size:0.71rem;color:var(--muted);font-weight:700">Collections:</span>
      ${colChips}
    </div>`;
}

export function renderSourceRecoveryHtml(meta, mediaUrl, title, esc, { showRemove = false } = {}) {
  const src = meta.sourceUrl || mediaUrl || '';
  return `
    <div class="source-recovery-card" data-recovery-url="${esc(src)}">
      ${meta.thumbUrl ? `<img src="${esc(meta.thumbUrl)}" alt="${esc(title)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.2;pointer-events:none" />` : ''}
      <div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;gap:8px;max-width:340px">
        <span class="pill p-${esc(meta.platform || 'video')}">SOURCE UNAVAILABLE · ${esc((meta.platform || 'link').toUpperCase())}</span>
        <div style="font-size:0.84rem;font-weight:700;color:var(--text)">Direct playable stream unavailable</div>
        <div class="source-recovery-steps">
          <div>✓ Checked redirect &amp; media metadata</div>
          <div>✓ Checked embed player availability</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-top:4px">
          <button type="button" class="btn btn-primary btn-sm do-retry-source" data-url="${esc(src)}">↻ Retry</button>
          ${src ? `<a class="btn btn-sm" href="${esc(src)}" target="_blank">Open Original ↗</a>` : ''}
          ${showRemove ? `<button type="button" class="btn btn-decline btn-sm do-remove">Remove</button>` : ''}
        </div>
      </div>
    </div>`;
}

export function renderHomeDashboard({
  state,
  langMode,
  queue,
  approved,
  declined,
  health,
  track,
  activeEpName,
  isSaved,
  esc,
}) {
  const favs = state.workspace?.favorites || [];
  const approvedIdSet = new Set(approved.map((x) => x.id));
  const unusedFavs = favs.filter((f) => !approvedIdSet.has(f.id));
  const savedEps = [...(track.savedEpisodes || [])].sort((a, b) => b.number - a.number);
  const badSources = approved.filter((x) => x.mediaType === 'video' && (!x.videoProvider || x.videoProvider === 'external') && !x.embedUrl).length;
  const activeNum = track.activeEpisode?.number || 1;
  const activity = state.workspace?.activity || [];

  const nextActions = [];
  if (queue.length > 0) {
    nextActions.push({
      warn: false,
      title: `🔥 ${queue.length} candidate${queue.length === 1 ? '' : 's'} waiting in Queue`,
      sub: 'Rapid-review candidates cleanly with keyboard or swipe',
      btnId: 'dashGoReviewBtn',
      btnLabel: 'Rapid Review →',
      btnClass: 'btn-primary btn-sm',
    });
  } else {
    nextActions.push({
      warn: false,
      title: `🔎 ${langMode === 'ph' ? 'Pinoy' : 'EN'} Queue is empty`,
      sub: 'Run a preset or hunt new candidates across platforms',
      btnId: 'dashGoHuntBtn',
      btnLabel: 'Hunt Memes →',
      btnClass: 'btn-primary btn-sm',
    });
  }

  if (approved.length > 0 && (health.incompleteCount > 0 || health.missingRoles.length > 0)) {
    nextActions.push({
      warn: true,
      title: `🎬 Episode ${activeNum} is ${health.pct}% ready (${health.warnings.length} note${health.warnings.length === 1 ? '' : 's'})`,
      sub: health.warnings[0]?.text || 'Open Approved Pack or Studio to finish edits',
      btnId: 'dashGoApprovedBtn',
      btnLabel: 'Continue Editing →',
      btnClass: 'btn-sm',
    });
  }

  if (approved.length > 0 && !isSaved) {
    nextActions.push({
      warn: true,
      title: `⚠️ Episode ${activeNum} has unsaved changes`,
      sub: `${approved.length} clip${approved.length === 1 ? '' : 's'} waiting to be committed to archive`,
      btnId: 'dashSaveEpBtn',
      btnLabel: 'Save Episode 💾',
      btnClass: 'btn-approve btn-sm',
    });
  }

  if (unusedFavs.length > 0) {
    nextActions.push({
      warn: false,
      title: `⭐ ${unusedFavs.length} favorite${unusedFavs.length === 1 ? '' : 's'} unused`,
      sub: 'Starred clips ready whenever you need filler or a hook',
      btnId: 'dashGoFavsBtn',
      btnLabel: 'Browse Favorites →',
      btnClass: 'btn-sm',
    });
  }

  if (badSources > 0) {
    nextActions.push({
      warn: true,
      title: `⚠ ${badSources} approved clip${badSources === 1 ? '' : 's'} need source recovery`,
      sub: 'External-only URLs without a direct playable stream or embed',
      btnId: 'dashGoApprovedBtn',
      btnLabel: 'Inspect Clips →',
      btnClass: 'btn-sm',
    });
  }

  const actionsHtml = nextActions
    .map(
      (a) => `
      <div class="action-row ${a.warn ? 'warn' : ''}">
        <div>
          <div class="action-row-title">${esc(a.title)}</div>
          <div class="action-row-sub">${esc(a.sub)}</div>
        </div>
        <button type="button" id="${esc(a.btnId)}" class="btn ${a.btnClass}">${esc(a.btnLabel)}</button>
      </div>`
    )
    .join('');

  const recentEpsHtml = savedEps.length
    ? savedEps
        .slice(0, 4)
        .map(
          (ep) => `
        <div class="action-row">
          <div>
            <div class="action-row-title">${esc(ep.name)}</div>
            <div class="action-row-sub">${ep.itemCount} clips · ${ep.spliceCount || ep.itemCount} splices · Saved ${esc(timeAgo(ep.savedAt || ep.updatedAt))}</div>
          </div>
          <button type="button" class="btn btn-sm dash-load-ep" data-ep-id="${esc(ep.id)}">Load</button>
        </div>`
        )
        .join('')
    : `<div style="font-size:0.82rem;color:var(--muted)">No saved ${langMode === 'ph' ? 'Pinoy' : 'EN'} episodes yet. Approve clips and click <b>Save Episode</b>!</div>`;

  const activityHtml = activity.length
    ? activity
        .slice(0, 7)
        .map(
          (act) => `
        <div class="activity-row">
          <span>${esc(act.text)}</span>
          <span class="activity-time">${esc(timeAgo(act.createdAt))}</span>
        </div>`
        )
        .join('')
    : `<div style="font-size:0.8rem;color:var(--muted)">Recent approvals, saves, and splices appear here cleanly.</div>`;

  return `
    <div class="dash-shell">
      <div class="dash-hero">
        <div class="dash-kicker">${langMode === 'ph' ? '🇵🇭 PINOY RAW VID WORKSPACE' : '🇺🇸 EN BRAINROT WORKSPACE'} · ${esc(activeEpName)}</div>
        <h2>What do you want to do?</h2>
        <div class="dash-hero-actions">
          <button type="button" id="dashQuickHunt" class="btn btn-primary">🔎 Hunt Memes</button>
          <button type="button" id="dashQuickReview" class="btn">⚡ Rapid Review (${queue.length})</button>
          <button type="button" id="dashQuickApproved" class="btn">🎬 Continue Current Episode</button>
          <button type="button" id="dashQuickStudio" class="btn">🎛️ Open Studio</button>
          <button type="button" id="dashQuickLibrary" class="btn">📚 Library &amp; Episodes</button>
          <button type="button" id="dashQuickBrain" class="btn">🧠 Humor Brain</button>
        </div>
        <div class="dash-stat-strip">
          <div class="dash-stat"><b>Episode ${activeNum}</b><span>${isSaved ? 'Saved ✓' : approved.length ? 'Unsaved draft ●' : 'Ready for clips'}</span></div>
          <div class="dash-stat"><b>${queue.length}</b><span>Candidates waiting</span></div>
          <div class="dash-stat"><b>${approved.length}</b><span>Approved (${health.pct}% ready)</span></div>
          <div class="dash-stat"><b>${favs.length}</b><span>Starred Favorites</span></div>
          <div class="dash-stat"><b>${declined.length}</b><span>Declined Archive</span></div>
        </div>
      </div>

      <div class="dash-cols">
        <div class="dash-section">
          <h3>Your Next Action</h3>
          <div class="action-list">${actionsHtml}</div>
          <h3 style="margin-top:18px">Recent Episodes</h3>
          <div class="action-list">${recentEpsHtml}</div>
        </div>
        <div class="dash-section">
          <h3>Recent Activity</h3>
          <div class="activity-list">${activityHtml}</div>
        </div>
      </div>
    </div>`;
}

export function renderEpisodeHealthPanel(health, activeEpisode, esc) {
  const num = activeEpisode?.number || 1;
  const tplLabel = activeEpisode?.templateId ? ` · Template: ${activeEpisode.templateId}` : '';
  const checksHtml = health.checklist
    .map((c) => `<span class="health-check-item ${c.ok ? 'ok' : ''}">${c.ok ? '✓' : '⚠'} ${esc(c.label)}</span>`)
    .join('');

  const warnsHtml = health.warnings.length
    ? `<div class="health-warnings">
        ${health.warnings
          .map(
            (w) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <span>⚠ ${esc(w.text)}</span>
            ${w.clipId ? `<button type="button" class="btn btn-sm open-clip-studio" data-clip-id="${esc(w.clipId)}">Fix in Studio →</button>` : ''}
          </div>`
          )
          .join('')}
      </div>`
    : '';

  return `
    <div class="ep-health-bar">
      <div class="health-top">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span style="font-family:'Space Grotesk',sans-serif;font-weight:800;font-size:0.9rem">EPISODE ${num} HEALTH · ${health.pct}%</span>
          <span style="font-size:0.75rem;color:var(--muted)">${esc(tplLabel)}</span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" id="openTemplatesBtn" class="btn btn-sm">📋 Template</button>
          <button type="button" id="openHistoryBtn" class="btn btn-sm">🕒 Snapshots</button>
        </div>
      </div>
      <div class="health-track"><div class="health-fill" style="width:${health.pct}%"></div></div>
      <div class="health-checks">${checksHtml}</div>
      ${warnsHtml}
    </div>`;
}

export function renderRapidReviewView({ item, idx, total, sortMode, isFav, prio, dup, esc, renderPlayerHtml }) {
  if (!item) {
    return `
      <div class="empty">
        <b>Queue reviewed! Nothing waiting right now.</b><br/>
        Hunt fresh memes above, drop a link, or browse Favorites.
      </div>`;
  }

  const tierCls = prio.score >= 76 ? 'high' : prio.score >= 56 ? 'solid' : 'check';
  const dupHtml = dup
    ? `<div class="dup-banner" style="margin:10px 16px 0">
        <span>⚠ <b>Possible duplicate (${dup.similarity}% similar)</b> — ${esc(dup.reason)} in <b>${esc(dup.existing.location)}</b></span>
        <div style="display:flex;gap:6px">
          <button type="button" class="btn btn-sm rr-keep-dup" data-id="${esc(item.id)}">Keep Anyway</button>
        </div>
      </div>`
    : '';

  return `
    <div class="rapid-shell" data-id="${esc(item.id)}">
      <div class="rapid-header">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span style="font-family:'Space Grotesk',sans-serif;font-weight:800">⚡ RAPID REVIEW</span>
          <span class="pill">${idx + 1} / ${total}</span>
          <span class="prio-pill ${tierCls}" title="${esc(prio.factors.join(' · '))}">🔥 ${prio.score} · ${prio.tier}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <select id="rrSortSelect" style="width:auto;padding:5px 9px;font-size:0.76rem" title="Queue Sort">
            <option value="recommended" ${sortMode === 'recommended' ? 'selected' : ''}>Sort: Recommended</option>
            <option value="priority" ${sortMode === 'priority' ? 'selected' : ''}>Sort: Priority</option>
            <option value="newest" ${sortMode === 'newest' ? 'selected' : ''}>Sort: Newest</option>
            <option value="duration" ${sortMode === 'duration' ? 'selected' : ''}>Sort: Duration</option>
            <option value="source" ${sortMode === 'source' ? 'selected' : ''}>Sort: Source</option>
          </select>
          <button type="button" class="btn btn-sm" id="rrPrevBtn" ${idx <= 0 ? 'disabled' : ''}>← Prev (J)</button>
          <button type="button" class="btn btn-sm" id="rrNextBtn" ${idx >= total - 1 ? 'disabled' : ''}>Next (K) →</button>
          <button type="button" class="btn btn-sm" id="rrExitBtn">Full Queue</button>
        </div>
      </div>

      <div class="rapid-stage" id="rapidStageCard">
        <div class="rapid-media-wrap">
          ${renderPlayerHtml(item, item.mediaUrl, item.title)}
        </div>
        ${dupHtml}
        <div class="rapid-meta-bar">
          <div class="meta">
            <span class="pill ${item.mediaType === 'video' ? 'video' : ''}">${esc((item.mediaType || 'video').toUpperCase())}</span>
            <span class="pill p-${esc(item.platform)}">${esc(item.platform)} · ${esc(item.subsource || '')}</span>
            ${prio.factors.map((f) => `<span class="pill" style="background:rgba(255,255,255,0.04);color:var(--muted)">${esc(f)}</span>`).join('')}
            ${item.sourceUrl ? `<a href="${esc(item.sourceUrl)}" target="_blank" style="color:var(--muted);font-size:0.75rem;text-decoration:none">Source ↗</a>` : ''}
          </div>
          <div style="font-family:'Space Grotesk',sans-serif;font-weight:700;font-size:1.05rem;margin-bottom:4px">${esc(item.title || 'Untitled Candidate')}</div>
          <div style="font-size:0.75rem;color:var(--muted)">Would you use this? · Keys: <b>A</b> Approve · <b>D</b> Decline · <b>F</b> Favorite · <b>S</b> Studio · <b>J/K</b> Prev/Next · Mobile: Swipe ← / →</div>
        </div>
      </div>

      <div class="rapid-actions-bar">
        <button type="button" id="rrDeclineBtn" class="btn btn-decline" style="padding:13px;font-size:0.95rem">✕ DECLINE (D)</button>
        <button type="button" id="rrFavBtn" class="btn btn-star ${isFav ? 'active' : ''}" style="padding:13px 16px">${isFav ? '★ Starred' : '☆ Favorite'}</button>
        <button type="button" id="rrStudioBtn" class="btn" style="padding:13px 16px">🎛️ Studio (S)</button>
        <button type="button" id="rrApproveBtn" class="btn btn-approve" style="padding:13px;font-size:0.95rem">✓ APPROVE (A)</button>
      </div>
    </div>`;
}

export function renderFavoritesView({ favorites, approvedIds, query, colFilter, esc, renderPlayerHtml }) {
  const q = (query || '').trim().toLowerCase();
  const filtered = favorites.filter((f) => {
    if (colFilter && colFilter !== 'all' && !(f.collections || []).includes(colFilter)) return false;
    if (q) {
      const hay = `${f.title || ''} ${f.platform || ''} ${f.userComment || ''} ${(f.tags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const filterBar = `
    <div class="list-toolbar">
      <div class="filter-pills">
        <button type="button" class="filter-pill fav-col-pill ${!colFilter || colFilter === 'all' ? 'active' : ''}" data-col="all">All Stars (${favorites.length})</button>
        ${COLLECTIONS.map((c) => `<button type="button" class="filter-pill fav-col-pill ${colFilter === c ? 'active' : ''}" data-col="${esc(c)}">${esc(c)}</button>`).join('')}
      </div>
      <div class="toolbar-right">
        <input id="favSearchInput" class="toolbar-search" type="search" value="${esc(query || '')}" placeholder="Search favorites..." />
      </div>
    </div>`;

  if (!filtered.length) {
    return `${filterBar}<div class="empty"><b>${favorites.length ? 'No favorites match your filter.' : 'No Favorites starred yet.'}</b><br/>Star clips with <b>☆</b> when you like them for a future episode without approving yet.</div>`;
  }

  const rows = filtered
    .map((it) => {
      const inEp = approvedIds.has(it.id);
      return `
      <div class="card" data-id="${esc(it.id)}" data-fav="true">
        <div class="media-box">
          ${renderPlayerHtml(it, it.mediaUrl, it.title)}
        </div>
        <div>
          <div class="meta">
            <span class="pill ${it.mediaType === 'video' ? 'video' : ''}">${esc((it.mediaType || 'video').toUpperCase())}</span>
            <span class="pill p-${esc(it.platform)}">${esc(it.platform)}</span>
            <span class="pill">${esc((it.langMode || 'en').toUpperCase())}</span>
            ${inEp ? '<span class="ep-save-state saved">In Active Episode ✓</span>' : ''}
          </div>
          <h3 style="margin:2px 0 8px">${esc(it.title || 'Untitled')}</h3>
          ${buildTagsCollectionsBarHtml(it, esc)}
          <div class="actions">
            <button type="button" class="btn btn-sm do-open-fav-studio">Open in Studio 🎛️</button>
            <button type="button" class="btn btn-sm btn-star active do-toggle-fav">★ Remove Star</button>
            <button type="button" class="btn btn-approve btn-sm do-add-fav-ep">${inEp ? 'In Episode ✓' : '+ Add to Current Episode'}</button>
          </div>
        </div>
      </div>`;
    })
    .join('');

  return `${filterBar}<div id="favoritesListWrap">${rows}</div>`;
}

export function renderGlobalLibraryView({
  subview,
  results,
  query,
  bucket,
  tag,
  collection,
  savedCount,
  declinedCount,
  episodesHtml,
  declinedHtml,
  esc,
}) {
  const nav = `
    <div class="list-toolbar" style="margin-bottom:14px">
      <div class="filter-pills">
        <button type="button" class="filter-pill lib-sub-btn ${subview === 'search' ? 'active' : ''}" data-sub="search">🔍 Search Everything</button>
        <button type="button" class="filter-pill lib-sub-btn ${subview === 'episodes' ? 'active' : ''}" data-sub="episodes">🎬 Episodes (${savedCount})</button>
        <button type="button" class="filter-pill lib-sub-btn ${subview === 'declined' ? 'active' : ''}" data-sub="declined">🗑️ Declined (${declinedCount})</button>
      </div>
    </div>`;

  if (subview === 'episodes') return nav + episodesHtml;
  if (subview === 'declined') return nav + declinedHtml;

  const controls = `
    <div class="panel" style="padding:14px">
      <div style="display:grid;grid-template-columns:1fr auto auto auto;gap:8px;align-items:center" class="lib-search-grid">
        <input id="libQueryInput" type="search" value="${esc(query || '')}" placeholder="Search across Queue, Approved, Favorites, Declined &amp; All Saved Episodes (title, tags, comments, lines)..." />
        <select id="libBucketSel" style="width:auto">
          <option value="all" ${bucket === 'all' ? 'selected' : ''}>All Locations</option>
          <option value="queue" ${bucket === 'queue' ? 'selected' : ''}>Queue</option>
          <option value="approved" ${bucket === 'approved' ? 'selected' : ''}>Active Approved</option>
          <option value="favorites" ${bucket === 'favorites' ? 'selected' : ''}>Favorites</option>
          <option value="episode" ${bucket === 'episode' ? 'selected' : ''}>Saved Episodes</option>
          <option value="declined" ${bucket === 'declined' ? 'selected' : ''}>Declined</option>
        </select>
        <select id="libColSel" style="width:auto">
          <option value="">All Collections</option>
          ${COLLECTIONS.map((c) => `<option value="${esc(c)}" ${collection === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
        </select>
        <select id="libTagSel" style="width:auto">
          <option value="">All Tags</option>
          ${SUGGESTED_TAGS.map((t) => `<option value="${esc(t)}" ${tag === t ? 'selected' : ''}>#${esc(t)}</option>`).join('')}
        </select>
      </div>
    </div>`;

  const rowsHtml = results.length
    ? results
        .slice(0, 80)
        .map(
          (r) => `
        <div class="action-row" data-lib-id="${esc(r.item.id)}" data-lib-bucket="${esc(r.bucket)}">
          <div style="min-width:0">
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:4px">
              <span class="pill p-${esc(r.item.platform)}">${esc(r.item.platform)}</span>
              <span class="pill">${esc(r.location)}</span>
              ${(r.item.tags || []).slice(0, 3).map((t) => `<span class="tag-chip active">#${esc(t)}</span>`).join('')}
            </div>
            <div class="action-row-title" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.item.title || 'Untitled')}</div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0">
            <button type="button" class="btn btn-sm lib-open-studio" data-id="${esc(r.item.id)}" data-bucket="${esc(r.bucket)}" data-ep-id="${esc(r.episodeId || '')}">Studio 🎛️</button>
          </div>
        </div>`
        )
        .join('')
    : `<div class="empty">No matching clips found in library.</div>`;

  return `${nav}${controls}<div id="libResultsList" class="action-list">${rowsHtml}</div>`;
}
