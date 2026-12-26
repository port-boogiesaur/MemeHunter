import { icon } from './icons.js';
import { formatAudioClock, renderAudioPlayerHtml } from './audio-player.js';

function summarizeClipNote(item) {
  const txt = String(item?.editingNote?.text ?? item?.userComment ?? '').trim();
  return txt ? (txt.length > 34 ? `${txt.slice(0, 32)}…` : txt) : 'No note';
}

export function renderUnifiedStudioView({
  it,
  studioDraft,
  isPh = false,
  humors = [],
  styles = [],
  transitions = [],
  captionStyles = [],
  visualFxTags = [],
  sfxTags = [],
  presets = [],
  quickComments = [],
  activeEpNumber = 1,
  activeEpisode = null,
  isFav = false,
  focusMode = false,
  selectedSpliceIndices = new Set(),
  openAccordions = new Set(['edit']),
  lastCrop = null,
  navIdx = -1,
  navTotal = 0,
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
} = {}) {
  const splices = Array.isArray(it.splices) ? it.splices : [];
  const activeIdx = Math.max(0, Math.min(studioDraft.activeSpliceIdx || 0, Math.max(0, splices.length - 1)));
  const activeSp = splices[activeIdx] || null;
  const totalSec = it.mediaType === 'video' ? computeTotalCutSeconds(splices) : 0;

  const wmTotal =
    (it.watermarks || []).length +
    splices.reduce((acc, s) => acc + ((s.watermarks || []).length), 0);
  const clipNoteText = String(it.editingNote?.text ?? it.userComment ?? '');
  const epNoteText = String(activeEpisode?.directionNote?.text ?? '');
  const attached = it.attachedAudio || null;

  const sourceBadgeMap = {
    queue: 'QUEUE ITEM',
    approved: `APPROVED · EP ${activeEpNumber}`,
    declined: 'DECLINED ITEM',
    new_link: 'NEW LINK',
  };

  const aspectCls =
    studioDraft.aspectPreview === '9:16'
      ? 'aspect-9x16'
      : studioDraft.aspectPreview === '16:9'
      ? 'aspect-16x9'
      : '';
  const cropCls =
    it.mediaType === 'image' && studioDraft.cropZone === 'top'
      ? 'crop-top'
      : it.mediaType === 'image' && studioDraft.cropZone === 'bottom'
      ? 'crop-bottom'
      : '';

  // Contextual summaries displayed quietly on each accordion header
  const spCrop = normalizeCropObj(activeSp?.crop);
  const hasSpCrop = spliceHasCrop(spCrop);
  const editSummary =
    it.mediaType === 'video' && activeSp
      ? `${Math.max(1, Math.round(activeSp.end - activeSp.start))}s · ${studioDraft.playbackRate || 1}x · ${activeSp.role || 'main'}`
      : `Image · ${it.formatTarget || 'both'}`;
  const frameSummary =
    it.mediaType === 'video'
      ? hasSpCrop
        ? `${spCrop.top}/${spCrop.bottom}/${spCrop.left}/${spCrop.right}% trim`
        : 'Full frame'
      : it.cropMode || 'full';
  const audioSummary =
    (it.fxTags || []).includes('mute_original_audio') || activeSp?.muteAudio
      ? 'Muted'
      : (it.fxTags || []).includes('duck_under_narration')
      ? 'Ducking'
      : 'Original audio';
  const activeFxList = [...(it.fxTags || []), ...(it.sfxTags || [])];
  const styleSummary = activeFxList.length ? `${activeFxList.length} FX/SFX · ${it.transitionStyle || 'cut'}` : `No effects · ${it.transitionStyle || 'cut'}`;
  const overlaySummary = wmTotal ? `${wmTotal} watermark mask${wmTotal === 1 ? '' : 's'}` : 'Clean overlay';
  const voiceSummary = attached
    ? `${attached.voiceName || 'Audio'} · ${formatAudioClock(attached.durationSec)}`
    : (it.lines || []).some((l) => l.text?.trim())
    ? `${(it.lines || []).filter((l) => l.text?.trim()).length} script line(s)`
    : 'No narration';
  const notesSummary = summarizeClipNote(it);

  // LEFT SEQUENCER ITEMS (clickable + checkbox multi-select + indicators)
  const thumbHtml = it.thumbUrl
    ? `<img class="seq-thumb" src="${esc(it.thumbUrl)}" alt="" />`
    : `<div class="seq-thumb seq-thumb-empty">${icon(it.mediaType === 'image' ? 'image' : 'film', 14)}</div>`;

  const sequenceItemsHtml =
    it.mediaType === 'video'
      ? splices
          .map((sp, idx) => {
            const dur = Math.max(1, Math.round(sp.end - sp.start));
            const isActive = idx === activeIdx;
            const isChecked = selectedSpliceIndices.has(idx);
            const hasCrop = spliceHasCrop(sp.crop);
            const hasWm = (sp.watermarks || []).length > 0;
            return `
              <div class="seq-item ${isActive ? 'active' : ''}" data-sp-idx="${idx}" tabindex="0" role="button" aria-label="Select Clip ${String(idx + 1).padStart(2, '0')}">
                <input type="checkbox" class="seq-chk" data-sp-idx="${idx}" ${isChecked ? 'checked' : ''} aria-label="Select splice ${idx + 1} for bulk edit" />
                ${thumbHtml}
                <div class="seq-meta">
                  <div class="seq-top">
                    <span class="seq-num">Clip ${String(idx + 1).padStart(2, '0')}</span>
                    <span class="seq-dur">${dur}s</span>
                  </div>
                  <div class="seq-sub">
                    <span>${esc(sp.role || 'main')}${sp.note ? ` · ${esc(sp.note.slice(0, 14))}` : ''}</span>
                  </div>
                  <div class="seq-indicators">
                    ${sp.muteAudio ? `<span class="seq-ind muted" data-tooltip="Audio muted">${icon('volumeX', 11)}</span>` : `<span class="seq-ind" data-tooltip="Original audio">${icon('volume2', 11)}</span>`}
                    ${hasCrop ? `<span class="seq-ind accent" data-tooltip="Crop active">${icon('crop', 11)}</span>` : ''}
                    ${activeFxList.length ? `<span class="seq-ind" data-tooltip="${activeFxList.length} FX">${icon('sparkles', 11)}</span>` : ''}
                    ${attached ? `<span class="seq-ind accent" data-tooltip="Voice attached">${icon('mic', 11)}</span>` : ''}
                    ${clipNoteText.trim() ? `<span class="seq-ind" data-tooltip="Has note">${icon('messageSquare', 11)}</span>` : ''}
                    ${hasWm ? `<span class="seq-ind accent" data-tooltip="Watermark mask">${icon('wand', 11)}</span>` : ''}
                  </div>
                </div>
              </div>`;
          })
          .join('')
      : `<div class="seq-item active" data-sp-idx="0">
          ${thumbHtml}
          <div class="seq-meta">
            <div class="seq-top"><span class="seq-num">Image Card</span><span class="seq-dur">${esc(it.formatTarget || 'both')}</span></div>
            <div class="seq-sub"><span>${esc(it.revealMode || 'crop_reveal')}</span></div>
            <div class="seq-indicators">
              ${attached ? `<span class="seq-ind accent">${icon('mic', 11)}</span>` : ''}
              ${clipNoteText.trim() ? `<span class="seq-ind">${icon('messageSquare', 11)}</span>` : ''}
            </div>
          </div>
        </div>`;

  const bulkCount = selectedSpliceIndices.size;
  const bulkBarHtml =
    it.mediaType === 'video' && bulkCount > 0
      ? `<div class="seq-bulk-panel">
          <div class="seq-bulk-head">
            <span><b>${bulkCount}</b> clip${bulkCount === 1 ? '' : 's'} selected</span>
            <button type="button" id="stBulkClearBtn" class="btn btn-ghost btn-xs">Clear</button>
          </div>
          <div class="seq-bulk-actions">
            <button type="button" id="stBulkCropPresetBtn" class="btn btn-xs">${icon('crop', 11)} No WM Crop</button>
            <button type="button" id="stBulkMuteBtn" class="btn btn-xs">${icon('volumeX', 11)} Mute</button>
            <button type="button" id="stBulkUnmuteBtn" class="btn btn-xs">${icon('volume2', 11)} Unmute</button>
            <select id="stBulkRoleSel" class="seq-bulk-sel" aria-label="Apply role to selected">
              <option value="">Role...</option>
              ${['hook', 'setup', 'main', 'punchline', 'b_roll', 'bonus'].map((r) => `<option value="${r}">${r}</option>`).join('')}
            </select>
          </div>
        </div>`
      : '';

  // Contextual Voice lines rows
  const spliceOpts = ['all', 'intro', ...splices.map((_, i) => `sp_${i + 1}`)];
  const linesHtml = (it.lines || [])
    .map(
      (ln, idx) => `
      <div class="studio-line-row" data-ln-idx="${idx}">
        <select class="ln-splice" title="Target clip">
          ${spliceOpts.map((s) => `<option value="${s}" ${ln.targetSplice === s ? 'selected' : ''}>${s === 'all' ? 'All' : s === 'intro' ? 'Hook' : `Clip ${String(s.replace('sp_', '')).padStart(2, '0')}`}</option>`).join('')}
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

  const quickChips = quickComments
    .map((c) => `<button type="button" class="prompt-chip st-add-chip" data-chip="${esc(c)}">+ ${esc(c)}</button>`)
    .join('');

  const acc = (key, title, summary, iconName, bodyHtml) => {
    const isOpen = openAccordions.has(key);
    return `
      <div class="insp-acc ${isOpen ? 'open' : ''}" data-acc="${key}">
        <button type="button" class="insp-acc-head" aria-expanded="${isOpen ? 'true' : 'false'}">
          <div class="insp-acc-left">
            ${icon(iconName, 14, 'insp-acc-ico')}
            <span class="insp-acc-title">${title}</span>
          </div>
          <div class="insp-acc-right">
            <span class="insp-acc-summary">${esc(summary)}</span>
            ${icon(isOpen ? 'chevronUp' : 'chevronDown', 13)}
          </div>
        </button>
        <div class="insp-acc-body ${isOpen ? '' : 'hidden'}">${bodyHtml}</div>
      </div>`;
  };

  return `
    <div class="studio-shell studio-v2" id="studioShell">
      <div class="studio-topbar">
        <div class="studio-top-meta">
          <span class="pill">${esc(sourceBadgeMap[studioDraft.sourceKind] || 'STUDIO')}</span>
          <span class="pill p-${esc(it.platform)}">${esc(it.platform)}${it.subsource ? ` · ${esc(it.subsource)}` : ''}</span>
          ${it.mediaType === 'video' ? `<span class="pill video" id="stTotalOutputPill">Total: ${totalSec}s (${splices.length} clip${splices.length === 1 ? '' : 's'})</span>` : ''}
          <span id="stUnsavedPill" class="ep-save-state unsaved ${studioDraft.dirty ? '' : 'hidden'}">Unsaved edits</span>
        </div>
        <div class="studio-top-actions">
          <button type="button" class="btn btn-sm btn-star ${isFav ? 'active' : ''}" id="stFavBtn" data-tooltip="Favorite (F)">${icon('star', 13)} ${isFav ? 'Starred' : 'Favorite'}</button>
          <button type="button" class="btn btn-sm ${focusMode ? 'btn-primary' : ''}" id="stFocusBtn" data-tooltip="Focus Mode">${icon(focusMode ? 'minimize' : 'maximize', 13)} ${focusMode ? 'Exit Focus' : 'Focus'}</button>
          ${
            navTotal > 1
              ? `<button type="button" class="btn btn-sm" id="stPrevItemBtn" ${navIdx <= 0 ? 'disabled' : ''}>${icon('arrowLeft', 13)}</button>
                 <span class="mono-num" style="font-size:11.5px;color:var(--muted)">${navIdx + 1}/${navTotal}</span>
                 <button type="button" class="btn btn-sm" id="stNextItemBtn" ${navIdx < 0 || navIdx >= navTotal - 1 ? 'disabled' : ''}>${icon('arrowRight', 13)}</button>`
              : ''
          }
          <button type="button" class="btn btn-sm" id="stNewBlankBtn">${icon('plus', 13)} New Link</button>
        </div>
      </div>

      <div class="studio-url-bar">
        <input id="stUrlInput" type="url" value="${esc(it.sourceUrl || it.mediaUrl || '')}" placeholder="Paste YouTube, TikTok, Facebook, Instagram, X, MP4, or image URL..." />
        <button type="button" id="stInspectBtn" class="btn btn-sm" ${studioDraft.inspecting ? 'disabled' : ''}>${studioDraft.inspecting ? `${icon('loader', 13, 'mh-spin')} Loading...` : `${icon('search', 13)} Load Preview`}</button>
        ${it.sourceUrl ? `<a class="btn btn-sm" href="${esc(it.sourceUrl)}" target="_blank">${icon('externalLink', 13)} Source</a>` : '<span></span>'}
        <select id="stMediaTypeSel" style="width:auto">
          <option value="video" ${it.mediaType === 'video' ? 'selected' : ''}>Video</option>
          <option value="image" ${it.mediaType === 'image' ? 'selected' : ''}>Image</option>
        </select>
      </div>

      <!-- 3-PANE WORKSPACE: LEFT SEQUENCE | CENTER CANVAS + TIMELINE | RIGHT CONTEXTUAL INSPECTOR -->
      <div class="studio-workspace-grid">
        <!-- LEFT PANE: CLIP SEQUENCE -->
        <aside class="studio-seq-pane" aria-label="Clip Sequence">
          <div class="studio-pane-head">
            <span>${icon('film', 13)} Sequence (${splices.length || 1})</span>
            <div style="display:flex;gap:4px">
              ${splices.length > 1 ? `<button type="button" id="stSeqSelectAllBtn" class="btn btn-ghost btn-xs">${bulkCount === splices.length ? 'None' : 'Select All'}</button>` : ''}
              ${it.mediaType === 'video' ? `<button type="button" id="stAddSpliceBtn" class="btn btn-xs">${icon('plus', 12)} Cut</button>` : ''}
            </div>
          </div>
          ${bulkBarHtml}
          <div class="seq-list" id="stSeqList">${sequenceItemsHtml}</div>
          <div class="seq-kbd-hint"><span>${icon('arrowUp', 11)} ${icon('arrowDown', 11)} or J/K to switch</span></div>
        </aside>

        <!-- CENTER PANE: PREVIEW + TIMELINE + NARRATION STRIP -->
        <section class="studio-center-pane">
          <div class="stage-toolbar">
            <div class="seg-group" title="Simulate target frame">
              <button type="button" class="seg-btn st-aspect ${studioDraft.aspectPreview === 'orig' ? 'active' : ''}" data-aspect="orig">Original</button>
              <button type="button" class="seg-btn st-aspect ${studioDraft.aspectPreview === '9:16' ? 'active' : ''}" data-aspect="9:16">9:16</button>
              <button type="button" class="seg-btn st-aspect ${studioDraft.aspectPreview === '16:9' ? 'active' : ''}" data-aspect="16:9">16:9</button>
            </div>
            ${
              it.mediaType === 'image'
                ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                    <div class="seg-group" title="Crop reveal">
                      <button type="button" class="seg-btn st-crop ${studioDraft.cropZone === 'full' ? 'active' : ''}" data-crop="full">Full</button>
                      <button type="button" class="seg-btn st-crop ${studioDraft.cropZone === 'top' ? 'active' : ''}" data-crop="top">Top Setup</button>
                      <button type="button" class="seg-btn st-crop ${studioDraft.cropZone === 'bottom' ? 'active' : ''}" data-crop="bottom">Bottom</button>
                    </div>
                    <button type="button" id="stLassoModeBtn" class="btn btn-sm btn-lasso ${studioDraft.lassoActive ? 'active' : ''}">${icon('wand', 13)} Lasso WM</button>
                    <button type="button" id="stWmPreviewBtn" class="btn btn-sm ${studioDraft.wmBlendPreview !== false ? 'btn-primary' : ''}">${icon('sparkles', 13)} ${studioDraft.wmBlendPreview !== false ? 'Blend On' : 'Blend Off'}</button>
                  </div>`
                : `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                    <div class="seg-group" title="Playback Speed">
                      ${[0.75, 1, 1.25, 1.5, 2].map((r) => `<button type="button" class="seg-btn st-rate ${studioDraft.playbackRate === r ? 'active' : ''}" data-rate="${r}">${r}x</button>`).join('')}
                    </div>
                    <button type="button" id="stCropPreviewTrimBtn" class="btn btn-sm ${studioDraft.cropPreviewTrim ? 'btn-primary' : ''}" data-tooltip="Preview crop">${icon('crop', 13)} ${studioDraft.cropPreviewTrim ? 'Cropped' : 'Crop View'}</button>
                    <button type="button" id="stLassoModeBtn" class="btn btn-sm btn-lasso ${studioDraft.lassoActive ? 'active' : ''}">${icon('wand', 13)} Lasso WM</button>
                    <button type="button" id="stWmPreviewBtn" class="btn btn-sm ${studioDraft.wmBlendPreview !== false ? 'btn-primary' : ''}">${icon('sparkles', 13)} ${studioDraft.wmBlendPreview !== false ? 'Blend On' : 'Blend Off'}</button>
                  </div>`
            }
          </div>

          <div class="stage-canvas-wrap">
            <div class="stage-frame ${aspectCls} ${cropCls}" id="studioPlayerFrame">
              ${
                studioDraft.inspecting
                  ? '<div class="skeleton-stack" style="width:min(360px,82%);padding:24px"><div class="skeleton sk-box"></div><div class="skeleton sk-line lg"></div><div class="skeleton sk-line md"></div></div>'
                  : it.mediaUrl
                  ? renderPlayerHtml(it, it.mediaUrl, it.title, 'studioMediaEl')
                  : `<div class="empty"><div class="empty-icon">${icon('film', 24)}</div><div class="empty-title">No clip loaded</div><div class="empty-sub">Paste a link above or select an item from Queue.</div></div>`
              }
              <div class="safe-zone-guide">
                <div class="safe-zone-top"></div>
                <div class="safe-zone-bottom"></div>
              </div>
              ${buildCropOverlayHtml(activeSp, studioDraft.cropPreviewTrim)}
              <div id="stWmOverlayWrap" class="wm-overlay-wrap">${buildWatermarksStageHtml()}</div>
              <canvas id="stLassoCanvas" class="lasso-canvas ${studioDraft.lassoActive ? '' : 'hidden'}"></canvas>
              <div id="stCutawayBadge" class="cutaway-pip-badge ${!it.reactionCutaway || it.reactionCutaway === 'none' ? 'hidden' : ''}">Cutaway: ${esc(it.reactionCutaway)}</div>
            </div>
          </div>

          ${
            it.mediaType === 'video'
              ? `<div class="timeline-panel">
                  <div class="timeline-head">
                    <span>${icon('scissors', 13)} Editing <b id="stActiveSpliceNum">Clip ${String(activeIdx + 1).padStart(2, '0')}</b></span>
                    <span id="studioClockLabel">${it.videoProvider === 'direct_mp4' || it.videoProvider === 'youtube' ? 'Playhead: 0:00' : 'Set Start / End in EDIT'}</span>
                  </div>
                  <div class="timeline-track" id="studioTimelineTrack">${buildStudioTimelineBlocksHtml(it)}</div>
                  <div class="timeline-pills" id="studioTimelinePills">${buildStudioTimelinePillsHtml(it)}</div>
                  <div class="timeline-controls">
                    <button type="button" class="btn btn-sm" id="stMarkStartBtn">Set In</button>
                    <button type="button" class="btn btn-sm" id="stMarkEndBtn">Set Out</button>
                    <button type="button" class="btn btn-sm" id="stJumpActiveBtn">${icon('play', 13)} Play Clip ${String(activeIdx + 1).padStart(2, '0')}</button>
                    <button type="button" class="btn btn-sm" id="stSplitSpliceBtn">${icon('split', 13)} Split</button>
                  </div>
                </div>`
              : `<div class="timeline-panel">
                  <div class="timeline-head">
                    <span>${icon('image', 13)} Image Card · <b>${esc(it.revealMode)}</b></span>
                    <span>Transition: <b>${esc(it.transitionStyle)}</b></span>
                  </div>
                </div>`
          }

          ${
            attached
              ? `<div class="studio-voice-strip">
                  <div class="studio-voice-strip-head">
                    <span>${icon('audioLines', 13)} Narration Track · <b>${esc(attached.voiceName)}</b> (${formatAudioClock(attached.durationSec)})</span>
                    <div style="display:flex;gap:6px">
                      <button type="button" class="btn btn-xs st-open-audiolab-btn">${icon('mic', 11)} Edit in Audio Lab</button>
                      <button type="button" id="stDetachAudioBtn" class="btn btn-ghost btn-xs">${icon('x', 11)} Remove</button>
                    </div>
                  </div>
                  ${renderAudioPlayerHtml({
                    playerId: `st_strip_${attached.audioId}`,
                    blobKey: attached.blobKey,
                    script: attached.script,
                    voiceId: attached.voiceId,
                    voiceName: attached.voiceName,
                    durationSec: attached.durationSec,
                    waveformPeaks: attached.waveformPeaks || [],
                    title: attached.title || attached.voiceName,
                    compact: true,
                    isDeviceSpeech: attached.engine === 'web-speech',
                    esc,
                  })}
                </div>`
              : ''
          }
        </section>

        <!-- RIGHT PANE: CONTEXTUAL ACCORDION INSPECTOR -->
        <aside class="studio-inspector-pane" aria-label="Contextual Inspector">
          <div class="studio-pane-head">
            <span>${icon('sliders', 13)} Inspector</span>
            <span class="mono-num" style="font-size:11px;color:var(--muted)">${it.mediaType === 'video' ? `Clip ${String(activeIdx + 1).padStart(2, '0')}` : 'Image'}</span>
          </div>

          <div class="insp-accordion-list">
            ${acc(
              'edit',
              'EDIT',
              editSummary,
              'scissors',
              `<label class="field" style="margin-bottom:8px">Clip Title
                <input id="stTitleInput" type="text" value="${esc(it.title || '')}" placeholder="Give this clip a title..." />
              </label>
              <div class="fields" style="margin-bottom:8px">
                <label class="field">${isPh ? 'Pinoy Style' : 'Humor Archetype'}
                  <select id="stArchetypeSel">
                    ${humors.map((h) => `<option value="${esc(h.id)}" ${it.archetype === h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}
                  </select>
                </label>
                <label class="field">Edit Style
                  <select id="stRevealSel">
                    ${styles.map((r) => `<option value="${r}" ${it.revealMode === r ? 'selected' : ''}>${r}</option>`).join('')}
                  </select>
                </label>
                <label class="field">Format
                  <select id="stFormatSel">
                    ${['both', '9:16', '16:9'].map((f) => `<option value="${f}" ${it.formatTarget === f ? 'selected' : ''}>${f}</option>`).join('')}
                  </select>
                </label>
              </div>
              ${
                it.mediaType === 'video' && activeSp
                  ? `<div class="insp-subhead">Active Trim · Clip ${String(activeIdx + 1).padStart(2, '0')}</div>
                     <div id="stSplicesList" class="splices-list">
                       <div class="studio-splice-row active-sp" data-sp-idx="${activeIdx}">
                         <input type="text" class="sp-start splice-time" value="${esc(formatTimeSec(activeSp.start))}" title="Start" />
                         <span style="text-align:center;color:var(--muted)">&rarr;</span>
                         <input type="text" class="sp-end splice-time" value="${esc(formatTimeSec(activeSp.end))}" title="End" />
                         <select class="sp-role" title="Role">
                           ${['hook', 'setup', 'main', 'punchline', 'b_roll', 'bonus'].map((r) => `<option value="${r}" ${activeSp.role === r ? 'selected' : ''}>${r}</option>`).join('')}
                         </select>
                         <input type="text" class="sp-note" value="${esc(activeSp.note || '')}" placeholder="Cut label..." />
                         <button type="button" class="btn btn-sm st-sp-dup" data-tooltip="Duplicate">${icon('copy', 12)}</button>
                         <button type="button" class="btn btn-sm st-sp-del" data-tooltip="Delete" ${splices.length <= 1 ? 'disabled' : ''}>${icon('x', 12)}</button>
                       </div>
                     </div>`
                  : ''
              }
              <div style="margin-top:8px" class="st-tags-host" data-id="${esc(it.id || '')}">
                ${buildTagsCollectionsBarHtml(it, esc)}
              </div>`
            )}

            ${acc(
              'frame',
              'FRAME',
              frameSummary,
              'crop',
              it.mediaType === 'video'
                ? `<div class="section-head" style="margin-bottom:6px;flex-wrap:wrap;gap:6px">
                    <span>Trim Clip ${String(activeIdx + 1).padStart(2, '0')}</span>
                    <div style="display:flex;gap:5px;flex-wrap:wrap">
                      ${lastCrop ? `<button type="button" id="stReuseLastCropBtn" class="btn btn-xs">${icon('rotateCcw', 11)} Reuse Last</button>` : ''}
                      ${splices.length > 1 ? `<button type="button" id="stApplyCropAllBtn" class="btn btn-xs">Apply All (${splices.length})</button>` : ''}
                    </div>
                  </div>
                  <div class="crop-presets">
                    <button type="button" class="btn btn-xs st-crop-preset" data-top="0" data-bottom="0" data-left="0" data-right="0">Full</button>
                    <button type="button" class="btn btn-xs st-crop-preset" data-top="12" data-bottom="16" data-left="0" data-right="0">No WM</button>
                    <button type="button" class="btn btn-xs st-crop-preset" data-top="14" data-bottom="0" data-left="0" data-right="0">Top 14%</button>
                    <button type="button" class="btn btn-xs st-crop-preset" data-top="0" data-bottom="16" data-left="0" data-right="0">Bottom 16%</button>
                    <button type="button" class="btn btn-xs st-crop-preset" data-top="0" data-bottom="0" data-left="12" data-right="12">Sides 12%</button>
                  </div>
                  <div class="crop-sliders">
                    ${['top', 'bottom', 'left', 'right']
                      .map((side) => {
                        const val = spCrop[side];
                        return `<label class="crop-slider-row">
                          <span style="display:flex;justify-content:space-between"><span>${side.toUpperCase()}</span><span class="st-crop-val" data-side="${side}">${val}%</span></span>
                          <input type="range" class="st-crop-slider" data-side="${side}" min="0" max="42" step="1" value="${val}" />
                        </label>`;
                      })
                      .join('')}
                  </div>`
                : `<label class="field">Image Crop Framing
                    <select id="stCropModeSel">
                      ${['full', 'top_setup_then_bottom', 'center_punch_zoom', 'blur_pad_9x16'].map((c) => `<option value="${c}" ${it.cropMode === c ? 'selected' : ''}>${c}</option>`).join('')}
                    </select>
                  </label>`
            )}

            ${acc(
              'audio',
              'AUDIO',
              audioSummary,
              'volume2',
              `<div class="tag-cloud" style="margin-bottom:8px">
                <span class="toggle-pill st-fx-pill ${(it.fxTags || []).includes('mute_original_audio') ? 'active' : ''}" data-tag="mute_original_audio">${icon('volumeX', 12)} Mute Original</span>
                <span class="toggle-pill st-fx-pill ${(it.fxTags || []).includes('duck_under_narration') ? 'active' : ''}" data-tag="duck_under_narration">Duck Under Voice</span>
                ${
                  it.mediaType === 'video'
                    ? `<button type="button" id="stMuteAllBtn" class="btn btn-xs">Mute All</button>
                       <button type="button" id="stUnmuteAllBtn" class="btn btn-xs">Unmute All</button>`
                    : ''
                }
              </div>
              ${
                it.mediaType === 'video'
                  ? `<div class="action-list">
                      ${splices
                        .map(
                          (sp, idx) => `
                          <div class="insp-audio-row">
                            <span>Clip ${String(idx + 1).padStart(2, '0')} (${formatTimeSec(sp.start)}–${formatTimeSec(sp.end)})</span>
                            <button type="button" class="btn btn-xs st-audio-sp-mute ${sp.muteAudio ? 'btn-decline' : ''}" data-sp-idx="${idx}">${icon(sp.muteAudio ? 'volumeX' : 'volume2', 11)} ${sp.muteAudio ? 'Muted' : 'Active'}</button>
                          </div>`
                        )
                        .join('')}
                    </div>`
                  : '<div class="al-muted-note">Images have no native audio track.</div>'
              }`
            )}

            ${acc(
              'style',
              'STYLE',
              styleSummary,
              'sparkles',
              `<div class="fields" style="margin-bottom:8px">
                <label class="field">Transition
                  <select id="stTransitionSel">
                    ${transitions.map((t) => `<option value="${t}" ${it.transitionStyle === t ? 'selected' : ''}>${t}</option>`).join('')}
                  </select>
                </label>
                <label class="field">Caption
                  <select id="stCaptionSel">
                    ${captionStyles.map((c) => `<option value="${c}" ${it.captionStyle === c ? 'selected' : ''}>${c}</option>`).join('')}
                  </select>
                </label>
                <label class="field">Cutaway
                  <select id="stCutawaySel">
                    ${['none', 'elon_stare', 'uncanny_cat', 'stretched_mouth', 'blind_sage', 'bishop_piece'].map((c) => `<option value="${c}" ${it.reactionCutaway === c ? 'selected' : ''}>${c}</option>`).join('')}
                  </select>
                </label>
                <label class="field">Placement
                  <select id="stCutawayPlaceSel">
                    ${['after_punchline', 'pip_corner', 'split_screen', 'mid_reaction'].map((p) => `<option value="${p}" ${it.cutawayPlacement === p ? 'selected' : ''}>${p}</option>`).join('')}
                  </select>
                </label>
              </div>
              <div class="insp-subhead">Visual FX</div>
              <div class="tag-cloud" id="stFxCloud" style="margin-bottom:8px">
                ${visualFxTags.map((t) => `<span class="toggle-pill st-fx-pill ${it.fxTags.includes(t) ? 'active' : ''}" data-tag="${t}">${t}</span>`).join('')}
              </div>
              <div class="insp-subhead">SFX Pack</div>
              <div class="tag-cloud" id="stSfxCloud">
                ${sfxTags.map((t) => `<span class="toggle-pill st-sfx-pill ${it.sfxTags.includes(t) ? 'active' : ''}" data-tag="${t}">${t}</span>`).join('')}
              </div>`
            )}

            ${acc(
              'overlay',
              'OVERLAY',
              overlaySummary,
              'wand',
              `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
                <button type="button" id="stWmDrawBtn" class="btn btn-sm btn-lasso ${studioDraft.lassoActive ? 'active' : ''}">${icon('wand', 13)} Draw Lasso</button>
                <button type="button" id="stWmClearBtn" class="btn btn-sm">Clear</button>
              </div>
              ${
                it.mediaType === 'video'
                  ? `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--muted);margin-bottom:8px">
                      <span>Target:</span>
                      <div class="seg-group">
                        <button type="button" class="seg-btn st-wm-scope ${studioDraft.wmScope !== 'splice' ? 'active' : ''}" data-scope="whole">Whole Clip</button>
                        <button type="button" class="seg-btn st-wm-scope ${studioDraft.wmScope === 'splice' ? 'active' : ''}" data-scope="splice">Clip ${String(activeIdx + 1).padStart(2, '0')}</button>
                      </div>
                    </div>`
                  : ''
              }
              <div id="stWmList" class="wm-list">${buildWatermarksListHtml()}</div>`
            )}

            ${acc(
              'voice',
              'VOICE',
              voiceSummary,
              'mic',
              `<div class="insp-voice-box">
                ${
                  attached
                    ? `<div class="insp-voice-attached">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                          <div><b>${esc(attached.voiceName)}</b> · <span class="mono-num">${formatAudioClock(attached.durationSec)}</span></div>
                          <div style="display:flex;gap:4px">
                            <button type="button" class="btn btn-xs st-open-audiolab-btn">Edit Audio</button>
                            <button type="button" id="stDetachAudioBtn" class="btn btn-ghost btn-xs">${icon('x', 11)}</button>
                          </div>
                        </div>
                        ${renderAudioPlayerHtml({
                          playerId: `insp_${attached.audioId}`,
                          blobKey: attached.blobKey,
                          script: attached.script,
                          voiceId: attached.voiceId,
                          voiceName: attached.voiceName,
                          durationSec: attached.durationSec,
                          waveformPeaks: attached.waveformPeaks || [],
                          title: attached.title || attached.voiceName,
                          compact: true,
                          isDeviceSpeech: attached.engine === 'web-speech',
                          esc,
                        })}
                      </div>`
                    : `<div class="insp-voice-empty">
                        <span>No Audio Lab track attached.</span>
                        <div style="display:flex;gap:6px;flex-wrap:wrap">
                          <button type="button" class="btn btn-primary btn-xs st-open-audiolab-btn">${icon('mic', 12)} Open Audio Lab</button>
                          <button type="button" class="btn btn-xs st-browse-audio-btn">${icon('library', 12)} Browse Saved</button>
                        </div>
                      </div>`
                }
              </div>
              <div class="section-head" style="margin-top:8px">
                <span>Script Lines</span>
                <div style="display:flex;gap:4px">
                  <button type="button" id="stAutoLineBtn" class="btn btn-xs">${icon('sparkles', 11)} Auto</button>
                  <button type="button" id="stAddLineBtn" class="btn btn-xs">${icon('plus', 11)} Line</button>
                </div>
              </div>
              <div id="stLinesList" class="lines">${linesHtml}</div>`
            )}

            ${acc(
              'notes',
              'NOTES',
              notesSummary,
              'messageSquare',
              `<label class="field">Clip Editing Note
                <textarea id="stCommentInput" rows="3" maxlength="500" placeholder="Tell the editor what you want (e.g. Make this feel more chaotic, slow zoom, add VHS)...">${esc(clipNoteText)}</textarea>
              </label>
              <div class="insp-note-foot">
                <span id="stNoteCount" class="mono-num">${clipNoteText.length} / 500</span>
                <button type="button" id="stSaveNoteBtn" class="btn btn-primary btn-xs">${icon('save', 11)} Save Note</button>
              </div>
              <div class="tag-cloud" style="margin-top:6px;margin-bottom:10px">${quickChips}</div>
              <div class="insp-ep-note-wrap">
                <label class="field">Episode Direction Note (Optional)
                  <textarea id="stEpNoteInput" rows="2" maxlength="1000" placeholder="Overall pacing or vibe for Episode ${activeEpNumber}...">${esc(epNoteText)}</textarea>
                </label>
                <div class="insp-note-foot">
                  <span style="font-size:11px;color:var(--muted)">Saved per Episode ${activeEpNumber}</span>
                  <button type="button" id="stSaveEpNoteBtn" class="btn btn-xs">Save Episode Note</button>
                </div>
              </div>`
            )}
          </div>
        </aside>
      </div>

      <div class="studio-footer">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" id="stBackBtn">${icon('arrowLeft', 13)} Back</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${studioDraft.sourceKind !== 'approved' ? `<button type="button" class="btn btn-sm" id="stSaveQueueBtn">${studioDraft.sourceKind === 'new_link' ? `${icon('plus', 13)} Send to Queue` : `${icon('save', 13)} Save Queue`}</button>` : ''}
          ${studioDraft.sourceKind !== 'declined' ? `<button type="button" class="btn btn-decline btn-sm" id="stDeclineBtn">${icon('x', 13)} Decline</button>` : `<button type="button" class="btn btn-sm" id="stSaveDeclinedBtn">${icon('save', 13)} Save Declined</button>`}
          ${studioDraft.sourceKind === 'approved' ? `<button type="button" class="btn btn-approve" id="stSaveApprovedBtn">${icon('check', 14)} Save Episode Clip</button>` : `<button type="button" class="btn btn-approve" id="stApproveBtn">${icon('check', 14)} Approve to Ep ${activeEpNumber}</button>`}
        </div>
      </div>
    </div>`;
}
