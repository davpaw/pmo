#!/usr/bin/env node
// Applies the platform's database migrations to the Postgres named by HIGHERED_DATABASE_URL.
//
//   npm run platform:migrate
//
// Run it once before the first start and after an upgrade. The server never migrates by itself and refuses to start
// on a database that has not been migrated. It is safe to run again and while several servers are starting: each
// migration is applied once, under a lock. The connection string is read from the environment (or .env.local) and is
// never printed.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { migratePlatformDatabase } from '../src/storage-select.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
if (fs.existsSync(path.join(root, '.env.local'))) process.loadEnvFile(path.join(root, '.env.local'))

try {
  const { applied, total } = migratePlatformDatabase({ env: process.env })
  console.log(applied.length ? `Applied ${applied.length} of ${total} migrations: ${applied.join(', ')}.` : `The database is up to date (${total} migrations already applied).`)
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
