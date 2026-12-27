import { icon } from './icons.js?v=16';
import { renderAudioPlayerHtml } from './audio-player.js?v=16';
import { interpolateMaskAtTime, normalizeWatermarkMask } from './keyframe-utils.js?v=16';

export const MARKER_TYPES = [
  { id: 'hook', label: 'Hook' },
  { id: 'setup', label: 'Setup' },
  { id: 'punchline', label: 'Punchline' },
  { id: 'reveal', label: 'Reveal' },
  { id: 'reaction', label: 'Reaction' },
  { id: 'b_roll', label: 'B-Roll' },
  { id: 'end', label: 'End' },
];

export const PACING_OPTIONS = [
  { id: 'slow', label: 'Slow' },
  { id: 'normal', label: 'Normal' },
  { id: 'fast', label: 'Fast' },
  { id: 'very_fast', label: 'Very Fast' },
];

export const TRANSITION_INTENTS = [
  { id: 'hard_cut', label: 'Hard Cut' },
  { id: 'match_cut', label: 'Match Cut' },
  { id: 'crossfade', label: 'Crossfade' },
  { id: 'smash_cut', label: 'Smash Cut' },
  { id: 'hold', label: 'Hold' },
  { id: 'none', label: 'No Transition' },
];

export const DUCKING_INTENTS = [
  { id: 'none', label: 'None' },
  { id: 'light', label: 'Light (-3dB)' },
  { id: 'medium', label: 'Medium (-6dB)' },
  { id: 'heavy', label: 'Heavy (-10dB)' },
];

export function renderUnifiedStudioView(ctx) {
  const {
    it,
    studioDraft,
    isPh,
    humors,
    styles,
    transitions,
    captionStyles,
    visualFxTags,
    sfxTags,
    presets,
    studioPresets = [],
    quickComments,
    activeEpNumber,
    activeEpisode,
    isFav,
    focusMode,
    selectedSpliceIndices,
    openAccordions,
    lastCrop,
    navIdx,
    navTotal,
    playheadSec = 0,
    activeWmId = '',
    copiedKeyframe = null,
    copiedMask = null,
    formatTimeSec,
    formatClock,
    computeTotalCutSeconds,
    normalizeCropObj,
    spliceHasCrop,
    renderPlayerHtml,
    buildStudioTimelineBlocksHtml,
    buildStudioTimelinePillsHtml,
    buildCropOverlayHtml,
    buildWatermarksStageHtml,
    buildWatermarksListHtml,
    buildTagsCollectionsBarHtml,
    esc,
  } = ctx;

  const isNewLink = studioDraft.sourceKind === 'new_link';
  const splices = Array.isArray(it.splices) ? it.splices : [];
  const activeIdx = Math.min(Math.max(0, studioDraft.activeSpliceIdx || 0), Math.max(0, splices.length - 1));
  const activeSp = splices[activeIdx] || null;
  const activeCrop = normalizeCropObj(activeSp?.crop);

  const wholeWms = (it.watermarks || []).map((w) => normalizeWatermarkMask({ ...w, scope: 'whole' }));
  const spliceWms = (activeSp?.watermarks || []).map((w) => normalizeWatermarkMask({ ...w, scope: 'splice' }));
  const allWms = [...wholeWms, ...spliceWms];
  const selectedWm = allWms.find((w) => w.id === activeWmId) || allWms[0] || null;

  const wmCount = wholeWms.length + splices.reduce((a, s) => a + (s.watermarks?.length || 0), 0);
  const totalSec = it.mediaType === 'video' ? computeTotalCutSeconds(splices) : 8;
  const timelineMax = Math.max(Number(it.durationSec || 60), ...(splices.map((s) => Number(s.end || 0)) || [30]));
  const markers = Array.isArray(it.markers) ? it.markers : [];

  const isAccOpen = (key) => openAccordions.has(key);
  const noteText = it.editingNote?.text ?? it.userComment ?? '';
  const epNoteText = activeEpisode?.directionNote || '';
  const attachedAudio = it.attachedAudio || null;
  const isDirectVideo = it.videoProvider === 'direct_mp4' && Boolean(it.mediaUrl);

  const frameSummary = spliceHasCrop(activeCrop)
    ? `Crop ${activeCrop.top}/${activeCrop.right}/${activeCrop.bottom}/${activeCrop.left}%`
    : it.cropMode !== 'full'
    ? it.cropMode
    : 'Full frame';
  const audioSummary = activeSp?.muteAudio
    ? `Muted · Duck: ${it.duckingIntent || 'light'}`
    : `${sfxTags.filter((t) => (it.sfxTags || []).includes(t)).length || 0} SFX · Duck: ${it.duckingIntent || 'light'}`;
  const styleSummary = `${(it.fxTags || []).length} FX · ${it.transitionIntent || 'hard_cut'}`;
  const overlaySummary = wmCount
    ? `${wmCount} mask${wmCount === 1 ? '' : 's'} (${allWms.reduce((a, w) => a + (w.keyframes?.length || 1), 0)} KF)`
    : 'None';
  const voiceSummary = attachedAudio ? `${attachedAudio.voiceName} · ${formatAudioClockMini(attachedAudio.durationSec)}` : `${(it.lines || []).filter((l) => l.text).length} script lines`;
  const kfSummary = selectedWm ? `${selectedWm.keyframes.length} KF (${selectedWm.interpolation})` : 'No mask';

  function formatAudioClockMini(sec) {
    const s = Math.max(0, Number(sec || 0));
    const m = Math.floor(s / 60);
    const rem = Math.round(s % 60);
    return `${m}:${String(rem).padStart(2, '0')}`;
  }

  // Timeline marker pins
  const markerPinsHtml = markers
    .map((mk) => {
      const pct = Math.max(1, Math.min(99, (Number(mk.time || 0) / Math.max(1, timelineMax)) * 100));
      return `<span class="st-marker-pin" style="left:${pct.toFixed(1)}%" title="${esc(mk.type.toUpperCase())} @ ${formatClock(mk.time)}${mk.label ? ` — ${esc(mk.label)}` : ''}"></span>`;
    })
    .join('');

  // Keyframe Timeline strip under Stage when watermark mask exists or lasso is drawing
  const selectedPose = selectedWm ? interpolateMaskAtTime(selectedWm, playheadSec) : null;
  const playPct = Math.max(0, Math.min(100, (Number(playheadSec || 0) / Math.max(1, timelineMax)) * 100));
  const kfDiamondsHtml = selectedWm
    ? selectedWm.keyframes
        .map((kf) => {
          const pct = Math.max(1, Math.min(99, (Number(kf.time || 0) / Math.max(1, timelineMax)) * 100));
          const isAct = selectedPose?.activeKfId === kf.id;
          return `<button type="button" class="st-kf-diamond ${isAct ? 'active' : ''}" data-kf-id="${esc(kf.id)}" data-kf-time="${kf.time}" style="left:${pct.toFixed(1)}%" title="KF @ ${formatClock(kf.time)} (x:${kf.x}% y:${kf.y}%)">${icon('diamond', 11)}</button>`;
        })
        .join('')
    : '';

  const kfTimelineBarHtml =
    allWms.length || studioDraft.lassoActive
      ? `<div class="st-kf-timeline-wrap" id="stKfTimelineWrap">
          <div class="st-kf-bar-head">
            <span>
              ${icon('diamond', 13)}
              <b>Watermark Keyframes</b>
              ${selectedWm ? `<span class="pill">${selectedWm.keyframes.length} KF · ${esc(selectedWm.interpolation === 'linear' ? 'Linear' : 'Ease In-Out')}</span>` : `<span class="pill">Draw a lasso mask on stage</span>`}
              <span class="mono-num" style="color:var(--muted)">@ ${formatClock(playheadSec)}</span>
            </span>
            <div class="st-kf-bar-actions">
              ${
                selectedWm
                  ? `<button type="button" class="btn btn-xs" id="stKfPrevBtn" title="Previous Keyframe">${icon('skipBack', 11)}</button>
                     <button type="button" class="btn btn-xs" id="stKfAddBtn" title="Add/Update Keyframe at Playhead">${icon('plus', 11)} KF</button>
                     <button type="button" class="btn btn-xs" id="stKfNextBtn" title="Next Keyframe">${icon('skipForward', 11)}</button>
                     <button type="button" class="btn btn-xs" id="stKfDupBtn" title="Duplicate keyframe (+1s)">${icon('copy', 11)} Dup</button>
                     <button type="button" class="btn btn-xs" id="stKfCopyBtn" title="Copy Keyframe pose">Copy KF</button>
                     <button type="button" class="btn btn-xs" id="stKfPasteBtn" ${copiedKeyframe ? '' : 'disabled'} title="Paste Keyframe at Playhead">Paste KF</button>
                     <button type="button" class="btn btn-xs btn-decline" id="stKfDelBtn" ${selectedWm.keyframes.length > 1 ? '' : 'disabled'} title="Delete nearest Keyframe">${icon('trash', 11)}</button>
                     <button type="button" class="btn btn-xs" id="stKfTrackBtn" ${isDirectVideo ? '' : 'disabled'} title="${isDirectVideo ? 'Track watermark patch forward across frames' : 'Frame pixel tracking requires direct MP4 video (cross-origin embeds restrict canvas readback)'}">${icon('crosshair', 11)} ${isDirectVideo ? 'Track Assist' : 'MP4 Track N/A'}</button>`
                  : ''
              }
            </div>
          </div>
          ${
            selectedWm
              ? `<div class="st-kf-track" id="stKfTrack" title="Click track to jump playhead or click diamonds to select keyframe">
                  <div class="st-kf-playhead" id="stKfPlayhead" style="left:${playPct.toFixed(1)}%"></div>
                  ${kfDiamondsHtml}
                </div>`
              : ''
          }
        </div>`
      : '';

  const sequenceItemsHtml = splices.length
    ? splices
        .map((sp, i) => {
          const isAct = i === activeIdx;
          const isChecked = selectedSpliceIndices.has(i);
          const dur = Math.max(1, Math.round(sp.end - sp.start));
          const hasVoiceForSp = Boolean(attachedAudio) || (it.lines || []).some((l) => l.text && (l.targetSplice === `sp_${i + 1}` || l.targetSplice === 'all'));
          const hasFx = (it.fxTags || []).length > 0;
          const hasNote = Boolean(sp.note || sp.timingNote || noteText);
          const hasKf = (sp.watermarks || []).some((w) => (w.keyframes?.length || 0) > 1) || wholeWms.some((w) => (w.keyframes?.length || 0) > 1);
          const thumbHtml = it.thumbUrl
            ? `<img class="seq-thumb" src="${esc(it.thumbUrl)}" alt="" loading="lazy" />`
            : `<div class="seq-thumb seq-thumb-empty">${icon(it.mediaType === 'video' ? 'video' : 'image', 13)}</div>`;
          return `
            <div class="seq-item ${isAct ? 'active' : ''}" data-sp-idx="${i}">
              <input type="checkbox" class="seq-chk" data-sp-idx="${i}" ${isChecked ? 'checked' : ''} aria-label="Select clip ${i + 1}" />
              ${thumbHtml}
              <div class="seq-meta">
                <div class="seq-top">
                  <span class="seq-num">Clip ${String(i + 1).padStart(2, '0')}</span>
                  <span class="seq-dur">${dur}s</span>
                </div>
                <div class="seq-sub">${esc(sp.role || 'main')}${sp.note ? ` · ${esc(sp.note)}` : ''}</div>
                <div class="seq-indicators">
                  <span class="seq-ind ${sp.muteAudio ? 'muted' : ''}" title="${sp.muteAudio ? 'Muted' : 'Original Audio'}">${icon(sp.muteAudio ? 'volumeX' : 'volume2', 11)}</span>
                  ${hasFx ? `<span class="seq-ind" title="FX active">${icon('sparkles', 11)}</span>` : ''}
                  ${hasVoiceForSp ? `<span class="seq-ind accent" title="Narration / Lines">${icon('mic', 11)}</span>` : ''}
                  ${hasKf ? `<span class="seq-ind accent" title="Mask Keyframes">${icon('diamond', 11)}</span>` : ''}
                  ${hasNote ? `<span class="seq-ind" title="Has Editing Note">${icon('messageSquare', 11)}</span>` : ''}
                </div>
              </div>
            </div>`;
        })
        .join('')
    : `<div class="seq-item active" data-sp-idx="0">
        ${it.thumbUrl ? `<img class="seq-thumb" src="${esc(it.thumbUrl)}" alt="" />` : `<div class="seq-thumb seq-thumb-empty">${icon('image', 14)}</div>`}
        <div class="seq-meta">
          <div class="seq-top"><span class="seq-num">Single Image</span><span class="seq-dur">8s</span></div>
          <div class="seq-sub">${esc(it.revealMode || 'crop_reveal')}</div>
        </div>
      </div>`;

  const bulkBarHtml = selectedSpliceIndices.size
    ? `<div class="seq-bulk-panel" id="stBulkPanel">
        <div class="seq-bulk-head">
          <span><b>${selectedSpliceIndices.size}</b> clip${selectedSpliceIndices.size === 1 ? '' : 's'} selected</span>
          <button type="button" id="stBulkClearBtn" class="btn btn-xs">Clear</button>
        </div>
        <div class="seq-bulk-actions">
          <button type="button" id="stBulkCropPresetBtn" class="btn btn-xs" title="Apply No-WM Crop">${icon('crop', 11)} No-WM Crop</button>
          <button type="button" id="stBulkMuteBtn" class="btn btn-xs">${icon('volumeX', 11)} Mute</button>
          <button type="button" id="stBulkUnmuteBtn" class="btn btn-xs">${icon('volume2', 11)} Unmute</button>
          <select id="stBulkRoleSel" class="seq-bulk-sel" aria-label="Set role">
            <option value="">Set Role...</option>
            ${['hook', 'setup', 'main', 'punchline', 'b_roll', 'bonus'].map((r) => `<option value="${r}">${r}</option>`).join('')}
          </select>
          <select id="stBulkPacingSel" class="seq-bulk-sel" aria-label="Set pacing">
            <option value="">Pacing...</option>
            ${PACING_OPTIONS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}
          </select>
        </div>
      </div>`
    : '';

  const spliceRowsHtml = splices
    .map((sp, i) => {
      const muted = Boolean(sp.muteAudio);
      const dur = Math.max(1, Math.round(sp.end - sp.start));
      return `
        <div class="studio-splice-row ${i === activeIdx ? 'active-sp' : ''}" data-sp-idx="${i}">
          <span class="sp-badge st-select-sp" data-tooltip="Select clip">#${i + 1}</span>
          <input type="text" class="sp-start splice-time" value="${esc(formatTimeSec(sp.start))}" title="Start time" />
          <span style="text-align:center;color:var(--muted)">&rarr;</span>
          <input type="text" class="sp-end splice-time" value="${esc(formatTimeSec(sp.end))}" title="End time" />
          <select class="sp-role" title="Clip role">
            ${['main', 'hook', 'setup', 'punchline', 'b_roll', 'bonus'].map((r) => `<option value="${r}" ${sp.role === r ? 'selected' : ''}>${r}</option>`).join('')}
          </select>
          <input type="text" class="sp-note" value="${esc(sp.note || '')}" placeholder="Cut label (${dur}s)..." />
          <button type="button" class="btn btn-sm btn-mute st-sp-mute ${muted ? 'muted' : ''}" data-muted="${muted ? 'true' : 'false'}" aria-label="Toggle mute">${icon(muted ? 'volumeX' : 'volume2', 13)}</button>
          <button type="button" class="btn btn-sm st-sp-play" aria-label="Play clip">${icon('play', 13)}</button>
          <button type="button" class="btn btn-sm st-sp-dup" aria-label="Duplicate clip">${icon('copy', 13)}</button>
          <button type="button" class="btn btn-sm st-sp-del" aria-label="Delete clip">${icon('x', 13)}</button>
        </div>`;
    })
    .join('');

  const lineOpts = ['all', 'intro', ...splices.map((_, i) => `sp_${i + 1}`)];
  const linesHtml = (it.lines || [])
    .map(
      (ln, i) => `
      <div class="studio-line-row" data-ln-idx="${i}">
        <select class="ln-splice" title="Target clip">
          ${lineOpts.map((s) => `<option value="${s}" ${ln.targetSplice === s ? 'selected' : ''}>${s === 'all' ? 'All' : s === 'intro' ? 'Hook' : `Clip ${String(s.replace('sp_', '')).padStart(2, '0')}`}</option>`).join('')}
        </select>
        <select class="ln-preset">
          ${presets.map((p) => `<option value="${p}" ${ln.preset === p ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
        <input type="text" class="ln-text" value="${esc(ln.text)}" placeholder="Spoken line or caption..." />
        <button type="button" class="btn btn-sm st-ln-speak" data-tooltip="Preview">${icon('volume2', 13)}</button>
        <button type="button" class="btn btn-sm st-ln-del" data-tooltip="Remove">${icon('x', 13)}</button>
      </div>`
    )
    .join('');

  const renderSection = (key, title, icName, summary, bodyHtml) => `
    <div class="insp-acc ${isAccOpen(key) ? 'open' : ''}" data-acc="${key}">
      <button type="button" class="insp-acc-head" aria-expanded="${isAccOpen(key)}">
        <span class="insp-acc-left">${icon(icName, 14, 'insp-acc-ico')} <span class="insp-acc-title">${title}</span></span>
        <span class="insp-acc-right">
          <span class="insp-acc-summary">${esc(summary)}</span>
          ${icon(isAccOpen(key) ? 'chevronUp' : 'chevronDown', 13)}
        </span>
      </button>
      <div class="insp-acc-body ${isAccOpen(key) ? '' : 'hidden'}">${bodyHtml}</div>
    </div>`;

  const editBody = `
    <div class="studio-form-grid">
      <label class="field" style="grid-column:1 / -1">Clip Title
        <input type="text" id="stTitleInput" value="${esc(it.title)}" placeholder="Clip title or punchline hook..." />
      </label>
      <label class="field" style="grid-column:1 / -1">Source URL
        <div style="display:flex;gap:6px">
          <input type="url" id="stUrlInput" value="${esc(it.sourceUrl || it.mediaUrl || '')}" placeholder="https://youtube.com/... or tiktok.com/..." />
          <button type="button" id="stInspectBtn" class="btn btn-primary btn-sm">${icon('refreshCw', 12)} Inspect</button>
        </div>
      </label>
      <label class="field">Pacing Intent
        <select id="stPacingSel">
          ${PACING_OPTIONS.map((p) => `<option value="${p.id}" ${(it.pacing || 'normal') === p.id ? 'selected' : ''}>${p.label}</option>`).join('')}
        </select>
      </label>
      <label class="field">Transition Intent
        <select id="stTransitionIntentSel">
          ${TRANSITION_INTENTS.map((tr) => `<option value="${tr.id}" ${(it.transitionIntent || 'hard_cut') === tr.id ? 'selected' : ''}>${tr.label}</option>`).join('')}
        </select>
      </label>
      <label class="field">Format Target
        <select id="stFormatSel">
          ${['both', '9:16', '16:9'].map((f) => `<option value="${f}" ${it.formatTarget === f ? 'selected' : ''}>${f}</option>`).join('')}
        </select>
      </label>
      <label class="field">Media Type
        <select id="stMediaTypeSel">
          <option value="video" ${it.mediaType === 'video' ? 'selected' : ''}>Video</option>
          <option value="image" ${it.mediaType === 'image' ? 'selected' : ''}>Image</option>
        </select>
      </label>
      <label class="field">Humor Style
        <select id="stArchetypeSel">
          ${humors.map((h) => `<option value="${esc(h.id)}" ${it.archetype === h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}
        </select>
      </label>
      <label class="field">Reveal Style
        <select id="stRevealSel">
          ${styles.map((r) => `<option value="${r}" ${it.revealMode === r ? 'selected' : ''}>${r}</option>`).join('')}
        </select>
      </label>
    </div>

    ${
      it.mediaType === 'video'
        ? `<div class="insp-subhead" style="margin-top:10px">Trim &amp; Sequence</div>
           <div class="splicer-actions" style="margin-bottom:6px">
             <button type="button" class="btn btn-sm" id="stMarkStartBtn">Set Start</button>
             <button type="button" class="btn btn-sm" id="stMarkEndBtn">Set End</button>
             <button type="button" class="btn btn-sm" id="stSplitSpliceBtn">${icon('split', 12)} Split</button>
             <button type="button" class="btn btn-sm btn-primary" id="stAddSpliceBtn">${icon('plus', 12)} Add Clip</button>
           </div>
           <div id="stSplicesList">${spliceRowsHtml}</div>
           <div style="margin-top:8px;font-size:11.5px;color:var(--muted);display:flex;gap:6px;align-items:center;flex-wrap:wrap">
             <span>Speed:</span>
             ${[0.75, 1, 1.25, 1.5].map((r) => `<button type="button" class="btn btn-xs st-rate ${Number(studioDraft.playbackRate) === r ? 'active' : ''}" data-rate="${r}">${r}x</button>`).join('')}
           </div>`
        : ''
    }

    <div class="insp-subhead" style="margin-top:12px">Clip Markers (${markers.length})</div>
    <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
      <select id="stMarkerTypeSel" style="width:auto;height:26px;font-size:11.5px">
        ${MARKER_TYPES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('')}
      </select>
      <input type="text" id="stMarkerLabelInput" placeholder="Marker cue..." style="flex:1;min-width:95px;height:26px;font-size:11.5px" />
      <button type="button" id="stAddMarkerBtn" class="btn btn-xs btn-primary">${icon('flag', 11)} Mark @ ${formatClock(playheadSec)}</button>
    </div>
    ${
      markers.length
        ? `<div class="st-markers-row">${markers
            .map(
              (mk) => `<span class="st-marker-chip" data-marker-id="${esc(mk.id)}" data-marker-time="${mk.time}"><b>${formatClock(mk.time)}</b> ${esc(mk.type)}${mk.label ? ` · ${esc(mk.label)}` : ''} <button type="button" class="st-marker-del" data-marker-id="${esc(mk.id)}" aria-label="Remove marker">${icon('x', 10)}</button></span>`
            )
            .join('')}</div>`
        : `<div style="font-size:11px;color:var(--muted);margin-top:4px">No markers yet. Mark Hook, Punchline, Reveal, or Reaction points for Antigravity.</div>`
    }

    <div class="st-tags-host" style="margin-top:10px">${buildTagsCollectionsBarHtml(it, esc)}</div>`;

  const frameBody = `
    <div class="studio-form-grid">
      <label class="field">Vertical Zone
        <select id="stCropModeSel">
          ${[
            { k: 'full', l: 'Full Frame' },
            { k: 'top', l: 'Top Focus (45%)' },
            { k: 'bottom', l: 'Bottom Focus (55%)' },
            { k: 'center_tight', l: 'Center Tight 9:16' },
            { k: 'side_by_side', l: 'Side-by-Side Split' },
          ].map((o) => `<option value="${o.k}" ${it.cropMode === o.k ? 'selected' : ''}>${o.l}</option>`).join('')}
        </select>
      </label>
      <div class="field">Split Zone Preview
        <div class="st-pill-row">
          ${['full', 'top', 'bottom'].map((z) => `<button type="button" class="btn btn-xs st-crop ${studioDraft.cropZone === z ? 'active' : ''}" data-crop="${z}">${z === 'full' ? 'Full' : z === 'top' ? 'Top' : 'Bottom'}</button>`).join('')}
        </div>
      </div>
    </div>
    ${
      it.mediaType === 'video' && activeSp
        ? `<div id="stCropBoxPanel" class="crop-box-panel" style="margin-top:8px">
            <div class="crop-box-head">
              <span>Crop Frame · Clip <b id="stCropSpliceNum">#${activeIdx + 1}</b></span>
              <div style="display:flex;gap:4px;flex-wrap:wrap">
                <button type="button" class="btn btn-xs st-crop-preset" data-top="0" data-bottom="0" data-left="0" data-right="0">Reset</button>
                <button type="button" class="btn btn-xs st-crop-preset" data-top="12" data-bottom="16" data-left="0" data-right="0">No-WM</button>
                <button type="button" class="btn btn-xs st-crop-preset" data-top="0" data-bottom="0" data-left="20" data-right="20">9:16</button>
                ${lastCrop ? `<button type="button" class="btn btn-xs" id="stReuseLastCropBtn">Reuse</button>` : ''}
                ${splices.length > 1 ? `<button type="button" class="btn btn-xs btn-primary" id="stApplyCropAllBtn">All Clips</button>` : ''}
              </div>
            </div>
            <div class="crop-sliders-grid">
              ${[
                { k: 'top', l: 'Top' },
                { k: 'bottom', l: 'Bottom' },
                { k: 'left', l: 'Left' },
                { k: 'right', l: 'Right' },
              ]
                .map(
                  (s) => `<label class="crop-slider-row"><span>${s.l} <b class="st-crop-val" data-side="${s.k}">${activeCrop[s.k]}%</b></span><input type="range" class="st-crop-slider" data-side="${s.k}" min="0" max="45" step="1" value="${activeCrop[s.k]}" /></label>`
                )
                .join('')}
            </div>
          </div>`
        : `<div class="al-muted-note">Edge framing applies per video splice; switch media to Video to crop slices.</div>`
    }`;

  const audioBody = `
    <div style="margin-bottom:8px">
      <label class="field">Audio Ducking Intent (under narration)
        <select id="stDuckingIntentSel">
          ${DUCKING_INTENTS.map((d) => `<option value="${d.id}" ${(it.duckingIntent || 'light') === d.id ? 'selected' : ''}>${d.label}</option>`).join('')}
        </select>
      </label>
    </div>
    ${
      it.mediaType === 'video' && activeSp
        ? `<div class="insp-audio-row">
            <span>Clip #${activeIdx + 1} Original Sound</span>
            <button type="button" class="btn btn-sm st-audio-sp-mute ${activeSp.muteAudio ? 'btn-decline' : ''}" data-sp-idx="${activeIdx}">
              ${icon(activeSp.muteAudio ? 'volumeX' : 'volume2', 13)} ${activeSp.muteAudio ? 'Muted' : 'Keep Audio'}
            </button>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">
            <button type="button" class="btn btn-xs" id="stMuteAllBtn">${icon('volumeX', 12)} Mute All</button>
            <button type="button" class="btn btn-xs" id="stUnmuteAllBtn">${icon('volume2', 12)} Unmute All</button>
          </div>`
        : ''
    }
    <div class="insp-subhead">Sound Effects (SFX)</div>
    <div class="tag-pills">
      ${sfxTags.map((t) => `<button type="button" class="tag-pill st-sfx-pill ${(it.sfxTags || []).includes(t) ? 'active' : ''}" data-tag="${t}">${t.replace(/_/g, ' ')}</button>`).join('')}
    </div>`;

  const styleBody = `
    <div class="studio-form-grid">
      <label class="field">Render Transition
        <select id="stTransitionSel">
          ${transitions.map((t) => `<option value="${t}" ${it.transitionStyle === t ? 'selected' : ''}>${t.replace(/_/g, ' ')}</option>`).join('')}
        </select>
      </label>
      <label class="field">Captions
        <select id="stCaptionSel">
          ${captionStyles.map((c) => `<option value="${c}" ${it.captionStyle === c ? 'selected' : ''}>${c.replace(/_/g, ' ')}</option>`).join('')}
        </select>
      </label>
      <label class="field">Cutaway
        <select id="stCutawaySel">
          ${['none', 'elon_stare', 'uncanny_cat', 'stretched_mouth', 'blind_sage', 'bishop_piece'].map((c) => `<option value="${c}" ${it.reactionCutaway === c ? 'selected' : ''}>${c.replace(/_/g, ' ')}</option>`).join('')}
        </select>
      </label>
      <label class="field">Cutaway Timing
        <select id="stCutawayPlaceSel">
          <option value="after_punchline" ${it.cutawayPlacement === 'after_punchline' ? 'selected' : ''}>After Punchline</option>
          <option value="before_reveal" ${it.cutawayPlacement === 'before_reveal' ? 'selected' : ''}>Before Reveal</option>
          <option value="split_reaction" ${it.cutawayPlacement === 'split_reaction' ? 'selected' : ''}>Split Screen</option>
        </select>
      </label>
    </div>
    <div class="insp-subhead" style="margin-top:8px">Visual Effects (FX)</div>
    <div class="tag-pills">
      ${visualFxTags.map((t) => `<button type="button" class="tag-pill st-fx-pill ${(it.fxTags || []).includes(t) ? 'active' : ''}" data-tag="${t}">${t.replace(/_/g, ' ')}</button>`).join('')}
    </div>`;

  const overlayBody = `
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
      <button type="button" class="btn btn-sm st-wm-scope ${studioDraft.wmScope !== 'splice' ? 'active' : ''}" data-scope="whole">Whole Clip</button>
      <button type="button" class="btn btn-sm st-wm-scope ${studioDraft.wmScope === 'splice' ? 'active' : ''}" data-scope="splice" ${it.mediaType === 'video' ? '' : 'disabled'}>Clip #${activeIdx + 1}</button>
      <button type="button" id="stWmDrawBtn" class="btn btn-primary btn-sm">${icon('wand', 12)} Draw Lasso</button>
      <button type="button" id="stWmCopyMaskBtn" class="btn btn-xs" ${selectedWm ? '' : 'disabled'}>${icon('copy', 11)} Copy Mask</button>
      <button type="button" id="stWmPasteMaskBtn" class="btn btn-xs" ${copiedMask ? '' : 'disabled'}>${icon('clipboardPaste', 11)} Paste Mask</button>
      <button type="button" id="stWmClearBtn" class="btn btn-sm btn-decline">${icon('trash', 12)}</button>
    </div>
    <div id="stWmList" class="wm-list">${buildWatermarksListHtml()}</div>`;

  const keyframesBody = selectedWm
    ? `<div class="studio-form-grid">
        <label class="field">Target Mask
          <select id="stKfWmSelect">
            ${allWms.map((w, i) => `<option value="${esc(w.id)}" ${w.id === selectedWm.id ? 'selected' : ''}>Mask #${i + 1} (${w.scope === 'splice' ? `Splice #${activeIdx + 1}` : 'Whole'}) · ${w.keyframes.length} KF</option>`).join('')}
          </select>
        </label>
        <label class="field">Interpolation
          <select id="stKfInterpSel">
            <option value="easeInOut" ${selectedWm.interpolation === 'easeInOut' ? 'selected' : ''}>Ease In-Out (Smooth)</option>
            <option value="linear" ${selectedWm.interpolation === 'linear' ? 'selected' : ''}>Linear</option>
          </select>
        </label>
      </div>
      <label class="al-slider-item" style="margin-top:8px">
        <div class="al-slider-top"><span>Edge Feather (at ${formatClock(playheadSec)})</span><b>${selectedPose?.feather ?? 8}px</b></div>
        <input type="range" id="stKfFeatherRange" min="0" max="32" step="1" value="${selectedPose?.feather ?? 8}" />
      </label>
      <div class="studio-form-grid" style="margin-top:8px">
        <label class="field">X % <input type="number" class="st-kf-coord" data-coord="x" min="0" max="98" step="0.5" value="${selectedPose?.x ?? 10}" /></label>
        <label class="field">Y % <input type="number" class="st-kf-coord" data-coord="y" min="0" max="98" step="0.5" value="${selectedPose?.y ?? 10}" /></label>
        <label class="field">W % <input type="number" class="st-kf-coord" data-coord="w" min="2" max="98" step="0.5" value="${selectedPose?.w ?? 18}" /></label>
        <label class="field">H % <input type="number" class="st-kf-coord" data-coord="h" min="2" max="98" step="0.5" value="${selectedPose?.h ?? 10}" /></label>
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px">
        <button type="button" id="stKfResetPrevBtn" class="btn btn-xs">${icon('rotateCcw', 11)} Reset to Prev</button>
        <button type="button" id="stKfAddPanelBtn" class="btn btn-xs btn-primary">${icon('plus', 11)} Set Keyframe @ ${formatClock(playheadSec)}</button>
      </div>
      <div class="st-kf-list">
        ${selectedWm.keyframes
          .map(
            (kf, ki) => `
            <div class="st-kf-row ${selectedPose?.activeKfId === kf.id ? 'active' : ''}" data-kf-id="${esc(kf.id)}" data-kf-time="${kf.time}">
              <span style="color:#c084fc">${icon('diamond', 11)} KF ${ki + 1}</span>
              <span class="mono-num">${formatClock(kf.time)} · x:${kf.x}% y:${kf.y}% (${kf.w}×${kf.h}%)</span>
              <button type="button" class="btn btn-xs btn-decline st-kf-row-del" data-kf-id="${esc(kf.id)}" ${selectedWm.keyframes.length > 1 ? '' : 'disabled'} aria-label="Remove keyframe">${icon('x', 11)}</button>
            </div>`
          )
          .join('')}
      </div>`
    : `<div class="al-muted-note">Draw a lasso watermark mask on stage to animate keyframes across time.</div>`;

  const voiceBody = `
    <div class="insp-voice-box">
      ${
        attachedAudio
          ? `<div class="insp-voice-attached">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                <b>${esc(attachedAudio.voiceName || 'Filipino Male')}</b>
                <span class="pill">${esc(attachedAudio.style || 'natural')} · v${attachedAudio.version || 1}</span>
              </div>
              <div style="font-size:11.5px;color:var(--muted)">"${esc((attachedAudio.script || '').slice(0, 72))}${(attachedAudio.script || '').length > 72 ? '...' : ''}"</div>
              ${renderAudioPlayerHtml({
                playerId: 'stInspectorAudioPlayer',
                blobKey: attachedAudio.blobKey || '',
                script: attachedAudio.script || '',
                voiceId: attachedAudio.voiceId || 'filipino_male',
                voiceName: attachedAudio.voiceName || 'Filipino Male',
                durationSec: attachedAudio.durationSec || 0,
                waveformPeaks: attachedAudio.waveformPeaks || [],
                title: attachedAudio.title || attachedAudio.voiceName,
                compact: true,
                isDeviceSpeech: attachedAudio.engine === 'web-speech',
                esc,
              })}
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
                <button type="button" class="btn btn-primary btn-sm st-open-audiolab-btn">${icon('audioLines', 12)} Edit in Audio Lab</button>
                <button type="button" class="btn btn-sm st-browse-audio-btn">Replace</button>
                <button type="button" class="btn btn-sm btn-decline" id="stDetachAudioBtn">Remove</button>
              </div>
            </div>`
          : `<div class="insp-voice-empty">
              <span>No Audio Lab voiceover attached yet.</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn btn-primary btn-sm st-open-audiolab-btn">${icon('audioLines', 13)} Open Audio Lab</button>
                <button type="button" class="btn btn-sm st-browse-audio-btn">Attach Saved</button>
              </div>
            </div>`
      }
    </div>
    <div class="insp-subhead" style="margin-top:10px">Clip Captions / Script Lines</div>
    <div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap">
      <button type="button" id="stAddLineBtn" class="btn btn-xs">${icon('plus', 11)} Add Line</button>
      <button type="button" id="stAutoLineBtn" class="btn btn-xs">Hook Template</button>
    </div>
    <div id="stLinesList">${linesHtml}</div>`;

  const notesBody = `
    <label class="field">Clip Direction (for Antigravity / Editor)
      <textarea id="stCommentInput" rows="3" maxlength="500" placeholder="e.g. Crop tighter on his face, zoom into reaction, hard cut after laugh...">${esc(noteText)}</textarea>
    </label>
    <div class="insp-note-foot">
      <span id="stNoteCount" class="mono-num">${noteText.length} / 500</span>
      <button type="button" id="stSaveNoteBtn" class="btn btn-primary btn-sm">${icon('save', 12)} Save Clip Note</button>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:4px;margin:8px 0">
      ${quickComments.map((c) => `<button type="button" class="chip st-add-chip" data-chip="${esc(c)}" style="font-size:11px;padding:3px 7px">+ ${esc(c)}</button>`).join('')}
    </div>
    ${
      activeSp
        ? `<label class="field" style="margin-top:6px">Clip #${activeIdx + 1} Timing Note
            <input type="text" id="stSpliceTimingNote" value="${esc(activeSp.timingNote || '')}" placeholder="e.g. Hold shot 1.5s for punchline; cut at word 'but'..." />
          </label>`
        : ''
    }
    <div class="insp-ep-note-wrap">
      <label class="field">Creative Direction · Episode ${activeEpNumber} (Episode-wide)
        <input type="text" id="stEpNoteInput" value="${esc(epNoteText)}" placeholder="e.g. Fast TikTok pacing, dry comedic tone, keep first 2s surprising..." />
      </label>
      <div style="margin-top:5px;display:flex;justify-content:flex-end">
        <button type="button" id="stSaveEpNoteBtn" class="btn btn-xs">Save Episode Direction</button>
      </div>
    </div>`;

  const activePresetId = it.studioPresetId || '';

  return `
    <div class="studio-shell studio-v2" id="studioShell">
      <div class="studio-topbar">
        <div class="studio-top-meta">
          <button type="button" id="stBackBtn" class="btn btn-sm">${icon('arrowLeft', 13)} Back</button>
          ${
            !isNewLink && navTotal > 1
              ? `<button type="button" id="stPrevItemBtn" class="btn btn-sm" ${navIdx <= 0 ? 'disabled' : ''}>${icon('chevronLeft', 13)} Prev</button>
                 <span style="font-size:11.5px;color:var(--muted)" class="mono-num">${navIdx + 1}/${navTotal}</span>
                 <button type="button" id="stNextItemBtn" class="btn btn-sm" ${navIdx >= navTotal - 1 ? 'disabled' : ''}>Next ${icon('chevronRight', 13)}</button>`
              : ''
          }
          <span class="pill ${isPh ? 'ph' : ''}">${isPh ? 'PH · Pinoy' : 'EN · Global'} · Ep ${activeEpNumber}</span>
          <span class="pill ${studioDraft.dirty ? 'video' : 'hidden'}" id="stUnsavedPill">Unsaved</span>
        </div>
        <div class="studio-top-actions">
          <button type="button" class="btn btn-sm btn-star ${isFav ? 'active' : ''}" id="stFavBtn">${icon('star', 13)} ${isFav ? 'Starred' : 'Star'}</button>
          <button type="button" class="btn btn-sm st-open-audiolab-btn">${icon('audioLines', 13)} Audio Lab</button>
          <button type="button" class="btn btn-sm ${focusMode ? 'btn-primary' : ''}" id="stFocusBtn">${icon(focusMode ? 'minimize' : 'maximize', 13)} ${focusMode ? 'Exit Focus' : 'Focus'}</button>
          <button type="button" id="stNewBlankBtn" class="btn btn-sm">${icon('link', 13)} New Link</button>
        </div>
      </div>

      <div class="studio-workspace-grid">
        <!-- LEFT: CLIP SEQUENCE -->
        <aside class="studio-seq-pane" aria-label="Clip Sequence">
          <div class="studio-pane-head">
            <span>${icon('layers', 13)} Sequence (${splices.length || 1})</span>
            ${splices.length > 1 ? `<button type="button" id="stSeqSelectAllBtn" class="btn btn-xs">${selectedSpliceIndices.size === splices.length ? 'None' : 'Select All'}</button>` : ''}
          </div>
          ${bulkBarHtml}
          <div class="seq-list">${sequenceItemsHtml}</div>
          <div class="seq-kbd-hint">
            <span><kbd class="kbd-key">J</kbd>/<kbd class="kbd-key">K</kbd> Switch · <kbd class="kbd-key">Space</kbd> Play</span>
          </div>
        </aside>

        <!-- CENTER: STAGE, TIMELINE, KEYFRAME TIMELINE & VOICE -->
        <section class="studio-center-pane">
          <div class="stage-toolbar">
            <span style="font-size:11.5px;color:var(--muted)">Aspect:</span>
            ${['orig', '9:16', '16:9']
              .map((a) => `<button type="button" class="btn btn-xs st-aspect ${studioDraft.aspectPreview === a ? 'active' : ''}" data-aspect="${a}">${a === 'orig' ? 'Original' : a}</button>`)
              .join('')}
            ${it.mediaType === 'video' ? `<button type="button" id="stCropPreviewTrimBtn" class="btn btn-xs ${studioDraft.cropPreviewTrim ? 'btn-primary' : ''}">${icon('crop', 12)} ${studioDraft.cropPreviewTrim ? 'Cropped' : 'Crop View'}</button>` : ''}
            <button type="button" id="stLassoModeBtn" class="btn btn-xs ${studioDraft.lassoActive ? 'active' : ''}">${icon('wand', 12)} ${studioDraft.lassoActive ? 'Drawing...' : 'Lasso WM'}</button>
            <button type="button" id="stWmPreviewBtn" class="btn btn-xs ${studioDraft.wmBlendPreview !== false ? 'btn-primary' : ''}">${icon('sparkles', 12)} ${studioDraft.wmBlendPreview !== false ? 'Blend On' : 'Blend Off'}</button>
          </div>

          <div class="studio-player-frame ${studioDraft.aspectPreview === '9:16' ? 'aspect-9x16' : studioDraft.aspectPreview === '16:9' ? 'aspect-16x9' : ''} ${studioDraft.cropZone === 'top' ? 'crop-top' : studioDraft.cropZone === 'bottom' ? 'crop-bottom' : ''}" id="studioPlayerFrame">
            ${renderPlayerHtml(it, it.mediaUrl, it.title, 'studioMediaEl', Boolean(studioDraft.cropPreviewTrim))}
            ${it.mediaType === 'video' && activeSp ? buildCropOverlayHtml(activeSp, Boolean(studioDraft.cropPreviewTrim)) : ''}
            <div class="wm-overlay-wrap" id="stWmOverlayWrap">${buildWatermarksStageHtml()}</div>
            <canvas class="lasso-canvas ${studioDraft.lassoActive ? '' : 'hidden'}" id="stLassoCanvas" title="Click and drag over any watermark to draw mask"></canvas>
            ${selectedPose && selectedWm.keyframes.length > 1 ? `<div class="st-wm-interp-badge" id="stWmInterpBadge">KF ${selectedPose.exact ? 'KEY' : 'INTERP'} · x:${selectedPose.x}% y:${selectedPose.y}%</div>` : ''}
            <div class="cutaway-badge ${!it.reactionCutaway || it.reactionCutaway === 'none' ? 'hidden' : ''}" id="stCutawayBadge">
              Cutaway: ${esc(it.reactionCutaway || '')} (${esc(it.cutawayPlacement || 'after_punchline')})
            </div>
          </div>

          ${
            it.mediaType === 'video'
              ? `<div class="timeline-wrap" style="padding:8px 10px;border:1px solid var(--border-subtle);border-radius:var(--radius-md);background:var(--bg-elevated)">
                  <div class="studio-clock-bar">
                    <span id="studioClockLabel">${icon('video', 12)} Playhead: ${formatClock(playheadSec)} / ${it.durationSec ? formatClock(it.durationSec) : '?:??'}</span>
                    <div style="display:flex;gap:8px;align-items:center">
                      <span id="stTotalCutPill" class="pill video">Total: ${totalSec}s (${splices.length} clip${splices.length === 1 ? '' : 's'})</span>
                      <button type="button" class="btn btn-xs btn-primary" id="stJumpActiveBtn">${icon('play', 11)} Preview #${activeIdx + 1}</button>
                    </div>
                  </div>
                  <div class="timeline-track" id="studioTimelineTrack" style="position:relative">
                    ${buildStudioTimelineBlocksHtml(it)}
                    ${markerPinsHtml}
                  </div>
                  <div class="timeline-pills" id="studioTimelinePills">${buildStudioTimelinePillsHtml(it)}</div>
                </div>`
              : ''
          }

          ${kfTimelineBarHtml}

          <div class="studio-voice-strip">
            <div class="studio-voice-strip-head">
              <span>${icon('audioLines', 13)} <b>Narration Track</b> ${attachedAudio ? `<span class="pill">${esc(attachedAudio.voiceName)} · ${esc(attachedAudio.style || 'natural')}</span>` : ''}</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn btn-xs st-browse-audio-btn">Browse Saved</button>
                <button type="button" class="btn btn-xs btn-primary st-open-audiolab-btn">${icon('audioLines', 11)} ${attachedAudio ? 'Edit Audio' : 'Generate Audio'}</button>
              </div>
            </div>
            ${
              attachedAudio
                ? renderAudioPlayerHtml({
                    playerId: 'studioStageAudioPlayer',
                    blobKey: attachedAudio.blobKey || '',
                    script: attachedAudio.script || '',
                    voiceId: attachedAudio.voiceId || 'filipino_male',
                    voiceName: attachedAudio.voiceName || 'Filipino Male',
                    durationSec: attachedAudio.durationSec || 0,
                    waveformPeaks: attachedAudio.waveformPeaks || [],
                    title: attachedAudio.title || attachedAudio.voiceName,
                    compact: true,
                    isDeviceSpeech: attachedAudio.engine === 'web-speech',
                    esc,
                  })
                : `<div style="font-size:11.5px;color:var(--muted)">No narration attached yet. Click <b>Generate Audio</b> to open Audio Lab without leaving this clip.</div>`
            }
          </div>
        </section>

        <!-- RIGHT: CONTEXTUAL INSPECTOR -->
        <aside class="studio-inspector-pane" aria-label="Clip Inspector">
          <div class="studio-pane-head">
            <span>${icon('sliders', 13)} Inspector</span>
            <span style="font-size:11px;color:var(--muted)">${it.mediaType === 'video' ? `Clip #${activeIdx + 1}` : 'Image'}</span>
          </div>
          <div class="st-preset-bar">
            <select id="stPresetSel" aria-label="Edit Preset">
              <option value="">Studio Edit Preset...</option>
              ${studioPresets.map((p) => `<option value="${esc(p.id)}" ${activePresetId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
            <button type="button" id="stApplyPresetBtn" class="btn btn-xs btn-primary">Apply</button>
            <button type="button" id="stSavePresetBtn" class="btn btn-xs" title="Save current clip settings as a reusable Studio preset">Save</button>
          </div>
          <div class="insp-accordion-list">
            ${renderSection('edit', 'EDIT', 'scissors', `${splices.length || 1} clip · ${it.pacing || 'normal'} · ${it.transitionIntent || 'hard_cut'}`, editBody)}
            ${renderSection('frame', 'FRAME', 'crop', frameSummary, frameBody)}
            ${renderSection('audio', 'AUDIO', 'volume2', audioSummary, audioBody)}
            ${renderSection('style', 'STYLE', 'sparkles', styleSummary, styleBody)}
            ${renderSection('overlay', 'OVERLAY', 'wand', overlaySummary, overlayBody)}
            ${allWms.length || studioDraft.lassoActive ? renderSection('keyframes', 'KEYFRAMES', 'diamond', kfSummary, keyframesBody) : ''}
            ${renderSection('voice', 'VOICE', 'mic', voiceSummary, voiceBody)}
            ${renderSection('notes', 'NOTES', 'messageSquare', noteText ? noteText.slice(0, 26) : epNoteText ? 'Ep direction set' : 'No notes', notesBody)}
          </div>
        </aside>
      </div>

      <div class="studio-footer">
        <div class="studio-footer-left">
          <span>Active Episode Pack: <b>Ep ${activeEpNumber}</b> · Total length <b>${totalSec}s</b></span>
        </div>
        <div class="studio-footer-actions">
          ${
            studioDraft.sourceKind === 'approved'
              ? `<button type="button" id="stSaveApprovedBtn" class="btn btn-approve btn-md">${icon('save', 14)} Save Changes</button>
                 <button type="button" id="stDeclineBtn" class="btn btn-decline btn-sm">Move to Declined</button>`
              : studioDraft.sourceKind === 'new_link'
              ? `<button type="button" id="stSaveQueueBtn" class="btn btn-sm">Save to Queue</button>
                 <button type="button" id="stSaveApprovedBtn" class="btn btn-approve btn-md">${icon('check', 14)} Save to Ep ${activeEpNumber}</button>`
              : studioDraft.sourceKind === 'declined'
              ? `<button type="button" id="stSaveDeclinedBtn" class="btn btn-sm">Save Draft</button>
                 <button type="button" id="stApproveBtn" class="btn btn-approve btn-md">${icon('check', 14)} Restore &amp; Approve to Ep ${activeEpNumber}</button>`
              : `<button type="button" id="stSaveQueueBtn" class="btn btn-sm">Save to Queue</button>
                 <button type="button" id="stDeclineBtn" class="btn btn-decline btn-sm">Decline</button>
                 <button type="button" id="stApproveBtn" class="btn btn-approve btn-md">${icon('check', 14)} Save &amp; Approve to Ep ${activeEpNumber}</button>`
          }
        </div>
      </div>
    </div>`;
}
