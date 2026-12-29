import { describe, expect, it } from 'vitest'
import { MIN_CASES, tally } from '@/backtest/report-card'

type Case = Parameters<typeof tally>[0][number]
const cases = (hits: number, misses: number, fired: boolean): Case[] =>
  Array.from({ length: hits + misses }, (_, index) => ({ lens: 'pace', fired, hit: index < hits, team: `T${index % 3}`, who: '', got: '', bar: '' }))

describe('report card verdicts', () => {
  const usual = cases(50, 50, false)
  it('needs enough cases', () => expect(tally([...cases(MIN_CASES - 1, 0, true), ...usual]).verdict).toBe('too few'))
  it('holds up only when the interval clears what usually happens', () => {
    expect(tally([...cases(32, 8, true), ...usual])).toMatchObject({ verdict: 'holding up', without: 0.5, teams: 3, n: 40, hits: 32 })
    expect(tally([...cases(11, 9, true), ...usual]).verdict).toBe('leaning right')
  })
  it('says so when there is nothing there', () => expect(tally([...cases(10, 10, true), ...usual]).verdict).toBe('no sign of it'))
})
