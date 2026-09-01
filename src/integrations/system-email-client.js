export const getSystemEmailRuntimeConfig = ({ env = import.meta.env || {} } = {}) => {
  const mailbox = String(env.VITE_SYSTEM_EMAIL_ACCOUNT || env.SYSTEM_EMAIL_ACCOUNT || 'aid-decisions@campus.example').trim()
  const enabled = String(env.VITE_SYSTEM_EMAIL_ENABLED || env.SYSTEM_EMAIL_ENABLED || 'true').toLowerCase() === 'true'
  const pollingIntervalMinutes = Number(env.VITE_SYSTEM_EMAIL_POLL_INTERVAL_MINUTES || env.SYSTEM_EMAIL_POLL_INTERVAL_MINUTES || 5)
  const provider = String(env.VITE_SYSTEM_EMAIL_PROVIDER || env.SYSTEM_EMAIL_PROVIDER || 'mock-mailbox').trim()

  return {
    enabled,
    mode: enabled && mailbox ? 'live' : 'mock',
    mailbox,
    provider,
    pollingIntervalMinutes: Number.isFinite(pollingIntervalMinutes) && pollingIntervalMinutes > 0 ? pollingIntervalMinutes : 5,
    inboxEndpoint: mailbox ? `mailbox://${mailbox}` : 'mailbox://system-inbox',
    secureDelivery: true,
  }
}

export const parseSystemDecisionEmail = ({
  from = '',
  subject = '',
  body = '',
  studentId = '',
} = {}) => {
  const combined = [subject, body].join('\n').toLowerCase()
  const isAccepted = /accept(ed|ance)|approved|awarded|eligible/.test(combined)
  const isDenied = /denied|declined|not eligible|rejected|unavailable/.test(combined)
  const normalizedDecision = isAccepted ? 'accepted' : isDenied ? 'denied' : 'unknown'
  const awardMatch = String(body || '').match(/\$\s?([0-9][0-9,]*(?:\.\d{2})?)/)
  const awardAmount = awardMatch ? Number(String(awardMatch[1]).replace(/[,]/g, '')) : null

  const summary = normalizedDecision === 'accepted'
    ? `Aid decision accepted for ${studentId || 'student record'}: award notified via internal system email.`
    : normalizedDecision === 'denied'
      ? `Aid decision denied for ${studentId || 'student record'}: institutional email flagged a negative decision.`
      : `Aid decision email received for ${studentId || 'student record'} but no accepted or denied outcome was detected.`

  return {
    sender: String(from || '').trim(),
    studentId: String(studentId || '').trim(),
    decision: normalizedDecision,
    awardAmount,
    summary,
    subject: String(subject || '').trim(),
    source: 'internal_system_email',
  }
}

export const applyAidDecisionToStudentRecord = ({
  student = {},
  inboundEmail = {},
} = {}) => {
  const parsed = parseSystemDecisionEmail(inboundEmail)
  const normalizedStudent = {
    ...student,
    status: {
      ...(student.status || {}),
      financialAid: parsed.decision === 'accepted' ? 'Accepted' : parsed.decision === 'denied' ? 'Denied' : (student.status?.financialAid || 'Pending'),
      aidDecisionUpdatedAt: new Date().toISOString(),
      aidDecisionSummary: parsed.summary,
      aidAwardAmount: parsed.awardAmount ?? student.status?.aidAwardAmount ?? null,
    },
  }

  const portalMessage = {
    id: `aid-decision-${normalizedStudent.id || 'student'}-${Date.now()}`,
    source: 'Financial aid',
    subject: `Aid decision ${parsed.decision === 'accepted' ? 'accepted' : parsed.decision === 'denied' ? 'denied' : 'updated'}`,
    preview: parsed.summary,
    sentAt: new Date().toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }),
    unread: 1,
    channel: 'financial-aid',
    actionRequired: parsed.decision === 'accepted' ? 'Review your award and next steps.' : parsed.decision === 'denied' ? 'Follow up with the aid office for review options.' : 'Review your aid status in the portal.',
  }

  return {
    applied: parsed.decision === 'accepted' || parsed.decision === 'denied',
    parsed,
    updatedStudent: normalizedStudent,
    portalMessage,
  }
}

export const pollSystemDecisionInbox = ({
  emails = [],
  student = {},
} = {}) => {
  const applied = emails
    .map((message) => applyAidDecisionToStudentRecord({ student, inboundEmail: message }))
    .filter((result) => result.applied)

  return {
    config: getSystemEmailRuntimeConfig(),
    processedCount: applied.length,
    results: applied,
  }
}
