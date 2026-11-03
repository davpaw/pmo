/** Both brief consumers use the same generated design gap records. */
export const moduleGaps = (catalog) => (catalog.modules ?? []).filter((m) => m.design).map((m) => ({
  moduleId: m.gateway.domainId,
  packageDir: m.id,
  gaps: m.design.gapRecords ?? [],
}))
