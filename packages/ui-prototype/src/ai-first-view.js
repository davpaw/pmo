// AI-first prototype (step 8.2.15): render functions. State in, html`` out. No DOM access here.
import { html } from '@highered/shared-ui'
import { UI, ROLES, ROLE_IDS, NAV, SCENARIOS, tr, boxById, relevantBoxes, pillsFor, scenarioById } from './ai-first-content.js'
import { explainPage, explainBox } from './ai-first-explain.js'
import { HOUSING_STEPS } from './ai-first-wizard.js'
import { PRESETS, RADII, DENSITIES, SCALE_RANGE, themeVars } from './ai-first-theme.js'

export const PHONE_CARD_LIMIT = 3

const fmtLocale = (lang) => (lang === 'es' ? 'es-US' : 'en-US')

/** The container ID, shown at the bottom right in UAT mode. Click copies it. */
const cid = (s, id) => (s.uat ? html`<button type="button" class="cid" data-action="copy-id" data-id="${id}" aria-label="${tr(UI.copied, s.lang)}: ${id}">${s.copied === id ? tr(UI.copied, s.lang) : id}</button>` : '')

const pill = (s, text, attrs = {}) => html`<button type="button" class="pill" data-action="ask" data-text="${tr(text, s.lang)}" ${attrs.box ? html`data-box="${attrs.box}"` : ''}>${tr(text, s.lang)}</button>`

const value = (s, v) => (v && typeof v === 'object' && 'currency' in v
  ? new Intl.NumberFormat(fmtLocale(s.lang), { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v.currency)
  : v)

const boxView = (s, box, pinned) => {
  const done = s.runs[box.id]
  const noted = s.notes[box.id]
  const label = box.kind === 'change' ? UI.change : UI.answer
  const approver = tr(box.approver ?? ROLES[box.role].approver, s.lang)
  return html`<article class="box ${box.kind} ${pinned ? 'pinned' : ''}" data-cid="box-${box.id}" aria-labelledby="t-${box.id}">
    <p class="label">${tr(label, s.lang)}${pinned ? html` · ${tr(UI.pinned, s.lang)}` : ''}</p>
    <h3 id="t-${box.id}">${tr(box.title, s.lang)}</h3>
    <dl class="values">${box.values.map((v) => html`<div><dt>${tr(v.label, s.lang)}</dt><dd>${value(s, v.value)}</dd></div>`)}</dl>
    <div class="pills" role="group" aria-label="${tr(UI.examples, s.lang)}" data-cid="box-${box.id}-asks">
      ${box.asks.map((a) => pill(s, a, { box: box.id }))}${cid(s, `box-${box.id}-asks`)}
    </div>
    <div class="actions">
      <button type="button" class="primary" data-action="run" data-box="${box.id}">${box.wizard && s.wizard?.saved ? tr(UI.resume, s.lang) : tr(UI.run, s.lang)}</button>
      <button type="button" class="link" data-action="explain" data-box="${box.id}">${tr(UI.explain, s.lang)}</button>
      <button type="button" class="link" data-action="different" data-box="${box.id}">${tr(UI.different, s.lang)}</button>
    </div>
    <p class="status" role="status" aria-live="polite">${box.wizard && s.wizard?.saved && !done ? `${tr(UI.savedLater, s.lang)} · ${tr(UI.stepOf, s.lang).replace('{n}', s.wizard.progress().n).replace('{total}', s.wizard.total)}` : ''}${done ? (box.kind === 'change' ? `${tr(box.result, s.lang)} · ${approver}` : tr(box.result, s.lang)) : ''}${noted ? html`${done ? ' · ' : ''}${tr(UI.noted, s.lang)}` : ''}</p>
    ${cid(s, `box-${box.id}`)}
  </article>`
}

const contrastView = (s) => {
  const { check } = s.themeState
  return html`<div class="contrast ${check.ok ? 'ok' : 'warn'}" data-cid="theme-contrast" id="contrast-box">
    <p class="label" role="${check.ok ? 'status' : 'alert'}">${tr(UI.contrast, s.lang)} · ${check.ok ? tr(UI.contrastOk, s.lang) : tr(UI.contrastWarn, s.lang)}</p>
    <ul>${check.rows.map((r) => html`<li class="${r.ok ? 'ok' : 'bad'}"><span>${tr(UI.checks[r.label], s.lang)}</span><b>${r.ratio.toFixed(1)}:1</b></li>`)}</ul>
  </div>`
}

const slider = (s, id, label, min, max, step, val, out) => html`<label class="field" for="${id}"><span>${tr(label, s.lang)}</span><output id="out-${id}">${out}</output></label>
  <input type="range" id="${id}" data-theme-token="${id.replace('tok-', '')}" min="${min}" max="${max}" step="${step}" value="${val}">`

const themeEditor = (s) => {
  const { theme, preset, canUndo } = s.themeState
  const color = (key, label) => html`<label class="swatch-field"><span>${tr(label, s.lang)}</span><input type="color" id="tok-${key}" data-theme-token="${key}" value="${theme[key]}"><code id="hex-${key}">${theme[key]}</code></label>`
  return html`<section class="pref-section theme" data-cid="prefs-theme" aria-labelledby="theme-h">
    <h2 id="theme-h" class="label">${tr(UI.prefTheme, s.lang)}</h2>
    <div id="theme-body">
      <div class="gallery" role="group" aria-label="${tr(UI.presets, s.lang)}" data-cid="theme-presets">
        ${Object.entries(PRESETS).map(([id, p]) => html`<button type="button" class="preset" data-action="preset" data-id="${id}" aria-pressed="${preset === id}">
          <span class="chips" style="--c-bg:${p.theme.bg};--c-panel:${p.theme.panel};--c-accent:${p.theme.accent};--c-text:${p.theme.text}"><i></i><i></i><i></i><i></i></span>${tr(p.name, s.lang)}</button>`)}
      </div>
      <div class="lucky-row" data-cid="theme-lucky">
        <button type="button" class="primary" data-action="lucky">${tr(UI.getLucky, s.lang)}</button>
        <button type="button" data-action="undo" ${canUndo ? '' : 'disabled'}>${tr(UI.undo, s.lang)}</button>
        <button type="button" data-action="reset-theme">${tr(UI.reset, s.lang)}</button>
      </div>
      <div class="tokens" data-cid="theme-tokens">
        ${color('accent', UI.accent)}${color('bg', UI.background)}${color('panel', UI.panel)}${color('text', UI.text)}
        <label class="field" for="tok-radius"><span>${tr(UI.radius, s.lang)}</span><output id="out-tok-radius">${theme.radius}px</output></label>
        <input type="range" id="tok-radius" data-theme-token="radius" min="0" max="${RADII.length - 1}" step="1" value="${Math.max(0, RADII.indexOf(theme.radius))}">
        <label class="field" for="tok-density"><span>${tr(UI.density, s.lang)}</span></label>
        <select id="tok-density" data-theme-token="density">${DENSITIES.map((d) => html`<option value="${d}" ${d === theme.density ? 'selected' : ''}>${tr(UI[d], s.lang)}</option>`)}</select>
        ${slider(s, 'tok-scale', UI.scale, SCALE_RANGE.min, SCALE_RANGE.max, 0.05, theme.scale, `${Math.round(theme.scale * 100)}%`)}
      </div>
      ${contrastView(s)}
      ${cid(s, 'prefs-theme')}
    </div>
  </section>`
}

const rail = (s) => {
  const role = ROLES[s.role]
  const demo = s.mode === 'demo'
  const navItem = (id, label) => html`<li><button type="button" class="nav-item" data-action="${id === 'home' ? 'home' : id === 'preferences' ? 'prefs' : 'ask'}" data-text="${tr(label, s.lang)}" ${(id === 'home' && s.page === 'home') || (id === 'preferences' && s.page === 'preferences') ? html`aria-current="page"` : ''}>${tr(label, s.lang)}</button></li>`
  return html`<aside class="rail ${s.railOpen ? 'open' : ''}" id="rail" data-cid="rail" aria-label="${tr(UI.nav, s.lang)}">
    <div class="rail-top">
      <div class="portal" data-cid="rail-portal"><p class="label">${tr(UI.portal, s.lang)}</p>
        <div class="brand"><span class="mark" aria-hidden="true">P</span><strong>${tr(UI.brand, s.lang)}</strong></div></div>
      <button type="button" class="icon rail-close" data-action="menu" aria-label="${tr(UI.close, s.lang)}">✕</button>
    </div>
    <div class="person" data-cid="rail-person"><span class="avatar" aria-hidden="true">${role.person.split(' ').map((w) => w[0]).join('')}</span><div><strong>${role.person}</strong><small>${tr(role.label, s.lang)}</small></div></div>
    <nav data-cid="rail-nav" aria-label="${tr(UI.nav, s.lang)}"><ul>${NAV[s.role].map(([id, label]) => navItem(id, label))}${navItem('preferences', UI.preferences)}</ul></nav>
    <section class="rail-group" data-cid="rail-demo" aria-label="${tr(UI.demoTools, s.lang)}">
      <label class="field" for="mode"><span>${tr(UI.mode, s.lang)}</span></label>
      <select id="mode" data-action="mode"><option value="demo" ${demo ? 'selected' : ''}>${tr(UI.modeDemo, s.lang)}</option><option value="live" ${demo ? '' : 'selected'}>${tr(UI.modeLive, s.lang)}</option></select>
      ${demo ? html`<div data-cid="rail-scenario"><label class="field" for="scenario"><span>${tr(UI.scenario, s.lang)}</span></label>
        <select id="scenario" data-action="scenario">${ROLE_IDS.map((r) => html`<optgroup label="${tr(ROLES[r].label, s.lang)}">${SCENARIOS.filter((x) => x.role === r).map((x) => html`<option value="${x.id}" ${x.id === s.scenarioId ? 'selected' : ''}>${tr(x.label, s.lang)}</option>`)}</optgroup>`)}</select>${cid(s, 'rail-scenario')}</div>
        <label class="check"><input type="checkbox" data-action="uat" ${s.uat ? 'checked' : ''}><span>${tr(UI.uat, s.lang)}</span></label>` : ''}
      ${cid(s, 'rail-demo')}
    </section>
    ${cid(s, 'rail')}
  </aside>`
}

const languageSection = (s) => html`<section class="pref-section" data-cid="prefs-language" aria-labelledby="lang-h">
  <h2 id="lang-h" class="label">${tr(UI.prefLang, s.lang)}</h2>
  <div class="row2">
    <div><label class="field" for="lang"><span>${tr(UI.language, s.lang)}</span></label>
      <select id="lang" data-action="lang"><option value="en" ${s.lang === 'en' ? 'selected' : ''}>English</option><option value="es" ${s.lang === 'es' ? 'selected' : ''}>Español</option></select></div>
    <div><label class="field" for="dir"><span>${tr(UI.direction, s.lang)}</span></label>
      <select id="dir" data-action="dir"><option value="ltr" ${s.dir === 'ltr' ? 'selected' : ''}>${tr(UI.ltr, s.lang)}</option><option value="rtl" ${s.dir === 'rtl' ? 'selected' : ''}>${tr(UI.rtl, s.lang)}</option></select></div>
  </div>
  ${cid(s, 'prefs-language')}
</section>`

const displaySection = (s) => html`<section class="pref-section" data-cid="prefs-display" aria-labelledby="disp-h">
  <h2 id="disp-h" class="label">${tr(UI.prefDisplay, s.lang)}</h2>
  <div class="pills" role="group" aria-label="${tr(UI.textSize, s.lang)}">
    ${[1, 1.25, 1.5, 2].map((v) => html`<button type="button" class="pill" data-action="text-size" data-value="${v}" aria-pressed="${s.textSize === v}">${Math.round(v * 100)}%</button>`)}
  </div>
  <label class="check"><input type="checkbox" data-action="motion" ${s.reduceMotion ? 'checked' : ''}><span>${tr(UI.motion, s.lang)}</span></label>
  ${cid(s, 'prefs-display')}
</section>`

const prefsPage = (s) => html`<section class="prefs" data-cid="prefs" aria-labelledby="prefs-h">
  <h1 id="prefs-h" tabindex="-1">${tr(UI.preferences, s.lang)}</h1>
  ${themeEditor(s)}${languageSection(s)}${displaySection(s)}
  ${cid(s, 'prefs')}
</section>`

const fmt = (str, vars) => Object.entries(vars).reduce((acc, [k, v]) => acc.replace(`{${k}}`, v), str)
const answerText = (s, step, value) => {
  if (value === undefined || value === null || value === '' || value === false) return tr(UI.notAnswered, s.lang)
  if (step.kind === 'check') return tr(UI.yes, s.lang)
  const opt = step.options.find((o) => o.value === value)
  return opt ? tr(opt.label, s.lang) : String(value)
}

const wizardPage = (s) => {
  const w = s.wizard
  const { n, total } = w.progress()
  const stepText = fmt(tr(UI.stepOf, s.lang), { n, total })
  const common = html`<div class="wz-top"><button type="button" class="link" data-action="wz-later">${tr(UI.later, s.lang)}</button></div>`
  if (w.submitted) {
    return html`<section class="wizard" data-cid="wizard" aria-labelledby="wz-h"><p class="label">${tr(UI.change, s.lang)}</p>
      <h1 id="wz-h" tabindex="-1">${tr(UI.sentTitle, s.lang)}</h1>
      <div class="actions"><button type="button" class="primary" data-action="wz-done">${tr(UI.toHome, s.lang)}</button></div>${cid(s, 'wizard')}</section>`
  }
  const err = s.wizardError
  const errText = err === 'required' ? UI.errRequired : err === 'distinct' ? UI.errDistinct : err === 'missing' ? UI.errMissing : null
  const progress = html`<div class="progress" role="progressbar" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${n}" aria-label="${stepText}"><i style="inline-size:${Math.round((n / total) * 100)}%"></i></div>`
  const head = html`<div class="wz-head"><p class="label">${tr(UI.wizardAria, s.lang)} · ${tr(UI.change, s.lang)}</p>${common}</div>
    <p class="step-of" data-cid="wizard-progress">${stepText}</p>${progress}`
  if (w.isReview()) {
    const rows = w.review()
    return html`<section class="wizard" data-cid="wizard" aria-labelledby="wz-h">${head}
      <h1 id="wz-h" tabindex="-1">${tr(UI.reviewStep, s.lang)}</h1>
      <dl class="review" data-cid="wizard-review">${rows.map((r) => html`<div class="${r.error ? 'bad' : ''}"><dt>${tr(r.label, s.lang)}</dt>
        <dd>${answerText(s, HOUSING_STEPS.find((x) => x.id === r.id), r.value)}${r.error ? html` <b class="needed">${tr(UI.needed, s.lang)}</b>` : ''}</dd>
        <dd class="edit"><button type="button" class="link" data-action="wz-edit" data-id="${r.id}" aria-label="${tr(UI.edit, s.lang)}: ${tr(r.label, s.lang)}">${tr(UI.edit, s.lang)}</button></dd></div>`)}</dl>
      ${errText ? html`<p class="error" role="alert">${tr(errText, s.lang)}</p>` : ''}
      <div class="actions" data-cid="wizard-actions"><button type="button" data-action="wz-back">${tr(UI.back, s.lang)}</button>
        <button type="button" class="primary" data-action="wz-submit">${tr(UI.submit, s.lang)}</button></div>${wizardHelp(s)}${cid(s, 'wizard')}</section>`
  }
  const step = w.current()
  const value = w.answers[step.id]
  const options = step.options.map((o) => {
    const on = value === o.value
    const chosenElsewhere = step.kind === 'residence' && HOUSING_STEPS.some((x) => x.kind === 'residence' && x.id !== step.id && w.answers[x.id] === o.value)
    return html`<button type="button" class="pill big ${on ? 'on' : ''}" data-action="wz-pick" data-value="${o.value}" aria-pressed="${on}" ${chosenElsewhere ? 'aria-describedby="wz-err"' : ''}>${tr(o.label, s.lang)}</button>`
  })
  return html`<section class="wizard" data-cid="wizard" aria-labelledby="wz-h">${head}
    <p class="req ${step.required ? 'must' : ''}">${step.required ? tr(UI.required, s.lang) : tr(UI.optional, s.lang)}</p>
    <h1 id="wz-h" tabindex="-1">${tr(step.question, s.lang)}</h1>
    ${step.note && n === 1 ? html`<p class="note" data-cid="wizard-note">${tr(step.note, s.lang)}</p>` : ''}
    <div class="pills big-group ${step.kind}" role="group" aria-labelledby="wz-h" data-cid="wizard-options">${options}</div>
    ${step.kind === 'scale' ? html`<p class="hint">${tr(UI.scaleHint, s.lang)}</p>` : ''}
    <p class="error" id="wz-err" role="alert">${errText ? tr(errText, s.lang) : ''}</p>
    <div class="actions" data-cid="wizard-actions">
      <button type="button" data-action="wz-back" ${n === 1 ? 'disabled' : ''}>${tr(UI.back, s.lang)}</button>
      <button type="button" class="primary" data-action="wz-next">${tr(UI.next, s.lang)}</button>
      ${step.required ? '' : html`<button type="button" data-action="wz-skip">${tr(UI.skip, s.lang)}</button>`}
      <button type="button" class="pill lead ai" data-action="wz-help">${tr(UI.helpChoose, s.lang)}</button>
    </div>
    ${wizardHelp(s)}${cid(s, 'wizard')}
  </section>`
}

const wizardHelp = (s) => {
  if (!s.wizardHelp) return ''
  const step = s.wizard.current()
  return html`<div class="reply r-about" data-cid="wizard-ai" role="status" aria-live="polite">
    <div class="reply-head"><p class="label">${tr(UI.pageAi, s.lang)}</p><button type="button" class="link" data-action="wz-help-close">${tr(UI.dismiss, s.lang)}</button></div>
    <p class="ai-text">${step ? tr(step.help, s.lang) : explainBox('housing', s.lang)}</p></div>`
}

const header = (s) => html`<header class="top" data-cid="header">
  <button type="button" class="icon menu-btn" data-action="menu" aria-label="${tr(UI.menu, s.lang)}" aria-expanded="${s.railOpen}" aria-controls="rail">☰</button>
  <div class="brand" data-cid="header-brand"><span class="mark" aria-hidden="true">H</span><strong class="wordmark">Higher<span class="ed">Ed</span></strong></div>
  <span class="badge" data-cid="header-badge">${tr(UI.prototype, s.lang)}</span>
  ${cid(s, 'header')}
</header>`

const askSection = (s, scenario) => {
  const options = pillsFor(s.role, scenario.facts)
  const reply = s.reply
  return html`<section class="ask" data-cid="ask" aria-label="${tr(UI.askLabel, s.lang)}">
    <form data-action="ask-form" role="search">
      <label for="ask-input" class="sr">${tr(UI.askLabel, s.lang)}</label>
      <input id="ask-input" type="text" autocomplete="off" placeholder="${tr(UI.askPlaceholder, s.lang)}">
      <button type="submit" class="primary">${tr(UI.askButton, s.lang)}</button>
    </form>
    <div class="pills" role="group" aria-label="${tr(UI.whatCanIDo, s.lang)}" data-cid="ask-pills">
      <button type="button" class="pill lead" data-action="ask" data-text="${tr(UI.whatCanIDo, s.lang)}">${tr(UI.whatCanIDo, s.lang)}</button>
      <button type="button" class="pill lead ai" data-action="ask" data-text="${tr(UI.aboutPage, s.lang)}">${tr(UI.aboutPage, s.lang)}</button>${cid(s, 'ask-pills')}
    </div>
    ${reply ? html`<div class="reply r-${reply.type}" data-cid="ask-reply" role="status" aria-live="polite">
      <div class="reply-head"><p class="label">${reply.type === 'about' || reply.type === 'explain' ? tr(UI.pageAi, s.lang) : reply.type === 'none' ? tr(UI.noMatch, s.lang) : reply.type === 'options' ? tr(UI.youCan, s.lang) : tr(UI.pinned, s.lang)}</p>
        <button type="button" class="link" data-action="dismiss">${tr(UI.dismiss, s.lang)}</button></div>
      <p class="you">“${reply.text}”</p>
      ${reply.type === 'about' ? html`<p class="ai-text" data-cid="ask-reply-text">${explainPage(s.role, s.lang)}</p>` : ''}
      ${reply.type === 'explain' ? html`<p class="ai-text" data-cid="ask-reply-text">${explainBox(reply.box, s.lang)}</p>` : ''}
      ${reply.type === 'options' || reply.type === 'none' ? html`<div class="pills">${options.length ? options.map((p) => pill(s, p.ask, { box: p.box })) : html`<span class="empty">${tr(UI.noOptions, s.lang)}</span>`}</div>` : ''}
      ${cid(s, 'ask-reply')}
    </div>` : ''}
    ${cid(s, 'ask')}
  </section>`
}

export const renderApp = (s) => {
  const scenario = scenarioById(s.scenarioId)
  const relevant = relevantBoxes(s.role, scenario.facts)
  const pinned = s.pinned && relevant.find((b) => b.id === s.pinned)
  const rest = relevant.filter((b) => b.id !== pinned?.id)
  const list = [...(pinned ? [pinned] : []), ...rest]
  return html`<div class="shell ${s.uat ? 'uat' : ''}">
    ${header(s)}
    ${rail(s)}
    <div class="scrim" data-action="menu" ${s.railOpen ? '' : 'hidden'}></div>
    <div class="col">
      <main id="main" tabindex="-1" data-cid="main">
        ${s.page === 'preferences' ? prefsPage(s) : s.page === 'wizard' ? wizardPage(s) : html`
        ${askSection(s, scenario)}
        <section class="boxes" data-cid="boxes" aria-label="${tr(UI.relevantNow, s.lang)}">
          <h2 class="label">${tr(UI.relevantNow, s.lang)}</h2>
          <div class="grid">${list.map((b, i) => html`<div class="cell ${i >= PHONE_CARD_LIMIT ? 'phone-hide' : ''}">${boxView(s, b, b.id === pinned?.id)}</div>`)}</div>
          ${cid(s, 'boxes')}
        </section>`}
      </main>
    </div>
  </div>`
}

export { themeVars, boxById }
