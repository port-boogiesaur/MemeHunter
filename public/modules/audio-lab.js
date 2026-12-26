import { icon } from './icons.js';
import { formatAudioClock, renderAudioPlayerHtml } from './audio-player.js';
import { renderEmptyStateHtml } from './workspace-views.js';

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
  studioReturnContext = null,
  estDuration = 0,
  esc = (s) => String(s ?? ''),
} = {}) {
  const selectedVoice = voices.find((v) => v.id === draft.voiceId) || voices[0];
  const q = String(libQuery || '').trim().toLowerCase();
  const filteredAssets = assets.filter((a) => {
    if (!q) return true;
    return `${a.title || ''} ${a.script || ''} ${a.voiceName || ''} ${(a.tags || []).join(' ')}`.toLowerCase().includes(q);
  });

  const activeTake =
    (draft.versions || []).find((v) => Number(v.version) === Number(draft.activeVersion)) ||
    (draft.versions || [])[0] ||
    null;

  const charCount = (draft.script || '').length;

  const studioBannerHtml = studioReturnContext
    ? `<div class="al-context-bar">
        <div class="al-context-info">
          ${icon('sliders', 14)}
          <span>Linked from Studio: <b>${esc(studioReturnContext.clipTitle || 'Active Clip')}</b></span>
        </div>
        <div class="al-context-actions">
          ${activeTake ? `<button type="button" class="btn btn-primary btn-sm al-use-in-studio">${icon('check', 13)} Use in Current Studio</button>` : ''}
          <button type="button" id="alBackToStudioBtn" class="btn btn-sm">${icon('arrowLeft', 13)} Back to Studio</button>
        </div>
      </div>`
    : '';

  const libraryRowsHtml = filteredAssets.length
    ? filteredAssets
        .map((a) => {
          const isActive = draft.id && draft.id === a.id;
          return `
            <div class="al-asset-row ${isActive ? 'active' : ''}" data-asset-id="${esc(a.id)}">
              <div class="al-asset-main">
                <div class="al-asset-title">${esc(a.title || 'Untitled Voiceover')}</div>
                <div class="al-asset-meta">${esc(a.voiceName || 'Filipino Male')} · ${formatAudioClock(a.durationSec)} · v${a.activeVersion || (a.versions?.length || 1)}</div>
              </div>
              <div class="al-asset-actions">
                <button type="button" class="icon-btn al-asset-studio" data-tooltip="Use in Studio" aria-label="Use in Studio">${icon('sliders', 13)}</button>
                <button type="button" class="icon-btn al-asset-del" data-tooltip="Delete project" aria-label="Delete project">${icon('trash', 13)}</button>
              </div>
            </div>`;
        })
        .join('')
    : renderEmptyStateHtml({
        iconName: 'audioLines',
        title: assets.length ? 'No matching audio' : 'No saved audio yet',
        subtitle: assets.length ? 'Try another search keyword.' : 'Generate a take and click Save to build your reusable voice library.',
      });

  const voiceCardsHtml = voices
    .map((v) => {
      const active = selectedVoice?.id === v.id;
      const playing = samplePlayingId === v.id;
      return `
        <div class="al-voice-card ${active ? 'active' : ''}" data-voice-id="${esc(v.id)}">
          <div class="al-voice-head">
            <div>
              <div class="al-voice-name">
                <span>${esc(v.name)}</span>
                ${v.featured ? '<span class="pill">Primary</span>' : ''}
              </div>
              <div class="al-voice-sub">${esc(v.age)} · ${esc(v.accent)}</div>
            </div>
            <button type="button" class="btn btn-sm ${playing ? 'btn-primary' : ''} al-play-sample-btn" data-voice-id="${esc(v.id)}" aria-label="Play voice sample">
              ${icon(playing ? 'square' : 'play', 12)} ${playing ? 'Stop' : 'Sample'}
            </button>
          </div>
          <p class="al-voice-desc">${esc(v.description)}</p>
          <div class="al-voice-tags">
            ${(v.personality || []).map((t) => `<span class="al-vtag">${esc(t)}</span>`).join('')}
          </div>
        </div>`;
    })
    .join('');

  const versionsHtml = (draft.versions || []).length
    ? (draft.versions || [])
        .map((v) => {
          const isCur = Number(v.version) === Number(draft.activeVersion);
          return `
            <div class="al-ver-row ${isCur ? 'active' : ''}" data-ver="${v.version}">
              <div class="al-ver-top">
                <div>
                  <b>Version ${v.version}</b> · <span>${esc(v.voiceName)}</span>
                  <div class="al-ver-meta">${formatAudioClock(v.durationSec)} · ${esc(new Date(v.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</div>
                </div>
                <div class="al-ver-btns">
                  <button type="button" class="btn btn-sm al-ver-play" data-ver="${v.version}" data-tooltip="Play take">${icon('play', 12)} Play</button>
                  <button type="button" class="btn btn-sm ${isCur ? 'btn-primary' : ''} al-ver-use" data-ver="${v.version}">${isCur ? 'Selected' : 'Use'}</button>
                </div>
              </div>
            </div>`;
        })
        .join('')
    : '<div class="al-muted-note">Generated takes appear here so you can compare voices and revert anytime.</div>';

  const progressHtml = generating
    ? `<div class="al-progress-box" role="status" aria-live="polite">
        <div class="al-progress-row">
          <span>${icon('loader', 14, 'mh-spin')} ${esc(progress?.message || `Preparing ${selectedVoice?.name || 'voice'}...`)}</span>
          <span class="mono-num">${progress?.pct ? `${progress.pct}%` : ''}</span>
        </div>
        <div class="al-progress-track"><div class="al-progress-fill" style="width:${Number(progress?.pct || 18)}%"></div></div>
      </div>`
    : '';

  const errorHtml = genError
    ? `<div class="al-error-box" role="alert">
        <div class="al-error-head">
          ${icon('alertCircle', 16)}
          <div>
            <div class="al-error-title">${esc(genError.userMessage || 'Voice generation failed.')}</div>
            <div class="al-error-sub">Check your connection or retry. Your script is safe.</div>
          </div>
        </div>
        <div class="al-error-actions">
          <button type="button" id="alRetryGenBtn" class="btn btn-primary btn-sm">${icon('refreshCw', 13)} Retry</button>
          ${genError.canUseFallbackEngine && selectedVoice?.id !== 'web_speech_fil' ? `<button type="button" id="alSwitchFallbackBtn" class="btn btn-sm">${icon('volume2', 13)} Use Device Voice (Instant)</button>` : ''}
          <button type="button" id="alToggleErrDetailsBtn" class="btn btn-ghost btn-xs">${errorDetailsOpen ? 'Hide Details' : 'Technical Details'}</button>
        </div>
        ${errorDetailsOpen && genError.technical ? `<pre class="al-error-tech">${esc(genError.technical)}</pre>` : ''}
      </div>`
    : '';

  const pronRowsHtml = (pronunciations || [])
    .map(
      (p, idx) => `
      <div class="al-pron-chip">
        <span><b>${esc(p.word)}</b> &rarr; ${esc(p.spoken)}</span>
        <button type="button" class="al-pron-del" data-idx="${idx}" aria-label="Remove pronunciation rule">${icon('x', 11)}</button>
      </div>`
    )
    .join('');

  return `
    <div class="audio-lab-shell" id="audioLabShell">
      ${studioBannerHtml}

      <div class="al-grid">
        <!-- LEFT: SAVED AUDIO LIBRARY -->
        <aside class="al-library-col">
          <div class="al-col-head">
            <div class="al-col-title">${icon('library', 15)} Audio Library (${assets.length})</div>
            <button type="button" id="alNewProjectBtn" class="btn btn-sm">${icon('plus', 13)} New</button>
          </div>
          <div class="input-with-icon" style="margin-bottom:10px">
            ${icon('search', 14, 'input-lead-icon')}
            <input id="alLibSearchInput" type="search" value="${esc(libQuery)}" placeholder="Search saved audio..." />
          </div>
          <div id="alLibraryList" class="al-library-list">${libraryRowsHtml}</div>
        </aside>

        <!-- CENTER: SCRIPT EDITOR, GENERATE & PLAYER -->
        <section class="al-main-col">
          <div class="al-project-bar">
            <input id="alTitleInput" type="text" class="al-title-input" value="${esc(draft.title || '')}" placeholder="Untitled narration or meme voiceover..." />
            <div class="al-project-actions">
              <button type="button" id="alSaveAssetBtn" class="btn btn-sm" ${!activeTake ? 'disabled' : ''}>${icon('save', 13)} Save Audio</button>
              <button type="button" class="btn btn-primary btn-sm al-use-in-studio" ${!activeTake ? 'disabled' : ''}>${icon('sliders', 13)} ${studioReturnContext ? 'Use in Current Studio' : 'Use in Studio'}</button>
            </div>
          </div>

          <div class="al-active-voice-pill-row">
            <span class="al-voice-summary-badge">${icon('mic', 13)} <b>${esc(selectedVoice?.name)}</b> · ${esc(selectedVoice?.age)} · ${esc(selectedVoice?.accent)}</span>
            <span class="al-meta-stats">Characters: <b>${charCount}</b> · Est. <b>${formatAudioClock(estDuration)}</b></span>
          </div>

          <div class="al-script-wrap">
            <label class="sr-only" for="alScriptInput">Voiceover Script</label>
            <textarea id="alScriptInput" class="al-script-box" rows="6" placeholder="Write your narration, meme hook, or Taglish dialogue... Example: Bro, grabe. Asa man ka gikan? I thought you were already home.">${esc(draft.script || '')}</textarea>
            <div class="al-script-tools">
              <div class="al-sample-starters">
                <button type="button" class="prompt-chip al-quick-script" data-text="Bro, I swear this is the dumbest thing I've seen today.">Taglish Hook</button>
                <button type="button" class="prompt-chip al-quick-script" data-text="Bro, grabe. Asa man ka gikan? I thought you were already home.">Bisaya / Taglish Mix</button>
                <button type="button" class="prompt-chip al-quick-script" data-text="Wait lang, akala ko tapos na yung video pero mas malala pala yung dulo.">Pinoy Commentary</button>
              </div>
              <button type="button" id="alTogglePronBtn" class="btn btn-ghost btn-xs">${icon('edit', 12)} Pronunciation (${pronunciations.length})</button>
            </div>
          </div>

          <div id="alPronDrawer" class="al-pron-drawer hidden">
            <div class="al-pron-head">Custom Pronunciations (Taglish, Bisaya, names, slang)</div>
            <div class="al-pron-add-row">
              <input id="alPronWordInput" type="text" placeholder="Word (e.g. lods)" />
              <span>&rarr;</span>
              <input id="alPronSpokenInput" type="text" placeholder="Say as (e.g. lowds)" />
              <button type="button" id="alAddPronBtn" class="btn btn-sm">${icon('plus', 12)} Add</button>
            </div>
            <div class="al-pron-list">${pronRowsHtml || '<span class="al-muted-note">No custom overrides yet.</span>'}</div>
          </div>

          <div class="al-generate-bar">
            <button type="button" id="alGenerateBtn" class="btn btn-primary btn-md" ${generating ? 'disabled' : ''}>
              ${generating ? `${icon('loader', 15, 'mh-spin')} Generating...` : activeTake ? `${icon('refreshCw', 15)} Regenerate Take` : `${icon('mic', 15)} Generate Voice`}
            </button>
            ${generating ? `<button type="button" id="alCancelGenBtn" class="btn btn-decline btn-md">${icon('x', 14)} Cancel</button>` : ''}
            ${activeTake ? `<span class="al-take-badge">Active: Version ${activeTake.version} · ${formatAudioClock(activeTake.durationSec)}</span>` : ''}
          </div>

          ${progressHtml}
          ${errorHtml}

          <div class="al-preview-section">
            <div class="al-sec-label">${icon('audioLines', 14)} Preview Player</div>
            ${
              activeTake
                ? renderAudioPlayerHtml({
                    playerId: `al_main_${draft.id || 'draft'}_v${activeTake.version}`,
                    blobKey: activeTake.blobKey,
                    script: activeTake.script || draft.script,
                    voiceId: activeTake.voiceId || draft.voiceId,
                    voiceName: activeTake.voiceName || selectedVoice?.name,
                    durationSec: activeTake.durationSec || estDuration,
                    waveformPeaks: activeTake.waveformPeaks || [],
                    title: `${draft.title || 'Generated Voice'} (v${activeTake.version})`,
                    isDeviceSpeech: activeTake.engine === 'web-speech',
                    esc,
                  })
                : `<div class="al-empty-player">Select a voice, type a script, and click <b>Generate Voice</b> to audition here.</div>`
            }
          </div>

          <div class="al-versions-section">
            <div class="al-sec-label">${icon('history', 14)} Take Versions (${(draft.versions || []).length})</div>
            <div class="al-ver-list">${versionsHtml}</div>
          </div>
        </section>

        <!-- RIGHT: VOICE BROWSER -->
        <aside class="al-voices-col">
          <div class="al-col-head">
            <div class="al-col-title">${icon('mic', 15)} Voices (${voices.length})</div>
          </div>
          <div class="al-voices-list">${voiceCardsHtml}</div>
        </aside>
      </div>
    </div>`;
}
