#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runFileStoreMigrationCli } from '../src/file-store-migration-cli.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
try {
  if (fs.existsSync(path.join(root, '.env.local'))) process.loadEnvFile(path.join(root, '.env.local'))
  process.exitCode = runFileStoreMigrationCli({ argv: process.argv.slice(2), root })
} catch {
  console.error('Migration configuration could not be loaded. Check the local environment file; no data was imported.')
  process.exitCode = 1
}
