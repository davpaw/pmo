import { MAX_CUSTOM_MASKING_RULES } from '../../../src/contracts/ai-context.js'
import { maskingRulesFromDictionary } from '../../../src/contracts/data-dictionary.js'
import { createDictionaryStore } from './dictionary-store.js'

/**
 * The college's free-text masking rules, derived from the data dictionary it has published (step 7.10.48) and supplied to the
 * model gateway and the AI request minimizer (step 7.10.50).
 *
 * The delivered rules are always applied by the callers; these are additions. So anything that goes wrong here falls back to
 * "delivered rules only", never to no masking, and says so in `status()`:
 *   no dictionary yet            source delivered, reason no_dictionary
 *   the store cannot be read     source delivered, reason store_unavailable
 *   a pattern is unsafe          that attribute has no rule and is listed in `problems`; the rest still apply
 *   more than the bound          the first MAX rules apply, the rest are listed in `problems`
 * Rules refresh when the published dictionary's version changes, with no restart. Status holds names and counts, never a value.
 */
export const createMaskingRulesProvider = ({ storage, now = () => new Date().toISOString() } = {}) => {
  const store = storage ? createDictionaryStore({ storage }) : null
  let cache = { version: null, rules: [], status: { source: 'delivered', reason: storage ? 'no_dictionary' : 'no_store', dictionaryVersion: null, rules: 0, problems: [], checkedAt: null } }

  const refresh = () => {
    if (!store) return cache
    let doc
    try { doc = store.reload() } catch {
      // Keep what was applied before: a store that blips must not drop a college's rules; if there were none, delivered only.
      cache = { ...cache, healthy: cache.healthy ?? cache.status, status: { ...cache.status, source: cache.rules.length ? 'last-known' : 'delivered', reason: 'store_unavailable', checkedAt: now() } }
      return cache
    }
    const version = doc?.dictionary ? doc.version : null
    if (version !== null && version === cache.version) {
      // The store is back: report the dictionary's own status again, not the blip.
      if (cache.status.reason === 'store_unavailable') cache = { ...cache, status: cache.healthy ?? cache.status }
      return cache
    }
    if (!doc?.dictionary) {
      cache = { version: null, rules: [], status: { source: 'delivered', reason: 'no_dictionary', dictionaryVersion: null, rules: 0, problems: [], checkedAt: now() } }
      return cache
    }
    let derived
    try { derived = maskingRulesFromDictionary(doc.dictionary) } catch {
      cache = { version, rules: [], status: { source: 'delivered', reason: 'dictionary_unreadable', dictionaryVersion: version, rules: 0, problems: [], checkedAt: now() } }
      return cache
    }
    const problems = derived.problems.map((item) => ({ path: item.path, reason: item.reason }))
    const kept = derived.rules.slice(0, MAX_CUSTOM_MASKING_RULES)
    for (const rule of derived.rules.slice(MAX_CUSTOM_MASKING_RULES)) problems.push({ path: rule.id.replace(/^attribute:/, ''), reason: 'over_rule_limit' })
    const status = { source: kept.length ? 'dictionary' : 'delivered', reason: kept.length ? null : 'no_personal_data_patterns', dictionaryVersion: version, rules: kept.length, problems, checkedAt: now() }
    cache = { version, rules: kept, status, healthy: status }
    return cache
  }

  return Object.freeze({
    /** The rules to add to the delivered ones. Never throws. */
    rules: () => { try { return refresh().rules } catch { return [] } },
    /** What is applied and why, for an operator. No pattern text and no value. */
    status: () => { try { return { ...refresh().status, delivered: true } } catch { return { source: 'delivered', reason: 'error', rules: 0, problems: [], delivered: true } } },
  })
}
