import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { execFileSync, spawnSync } from 'node:child_process'
import { ALPHA_TOOLING, BETA_DROPPED, BETA_FILES, BETA_ROOT_FILES, BETA_TEMPLATE, ROOT, extractBeta, keepScript, leftoverPilot, planFiles, renamePath, renameText, scanForSecrets } from './extract-beta.mjs'

const temp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `extract-beta-${name}-`))
const listing = (dir) => execFileSync('git', ['ls-files', '-z'], { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean)

test('pilot becomes module in text and paths, and nothing else changes', () => {
  assert.equal(renameText('Pilot module: the admissions experience.'), 'Module: the admissions experience.')
  assert.equal(renameText('a pilot module plugs into the pilot shell'), 'a module plugs into the shell')
  assert.equal(renameText('maturity is pilot-grade'), 'maturity is beta-grade')
  assert.equal(renameText('const pilotPackage = m.pilotPackage; pilotPages'), 'const uiPackage = m.uiPackage; uiPages')
  assert.equal(renameText('renderHealthPilot(PILOT_ROLES) inPilot pilotRoles'), 'renderHealthModule(MODULE_ROLES) inModule moduleRoles')
  assert.equal(renameText('copilots and Copilot-free'), 'copilots and Copilot-free'.replace('Copilot', 'Copilot'), 'a word that merely contains the letters is left alone')
  assert.equal(renamePath('src/contracts/pilot-roles.test.js'), 'src/contracts/module-roles.test.js')
  assert.equal(renamePath('packages/student-health/src/pilot-data.js'), 'packages/student-health/src/module-data.js')
  assert.equal(leftoverPilot(renameText('Pilot pilot PILOT x-pilot-y copilot')), 0)
  assert.equal(leftoverPilot('a pilot'), 1)
  assert.equal(leftoverPilot('copilot'), 0)
})

test('a root script is kept only when everything it runs comes over', () => {
  const have = (p) => ['scripts/serve-platform.mjs', 'packages/pmo/scripts/pmo.mjs', 'vite.config.js'].includes(p) || p === 'scripts'
  const ctx = { has: have, workspaces: new Set(['@highered/pmo']) }
  assert.equal(keepScript('node scripts/serve-platform.mjs', ctx), true)
  assert.equal(keepScript('PLATFORM_DEMONSTRATION_DATA=true npm run platform:serve', ctx), true)
  assert.equal(keepScript('node scripts/serve-demo.mjs', ctx), false)
  assert.equal(keepScript('./scripts/start.sh', ctx), false)
  assert.equal(keepScript('npm --workspace @highered/pmo run dev', ctx), true)
  assert.equal(keepScript('npm --workspace @highered/student-portal run dev', ctx), false)
  assert.equal(keepScript('vite', { ...ctx, has: (p) => p !== 'vite.config.js' }), false)
  assert.equal(keepScript('vite', ctx), true)
})

test('the secrets scan names the file and the kind, never the value, and a header alone is not a key', () => {
  const body = 'A'.repeat(70)
  const files = { 'a.js': `const k = "-----BEGIN PRIVATE KEY-----\\n${body}\\n"`.replace('\\n', '\n'), 'b.js': "expect(refuse('-----BEGIN PRIVATE KEY-----'))", 'c.js': 'const t = "ghp_' + 'a'.repeat(36) + '"', 'd.js': 'const ok = "nothing here"', 'e.png': 'AKIAABCDEFGHIJKLMNOP' }
  const hits = scanForSecrets(Object.keys(files), (f) => files[f])
  assert.deepEqual(hits.map((hit) => `${hit.file}:${hit.name}`).sort(), ['a.js:private key', 'c.js:GitHub token'])
  assert.ok(!JSON.stringify(hits).includes(body))
})

test('only core files come over, minus excludes and the alpha tooling', () => {
  const manifest = { entries: [{ path: 'a', class: 'core', exclude: ['a/old'] }, { path: 'b', class: 'alpha-only' }, { path: 'c', class: 'removed' }, { path: 'scripts', class: 'core' }] }
  const files = ['a/x.js', 'a/old/y.js', 'b/z.js', 'c/w.js', 'scripts/keep.mjs', ...ALPHA_TOOLING]
  assert.deepEqual(planFiles({ manifest, files }), ['a/x.js', 'scripts/keep.mjs'])
})

test('the output must be outside this repository, empty, and absent of the repository itself', () => {
  assert.throws(() => extractBeta({ out: path.join(ROOT, 'beta-out') }), /outside this repository/)
  assert.throws(() => extractBeta({ out: path.dirname(ROOT) }), /outside this repository|not empty/)
  const dir = temp('full'); fs.writeFileSync(path.join(dir, 'x'), '1')
  assert.throws(() => extractBeta({ out: dir }), /not empty/)
  assert.throws(() => extractBeta({}), /output directory/)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('the real extraction is clean, whole and the same every time', { timeout: 900000 }, (t) => {
  const one = temp('one'), two = temp('two')
  t.after(() => { fs.rmSync(one, { recursive: true, force: true }); fs.rmSync(two, { recursive: true, force: true }) })
  fs.rmSync(one, { recursive: true }); fs.rmSync(two, { recursive: true })
  const a = extractBeta({ out: one })
  const b = extractBeta({ out: two })
  assert.equal(a.tree, b.tree, 'the same alpha commit gives the same tree')
  assert.equal(a.commit, b.commit)
  const files = listing(one)
  assert.equal(execFileSync('git', ['rev-list', '--count', 'HEAD'], { cwd: one, encoding: 'utf8' }).trim(), '1', 'one initial commit')
  // what must not be there
  for (const file of files) {
    assert.doesNotMatch(file, /(^|\/)(dist|node_modules)\//, file)
    assert.doesNotMatch(file, /pilot/i, file)
  }
  for (const file of ['.env', 'integrity.lock.json', 'index.html', 'features.html', 'ai.html', 'platform.html', 'policy.html', 'workflow.html', 'integration.html', 'demo.html', 'vite.config.js', 'package-lock.json', ...ALPHA_TOOLING, 'packages/pmo/data/archive', 'docs/plans']) assert.ok(!files.some((f) => f === file || f.startsWith(`${file}/`)), `${file} must not come over`)
  for (const name of ['ui-prototype', 'suite-showcase', 'student-portal', 'student-shell', 'module-launcher']) assert.ok(!files.some((f) => f.startsWith(`packages/${name}/`)), `${name} must not come over`)
  // what must be there
  for (const file of ['packages/platform-server/src/login-page.js', 'packages/ui-kernel/src/shell.js', 'packages/ui-registrar/package.json', 'packages/admissions/package.json', 'src/contracts/module-roles.js', 'packages/student-health/src/module-data.js', 'scripts/serve-platform.mjs', 'deploy/platform/start.mjs', 'Dockerfile']) assert.ok(files.includes(file), `${file} must come over`)
  assert.ok(!files.includes('src/contracts/pilot-roles.js'))
  // no module imports something that is not there
  const present = new Set(files)
  const workspaces = new Set(files.filter((f) => /^packages\/[^/]+\/package\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(one, f), 'utf8')).name))
  for (const f of files.filter((x) => /^packages\/[^/]+\/package\.json$/.test(x))) for (const dep of Object.keys({ ...JSON.parse(fs.readFileSync(path.join(one, f), 'utf8')).dependencies, ...JSON.parse(fs.readFileSync(path.join(one, f), 'utf8')).devDependencies })) if (dep.startsWith('@highered/')) assert.ok(workspaces.has(dep), `${f} depends on ${dep}, which did not come over`)
  const root = JSON.parse(fs.readFileSync(path.join(one, 'package.json'), 'utf8'))
  assert.ok(!('@highered/student-shell' in (root.dependencies ?? {})))
  for (const [name, command] of Object.entries(root.scripts)) for (const m of command.matchAll(/(?:^|\s)((?:scripts|packages|deploy)\/[\w./-]+)/g)) assert.ok(present.has(m[1]) || [...present].some((p) => p.startsWith(`${m[1]}/`)), `script ${name} runs ${m[1]}, which did not come over`)
  assert.ok(!/student-portal|ui-prototype|suite-showcase/.test(fs.readFileSync(path.join(one, 'packages/shared-ui/package.json'), 'utf8')))
  assert.ok(!/student-portal|ui-prototype/.test(fs.readFileSync(path.join(one, 'packages/shared-ui/src/render-safety.test.js'), 'utf8').match(/const WEB_SURFACES = \[[^\]]*\]/)[0]))
  const ignore = fs.readFileSync(path.join(one, '.gitleaksignore'), 'utf8').split('\n').filter((line) => line && !line.startsWith('#'))
  for (const line of ignore) assert.ok(present.has(line.split(':')[1]), `.gitleaksignore names ${line.split(':')[1]}, which did not come over`)
  const plan = JSON.parse(fs.readFileSync(path.join(one, 'packages/pmo/data/plan.json'), 'utf8'))
  const ids = plan.workstreams.flatMap((w) => w.epics.flatMap((e) => e.steps.map((step) => step.id)))
  assert.deepEqual(ids, ['1.1.1', '1.1.2'], 'the beta plan starts with beta steps and none of alpha\'s history')
  assert.ok(!files.some((f) => f.startsWith('packages/pmo/data/archive')), 'no alpha plan archive')
  const guardrails = JSON.parse(fs.readFileSync(path.join(one, 'packages/pmo/data/guardrails.json'), 'utf8')).rules
  for (const rule of guardrails) if (rule.enforcement?.ref) assert.ok(present.has(rule.enforcement.ref) || files.some((f) => f.startsWith(`${rule.enforcement.ref}/`)), `${rule.id} is enforced by ${rule.enforcement.ref}, which did not come over`)
  const catalog = JSON.parse(fs.readFileSync(path.join(one, 'packages/pmo/data/catalog.generated.json'), 'utf8'))
  assert.ok(!JSON.stringify(catalog).includes('student-portal'), 'the catalog describes the beta only')
  for (const name of BETA_ROOT_FILES) {
    assert.ok(files.includes(name), `${name} is installed at the root`)
    assert.ok(fs.statSync(path.join(one, name)).mode & 0o100, `${name} is executable`)
  }
  assert.ok(!files.some((f) => f.startsWith(`${BETA_TEMPLATE}/`)), 'the templates are installed at the root, not copied as they are')
  // the open-source files are the beta's own, not alpha's
  for (const dest of Object.keys(BETA_FILES)) assert.ok(files.includes(dest), `${dest} is written`)
  for (const dest of BETA_DROPPED) assert.ok(!files.includes(dest), `${dest} stays in alpha`)
  const readme = fs.readFileSync(path.join(one, 'README.md'), 'utf8')
  assert.match(readme, /\.\/start\.sh/)
  assert.match(readme, /v1\/platform\/auth\/sign-in/)
  assert.ok(!/HigherEd Portal|alpha/i.test(readme), 'the README describes the beta')
  assert.match(fs.readFileSync(path.join(one, 'LICENSE'), 'utf8'), /Apache License\s+Version 2\.0/)
  assert.match(fs.readFileSync(path.join(one, 'NOTICE'), 'utf8'), /Apache License, Version 2\.0/)
  for (const link of readme.matchAll(/`((?:docs|packages|src|scripts)\/[\w./<>-]+)`/g)) if (!/[<>]/.test(link[1])) assert.ok(files.some((f) => f === link[1] || f.startsWith(`${link[1]}/`)), `the README names ${link[1]}, which is not in the tree`)
  const ci = fs.readFileSync(path.join(one, '.github/workflows/ci.yml'), 'utf8')
  assert.match(ci, /test-groups\.mjs run/)
  assert.ok(files.includes('.github/workflows/secret-scan.yml'))
  for (const line of fs.readFileSync(path.join(one, '.env.example'), 'utf8').split('\n')) assert.ok(!/(KEY|TOKEN|SECRET|PASSWORD)=\S/.test(line), '.env.example holds names, not values')
  for (const f of files.filter((x) => /(^|\/)package\.json$/.test(x) && !x.includes('node_modules'))) assert.notEqual(JSON.parse(fs.readFileSync(path.join(one, f), 'utf8')).license, 'UNLICENSED', `${f} carries the beta licence`)
  const gitleaksConfig = fs.readFileSync(path.join(one, '.gitleaks.toml'), 'utf8')
  const allowed = [...gitleaksConfig.matchAll(/paths = \['''\^([^']+)\$'''\]/g)].map((m) => m[1].replace(/\\\./g, '.'))
  assert.ok(allowed.length >= 4, 'the beta secret scan names the fixtures it allows')
  for (const file of allowed) assert.ok(files.includes(file), `.gitleaks.toml allows ${file}, which did not come over`)
  assert.ok(!/cache:\s*npm/.test(ci), 'the beta has no lock file, so CI must not ask setup-node to cache from one')
  const security = fs.readFileSync(path.join(one, 'SECURITY.md'), 'utf8')
  assert.match(security, /private vulnerability reporting/i)
  assert.match(security, /while it is private/i)
  assert.equal(root.scripts.start, './start.sh')
  assert.equal(root.scripts.stop, './stop.sh')
  assert.match(fs.readFileSync(path.join(one, '.gitignore'), 'utf8'), /^\.run$/m)
  assert.match(execFileSync('git', ['log', '-1', '--format=%an %ae'], { cwd: one, encoding: 'utf8' }), /HigherEd beta@highered\.invalid/)
})

const freePort = () => new Promise((resolve) => { const server = net.createServer(); server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)) }) })
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

test('start.sh serves the login page and stop.sh ends only what start recorded, twice over', { timeout: 180000 }, async (t) => {
  const dir = temp('run')
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const name of BETA_ROOT_FILES) { fs.copyFileSync(path.join(ROOT, BETA_TEMPLATE, name), path.join(dir, name)); fs.chmodSync(path.join(dir, name), 0o755) }
  for (const name of ['scripts', 'packages', 'src', 'node_modules']) fs.symlinkSync(path.join(ROOT, name), path.join(dir, name))
  const port = await freePort()
  const env = { ...process.env, PLATFORM_PORT: String(port), PLATFORM_DATA_DIR: path.join(dir, 'data'), BETA_WEB: 'off' }
  delete env.PLATFORM_OIDC_ISSUER
  const run = (script) => spawnSync(path.join(dir, script), { cwd: dir, env, encoding: 'utf8' })
  // a process the scripts did not start, which stop must never touch
  const bystander = spawnSync('node', ['-e', 'const c=require("child_process").spawn("sleep",["60"],{detached:true,stdio:"ignore"});c.unref();console.log(c.pid)'], { encoding: 'utf8' })
  const bystanderPid = Number(bystander.stdout.trim())
  t.after(() => { try { process.kill(bystanderPid) } catch {} ; run('stop.sh') })

  const started = run('start.sh')
  assert.equal(started.status, 0, started.stderr + started.stdout)
  const url = `http://127.0.0.1:${port}/v1/platform/auth/sign-in`
  assert.ok(started.stdout.includes(url), 'it prints the login page address')
  const page = await fetch(url)
  assert.equal(page.status, 200)
  assert.match(await page.text(), /<html/i)
  const recorded = fs.readFileSync(path.join(dir, '.run', 'beta.pids'), 'utf8').trim().split('\n').map((line) => Number(line.split('|')[0]))
  assert.equal(recorded.length, 1)
  assert.ok(alive(recorded[0]))
  assert.notEqual(run('start.sh').status, 0, 'a second start refuses while the first runs')

  const stopped = run('stop.sh')
  assert.equal(stopped.status, 0, stopped.stderr)
  assert.match(stopped.stdout, /platform API \(pid \d+\): stopped/)
  assert.ok(!alive(recorded[0]))
  assert.ok(!fs.existsSync(path.join(dir, '.run', 'beta.pids')))
  await assert.rejects(fetch(url), 'the port is free again')
  assert.match(run('stop.sh').stdout, /Nothing to stop/)
  assert.equal(run('stop.sh').status, 0, 'safe to run twice')
  assert.ok(alive(bystanderPid), 'a process it did not start is left alone')

  // a recorded pid that now belongs to another program is not killed
  fs.mkdirSync(path.join(dir, '.run'), { recursive: true })
  fs.writeFileSync(path.join(dir, '.run', 'beta.pids'), `${bystanderPid}|platform API|Thu Jan  1 00:00:00 1970\n`)
  assert.match(run('stop.sh').stdout, /left alone/)
  assert.ok(alive(bystanderPid))
})
