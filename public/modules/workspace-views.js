import { COLLECTIONS, SUGGESTED_TAGS } from './intelligence.js';
import { icon } from './icons.js';

function timeAgo(iso) {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function renderEmptyStateHtml({ iconName = 'inbox', title, subtitle, actionsHtml = '' }) {
  return `
    <div class="empty">
      <div class="empty-icon">${icon(iconName, 28)}</div>
      <div class="empty-title">${title}</div>
      ${subtitle ? `<div class="empty-sub">${subtitle}</div>` : ''}
      ${actionsHtml ? `<div class="empty-actions">${actionsHtml}</div>` : ''}
    </div>`;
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
    (c) => `<button type="button" class="tag-chip ${cols.includes(c) ? 'active' : ''} toggle-col-btn" data-col="${esc(c)}">${esc(c)}</button>`
  ).join('');

  return `
    <div class="tags-bar">
      <span class="tags-bar-lbl">Tags</span>
      ${tagChips}${quickTags}
      <input type="text" class="tag-input-inline custom-tag-input" placeholder="+ custom tag" />
    </div>
    <div class="tags-bar" style="margin-bottom:8px">
      <span class="tags-bar-lbl">Collections</span>
      ${colChips}
    </div>`;
}

export function renderSourceRecoveryHtml(meta, mediaUrl, title, esc, { showRemove = false } = {}) {
  const src = meta.sourceUrl || mediaUrl || '';
  const techDetail = meta.lastError || `provider=${meta.videoProvider || 'external'} | type=${meta.mediaType || 'video'}`;
  return `
    <div class="source-recovery-card" data-recovery-url="${esc(src)}">
      ${meta.thumbUrl ? `<img src="${esc(meta.thumbUrl)}" alt="${esc(title)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.18;pointer-events:none" />` : ''}
      <div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;gap:8px;max-width:340px">
        <span class="pill">${icon('alertTriangle', 12)} Source unavailable · ${esc((meta.platform || 'link').toUpperCase())}</span>
        <div style="font-size:13px;font-weight:600;color:var(--text)">Preview stream is unavailable right now</div>
        <div class="source-recovery-steps">Some social URLs expire or block direct embeds. Try re-resolving or inspect the original link.</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-top:4px">
          <button type="button" class="btn btn-primary btn-sm do-retry-source" data-url="${esc(src)}">${icon('refreshCw', 13)} Retry Resolve</button>
          ${src ? `<a class="btn btn-sm" href="${esc(src)}" target="_blank">${icon('externalLink', 13)} Open Source</a>` : ''}
          ${showRemove ? `<button type="button" class="btn btn-decline btn-sm do-remove">Remove</button>` : ''}
        </div>
        <details class="tech-details"><summary>Technical details</summary><pre>${esc(techDetail)}</pre></details>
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
  const favs = (state.workspace?.favorites || []).filter((f) => (f.langMode || 'en') === langMode);
  const approvedIdSet = new Set(approved.map((x) => x.id));
  const unusedFavs = favs.filter((f) => !approvedIdSet.has(f.id));
  const savedEps = [...(track.savedEpisodes || [])].sort((a, b) => b.number - a.number);
  const badSources = approved.filter((x) => x.mediaType === 'video' && (!x.videoProvider || x.videoProvider === 'external') && !x.embedUrl).length;
  const activeNum = track.activeEpisode?.number || 1;
  const activity = (state.workspace?.activity || []).filter((a) => !a.langMode || a.langMode === langMode);

  const nextActions = [];
  if (queue.length > 0) {
    nextActions.push({
      warn: false,
      iconName: 'zap',
      title: `${queue.length} candidate${queue.length === 1 ? '' : 's'} waiting in Queue`,
      sub: 'Triage quickly with keyboard shortcuts or swipe gestures',
      btnId: 'dashGoReviewBtn',
      btnLabel: 'Rapid Review',
      btnClass: 'btn-primary btn-sm',
    });
  } else {
    nextActions.push({
      warn: false,
      iconName: 'search',
      title: `${langMode === 'ph' ? 'Pinoy' : 'EN'} Queue is clear`,
      sub: 'Run a search preset or paste a social link to find new material',
      btnId: 'dashGoHuntBtn',
      btnLabel: 'Hunt Memes',
      btnClass: 'btn-primary btn-sm',
    });
  }

  if (approved.length > 0 && (health.incompleteCount > 0 || health.missingRoles.length > 0)) {
    nextActions.push({
      warn: true,
      iconName: 'sliders',
      title: `Episode ${activeNum} is ${health.pct}% ready (${health.warnings.length} note${health.warnings.length === 1 ? '' : 's'})`,
      sub: health.warnings[0]?.text || 'Open Episode Pack or Studio to finish clip prep',
      btnId: 'dashGoApprovedBtn',
      btnLabel: 'Continue Episode',
      btnClass: 'btn-sm',
    });
  }

  if (approved.length > 0 && !isSaved) {
    nextActions.push({
      warn: true,
      iconName: 'save',
      title: `Episode ${activeNum} has unsaved changes`,
      sub: `${approved.length} clip${approved.length === 1 ? '' : 's'} ready to commit to archive`,
      btnId: 'dashSaveEpBtn',
      btnLabel: 'Save Episode',
      btnClass: 'btn-sm',
    });
  }

  if (unusedFavs.length > 0) {
    nextActions.push({
      warn: false,
      iconName: 'star',
      title: `${unusedFavs.length} starred favorite${unusedFavs.length === 1 ? '' : 's'} available`,
      sub: 'Saved clips ready to assign into an episode',
      btnId: 'dashGoFavsBtn',
      btnLabel: 'Favorites',
      btnClass: 'btn-sm',
    });
  }

  if (badSources > 0) {
    nextActions.push({
      warn: true,
      iconName: 'alertTriangle',
      title: `${badSources} clip${badSources === 1 ? '' : 's'} need source recovery`,
      sub: 'Direct media or embed preview could not resolve yet',
      btnId: 'dashGoApprovedBtn',
      btnLabel: 'Inspect',
      btnClass: 'btn-sm',
    });
  }

  const actionsHtml = nextActions
    .map(
      (a) => `
      <div class="action-row ${a.warn ? 'warn' : ''}">
        <div class="action-row-main">
          <span class="action-row-icon">${icon(a.iconName, 15)}</span>
          <div>
            <div class="action-row-title">${esc(a.title)}</div>
            <div class="action-row-sub">${esc(a.sub)}</div>
          </div>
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
          <div class="action-row-main">
            <span class="action-row-icon">${icon('film', 15)}</span>
            <div>
              <div class="action-row-title">${esc(ep.name)}</div>
              <div class="action-row-sub">${ep.itemCount} clips · ${ep.spliceCount || ep.itemCount} splices · ${esc(timeAgo(ep.savedAt || ep.updatedAt))}</div>
            </div>
          </div>
          <button type="button" class="btn btn-sm dash-load-ep" data-ep-id="${esc(ep.id)}">Load</button>
        </div>`
        )
        .join('')
    : `<div class="action-row"><div class="action-row-sub">No saved ${langMode === 'ph' ? 'Pinoy' : 'EN'} episodes archived yet.</div></div>`;

  const activityHtml = activity.length
    ? activity
        .slice(0, 8)
        .map(
          (act) => `
        <div class="activity-row">
          <span>${esc(act.text)}</span>
          <span class="activity-time">${esc(timeAgo(act.createdAt))}</span>
        </div>`
        )
        .join('')
    : `<div class="activity-row"><span>Recent approvals, saves, and splices appear here.</span></div>`;

  return `
    <div class="dash-shell">
      <div class="dash-header">
        <div>
          <div class="dash-kicker">${langMode === 'ph' ? 'PH PINOY WORKSPACE' : 'EN WORKSPACE'} · ${esc(activeEpName)}</div>
          <h1>What should we work on next?</h1>
        </div>
        <div class="home-quick-row">
          <div class="input-with-icon">
            ${icon('search', 16, 'input-lead-icon')}
            <input id="homeQuickInput" type="text" placeholder="Search memes to hunt, or paste a TikTok / IG / Reddit / YouTube URL..." />
          </div>
          <button type="button" id="homeQuickHuntBtn" class="btn btn-primary btn-md">${icon('search', 15)} Hunt</button>
          <button type="button" id="homeQuickLinkBtn" class="btn btn-md">${icon('sliders', 15)} Open in Studio</button>
        </div>
        <div class="dash-quick-links">
          <button type="button" id="dashQuickReview" class="btn btn-sm">${icon('zap', 14)} Rapid Review (${queue.length})</button>
          <button type="button" id="dashQuickHunt" class="btn btn-sm">${icon('inbox', 14)} Queue</button>
          <button type="button" id="dashQuickApproved" class="btn btn-sm">${icon('layers', 14)} Episode ${activeNum} (${approved.length})</button>
          <button type="button" id="dashQuickStudio" class="btn btn-sm">${icon('sliders', 14)} Studio</button>
          <button type="button" id="dashQuickAudioLab" class="btn btn-sm">${icon('audioLines', 14)} Audio Lab</button>
          <button type="button" id="dashQuickLibrary" class="btn btn-sm">${icon('library', 14)} Search Library</button>
          <button type="button" id="dashQuickBrain" class="btn btn-sm">${icon('brain', 14)} Humor Brain</button>
        </div>
        <div class="dash-stat-strip">
          <div class="dash-stat"><b>Ep ${activeNum}</b><span>${isSaved ? 'Saved' : approved.length ? 'Unsaved draft' : 'Empty draft'}</span></div>
          <div class="dash-stat"><b>${queue.length}</b><span>in Queue</span></div>
          <div class="dash-stat"><b>${approved.length}</b><span>in Episode (${health.pct}%)</span></div>
          <div class="dash-stat"><b>${favs.length}</b><span>Favorites</span></div>
          <div class="dash-stat"><b>${declined.length}</b><span>Declined</span></div>
        </div>
      </div>

      <div class="dash-cols">
        <div class="dash-section">
          <h2>Next Actions</h2>
          <div class="action-list">${actionsHtml}</div>
          <h2 style="margin-top:22px">Recent Episodes</h2>
          <div class="action-list">${recentEpsHtml}</div>
        </div>
        <div class="dash-section">
          <h2>Recent Activity</h2>
          <div class="activity-list">${activityHtml}</div>
        </div>
      </div>
    </div>`;
}

export function renderEpisodeHealthPanel(health, activeEpisode, esc) {
  const num = activeEpisode?.number || 1;
  const tplLabel = activeEpisode?.templateId ? ` · Template: ${activeEpisode.templateId}` : '';
  const checksHtml = health.checklist
    .map((c) => `<span class="health-check-item ${c.ok ? 'ok' : ''}">${icon(c.ok ? 'check' : 'alertCircle', 13)} ${esc(c.label)}</span>`)
    .join('');

  const warnsHtml = health.warnings.length
    ? `<div class="health-warnings">
        ${health.warnings
          .map(
            (w) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <span style="display:inline-flex;align-items:center;gap:6px">${icon('alertTriangle', 13)} ${esc(w.text)}</span>
            ${w.clipId ? `<button type="button" class="btn btn-xs open-clip-studio" data-clip-id="${esc(w.clipId)}">Fix in Studio</button>` : ''}
          </div>`
          )
          .join('')}
      </div>`
    : '';

  return `
    <div class="ep-health-bar">
      <div class="health-top">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="health-title">Episode ${num} Readiness · <span style="font-family:var(--font-mono)">${health.pct}%</span></span>
          <span style="font-size:12px;color:var(--muted)">${esc(tplLabel)}</span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" id="openTemplatesBtn" class="btn btn-sm">${icon('layoutTemplate', 14)} Template</button>
          <button type="button" id="openHistoryBtn" class="btn btn-sm">${icon('history', 14)} Snapshots</button>
        </div>
      </div>
      <div class="health-track"><div class="health-fill" style="width:${health.pct}%"></div></div>
      <div class="health-checks">${checksHtml}</div>
      ${warnsHtml}
    </div>`;
}

export function renderRapidReviewView({ item, idx, total, sortMode, isFav, prio, dup, esc, renderPlayerHtml }) {
  if (!item) {
    return renderEmptyStateHtml({
      iconName: 'checkCircle',
      title: 'Queue Review Complete',
      subtitle: 'All candidates in the current track have been triaged. Hunt fresh sources or review clips staged for your episode.',
      actionsHtml: `
        <button type="button" id="rrEmptyHuntBtn" class="btn btn-primary btn-sm">${icon('search', 14)} Hunt Memes</button>
        <button type="button" id="rrEmptyApprovedBtn" class="btn btn-sm">${icon('layers', 14)} View Episode Pack</button>`,
    });
  }

  const tierCls = prio.score >= 76 ? 'prio-high' : prio.score >= 56 ? 'prio-solid' : '';
  const dupHtml = dup
    ? `<div class="dup-banner" style="margin:10px 14px 0">
        <span>${icon('alertTriangle', 13)} Possible duplicate (${dup.similarity}% similar) — ${esc(dup.reason)} in <b>${esc(dup.existing.location)}</b></span>
        <button type="button" class="btn btn-xs rr-keep-dup" data-id="${esc(item.id)}">Keep Anyway</button>
      </div>`
    : '';

  return `
    <div class="rapid-shell" data-id="${esc(item.id)}">
      <div class="rapid-header">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span style="font-weight:600;font-size:14px;display:inline-flex;align-items:center;gap:6px">${icon('zap', 15)} Rapid Review</span>
          <span class="pill" style="font-family:var(--font-mono)">${idx + 1} / ${total}</span>
          <span class="pill ${tierCls}" title="${esc(prio.factors.join(' · '))}">${icon('flame', 12)} ${prio.score} · ${prio.tier}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <select id="rrSortSelect" style="width:auto;height:28px;font-size:12px" title="Queue Sort">
            <option value="recommended" ${sortMode === 'recommended' ? 'selected' : ''}>Recommended</option>
            <option value="priority" ${sortMode === 'priority' ? 'selected' : ''}>Highest Potential</option>
            <option value="newest" ${sortMode === 'newest' ? 'selected' : ''}>Newest</option>
            <option value="duration" ${sortMode === 'duration' ? 'selected' : ''}>Duration</option>
            <option value="source" ${sortMode === 'source' ? 'selected' : ''}>Source</option>
          </select>
          <button type="button" class="btn btn-sm" id="rrPrevBtn" ${idx <= 0 ? 'disabled' : ''} data-tooltip="Previous (J)">${icon('chevronLeft', 14)} Prev</button>
          <button type="button" class="btn btn-sm" id="rrNextBtn" ${idx >= total - 1 ? 'disabled' : ''} data-tooltip="Next (K)">Next ${icon('chevronRight', 14)}</button>
          <button type="button" class="btn btn-sm" id="rrExitBtn">Full Queue</button>
        </div>
      </div>

      <div class="rapid-stage" id="rapidStageCard">
        <div class="rapid-media-wrap">
          ${renderPlayerHtml(item, item.mediaUrl, item.title)}
        </div>
        ${dupHtml}
        <div class="rapid-meta-bar">
          <div class="meta-line" style="margin-bottom:6px">
            <span>${esc((item.platform || 'source').toUpperCase())}</span>
            <span class="meta-sep">·</span>
            <span>${esc(item.mediaType || 'video')}</span>
            ${item.subsource ? `<span class="meta-sep">·</span><span>${esc(item.subsource)}</span>` : ''}
            ${prio.factors.map((f) => `<span class="meta-sep">·</span><span>${esc(f)}</span>`).join('')}
            ${item.sourceUrl ? `<span class="meta-sep">·</span><a href="${esc(item.sourceUrl)}" target="_blank" style="color:var(--text-secondary);text-decoration:none;display:inline-flex;align-items:center;gap:3px">Source ${icon('externalLink', 12)}</a>` : ''}
          </div>
          <div style="font-weight:600;font-size:15px;margin-bottom:4px">${esc(item.title || 'Untitled Candidate')}</div>
          <div style="font-size:11.5px;color:var(--muted)">Keys: <kbd class="kbd-key">A</kbd> Approve · <kbd class="kbd-key">D</kbd> Decline · <kbd class="kbd-key">F</kbd> Favorite · <kbd class="kbd-key">S</kbd> Studio · <kbd class="kbd-key">J</kbd>/<kbd class="kbd-key">K</kbd> Navigate</div>
        </div>
      </div>

      <div class="rapid-actions-bar">
        <button type="button" id="rrDeclineBtn" class="btn btn-decline btn-md">${icon('x', 15)} Decline <kbd class="kbd-key">D</kbd></button>
        <button type="button" id="rrFavBtn" class="btn btn-star btn-md ${isFav ? 'active' : ''}">${icon('star', 15)} ${isFav ? 'Starred' : 'Favorite'}</button>
        <button type="button" id="rrStudioBtn" class="btn btn-md">${icon('sliders', 15)} Studio <kbd class="kbd-key">S</kbd></button>
        <button type="button" id="rrApproveBtn" class="btn btn-primary btn-md">${icon('check', 15)} Approve <kbd class="kbd-key">A</kbd></button>
      </div>
    </div>`;
}

export function renderFavoritesView({
  favorites,
  approvedIds,
  query,
  colFilter,
  selectedIds = new Set(),
  recentEpisodes = [],
  activeEpNumber = 1,
  openPickerId = '',
  density = 'comfortable',
  esc,
  renderPlayerHtml,
}) {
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
        <div class="segmented" title="Density">
          <button type="button" class="seg-btn do-set-density ${density === 'compact' ? 'active' : ''}" data-density="compact" aria-label="Compact">${icon('list', 13)}</button>
          <button type="button" class="seg-btn do-set-density ${density === 'comfortable' ? 'active' : ''}" data-density="comfortable" aria-label="Comfortable">${icon('grid', 13)}</button>
        </div>
      </div>
    </div>`;

  const renderRows = () => {
    if (!filtered.length) {
      return renderEmptyStateHtml({
        iconName: 'star',
        title: favorites.length ? 'No Favorites Match This Filter' : 'No Favorites Starred Yet',
        subtitle: favorites.length
          ? 'Clear the search input or select another collection.'
          : 'Star strong clips while hunting or reviewing so you can reuse them in any future episode.',
        actionsHtml: `<button type="button" id="favEmptyHuntBtn" class="btn btn-primary btn-sm">${icon('search', 14)} Hunt Memes</button>`,
      });
    }

    return filtered
      .map((it) => {
        const inEp = approvedIds.has(it.id);
        const checked = selectedIds.has(it.id);
        const menuOpen = openPickerId === it.id;
        const recentOpts = recentEpisodes
          .slice(0, 4)
          .map((ep) => `<button type="button" class="ep-add-opt do-add-to-target-ep" data-id="${esc(it.id)}" data-ep-id="${esc(ep.id)}">Episode ${ep.number} — ${esc((ep.summary || '').slice(0, 26))}</button>`)
          .join('');

        return `
        <div class="card ${density === 'compact' ? 'density-compact' : ''}" data-id="${esc(it.id)}" data-fav="true">
          <div class="media-box">${renderPlayerHtml(it, it.mediaUrl, it.title)}</div>
          <div>
            <div class="meta">
              <label class="card-select-wrap" title="Select clip">
                <input type="checkbox" class="card-select-chk" data-id="${esc(it.id)}" ${checked ? 'checked' : ''} />
              </label>
              <span class="meta-line">
                <span>${esc((it.platform || 'source').toUpperCase())}</span>
                <span class="meta-sep">·</span>
                <span>${esc(it.mediaType || 'video')}</span>
                <span class="meta-sep">·</span>
                <span>${esc((it.langMode || 'en').toUpperCase())}</span>
              </span>
              ${inEp ? `<span class="ep-save-state saved">In Ep ${activeEpNumber}</span>` : ''}
            </div>
            <div style="font-weight:600;font-size:14px;margin-bottom:8px">${esc(it.title || 'Untitled')}</div>
            ${buildTagsCollectionsBarHtml(it, esc)}
            <div class="actions">
              <button type="button" class="btn btn-sm do-open-fav-studio">${icon('sliders', 13)} Studio</button>
              <button type="button" class="btn btn-sm btn-star active do-toggle-fav">${icon('star', 13)} Unstar</button>
              <div class="ep-add-wrap">
                <button type="button" class="btn btn-primary btn-sm do-toggle-ep-menu" data-id="${esc(it.id)}">${inEp ? `In Ep ${activeEpNumber}` : `Add to Ep ${activeEpNumber}`} ${icon('chevronDown', 13)}</button>
                ${
                  menuOpen
                    ? `<div class="ep-add-menu">
                        <button type="button" class="ep-add-opt do-add-to-target-ep" data-id="${esc(it.id)}" data-ep-id="active"><b>Current: Episode ${activeEpNumber}</b> ${inEp ? icon('check', 12) : '&rarr;'}</button>
                        ${recentOpts}
                      </div>`
                    : ''
                }
              </div>
            </div>
          </div>
        </div>`;
      })
      .join('');
  };

  return `${filterBar}<div id="favoritesListWrap">${renderRows()}</div>`;
}

export function renderFavoritesListInner(opts) {
  const html = renderFavoritesView(opts);
  const idx = html.indexOf('<div id="favoritesListWrap">');
  return idx >= 0 ? html.slice(idx + '<div id="favoritesListWrap">'.length, -6) : html;
}

export function renderGlobalLibraryResultsHtml({
  results,
  limit = 60,
  selectedIds = new Set(),
  activeEpNumber = 1,
  openPickerId = '',
  recentEpisodes = [],
  esc,
}) {
  if (!results.length) {
    return renderEmptyStateHtml({
      iconName: 'search',
      title: 'No Matching Clips Found',
      subtitle: 'Clear filters or try a broader search term across Queue, Episodes, and Favorites.',
    });
  }
  const slice = results.slice(0, limit);
  const rows = slice
    .map((r) => {
      const it = r.item;
      const checked = selectedIds.has(it.id);
      const menuOpen = openPickerId === `lib_${it.id}`;
      const recentOpts = recentEpisodes
        .slice(0, 4)
        .map((ep) => `<button type="button" class="ep-add-opt do-add-to-target-ep" data-id="${esc(it.id)}" data-ep-id="${esc(ep.id)}">Episode ${ep.number} — ${esc((ep.summary || '').slice(0, 24))}</button>`)
        .join('');
      return `
      <div class="action-row" data-lib-id="${esc(it.id)}" data-lib-bucket="${esc(r.bucket)}">
        <div class="action-row-main">
          <input type="checkbox" class="card-select-chk" data-id="${esc(it.id)}" ${checked ? 'checked' : ''} style="margin-top:3px" title="Select clip" />
          <div style="min-width:0;flex:1">
            <div class="action-row-title" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.title || 'Untitled')}</div>
            <div class="meta-line" style="font-size:11.5px;color:var(--muted);margin-top:2px">
              <span>${esc((it.platform || 'source').toUpperCase())}</span>
              <span class="meta-sep">·</span>
              <span>${esc(r.location)}</span>
              ${(it.tags || []).slice(0, 3).map((t) => `<span class="meta-sep">·</span><span>#${esc(t)}</span>`).join('')}
            </div>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0;align-items:center">
          <div class="ep-add-wrap">
            <button type="button" class="btn btn-sm do-toggle-ep-menu" data-id="lib_${esc(it.id)}">+ Episode ${icon('chevronDown', 12)}</button>
            ${
              menuOpen
                ? `<div class="ep-add-menu">
                    <button type="button" class="ep-add-opt do-add-to-target-ep" data-id="${esc(it.id)}" data-ep-id="active"><b>Add to Current: Ep ${activeEpNumber}</b></button>
                    ${recentOpts}
                  </div>`
                : ''
            }
          </div>
          <button type="button" class="btn btn-sm lib-open-studio" data-id="${esc(it.id)}" data-bucket="${esc(r.bucket)}" data-ep-id="${esc(r.episodeId || '')}">${icon('sliders', 13)} Studio</button>
        </div>
      </div>`;
    })
    .join('');

  const moreBtn =
    results.length > limit
      ? `<div style="text-align:center;margin-top:14px"><button type="button" id="libShowMoreBtn" class="btn btn-sm">Show More (${results.length - limit} remaining)</button></div>`
      : '';
  return rows + moreBtn;
}

export function renderGlobalLibraryView({
  subview,
  results,
  query,
  bucket,
  tag,
  collection,
  limit = 60,
  selectedIds = new Set(),
  activeEpNumber = 1,
  openPickerId = '',
  recentEpisodes = [],
  declinedCount,
  declinedHtml,
  esc,
}) {
  const nav = `
    <div class="list-toolbar">
      <div class="filter-pills">
        <button type="button" class="filter-pill lib-sub-btn ${subview === 'search' ? 'active' : ''}" data-sub="search">${icon('search', 13)} Search Library</button>
        <button type="button" class="filter-pill lib-sub-btn ${subview === 'declined' ? 'active' : ''}" data-sub="declined">${icon('trash', 13)} Declined Archive (${declinedCount})</button>
      </div>
    </div>`;

  if (subview === 'declined') return nav + declinedHtml;

  const controls = `
    <div class="lib-search-grid">
      <div class="input-with-icon">
        ${icon('search', 15, 'input-lead-icon')}
        <input id="libQueryInput" type="search" value="${esc(query || '')}" placeholder="Search Queue, Episodes, Favorites, Declined, tags, notes..." />
      </div>
      <select id="libBucketSel" style="width:auto;height:38px">
        <option value="all" ${bucket === 'all' ? 'selected' : ''}>All Locations</option>
        <option value="queue" ${bucket === 'queue' ? 'selected' : ''}>Queue</option>
        <option value="approved" ${bucket === 'approved' ? 'selected' : ''}>Active Episode</option>
        <option value="favorites" ${bucket === 'favorites' ? 'selected' : ''}>Favorites</option>
        <option value="episode" ${bucket === 'episode' ? 'selected' : ''}>Saved Episodes</option>
        <option value="declined" ${bucket === 'declined' ? 'selected' : ''}>Declined</option>
      </select>
      <select id="libColSel" style="width:auto;height:38px">
        <option value="">All Collections</option>
        ${COLLECTIONS.map((c) => `<option value="${esc(c)}" ${collection === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
      </select>
      <select id="libTagSel" style="width:auto;height:38px">
        <option value="">All Tags</option>
        ${SUGGESTED_TAGS.map((t) => `<option value="${esc(t)}" ${tag === t ? 'selected' : ''}>#${esc(t)}</option>`).join('')}
      </select>
    </div>`;

  const inner = renderGlobalLibraryResultsHtml({ results, limit, selectedIds, activeEpNumber, openPickerId, recentEpisodes, esc });
  return `${nav}${controls}<div id="libResultsList" class="action-list">${inner}</div>`;
}
