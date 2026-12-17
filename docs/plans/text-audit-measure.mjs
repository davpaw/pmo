// Text audit measure (step 8.2.23). Read only: renders every role screen from fixture data and counts the words a person reads.
// Run from the repository root: node docs/plans/text-audit-measure.mjs > rows.json
import { pathToFileURL } from 'node:url'
import path from 'node:path'
const R = pathToFileURL(path.resolve(import.meta.dirname, '../../packages') + path.sep).href
const { createHost, renderAppHtml } = await import(R + 'ui-kernel/src/index.js')
const clock = () => new Date('2026-10-18T14:00:00Z')
const VOID = new Set(['input','br','img','hr','meta','link','source','wbr','col'])
const INLINE = new Set(['span','b','strong','em','i','a','code','small','time','bdi','abbr','mark','sub','sup','u'])
const SKIPTAG = new Set(['script','style','svg','template'])
const ent = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&rsquo;/g, "'").replace(/&[a-z#0-9]+;/g, ' ')
// Returns runs: {text, kind} where kind is the block ancestor type
function runs(htmlStr) {
  const re = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>|([^<]+)/g
  const stack = []; const out = []; let cur = null; let skipDepth = 0
  const flush = () => { if (cur && cur.text.trim()) out.push({ text: ent(cur.text).replace(/\s+/g, ' ').trim(), kind: cur.kind, cls: cur.cls }); cur = null }
  let m
  while ((m = re.exec(htmlStr))) {
    if (m[3] !== undefined) { if (skipDepth) continue; if (!cur) cur = { text: '', kind: stack.map(s => s.tag).reverse().find(t => !INLINE.has(t)) || 'div', cls: (stack.map(s => s.cls).reverse().find(Boolean) || ''), btn: stack.some(s => s.tag === 'button') }; cur.text += m[3]; continue }
    if (!m[1]) continue
    const tag = m[1].toLowerCase(); const closing = m[0][1] === '/'
    if (closing) {
      let i = stack.length - 1; while (i >= 0 && stack[i].tag !== tag) i--
      if (i < 0) continue
      const el = stack.splice(i)[0]
      if (el.skip) skipDepth--
      if (!INLINE.has(tag)) flush()
      continue
    }
    const cls = (/class="([^"]*)"/.exec(m[2]) || [])[1] || ''
    const dc = (/data-container="([^"]*)"/.exec(m[2]) || [])[1] || ''
    if (!INLINE.has(tag)) flush()
    if (VOID.has(tag) || m[0].endsWith('/>')) continue
    const skip = SKIPTAG.has(tag) || /\bask-first\b|\bproto-foot\b|\bds-demo-bar\b/.test(cls)
    stack.push({ tag, cls, dc, skip }); if (skip) skipDepth++
  }
  flush(); return out
}
const wc = (t) => t.split(/\s+/).filter(Boolean).length
const MODS = {
  'ui-admissions': ['admissionsModule'], 'ui-advisor': ['advisorModule'], 'ui-aid': ['aidModule'], 'ui-applicant': ['applicantModule'], 'ui-auditor': ['auditorModule'],
  'ui-campus': ['housingCoordinatorModule','diningManagerModule','parkingManagerModule','safetyResponderModule','eventsModeratorModule','studentAffairsModule'],
  'ui-catalog': ['catalogManagerModule','registrarCatalogModule'], 'ui-educator': ['educatorModule'], 'ui-executive': ['executiveModule'],
  'ui-money': ['aidReviewerModule','aidDirectorModule','accountsModule'], 'ui-operations': ['operationsModule'], 'ui-policy': ['policyModule'],
  'ui-programs': ['curriculumLeadModule','committeeModule','deanModule'], 'ui-recruiting': ['recruitingModule','enrollmentManagerModule','talentLeadModule'],
  'ui-registrar': ['registrarModule'], 'ui-reports': ['institutionalResearchModule','dataStewardModule'],
  'ui-scheduler': ['schedulerModule','registrarSchedulerModule'], 'ui-services': ['supportCoachModule','idOfficeModule','departmentAdminModule','accessAdminModule'],
  'ui-student': ['studentModule'], 'ui-workflow': ['workflowDesignerModule','workflowReviewerModule'],
}
const rows = []; const errs = []
for (const [pkg, names] of Object.entries(MODS)) {
  const mod = await import(R + pkg + '/src/index.js')
  for (const n of names) {
    try {
      const store = createHost({ modules: [mod[n]], clock })
      const roles = Object.keys(store.meta.routes)
      for (const role of roles) {
        const r = store.setRole(role); if (!r.ok) { errs.push(`${pkg}/${n}/${role}: setRole`); continue }
        for (const route of store.meta.routes[role]) {
          store.navigate(route.id)
          const out = renderAppHtml(store.getState(), store.meta)
          const i = out.indexOf('<main class="ds-main"'); const j = out.indexOf('</main>', i)
          const rs = runs(out.slice(i, j))
          const title = rs.find(x => /^h[12]$/.test(x.kind))?.text || ''
          let longCtl = 0, longLbl = 0, words = 0, prose = 0, proseBlocks = [], labels = 0, controls = 0, heads = 0, values = 0
          for (const x of rs) {
            const w = wc(x.text); words += w
            if (x.kind === 'button' || /\b(chip|ds-pill|ds-button)\b/.test(x.cls)) { controls += w; if (w > 4) longCtl++; continue }
            if (/^h[1-6]$/.test(x.kind)) { heads += w; continue }
            if (w >= 12) { prose += w; proseBlocks.push(x.text) } else if (x.kind === 'label' || x.kind === 'th' || x.kind === 'dt' || x.kind === 'summary') { labels += w; if (w > 4) longLbl++ }
            else values += w
          }
          rows.push({ pkg, module: n, role, route: route.id, label: route.label, title, words, prose, blocks: proseBlocks.length, heads, labels, controls, values, longCtl, longLbl, titleWords: wc(title), longest: proseBlocks.sort((a,b)=>b.length-a.length).slice(0,2).map(s => s.split(' ').slice(0, 8).join(' ')) })
        }
      }
    } catch (e) { errs.push(`${pkg}/${n}: ${String(e.message).slice(0, 120)}`) }
  }
}
console.log(JSON.stringify({ rows, errs }, null, 1))
