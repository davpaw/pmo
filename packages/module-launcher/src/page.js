/**
 * The launcher page: static files served by the launcher itself, so a strict content security policy applies (no
 * inline script or style). The page builds every element with textContent, so nothing a module is called or prints
 * can become markup. The token comes from the address fragment, which is never sent to a server, and is removed from
 * the address bar once read.
 */
export const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Module launcher (localhost only)</title>
<link rel="stylesheet" href="/launcher.css">
</head>
<body>
<header>
  <h1>Module launcher</h1>
  <p class="note">Localhost only. It starts the commands recorded in the catalog; nothing else.</p>
  <input id="search" type="search" placeholder="Search modules" aria-label="Search modules" autocomplete="off">
</header>
<p id="message" role="status"></p>
<main id="grid"></main>
<aside id="log-panel" hidden><h2 id="log-title"></h2><pre id="log"></pre><button type="button" id="log-close">Close</button></aside>
<script src="/launcher.js" type="module"></script>
</body>
</html>
`

export const PAGE_CSS = `:root { color-scheme: light dark; --bg: #f6f7f9; --fg: #1b1f24; --card: #fff; --line: #d0d7de; --muted: #57606a; --ok: #1a7f37; --warn: #9a6700; --bad: #cf222e; --accent: #0969da; }
@media (prefers-color-scheme: dark) { :root { --bg: #0d1117; --fg: #e6edf3; --card: #161b22; --line: #30363d; --muted: #8b949e; --ok: #3fb950; --warn: #d29922; --bad: #f85149; --accent: #58a6ff; } }
* { box-sizing: border-box; }
body { margin: 0; font: 14px/1.4 system-ui, sans-serif; background: var(--bg); color: var(--fg); padding: 16px 20px 40px; }
header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 16px; }
h1 { font-size: 20px; margin: 0; }
.note { margin: 0; color: var(--muted); }
#search { margin-left: auto; padding: 6px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); color: var(--fg); min-width: 220px; }
#message { min-height: 1.4em; color: var(--bad); }
h2.group { font-size: 13px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); margin: 20px 0 8px; }
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
.tile { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; }
.tile.unavailable { opacity: .55; }
.icon { width: 56px; height: 56px; border-radius: 50%; border: 3px solid var(--line); display: grid; place-items: center; position: relative; }
.icon svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.icon .initials { position: absolute; bottom: -6px; right: -6px; background: var(--bg); border: 1px solid var(--line); border-radius: 8px; font-size: 10px; padding: 0 4px; color: var(--muted); }
.tile[data-state="running"] .icon { border-color: var(--ok); }
.tile[data-state="starting"] .icon { border-color: var(--warn); }
.tile[data-state="failed"] .icon { border-color: var(--bad); }
.tile[data-state="external"] .icon { border-color: var(--accent); }
.title { font-weight: 600; word-break: break-word; }
.state { font-size: 12px; color: var(--muted); }
.actions { display: flex; flex-wrap: wrap; gap: 4px; justify-content: center; }
button, a.button { font: inherit; font-size: 12px; padding: 3px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); color: var(--fg); cursor: pointer; text-decoration: none; }
button:disabled { opacity: .5; cursor: not-allowed; }
button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
#log-panel { position: fixed; right: 12px; bottom: 12px; width: min(640px, 92vw); max-height: 50vh; overflow: auto; background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; }
#log { white-space: pre-wrap; word-break: break-all; font: 12px/1.4 ui-monospace, monospace; margin: 8px 0; }
`

export const PAGE_JS = `const token = new URLSearchParams(location.hash.slice(1)).get('token') || ''
history.replaceState(null, '', location.pathname)
const grid = document.getElementById('grid')
const message = document.getElementById('message')
const search = document.getElementById('search')
const logPanel = document.getElementById('log-panel')
const SVG = 'http://www.w3.org/2000/svg'
const GLYPHS = {
  domain: 'M4 20V9l8-5 8 5v11M9 20v-6h6v6',
  shared: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  app: 'M4 5h16v14H4zM4 9h16',
  pilot: 'M3 11l18-8-8 18-2-8z',
  tooling: 'M14 6l4 4-9 9H5v-4zM13 7l4 4',
  platform: 'M4 6h16v5H4zM4 13h16v5H4zM8 8.5h.01M8 15.5h.01',
  service: 'M5 12a7 7 0 1 0 14 0 7 7 0 0 0-14 0M12 8v4l3 2',
  module: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
}
const glyphFor = (kind) => GLYPHS[kind] || (kind.startsWith('pilot') ? GLYPHS.pilot : GLYPHS.module)
const initialsOf = (title) => title.split(/[^A-Za-z0-9]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('')
const LABEL = { stopped: 'Stopped', starting: 'Starting...', running: 'Running', failed: 'Failed', external: 'Running elsewhere' }
let modules = []
const call = async (method, path) => {
  const response = await fetch(path, { method, headers: { 'x-launcher-token': token } })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error?.message || 'The request was refused.')
  return body
}
const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node }
const icon = (entry) => {
  const wrap = el('div', 'icon')
  const svg = document.createElementNS(SVG, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(SVG, 'path'); path.setAttribute('d', glyphFor(entry.kind)); svg.append(path)
  wrap.append(svg, el('span', 'initials', initialsOf(entry.title)))
  return wrap
}
const act = async (entry, action) => {
  message.textContent = ''
  try { await call('POST', '/api/modules/' + encodeURIComponent(entry.id) + '/' + action) } catch (error) { message.textContent = entry.title + ': ' + error.message }
  await refresh()
}
const showLog = async (entry) => {
  const { lines } = await call('GET', '/api/modules/' + encodeURIComponent(entry.id) + '/log')
  document.getElementById('log-title').textContent = entry.title + ' output'
  document.getElementById('log').textContent = lines.length ? lines.join('\\n') : 'No output yet.'
  logPanel.hidden = false
}
const tile = (entry) => {
  const node = el('article', 'tile' + (entry.startable ? '' : ' unavailable'))
  node.dataset.state = entry.state
  node.append(icon(entry), el('div', 'title', entry.title), el('div', 'state', LABEL[entry.state] || entry.state + (entry.port ? ' - port ' + entry.port : '')))
  const actions = el('div', 'actions')
  const button = (label, onClick, primary, disabled) => { const b = el('button', primary ? 'primary' : '', label); b.type = 'button'; b.disabled = Boolean(disabled); b.addEventListener('click', onClick); actions.append(b) }
  const live = entry.state === 'running' || entry.state === 'starting'
  if (live) button('Stop', () => act(entry, 'stop'))
  else button('Start', () => act(entry, 'start'), true, !entry.startable || entry.state === 'external')
  if (entry.url && (entry.state === 'running' || entry.state === 'external')) { const open = el('a', 'button', 'Open'); open.href = entry.url; open.target = '_blank'; open.rel = 'noopener noreferrer'; actions.append(open) }
  if (live || entry.state === 'failed') button('Log', () => showLog(entry))
  node.append(actions)
  return node
}
const render = () => {
  const q = search.value.trim().toLowerCase()
  const shown = modules.filter((entry) => !q || (entry.id + ' ' + entry.title).toLowerCase().includes(q))
  const groups = new Map()
  for (const entry of shown) { const key = entry.kind; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(entry) }
  grid.replaceChildren(...[...groups].flatMap(([kind, items]) => { const tiles = el('div', 'tiles'); tiles.append(...items.map(tile)); return [el('h2', 'group', kind), tiles] }))
}
const refresh = async () => {
  if (!token) { message.textContent = 'Open the address the launcher printed in the terminal; it carries the token.'; return }
  try { modules = (await call('GET', '/api/modules')).modules; render() } catch (error) { message.textContent = error.message }
}
search.addEventListener('input', render)
document.getElementById('log-close').addEventListener('click', () => { logPanel.hidden = true })
refresh()
setInterval(refresh, 2000)
`
