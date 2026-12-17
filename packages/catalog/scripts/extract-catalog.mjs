#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { extractCatalog } from '../src/extraction/run.js'

const options = {}
const names = { '--profile': 'profilePath', '--source': 'source', '--out': 'outputDir', '--replay': 'replayDir' }
try {
  const args = process.argv.slice(2)
  if (args.includes('--help')) {
    console.log('CCAC: npm --workspace @highered/catalog run extract -- --out NEW_DIRECTORY\nDownload/file: --profile PROFILE.json --source URL_OR_PATH --out NEW_DIRECTORY\nOffline: --replay CAPTURE_DIRECTORY --out NEW_DIRECTORY\nExit 0: acquired/staged; 2: partial/rejected/conflicting source; 3: document review required. Never publishes.')
  } else {
    for (let i = 0; i < args.length; i += 2) {
      if (!names[args[i]] || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`Invalid argument ${args[i]}; use --help`)
      options[names[args[i]]] = args[i + 1]
    }
    if (options.profilePath) options.profile = JSON.parse(await readFile(options.profilePath, 'utf8'))
    const result = await extractCatalog(options)
    console.log(JSON.stringify({ status: result.manifest.status, outputDir: options.outputDir, ...result.manifest.summary }, null, 2))
    process.exitCode = result.exitCode
  }
} catch (error) { console.error(`Catalog extraction: ${error.message}`); process.exitCode = 1 }
