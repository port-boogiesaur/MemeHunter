import { icon } from './icons.js?v=16';
import { formatAudioClock, renderAudioPlayerHtml } from './audio-player.js?v=16';
import {
  DEFAULT_HUMANIZE,
  DEFAULT_POST_PROCESSING,
  POST_PROCESSING_PRESETS,
  VOICE_PRESETS,
  VOICE_STYLES,
} from './audio-engine.js?v=16';

const QUICK_STARTERS = [
  { label: 'Taglish Reaction', text: "Bro, **grabe** naman 'to. [pause:260ms] Akala ko seryoso na — yun pala random prank lang sa kanto." },
  { label: 'Bisaya Encounter', text: "Abi nako dili siya mubalik, [pause:300ms] pero pagkaugma nibalik **gyud** siya. Asa man ka gikan bai?" },
  { label: 'Taglish Check-in', text: "Bro, grabe, I thought you were already home? [pause:240ms] Bakit nandito ka pa sa tapat ng tindahan?" },
  { label: 'EN Meme Story', text: "Wait... nobody expected the dog to come back. [pause:320ms] But every morning, he waited **outside** the exact same door." },
];

function renderSliderCell(cls, key, label, val, min = 0, max = 100) {
  return `
    <label class="al-slider-item">
      <div class="al-slider-top"><span>${label}</span><b>${Number(val)}</b></div>
      <input type="range" class="${cls}" data-param="${key}" min="${min}" max="${max}" step="1" value="${Number(val)}" />
    </label>`;
}

export function renderAudioLabView({
  voices = [],
  draft = {},
  assets = [],
  pronunciations = [],
  libQuery = '',
  generating = false,
  progress = null,
  genError = null,
  errorDetailsOpen = false,
  samplePlayingId = '',
  stylePreviewLoading = false,
  humanizeOpen = false,
  postOpen = false,
  qualityOpen = false,
  compareOpen = false,
  compareState = {},
  studioReturnContext = null,
  estDuration = 0,
  modelCached = false,
  esc = (s) => String(s ?? ''),
}) {
  const activeVoice = voices.find((v) => v.id === draft.voiceId) || voices[0];
  const curStyle = draft.style || activeVoice?.defaultStyle || 'conversational';
  const curHumanize = { ...DEFAULT_HUMANIZE, ...(draft.humanize || {}) };
  const curPost = { ...DEFAULT_POST_PROCESSING, ...(draft.postProcessing || {}) };
  const activePresetId = draft.presetId || 'natural';

  const scriptLen = (draft.script || '').length;
  const activeVer = Number(draft.activeVersion || 0);
  const versions = Array.isArray(draft.versions) ? draft.versions : [];
  const activeTake = versions.find((v) => Number(v.version) === activeVer) || versions[0] || null;
  const filteredAssets = assets.filter((a) => {
    const q = libQuery.trim().toLowerCase();
    if (!q) return true;
    return `${a.title || ''} ${a.script || ''} ${a.voiceName || ''} ${a.style || ''}`.toLowerCase().includes(q);
  });

  const libraryRowsHtml = filteredAssets.length
    ? filteredAssets
        .map(
          (a) => `
          <div class="al-asset-row ${a.id === draft.id ? 'active' : ''}" data-asset-id="${esc(a.id)}">
            <div class="al-asset-main">
              <div class="al-asset-title">${esc(a.title || 'Untitled Voiceover')}</div>
              <div class="al-asset-meta">${esc(a.voiceName || 'Filipino Male')} · ${esc(a.style || 'natural')} · ${formatAudioClock(a.durationSec || 0)} · v${a.activeVersion || 1}</div>
            </div>
            <div class="al-asset-actions">
              <button type="button" class="icon-btn al-asset-studio" title="Use in Studio" aria-label="Use in Studio">${icon('sliders', 13)}</button>
              <button type="button" class="icon-btn al-asset-del" title="Delete asset" aria-label="Delete asset">${icon('trash', 13)}</button>
            </div>
          </div>`
        )
        .join('')
    : `<div class="al-muted-note">No saved voiceovers yet. Generate &amp; save an asset to reuse it across any episode.</div>`;

  const voiceCardsHtml = voices
    .map((v) => {
      const selected = v.id === activeVoice?.id;
      const isPlayingSample = samplePlayingId === v.id;
      return `
        <div class="al-voice-card ${selected ? 'active' : ''}" data-voice-id="${esc(v.id)}">
          <div class="al-voice-head">
            <div>
              <div class="al-voice-name">
                ${esc(v.name)}
                ${v.featured ? '<span class="pill accent">Primary</span>' : ''}
              </div>
              <div class="al-voice-sub">${esc(v.age)} · ${esc(v.accent)}</div>
            </div>
            <button type="button" class="btn btn-sm al-play-sample-btn" data-voice-id="${esc(v.id)}">
              ${icon(isPlayingSample ? 'pause' : 'play', 12)} ${isPlayingSample ? 'Stop' : 'Sample'}
            </button>
          </div>
          <p class="al-voice-desc">${esc(v.description)}</p>
          <div class="al-voice-tags">
            ${(v.personality || []).map((t) => `<span class="al-vtag">${esc(t)}</span>`).join('')}
            <span class="al-vtag">${esc(v.language)}</span>
          </div>
        </div>`;
    })
    .join('');

  const pronChipsHtml = pronunciations.length
    ? pronunciations
        .map(
          (p, i) => `
          <span class="al-pron-chip">
            <b>${esc(p.word)}</b> &rarr; <span>${esc(p.spoken)}</span>
            <button type="button" class="al-pron-del" data-idx="${i}" aria-label="Remove override">${icon('x', 11)}</button>
          </span>`
        )
        .join('')
    : `<span class="al-muted-note">No custom overrides yet. Examples: <code>Cebu &rarr; sebu</code>, <code>gyud &rarr; giyud</code>.</span>`;

  const versionsHtml = versions.length
    ? versions
        .map((v) => {
          const isAct = Number(v.version) === Number(activeTake?.version);
          return `
            <div class="al-ver-row ${isAct ? 'active' : ''}" data-ver="${v.version}">
              <div class="al-ver-top">
                <span><b>Version ${v.version}</b> · ${esc(v.voiceName)} · <span class="pill">${esc(v.style || 'conversational')}</span></span>
                <div class="al-ver-btns">
                  <button type="button" class="btn btn-sm al-ver-play" data-ver="${v.version}">${icon('play', 12)} Play</button>
                  <button type="button" class="btn btn-sm ${isAct ? 'btn-primary' : ''} al-ver-use" data-ver="${v.version}">${isAct ? 'Active' : 'Restore'}</button>
                </div>
              </div>
              <div class="al-ver-meta">${formatAudioClock(v.durationSec || 0)} · ${esc(v.qualityMeta?.processingSummary || v.engine || 'neural')} · ${esc(new Date(v.createdAt || Date.now()).toLocaleTimeString())}</div>
            </div>`;
        })
        .join('')
    : '';

  const qualityMeta = activeTake?.qualityMeta || null;

  return `
    <div id="audioLabShell" class="audio-lab-shell">
      ${
        studioReturnContext
          ? `<div class="al-context-bar">
              <div class="al-context-info">
                ${icon('sliders', 14)}
                <span>Editing narration for <b>${esc(studioReturnContext.clipTitle || 'Active Studio Clip')}</b></span>
              </div>
              <div class="al-context-actions">
                ${activeTake ? `<button type="button" class="btn btn-primary btn-sm al-use-in-studio">${icon('check', 13)} Use in Current Studio</button>` : ''}
                <button type="button" id="alBackToStudioBtn" class="btn btn-sm">${icon('arrowLeft', 13)} Back to Studio</button>
              </div>
            </div>`
          : ''
      }

      <div class="al-grid">
        <!-- LEFT: SAVED AUDIO LIBRARY -->
        <aside class="al-library-col">
          <div class="al-col-head">
            <span class="al-col-title">${icon('audioLines', 14)} Audio Library (${assets.length})</span>
            <button type="button" id="alNewProjectBtn" class="btn btn-sm" data-tooltip="New voiceover script">${icon('plus', 13)} New</button>
          </div>
          <input type="search" id="alLibSearchInput" value="${esc(libQuery)}" placeholder="Search saved takes..." style="margin-bottom:8px;height:30px;font-size:12px" />
          <div class="al-library-list">${libraryRowsHtml}</div>
        </aside>

        <!-- CENTER: SCRIPT, STYLE, HUMANIZE, DSP, GENERATE & COMPARE -->
        <section class="al-main-col">
          <div class="al-project-bar">
            <input type="text" id="alTitleInput" class="al-title-input" value="${esc(draft.title || '')}" placeholder="Voiceover project title..." />
            <div class="al-project-actions">
              <button type="button" id="alToggleCompareBtn" class="btn btn-sm ${compareOpen ? 'active' : ''}">${icon('columns', 13)} A/B Compare</button>
              <button type="button" id="alSaveAssetBtn" class="btn btn-sm" ${activeTake ? '' : 'disabled'}>${icon('save', 13)} Save Asset</button>
              <button type="button" class="btn btn-primary btn-sm al-use-in-studio" ${activeTake ? '' : 'disabled'}>${icon('sliders', 13)} Use in Studio</button>
            </div>
          </div>

          <!-- Smart Default Presets -->
          <div class="al-smart-presets">
            <span class="al-preset-label">Preset</span>
            ${VOICE_PRESETS.map(
              (p) => `<button type="button" class="al-preset-pill ${activePresetId === p.id ? 'active' : ''}" data-al-preset="${esc(p.id)}" title="${esc(p.desc)}">${esc(p.name)}</button>`
            ).join('')}
          </div>

          <div class="al-active-voice-pill-row">
            <div class="al-voice-summary-badge">
              ${icon('mic', 14)}
              <b>${esc(activeVoice?.name || 'Filipino Male')}</b>
              <span class="pill">${esc(activeVoice?.language || 'Tagalog · Taglish · Bisaya')}</span>
              <span class="pill">${modelCached ? 'Model Cached' : 'Lazy Download'}</span>
            </div>
            <div class="al-meta-stats">
              Characters: <b>${scriptLen}</b> · Est. <b>${formatAudioClock(estDuration)}</b>
            </div>
          </div>

          <!-- Generation Controls: Speaking Style + Style Preview -->
          <div class="al-style-bar">
            <label class="field">Generation Style (Cadence &amp; Pause Shaping)
              <select id="alStyleSelect">
                ${VOICE_STYLES.map((s) => `<option value="${esc(s.id)}" ${curStyle === s.id ? 'selected' : ''}>${esc(s.label)} — ${esc(s.note)}</option>`).join('')}
              </select>
            </label>
            <button type="button" id="alStylePreviewBtn" class="btn btn-sm" ${stylePreviewLoading ? 'disabled' : ''}>
              ${icon(stylePreviewLoading ? 'loader' : 'play', 13, stylePreviewLoading ? 'mh-spin' : '')} ${stylePreviewLoading ? 'Rendering...' : 'Style Preview'}
            </button>
          </div>

          <div class="al-script-wrap">
            <textarea id="alScriptInput" class="al-script-box" placeholder="Type your voiceover script in Tagalog, Taglish, Bisaya, or English. Use **word** for emphasis or [pause:350ms] for exact rests...">${esc(draft.script || '')}</textarea>
            <div class="al-script-tools">
              <div class="al-sample-starters">
                ${QUICK_STARTERS.map((q) => `<button type="button" class="btn btn-xs al-quick-script" data-text="${esc(q.text)}">${esc(q.label)}</button>`).join('')}
              </div>
              <button type="button" id="alTogglePronBtn" class="btn btn-xs">${icon('sliders', 12)} Pronunciation (${pronunciations.length})</button>
            </div>
            <div style="font-size:11px;color:var(--muted)">Markup: <code>**word**</code> adds natural emphasis · <code>[pause:350ms]</code> sets exact rest · <code>...</code> / <code>—</code> insert reflective pauses.</div>
          </div>

          <!-- Collapsible Pronunciation Overrides -->
          <div id="alPronDrawer" class="al-pron-drawer hidden">
            <div class="al-pron-head">Word Pronunciation Overrides (Reusable across voices)</div>
            <div class="al-pron-add-row">
              <input type="text" id="alPronWordInput" placeholder="Word (e.g. Cebu)" />
              <span>&rarr;</span>
              <input type="text" id="alPronSpokenInput" placeholder="Pronounce as (e.g. sebu)" />
              <button type="button" id="alAddPronBtn" class="btn btn-sm btn-primary">${icon('plus', 12)} Add</button>
            </div>
            <div class="al-pron-list">${pronChipsHtml}</div>
          </div>

          <!-- Collapsible Generation Humanize Controls -->
          <div class="al-subpanel">
            <button type="button" id="alToggleHumanizeBtn" class="al-subpanel-head" aria-expanded="${humanizeOpen}">
              <span>${icon('sliders', 13)} Generation · Humanize</span>
              <span style="font-size:11px;color:var(--muted)">Expr ${curHumanize.expressiveness} · Pause ${curHumanize.pauseNaturalness} · Breaths: ${esc(curHumanize.breathMode)} ${icon(humanizeOpen ? 'chevronUp' : 'chevronDown', 13)}</span>
            </button>
            <div id="alHumanizeBody" class="${humanizeOpen ? '' : 'hidden'}">
              <div class="al-sliders-grid">
                ${renderSliderCell('al-humanize-slider', 'expressiveness', 'Expressiveness', curHumanize.expressiveness)}
                ${renderSliderCell('al-humanize-slider', 'prosodyVar', 'Prosody Variation', curHumanize.prosodyVar)}
                ${renderSliderCell('al-humanize-slider', 'pitchVar', 'Pitch Variation', curHumanize.pitchVar)}
                ${renderSliderCell('al-humanize-slider', 'paceVar', 'Pace Variation', curHumanize.paceVar)}
                ${renderSliderCell('al-humanize-slider', 'pauseNaturalness', 'Pause Naturalness', curHumanize.pauseNaturalness)}
                ${renderSliderCell('al-humanize-slider', 'emphasis', 'Emphasis', curHumanize.emphasis)}
              </div>
              <div style="margin-top:8px">
                <label class="field">Phrase Boundary Breath / Micro-Pauses
                  <select id="alBreathSel">
                    <option value="off" ${curHumanize.breathMode === 'off' ? 'selected' : ''}>Off (Pure silence gaps)</option>
                    <option value="light" ${curHumanize.breathMode === 'light' ? 'selected' : ''}>Light Micro-Pauses</option>
                    <option value="natural" ${curHumanize.breathMode === 'natural' ? 'selected' : ''}>Natural (Default subtle room onset)</option>
                    <option value="strong" ${curHumanize.breathMode === 'strong' ? 'selected' : ''}>Strong Narrative Phrasing</option>
                  </select>
                </label>
              </div>
            </div>
          </div>

          <!-- Collapsible Post-Processing DSP Controls -->
          <div class="al-subpanel">
            <button type="button" id="alTogglePostBtn" class="al-subpanel-head" aria-expanded="${postOpen}">
              <span>${icon('audioLines', 13)} Post-Processing · Mic Chain (${esc(curPost.name || 'Natural Voice')})</span>
              <span style="font-size:11px;color:var(--muted)">Warmth ${curPost.warmth} · Comp ${curPost.compression} ${icon(postOpen ? 'chevronUp' : 'chevronDown', 13)}</span>
            </button>
            <div id="alPostBody" class="${postOpen ? '' : 'hidden'}">
              <div style="margin-top:8px">
                <label class="field">Post-Processing Chain Preset
                  <select id="alPostPresetSel">
                    ${Object.values(POST_PROCESSING_PRESETS).map((pp) => `<option value="${esc(pp.id)}" ${curPost.preset === pp.id ? 'selected' : ''}>${esc(pp.name)}</option>`).join('')}
                  </select>
                </label>
              </div>
              <div class="al-sliders-grid">
                ${renderSliderCell('al-post-slider', 'warmth', 'Voice Warmth', curPost.warmth)}
                ${renderSliderCell('al-post-slider', 'presence', 'Presence', curPost.presence)}
                ${renderSliderCell('al-post-slider', 'air', 'Air', curPost.air)}
                ${renderSliderCell('al-post-slider', 'compression', 'Compression', curPost.compression)}
                ${renderSliderCell('al-post-slider', 'loudness', 'Loudness Target', curPost.loudness)}
                ${renderSliderCell('al-post-slider', 'deesser', 'De-esser', curPost.deesser)}
                ${renderSliderCell('al-post-slider', 'noiseCleanup', 'Noise Cleanup', curPost.noiseCleanup)}
                ${renderSliderCell('al-post-slider', 'reverb', 'Room / Reverb', curPost.reverb)}
                ${renderSliderCell('al-post-slider', 'stereoWidth', 'Stereo Width', curPost.stereoWidth)}
              </div>
            </div>
          </div>

          <!-- A/B Comparison Studio -->
          ${
            compareOpen
              ? `<div id="alComparePanel" class="al-ab-panel">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                    <b style="font-size:12.5px">${icon('columns', 13)} A/B Voice &amp; Style Comparison</b>
                    <button type="button" id="alRunCompareBtn" class="btn btn-primary btn-sm" ${compareState.running ? 'disabled' : ''}>
                      ${icon(compareState.running ? 'loader' : 'zap', 12, compareState.running ? 'mh-spin' : '')} ${compareState.running ? 'Generating A & B...' : 'Generate Both A & B'}
                    </button>
                  </div>
                  <div class="al-ab-cols">
                    ${['a', 'b']
                      .map((slot) => {
                        const cfg = compareState[slot] || { voiceId: activeVoice?.id || 'filipino_male', style: slot === 'a' ? 'conversational' : 'storyteller' };
                        const res = compareState[`result_${slot}`] || null;
                        return `
                          <div class="al-ab-slot">
                            <div class="al-ab-slot-head">
                              <span class="ap-ab-pill">${slot.toUpperCase()}</span>
                              ${res ? `<button type="button" class="btn btn-primary btn-xs al-ab-choose" data-slot="${slot}">Choose ${slot.toUpperCase()}</button>` : ''}
                            </div>
                            <select class="al-ab-voice" data-slot="${slot}" style="height:28px;font-size:12px">
                              ${voices.filter((v) => v.engine !== 'web-speech').map((v) => `<option value="${esc(v.id)}" ${cfg.voiceId === v.id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
                            </select>
                            <select class="al-ab-style" data-slot="${slot}" style="height:28px;font-size:12px">
                              ${VOICE_STYLES.map((s) => `<option value="${esc(s.id)}" ${cfg.style === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
                            </select>
                            ${
                              res
                                ? renderAudioPlayerHtml({
                                    playerId: `alCompare_${slot}`,
                                    blobKey: res.blobKey || '',
                                    script: res.script || '',
                                    voiceId: res.voiceId,
                                    voiceName: res.voiceName,
                                    abBadge: slot.toUpperCase(),
                                    durationSec: res.durationSec || 0,
                                    waveformPeaks: res.waveformPeaks || [],
                                    title: `${res.voiceName} · ${res.style}`,
                                    compact: true,
                                    esc,
                                  })
                                : `<div style="font-size:11px;color:var(--muted);padding:4px 0">Ready to render Take ${slot.toUpperCase()}.</div>`
                            }
                          </div>`;
                      })
                      .join('')}
                  </div>
                </div>`
              : ''
          }

          <div class="al-generate-bar">
            <button type="button" id="alGenerateBtn" class="btn btn-primary btn-md" ${generating ? 'disabled' : ''}>
              ${icon(generating ? 'loader' : 'zap', 14, generating ? 'mh-spin' : '')}
              ${generating ? 'Generating...' : versions.length ? 'Regenerate Take' : 'Generate Voice'}
            </button>
            ${generating ? `<button type="button" id="alCancelGenBtn" class="btn btn-sm">Cancel</button>` : ''}
            ${activeTake ? `<span class="al-take-badge">Active: Take v${activeTake.version} (${formatAudioClock(activeTake.durationSec || 0)})</span>` : ''}
          </div>

          ${
            generating && progress
              ? `<div class="al-progress-box">
                  <div class="al-progress-row">
                    <span>${icon('loader', 14, 'mh-spin')} ${esc(progress.message || 'Generating speech locally...')}</span>
                    <span class="mono-num">${progress.pct ? `${progress.pct}%` : ''}</span>
                  </div>
                  <div class="al-progress-track"><div class="al-progress-fill" style="width:${Number(progress.pct || 18)}%"></div></div>
                </div>`
              : ''
          }

          ${
            genError
              ? `<div class="al-error-box">
                  <div class="al-error-head">
                    ${icon('alertTriangle', 16)}
                    <div>
                      <div class="al-error-title">${esc(genError.userMessage || 'Local neural voice engine could not complete generation.')}</div>
                      <div class="al-error-sub">Check your connection for first-time model download, or switch to Device Voice (Express) without losing your script.</div>
                    </div>
                  </div>
                  <div class="al-error-actions">
                    <button type="button" id="alRetryGenBtn" class="btn btn-sm btn-primary">${icon('refreshCw', 12)} Retry</button>
                    ${genError.canUseFallbackEngine ? `<button type="button" id="alSwitchFallbackBtn" class="btn btn-sm">Switch to Device Voice (Express)</button>` : ''}
                    <button type="button" id="alToggleErrDetailsBtn" class="btn btn-xs">${errorDetailsOpen ? 'Hide Details' : 'Technical Details'}</button>
                  </div>
                  ${errorDetailsOpen ? `<pre class="al-error-tech">${esc(genError.technical || genError.code || '')}</pre>` : ''}
                </div>`
              : ''
          }

          <div class="al-preview-area">
            <div class="al-sec-label">${icon('volume2', 13)} Preview Take</div>
            ${
              activeTake
                ? renderAudioPlayerHtml({
                    playerId: 'alMainPlayer',
                    blobKey: activeTake.blobKey || '',
                    script: activeTake.script || draft.script || '',
                    voiceId: activeTake.voiceId || activeVoice?.id || 'filipino_male',
                    voiceName: activeTake.voiceName || activeVoice?.name || 'Filipino Male',
                    durationSec: activeTake.durationSec || estDuration,
                    waveformPeaks: activeTake.waveformPeaks || [],
                    title: `${draft.title || activeTake.voiceName} · ${activeTake.style || curStyle} (v${activeTake.version})`,
                    isDeviceSpeech: activeTake.engine === 'web-speech',
                    esc,
                  })
                : `<div class="al-empty-player">No generated take yet. Pick a preset or click <b>Generate Voice</b> above.</div>`
            }
          </div>

          ${
            qualityMeta
              ? `<div class="al-subpanel">
                  <button type="button" id="alToggleQualityBtn" class="al-subpanel-head" aria-expanded="${qualityOpen}">
                    <span>${icon('gauge', 13)} Generation Quality Metadata</span>
                    <span style="font-size:11px;color:var(--muted)">${esc(qualityMeta.genMs ? `${qualityMeta.genMs}ms` : '')} · ${esc(qualityMeta.cachedState || 'ready')} ${icon(qualityOpen ? 'chevronUp' : 'chevronDown', 13)}</span>
                  </button>
                  ${
                    qualityOpen
                      ? `<div class="al-quality-grid">
                          <div class="al-q-cell"><span>Model</span><b>${esc(qualityMeta.model || activeTake.engine)}</b></div>
                          <div class="al-q-cell"><span>Style / Speed</span><b>${esc(qualityMeta.style || curStyle)} (${qualityMeta.speed || 1}x)</b></div>
                          <div class="al-q-cell"><span>Duration / Gen</span><b>${formatAudioClock(activeTake.durationSec || 0)} · ${qualityMeta.genMs || 0}ms</b></div>
                          <div class="al-q-cell" style="grid-column:1 / -1"><span>Post-Processing Applied</span><b>${esc(qualityMeta.processingSummary || 'Natural Voice')}</b></div>
                        </div>`
                      : ''
                  }
                </div>`
              : ''
          }

          ${
            versions.length
              ? `<div class="al-versions-wrap">
                  <div class="al-sec-label">${icon('history', 13)} Version History (${versions.length} take${versions.length === 1 ? '' : 's'})</div>
                  <div class="al-ver-list">${versionsHtml}</div>
                </div>`
              : ''
          }
        </section>

        <!-- RIGHT: VOICE BROWSER -->
        <aside class="al-voices-col">
          <div class="al-col-head">
            <span class="al-col-title">${icon('mic', 14)} Voices</span>
          </div>
          <div class="al-voices-list">${voiceCardsHtml}</div>
        </aside>
      </div>
    </div>`;
}
