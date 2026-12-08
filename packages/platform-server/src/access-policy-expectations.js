/** Reviewed 7.4.8 outcomes. Never computed from runtime role/scoping tables or evaluator output. */
export const ACCESS_POLICY_EXPECTATIONS=Object.freeze([
 {name:'operations identity without grant',actor:'operator-1',stage:'missing',status:403},
 {name:'access administration identity without grant',actor:'access-1',stage:'missing',status:403},
 {name:'explicit institution administrator without workspace grant',actor:'admin-1',stage:'missing',status:403},
 {name:'operations receives the published operations task',actor:'operator-1',stage:'granted',status:200},
 {name:'another job does not inherit operations access',actor:'access-1',stage:'granted',status:403},
 {name:'institution administrator still needs the workspace grant',actor:'admin-1',stage:'granted',status:403},
 {name:'mixed-role explicit denial defeats an operations grant',actor:'operator-mixed',stage:'granted',status:403},
 {name:'unchanged operations credential loses access on revocation',actor:'operator-1',stage:'revoked',status:403},
])
