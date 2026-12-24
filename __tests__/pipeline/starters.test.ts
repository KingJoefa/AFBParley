import { describe, expect, it } from 'vitest'
import type { ScheduledGame } from '@/pipeline/assemble'
import { applyConfirmedStarters } from '@/pipeline/starters'

const game = {
  away: 'HOU', home: 'PHI', notes: [],
  awayStarter: { id: 'stroud', name: 'C.J. Stroud' }, homeStarter: { id: 'milton', name: 'Joe Milton III' },
} as unknown as ScheduledGame
const entry = { season: 2026, week: 16, team: 'PHI' as const, id: 'mckee', name: 'Tanner McKee' }

describe('applyConfirmedStarters', () => {
  it('replaces one starter and says so', () => {
    const [result] = applyConfirmedStarters([game], 2026, 16, [entry])
    expect(result.homeStarter).toEqual({ id: 'mckee', name: 'Tanner McKee' })
    expect(result.awayStarter).toEqual(game.awayStarter)
    expect(result.notes).toEqual(['We set Tanner McKee as the Eagles starter by hand. Our data source still lists Joe Milton III.'])
    expect(game.notes).toEqual([])
  })

  it('leaves other weeks alone, and says nothing once the source agrees', () => {
    expect(applyConfirmedStarters([game], 2026, 17, [entry])).toEqual([game])
    const agreed = { ...game, homeStarter: { id: 'mckee', name: 'Tanner McKee' } }
    expect(applyConfirmedStarters([agreed], 2026, 16, [entry])).toEqual([agreed])
  })
})
