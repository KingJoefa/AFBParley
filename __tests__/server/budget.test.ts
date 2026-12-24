import { describe, expect, it, vi } from 'vitest'
import { CALL_COST_USD, createBudget, dailyCalls, reserveCall, type SlotStore } from '@/lib/server/budget'

const NOW = Date.parse('2026-12-24T12:00:00Z')
const DAY = 24 * 3_600_000

function sharedStore(): SlotStore {
  const taken = new Set<string>()
  return {
    claim: async (day, slot) => {
      const free = !taken.has(`${day}/${slot}`)
      taken.add(`${day}/${slot}`)
      return free
    },
    isTaken: async (day, slot) => taken.has(`${day}/${slot}`),
  }
}

async function granted(reserve: (now: number) => Promise<boolean>, calls: number, now = NOW) {
  let count = 0
  for (let i = 0; i < calls; i += 1) if (await reserve(now)) count += 1
  return count
}

describe('daily allowance', () => {
  it('fits the monthly budget at worst-case cost', () => {
    expect(CALL_COST_USD).toBeCloseTo(0.0028, 10)
    expect(dailyCalls('')).toBe(92)
    expect(dailyCalls('10')).toBe(115)
    expect(115 * 31 * CALL_COST_USD).toBeLessThanOrEqual(10)
  })

  it('can be lowered or switched off, never raised past $10', () => {
    expect(dailyCalls('1')).toBe(11)
    expect(dailyCalls('500')).toBe(115)
    for (const off of ['0', '-5', 'ten', 'NaN']) expect(dailyCalls(off)).toBe(0)
  })
})

describe('reserving a call', () => {
  it('stops at the cap and starts again the next day', async () => {
    const reserve = createBudget(sharedStore(), () => 20)
    expect(await granted(reserve, 60)).toBe(20)
    expect(await granted(reserve, 60, NOW + DAY)).toBe(20)
  })

  it('shares the cap between instances', async () => {
    const store = sharedStore()
    let total = 0
    for (let i = 0; i < 5; i += 1) total += await granted(createBudget(store, () => 20), 30)
    expect(total).toBe(20)
  })

  it('never passes the cap within one instance, even all at once', async () => {
    const reserve = createBudget(sharedStore(), () => 20)
    await granted(reserve, 15)
    const burst = await Promise.all(Array.from({ length: 50 }, () => reserve(NOW)))
    expect(burst.filter(Boolean)).toHaveLength(5)
  })

  it('makes no calls when switched off', async () => {
    const store = { claim: vi.fn(), isTaken: vi.fn() }
    expect(await createBudget(store, () => 0)(NOW)).toBe(false)
    expect(store.claim).not.toHaveBeenCalled()
  })

  it('falls to five calls when the cache throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken = async () => { throw new Error('down') }
    expect(await granted(createBudget({ claim: broken, isTaken: broken }, () => 99), 50)).toBe(5)
    // The real store has no cache outside Next, which is the same failure.
    expect(await granted(reserveCall, 50)).toBe(5)
    vi.restoreAllMocks()
  })

  it('falls to five calls when the cache silently forgets', async () => {
    const amnesiac: SlotStore = { claim: async () => true, isTaken: async () => false }
    expect(await granted(createBudget(amnesiac, () => 99), 50)).toBe(5)
  })
})
