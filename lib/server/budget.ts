import { unstable_cache } from 'next/cache'

// Chosen on 2026-12-27 by reading the same 8 games from four writers: docs/BOARD.md.
export const STORY_MODEL = 'claude-sonnet-5-6'
// Thinking counts here. Both drafts of a story together used under 2,000 in that test.
export const MAX_OUTPUT_TOKENS = 3_000
// Planning figure, not enforced here. A retry that resends a full-length draft can go over it.
export const MAX_INPUT_TOKENS = 6_000

// Dollars per million tokens, which is also micro-dollars per token.
const INPUT_PRICE = 2
const OUTPUT_PRICE = 10
export const CALL_COST_USD = (MAX_INPUT_TOKENS * INPUT_PRICE + MAX_OUTPUT_TOKENS * OUTPUT_PRICE) / 1e6

const DEFAULT_MONTHLY_USD = 8
const MAX_MONTHLY_USD = 10
const DAYS = 31
// Calls one instance may make in a day without proof that the shared count works.
const UNSHARED_CALLS = 5
// Slots tried per call. Low, so few simultaneous callers can meet on the last free slot.
const PROBES = 8

// SWANTAIL_MONTHLY_BUDGET_USD can lower the budget; 0, or anything unreadable, turns the model off.
export function dailyCalls(setting = process.env.SWANTAIL_MONTHLY_BUDGET_USD): number {
  const asked = setting?.trim() ? Number(setting) : DEFAULT_MONTHLY_USD
  if (!(asked > 0)) return 0
  return Math.floor(Math.min(asked, MAX_MONTHLY_USD) / DAYS / CALL_COST_USD)
}

export type SlotStore = {
  // Takes the slot; false if somebody already had it.
  claim(day: string, slot: number): Promise<boolean>
  isTaken(day: string, slot: number): Promise<boolean>
}

type Day = { day: string; used: number; seen: Set<number>; firstClaim: number | null }

// Two layers: an exact count for this instance, and numbered daily slots shared
// between instances. The shared layer is approximate, because the cache has no
// atomic claim: simultaneous callers can take the same slot and both proceed.
// The hard limit is the one set in the Claude Console.
export function createBudget(store: SlotStore, limit: () => number = dailyCalls, random = Math.random) {
  let current: Day = { day: '', used: 0, seen: new Set(), firstClaim: null }

  async function takeSlot(state: Day, cap: number, allowUnshared: boolean): Promise<boolean> {
    try {
      // A broken cache looks like an empty one, so check that our own claim is still there.
      if (!allowUnshared && (state.firstClaim === null || !await store.isTaken(state.day, state.firstClaim))) {
        return false
      }
      for (let probe = 0; probe < PROBES; probe += 1) {
        const open = Array.from({ length: cap }, (_, slot) => slot).filter(slot => !state.seen.has(slot))
        if (open.length === 0) return false
        const slot = open[Math.floor(random() * open.length)]
        state.seen.add(slot)
        if (await store.claim(state.day, slot)) {
          state.firstClaim ??= slot
          return true
        }
      }
      return false
    } catch (error) {
      console.error('Shared budget is unavailable:', error instanceof Error ? error.name : 'unknown')
      return allowUnshared
    }
  }

  return async function reserve(now: number): Promise<boolean> {
    const day = new Date(now).toISOString().slice(0, 10)
    if (day !== current.day) current = { day, used: 0, seen: new Set(), firstClaim: null }
    const state = current
    const cap = limit()
    if (state.used >= cap) return false
    state.used += 1 // before any await, so this instance never over-counts itself
    const granted = await takeSlot(state, cap, state.used <= UNSHARED_CALLS)
    if (!granted) state.used -= 1
    return granted
  }
}

const FREE = new Error('slot is free')

// The callback runs only when the slot has no entry. Its source text is part of
// the cache key, so claiming and checking must share this one callback.
async function visitSlot(day: string, slot: number, claim: boolean): Promise<'free' | 'taken'> {
  let state: 'free' | 'taken' = 'taken'
  const visit = unstable_cache(async () => {
    state = 'free'
    if (!claim) throw FREE // a throw is never cached
    return 1
  }, ['model-call', day, String(slot)], { revalidate: 2 * 24 * 3600 })
  try {
    await visit()
  } catch (error) {
    if (error !== FREE) throw error
  }
  return state
}

const nextCacheStore: SlotStore = {
  claim: async (day, slot) => await visitSlot(day, slot, true) === 'free',
  isTaken: async (day, slot) => await visitSlot(day, slot, false) === 'taken',
}

// Call once before EVERY model request, retries included. Do not call it inside
// another unstable_cache callback: Next skips the nested read, so every slot looks free.
export const reserveCall: (now: number) => Promise<boolean> = createBudget(nextCacheStore)
