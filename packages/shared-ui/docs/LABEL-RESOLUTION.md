# Where labels, value labels and formats come from (decision 8.37.3)

Written 2026-12-08 for G-036: a surface does not hold literal field names, allowed values or formats.

## Decision

1. **Translated labels live in per-locale catalogs keyed by data dictionary ids**, not in dictionary entries and not in vocabulary entries.
   - Keys: `<entityId>.<attribute>.label`, `<entityId>.<attribute>.description`, `<vocabularyId>.<valueId>` for a value label.
   - Why not the dictionary entries: the dictionary is versioned and describes structure (`DATA_DICTIONARY_VERSION`, tightening and change classification). Putting wording in it would make every translation a dictionary change and tie the locale list to the schema.
   - Why not the vocabularies: a vocabulary entry is a code with synonyms for matching (`normaliseValue`); its display text varies by locale and by college, which is not its job.
2. **A college supplies its own labels in its own catalog**, with keys in its customer namespace (`x_<college>_...`) for its own entities and for attributes it adds to a delivered entity. A customer catalog may also override the wording of a delivered key for that college. A catalog never carries data values (G-014) and never changes a delivered id.
3. **Resolution order** for a key: the college catalog in the user's locale, the delivered catalog in the user's locale, then the same two in the language alone, then the same two in the default locale. If nothing matches, the helper returns the dictionary name made readable and reports the missing key so a test or a log can see it; it never renders blank.
4. **One helper, two functions**, in `packages/shared-ui`: `resolveLabel(catalogs, { id, kind, locale })` and `formatValue(type, value, { locale, currency, timeZone })`. Surfaces call them and do not format by hand. Formatting uses `Intl` and the existing `formatMoney` and date validators; the locale, currency, time zone and direction come from the person's preferences (8.37.2, 8.38.x).
5. **The catalog contract is in `src/contracts/label-catalog.js`** with its validator, so a catalog that names an unknown dictionary id, or a customer key outside its namespace, fails a test before it ships.

## What this does not decide

- How a college edits its catalog (an adapter in setup-orchestrator, G-031) is left to a later step once the contract exists.
- Right-to-left layout is a stylesheet matter and stays with the preference steps.

## Build steps this implies

- 8.37.4 adds the contract and the helpers.
- 8.37.5 moves the student module onto them as the proof surface.
