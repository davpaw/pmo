/** Seeded, deterministic random numbers. The same seed always produces the same dataset. */

const hashSeed = (value) => {
  let hash = 2166136261
  for (const ch of String(value)) {
    hash ^= ch.codePointAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export const createRandom = (seed = 1) => {
  let state = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed)
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (min, max) => min + Math.floor(next() * (max - min + 1))
  const pick = (list) => list[Math.floor(next() * list.length)]
  const chance = (probability) => next() < probability
  const shuffle = (list) => {
    const copy = [...list]
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]]
    }
    return copy
  }
  const sample = (list, count) => shuffle(list).slice(0, count)
  /** Picks by weight: weighted([['a', 3], ['b', 1]]) returns 'a' three times as often. */
  const weighted = (pairs) => {
    const total = pairs.reduce((sum, [, weight]) => sum + weight, 0)
    let roll = next() * total
    for (const [value, weight] of pairs) {
      roll -= weight
      if (roll < 0) return value
    }
    return pairs[pairs.length - 1][0]
  }
  /** Roughly bell-shaped value between min and max. */
  const bell = (min, max) => min + (next() + next() + next()) / 3 * (max - min)
  return { next, int, pick, chance, shuffle, sample, weighted, bell, fork: (label) => createRandom(`${state}:${label}`) }
}

export const pad = (value, width) => String(value).padStart(width, '0')
