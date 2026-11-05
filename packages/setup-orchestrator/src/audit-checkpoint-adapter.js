/**
 * The audit checkpoint: where the newest position of the audit ledger is kept outside the ledger, so a ledger cut back to
 * an earlier state is refused at start. Setup records the location (a path, not a secret), who may rewrite or truncate
 * it, and the recovery step. The server only ever appends to the file; it never rewrites it and never recovers on its
 * own.
 *
 * A deployment sets PLATFORM_AUDIT_CHECKPOINT_FILE to the recorded absolute path. It must be outside the data directory,
 * and the server account should be able to append to it but not rewrite it. Outside local mode (NODE_ENV "production", or
 * a PLATFORM_HOST that is not loopback) the server does not start without it; in local mode a missing path only warns.
 *
 * Checkpoints are signed with the audit signing key when there is one, so the audit key's rotation guide applies to them
 * as well.
 */
export const AUDIT_CHECKPOINT_PROMPTS = Object.freeze({
  location: 'audit_checkpoint_location',
  rewriter: 'audit_checkpoint_rewriter',
})

export const AUDIT_CHECKPOINT_ENV = Object.freeze({
  PLATFORM_AUDIT_CHECKPOINT_FILE: AUDIT_CHECKPOINT_PROMPTS.location,
})

/** What the operator does when the ledger and its checkpoint disagree; stated with the installation. */
export const AUDIT_CHECKPOINT_RECOVERY = 'The server refuses to start when the audit ledger is shorter than, or differs from, its checkpoint, and prints why. '
  + 'Restore the audit ledger from a backup that still contains the checkpointed entry, then start again. '
  + 'If the ledger is deliberately an older copy, or the checkpoint record is wrong, the person named as able to rewrite the checkpoint location records the decision and moves the checkpoint file aside; the next start begins a new checkpoint chain from the ledger as it is. The server does not do this itself.'

/** What the server does with the setting, stated with the installation so whoever runs it later knows. */
export const AUDIT_CHECKPOINT_ROUTINE = 'Outside local mode (NODE_ENV production, or a PLATFORM_HOST that is not loopback) the server refuses to start without PLATFORM_AUDIT_CHECKPOINT_FILE. '
  + 'A relative path, or one inside the data directory, is refused in every mode. In local mode a missing path only warns. '
  + 'The server appends a checkpoint after audit entries are written and only ever appends; the server account should not be able to rewrite or truncate the file. '
  + 'Back the file up apart from the data directory and from the ledger backups, so a restored ledger can be compared with the checkpoint it came from.'

const ABSOLUTE_PATH = /^(\/|[A-Za-z]:[\\/])/

export const auditCheckpointSetupAdapter = {
  id: 'audit-checkpoint',
  title: 'Audit checkpoint location',
  /** Reports whether the setting is present, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    const present = String(env.PLATFORM_AUDIT_CHECKPOINT_FILE ?? '').trim() !== ''
    return {
      detections: { auditCheckpointPresent: present },
      suggestions: present ? [] : ['PLATFORM_AUDIT_CHECKPOINT_FILE is not set here. That is allowed on a developer machine, but the server will not start in production without it.'],
    }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    return [
      ...(answers[AUDIT_CHECKPOINT_PROMPTS.location] ? [] : [{
        id: AUDIT_CHECKPOINT_PROMPTS.location,
        label: 'Where is the audit checkpoint file kept? Give an absolute path outside the data directory, on storage the server account can append to but not rewrite.',
        kind: 'text',
        required: true,
        placeholder: '/mnt/audit-anchor/northstar/audit-checkpoints.jsonl',
      }]),
      ...(answers[AUDIT_CHECKPOINT_PROMPTS.rewriter] ? [] : [{
        id: AUDIT_CHECKPOINT_PROMPTS.rewriter,
        label: 'Who may rewrite or truncate that location? Name a role or team that is not the server account.',
        kind: 'text',
        required: true,
        placeholder: 'Platform operations, with a second person approving',
      }]),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return {
      location: String(answers[AUDIT_CHECKPOINT_PROMPTS.location] || '').trim(),
      rewriter: String(answers[AUDIT_CHECKPOINT_PROMPTS.rewriter] || '').trim(),
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['audit-checkpoint'] || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        requiredOutsideLocalMode: true,
        location: config.location,
        mayRewrite: config.rewriter,
        startupRoutine: AUDIT_CHECKPOINT_ROUTINE,
        recovery: AUDIT_CHECKPOINT_RECOVERY,
        signedWith: 'the audit signing key (audit-signing), when one is set',
        envKeys: Object.keys(AUDIT_CHECKPOINT_ENV),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['audit-checkpoint'] || this.buildConfig(run)
    const findings = []
    if (!ABSOLUTE_PATH.test(config.location)) findings.push('Audit checkpoint location must be an absolute path')
    if (!config.rewriter) findings.push('Say who may rewrite or truncate the audit checkpoint location')
    return findings
  },
}
