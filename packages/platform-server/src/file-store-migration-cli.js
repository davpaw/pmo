import path from 'node:path'
import { openPlatformStorage, DATABASE_URL_ENV } from './storage-select.js'
import { createAuditSigner } from './audit-signer.js'
import { FileStoreMigrationError, migratePilotFileStores } from './file-store-migration.js'
import { RecordKeyError, keyringFromEnvironment } from './record-encryption.js'

export const FILE_MIGRATION_HELP = `Copy a stopped pilot file-store snapshot to an empty, schema-migrated Postgres database.

Usage: npm --workspace @highered/platform-server run migrate:files -- --source <copy-directory> [--dry-run | --apply]

Relative source locations are resolved from the repository root.
Dry run is the default. Stop the pilot, back up its ledger/records/policy directories, and rehearse on that copy.
Run the existing platform schema migrations first. The target must be empty, or exactly match a previous import.
The source is read only. All target stores are copied and verified in one transaction; a conflict or error rolls back.
An identical rerun is a no-op. Never start either server while importing. Cut over only after verification succeeds.
HIGHERED_DATABASE_URL selects the destination (the existing setup-managed database credential).
For signed audit history, retain the original PLATFORM_AUDIT_HMAC_KEY; migration verifies without re-signing.
No credentials, student records or proposal content are printed. Keep the source backup for recovery.
`

/** Dependency injection keeps parsing, dry-run defaults, close paths and safe output testable without a live college. */
export const runFileStoreMigrationCli = ({ argv = [], env = process.env, root = process.cwd(), open = openPlatformStorage, out = console } = {}) => {
  if (argv.length === 1 && ['--help', '-h'].includes(argv[0])) { out.log(FILE_MIGRATION_HELP); return 0 }
  let sourceRoot
  let mode
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--source' && sourceRoot === undefined && argv[index + 1] && !argv[index + 1].startsWith('--')) sourceRoot = argv[++index]
    else if (['--apply', '--dry-run'].includes(arg) && !mode) mode = arg
    else { out.error('Invalid migration arguments. Use --help for usage.'); return 1 }
  }
  if (!sourceRoot || !String(env[DATABASE_URL_ENV] || '').trim()) {
    out.error('Provide --source and set HIGHERED_DATABASE_URL before migrating. Use --help for usage.')
    return 1
  }
  let handle
  try {
    const signer = env.PLATFORM_AUDIT_HMAC_KEY ? createAuditSigner(env.PLATFORM_AUDIT_HMAC_KEY) : null
    const keyring = keyringFromEnvironment(env)
    // Existing schema only: never creates or migrates the database during a dry run. Values are copied as stored, so
    // records sealed at rest stay sealed; the server seals any record still in clear when it next starts.
    handle = open({ env, root, recordEncryption: false })
    const report = migratePilotFileStores({ sourceRoot: path.resolve(root, sourceRoot), destination: handle.storage, dryRun: mode !== '--apply', signer, keyring })
    out.log(JSON.stringify(report, null, 2))
    return 0
  } catch (error) {
    out.error(error instanceof FileStoreMigrationError || error instanceof RecordKeyError ? `${error.code}: ${error.message}` : 'Migration failed. No successful import was reported. Check the connection, schema, permissions and audit signing key; no source data was changed.')
    return 1
  } finally {
    handle?.close()
  }
}
