// AI-first prototype (step 8.2.15): state and events. In-memory only; reload resets it. Fixture data, no backend.
import './ai-first.css'
import { toHtml } from '@highered/shared-ui'
import { UI, SCENARIOS, scenarioById, BOXES, boxById, resolveAsk, tr } from './ai-first-content.js'
import { createThemeStore, themeVars, RADII } from './ai-first-theme.js'
import { renderApp } from './ai-first-view.js'
import { createWizard } from './ai-first-wizard.js'

const root = document.querySelector('#app')
const themes = createThemeStore()
const params = new URLSearchParams(location.search)
const startScenario = scenarioById(params.get('scenario') || SCENARIOS[0].id)

const s = {
  scenarioId: startScenario.id, role: startScenario.role, mode: params.get('mode') === 'live' ? 'live' : 'demo',
  uat: params.get('uat') === '1', lang: params.get('lang') === 'es' ? 'es' : 'en', dir: params.get('dir') === 'rtl' ? 'rtl' : 'ltr',
  railOpen: false, page: params.get('theme') === 'open' ? 'preferences' : params.get('wizard') ? 'wizard' : 'home', textSize: 1, reduceMotion: false, wizard: null, wizardError: null, wizardHelp: false, reply: null, pinned: null, runs: {}, notes: {}, copied: null, themeState: themes.get(),
}
window.__aiFirst = { state: s, themes }

const applyTheme = () => {
  s.themeState = themes.get()
  for (const [k, v] of Object.entries(themeVars(s.themeState.theme))) document.documentElement.style.setProperty(k, v)
}

const selectorFor = (el) => (el?.id ? `#${CSS.escape(el.id)}` : el?.dataset?.action ? `[data-action="${el.dataset.action}"]${el.dataset.id ? `[data-id="${el.dataset.id}"]` : ''}${el.dataset.value ? `[data-value="${el.dataset.value}"]` : ''}${el.dataset.box ? `[data-box="${el.dataset.box}"]` : ''}${el.dataset.text ? `[data-text="${CSS.escape(el.dataset.text)}"]` : ''}` : null)

let focusHeading = false
const render = () => {
  document.documentElement.lang = s.lang === 'es' ? 'es-US' : 'en-US'
  document.documentElement.dir = s.dir
  document.documentElement.style.setProperty('--text-size', String(s.textSize))
  document.documentElement.classList.toggle('reduce-motion', s.reduceMotion)
  applyTheme()
  const active = document.activeElement
  const sel = root.contains(active) ? selectorFor(active) : null
  const ask = root.querySelector('#ask-input')
  const askValue = ask?.value ?? ''
  const caret = active === ask ? ask.selectionStart : null
  const railScroll = root.querySelector('#rail')?.scrollTop ?? 0
  root.innerHTML = toHtml(renderApp(s))
  const next = root.querySelector('#ask-input')
  if (next) next.value = askValue
  const rail = root.querySelector('#rail')
  if (rail) rail.scrollTop = railScroll
  const heading = focusHeading ? root.querySelector('#wz-h, #prefs-h') : null
  focusHeading = false
  const target = heading || (sel && root.querySelector(sel))
  if (target) { target.focus({ preventScroll: true }); if (caret !== null && target === next) next.setSelectionRange(caret, caret) }
}

const ask = (text, boxHint) => {
  const scenario = scenarioById(s.scenarioId)
  const intent = boxHint ? { type: 'box', box: boxHint } : resolveAsk(text, s.role, scenario.facts, s.lang)
  if (boxHint && boxById(boxHint)?.wizard) { startWizard(); return }
  s.reply = { type: intent.type, text }
  s.pinned = intent.type === 'box' ? intent.box : null
  const input = root.querySelector('#ask-input'); if (input) input.value = ''
  s.railOpen = false
  render()
  if (s.pinned) root.querySelector(`[data-cid="box-${s.pinned}"]`)?.scrollIntoView({ block: 'nearest' })
}

const startWizard = () => { if (!s.wizard || s.wizard.submitted) s.wizard = createWizard(); s.wizard.resume(); s.page = 'wizard'; s.wizardError = null; s.wizardHelp = false; s.railOpen = false; focusHeading = true; render() }
const step = (fn) => { focusHeading = true; fn(); s.wizardHelp = false; render() }

const copy = async (id) => {
  try { await navigator.clipboard.writeText(id) } catch { /* clipboard may be blocked; the label still confirms the id */ }
  s.copied = id; render()
  setTimeout(() => { if (s.copied === id) { s.copied = null; render() } }, 1500)
}

const setScenario = (id) => { s.page = 'home'; s.wizard = null; const sc = scenarioById(id); s.scenarioId = sc.id; s.role = sc.role; s.reply = null; s.pinned = null; s.runs = {}; s.notes = {} }

const liveContrast = () => {
  s.themeState = themes.get()
  const box = root.querySelector('#contrast-box')
  if (!box) return
  const { check } = s.themeState
  box.className = `contrast ${check.ok ? 'ok' : 'warn'}`
  box.querySelector('.label').textContent = `${tr(UI.contrast, s.lang)} · ${check.ok ? tr(UI.contrastOk, s.lang) : tr(UI.contrastWarn, s.lang)}`
  box.querySelector('.label').setAttribute('role', check.ok ? 'status' : 'alert')
  box.querySelectorAll('li').forEach((li, i) => { li.className = check.rows[i].ok ? 'ok' : 'bad'; li.querySelector('b').textContent = `${check.rows[i].ratio.toFixed(1)}:1` })
}

let editing = false
root.addEventListener('input', (e) => {
  const el = e.target
  const token = el.dataset?.themeToken
  if (!token) return
  if (!editing) { themes.mark(); editing = true }
  let val = el.value
  if (token === 'radius') { val = RADII[Number(val)]; root.querySelector('#out-tok-radius').textContent = `${val}px` }
  else if (token === 'scale') { val = Number(val); root.querySelector('#out-tok-scale').textContent = `${Math.round(val * 100)}%` }
  else if (['accent', 'bg', 'panel', 'text'].includes(token)) root.querySelector(`#hex-${token}`).textContent = val
  themes.preview({ [token]: val })
  for (const [k, v] of Object.entries(themeVars(themes.get().theme))) document.documentElement.style.setProperty(k, v)
  liveContrast()
})
root.addEventListener('change', (e) => {
  const el = e.target
  if (el.dataset?.themeToken) { editing = false; render(); return }
  switch (el.dataset?.action) {
    case 'scenario': setScenario(el.value); render(); break
    case 'mode': s.mode = el.value; render(); break
    case 'lang': s.lang = el.value; render(); break
    case 'dir': s.dir = el.value; render(); break
    case 'uat': s.uat = el.checked; render(); break
    case 'motion': s.reduceMotion = el.checked; render(); break
    default:
  }
})
root.addEventListener('submit', (e) => {
  e.preventDefault()
  const action = e.target.dataset?.action
  if (action === 'ask-form') { const text = root.querySelector('#ask-input').value.trim(); if (text) ask(text) }
})
root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]')
  if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT' || el.tagName === 'FORM') return
  const { action, id, text, box } = el.dataset
  switch (action) {
    case 'ask': ask(text, box); break
    case 'home': s.page = 'home'; s.reply = null; s.pinned = null; s.railOpen = false; render(); root.querySelector('#main')?.focus({ preventScroll: true }); break
    case 'menu': s.railOpen = !s.railOpen; render(); root.querySelector(s.railOpen ? '.rail-close' : '.menu-btn')?.focus(); break
    case 'copy-id': copy(id); break
    case 'prefs': s.page = 'preferences'; s.railOpen = false; focusHeading = true; render(); break
    case 'text-size': s.textSize = Number(el.dataset.value); render(); break
    case 'wz-pick': { const st = s.wizard.current(); const cur = s.wizard.answers[st.id]; s.wizard.answer(st.id, st.kind === 'check' && cur === el.dataset.value ? '' : el.dataset.value); s.wizardError = null; render(); break }
    case 'wz-next': step(() => { const r = s.wizard.next(); s.wizardError = r.ok ? null : r.error; if (!r.ok) focusHeading = false }); break
    case 'wz-back': step(() => { s.wizard.back(); s.wizardError = null }); break
    case 'wz-skip': step(() => { s.wizard.skip(); s.wizardError = null }); break
    case 'wz-edit': step(() => { s.wizard.goTo(el.dataset.id); s.wizardError = null }); break
    case 'wz-submit': step(() => { const r = s.wizard.submit(); s.wizardError = r.ok ? null : r.error; if (r.ok) s.runs.housing = true }); break
    case 'wz-later': s.wizard.saveForLater(); s.page = 'home'; s.wizardHelp = false; render(); root.querySelector('#main')?.focus({ preventScroll: true }); break
    case 'wz-done': s.page = 'home'; render(); root.querySelector('#main')?.focus({ preventScroll: true }); break
    case 'wz-help': s.wizardHelp = true; render(); break
    case 'wz-help-close': s.wizardHelp = false; render(); break
    case 'preset': themes.choosePreset(id); render(); break
    case 'lucky': themes.lucky(); render(); break
    case 'undo': themes.undo(); render(); break
    case 'reset-theme': themes.reset(); render(); break
    case 'explain': { const b = BOXES.find((x) => x.id === box); s.reply = { type: 'explain', text: `${tr(UI.explain, s.lang)}: ${tr(b.title, s.lang)}`, box }; s.pinned = null; render(); root.querySelector('[data-cid=ask-reply]')?.scrollIntoView({ block: 'nearest' }); break }
    case 'dismiss': s.reply = null; render(); root.querySelector('#ask-input')?.focus(); break
    case 'run': if (boxById(box)?.wizard) { startWizard(); break } s.runs[box] = true; render(); break
    case 'different': s.notes[box] = !s.notes[box]; render(); break
    default:
  }
})
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && s.railOpen) { s.railOpen = false; render(); root.querySelector('.menu-btn')?.focus() } })

if (params.get('wizard')) {
  s.wizard = createWizard()
  if (params.get('wizard') === 'review') for (const [id, v] of Object.entries({ sleep: 'early', guests: 'sometimes', tidy: '4', smoke: 'no', consent: 'yes', choice1: 'Forbes Hall', choice2: 'Oakland Hall' })) s.wizard.answer(id, v)
  s.wizard.goTo(params.get('wizard') === 'review' ? 9 : Number(params.get('wizard')) - 1)
}
if (params.get('preset')) themes.choosePreset(params.get('preset'))
if (/^\d+$/.test(params.get('lucky') || '')) themes.lucky(Number(params.get('lucky')))
render()
if (params.get('ask')) ask(params.get('ask'))
if (params.get('explain')) root.querySelector(`[data-action=explain][data-box="${params.get('explain')}"]`)?.click()
