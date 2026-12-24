import { describe, expect, it } from 'vitest'
import { computeInjuries } from '@/pipeline/features'
import type { Store } from '@/pipeline/store'

// Rows as the store returns them: snaps newest first, then this week's report.
const store = (report: object[], snaps: object[]): Store => ({
  all: async <T>(sql: string) => (sql.includes('from injuries i') ? report : snaps) as T[],
  close: () => {},
})
const listed = (full_name: string, report_status: string) =>
  ({ team: 'PHI', gsis_id: full_name, full_name, position: 'QB', report_status, injury: null, off_share: 0.9, def_share: 0 })
const snaps = [
  { team: 'PHI', player: 'Joe Milton III' },
  { team: 'DAL', player: 'Dak Prescott' },
  { team: 'PHI', player: 'Tanner McKee' },
  { team: 'PHI', player: 'Joe Milton' },
]
const replacement = async (report: object[]) =>
  (await computeInjuries(store(report, snaps), 2026, 16)).likelyReplacement('PHI', 'Joe Milton III')

describe('likelyReplacement', () => {
  it('is the last other quarterback to play for the team, whichever way the starter is spelled', async () => {
    expect(await replacement([listed('Joe Milton III', 'Out')])).toBe('Tanner McKee')
  })

  it('is nobody when that quarterback is hurt too', async () => {
    expect(await replacement([listed('Joe Milton III', 'Out'), listed('Tanner McKee', 'Doubtful')])).toBeNull()
  })
})
