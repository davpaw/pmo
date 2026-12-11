/**
 * The sample appeal shown in the local demonstration, and the rules that apply to any appeal. The sample is invented;
 * no real student is described. Rules here are small and pure so the view, the actions and the tests share them.
 */
const DAY = 86400000

/** The sample appeal, with its deadline counted from the moment the demonstration starts. */
export const sampleAppeal = (nowIso) => Object.freeze({
  id: 'appeal-sample-1',
  student: 'Maya Okafor',
  type: 'changed-circumstances',
  reviewer: 'aid',
  preparedBy: 'aid-preparer',
  deadline: new Date(new Date(nowIso).getTime() + 10 * DAY).toISOString().slice(0, 10),
  statement: 'My family’s income dropped in March after a layoff. I am asking the college to look at this year’s income, not last year’s tax return.',
  award: Object.freeze({ original: 4000, proposed: 6500 }),
  evidence: Object.freeze([
    Object.freeze({ id: 'ev-layoff', label: 'Layoff letter from the employer', visibleTo: Object.freeze(['aid', 'aid-director']) }),
    Object.freeze({ id: 'ev-income', label: 'Pay statements, April to June', visibleTo: Object.freeze(['aid', 'aid-director']) }),
    Object.freeze({ id: 'ev-medical', label: 'Medical expense letter', visibleTo: Object.freeze(['aid-director']) }),
  ]),
  note: Object.freeze({
    claims: Object.freeze([
      Object.freeze({ text: 'A parent lost their job in March.', evidence: 'ev-layoff' }),
      Object.freeze({ text: 'Household income since April is lower than the tax return shows.', evidence: 'ev-income' }),
    ]),
    missing: Object.freeze(['Unemployment benefit statement']),
    rule: 'Professional judgment: income change after the tax year',
    draftReason: 'The layoff and the pay statements show lower current income. The grant is reviewed on this year’s income.',
  }),
  precedent: Object.freeze({ total: 7, approved: 5, declined: 2 }),
})

export const visibleTo = (item, role) => item.visibleTo.includes(role)
/** The person who prepared the original package may not decide its appeal. */
export const isIndependent = (appeal, role) => role !== appeal.preparedBy
export const daysLeft = (appeal, nowIso) => Math.round((Date.parse(appeal.deadline) - Date.parse(nowIso.slice(0, 10))) / DAY)
