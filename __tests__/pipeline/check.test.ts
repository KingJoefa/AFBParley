import sample from '@/engine/sample-week.json'
import { WeekFileSchema, type WeekFile } from '@/engine/contracts'
import { getVenue, getVenueWeatherProfile } from '@/lib/nfl/venues'
import saved from '@/data/schedules/2026.json'
import { compareWithPrevious, findProblems, substance } from '@/pipeline/check'

const file = (change: (copy: WeekFile) => void = () => {}): WeekFile => {
  const copy = WeekFileSchema.parse(structuredClone(sample))
  change(copy)
  return copy
}

describe('publishing checks', () => {
  it('accepts a real week', () => {
    expect(findProblems(file())).toEqual([])
  })
  it('refuses broken files', () => {
    expect(findProblems(file(copy => { copy.games = copy.games.slice(0, 5) }))[0]).toMatch(/5 games/)
    expect(findProblems(file(copy => { copy.games[1] = copy.games[0] }))[0]).toMatch(/listed twice/)
    expect(findProblems(file(copy => { copy.games[0].home.features = null })).join()).toMatch(/no season numbers/)
    expect(findProblems(file(copy => { copy.games[0].line = null; copy.games[0].notes = [] })).join()).toMatch(/does not say why/)
    expect(findProblems(file(copy => { copy.games[0].line!.total = Number.NaN }))[0]).toMatch(/contract/)
  })
  it('never goes back a week or loses games', () => {
    expect(compareWithPrevious(file(), file())).toEqual({ publish: true })
    expect(compareWithPrevious(file(), file(copy => { copy.week = 17 })).publish).toBe(false)
    expect(compareWithPrevious(file(copy => { copy.games.pop() }), file()).publish).toBe(false)
    expect(compareWithPrevious(file(copy => { copy.week = 17; copy.games.pop() }), file()).publish).toBe(true)
  })
  it('ignores timestamps but not lines when deciding on a history copy', () => {
    const later = file(copy => {
      copy.generated_at = '2026-12-25T00:00:00.000Z'
      for (const game of copy.games) if (game.line) game.line.as_of = copy.generated_at
    })
    expect(substance(later)).toBe(substance(file()))
    expect(substance(file(copy => { copy.games[0].line!.total += 0.5 }))).not.toBe(substance(file()))
  })
})

describe('venues', () => {
  it('knows every venue on this season schedule', () => {
    expect(saved.games.filter(game => !getVenue(game.venue)).map(game => game.venue)).toEqual([])
  })
  it('accepts other spellings and keeps the old lookup', () => {
    expect(getVenue('Bernabeu')?.name).toBe('Santiago Bernabéu')
    expect(getVenue('NRG Stadium')?.name).toBe('Reliant Stadium')
    expect(getVenueWeatherProfile('SoFi Stadium')).toEqual({ latitude: 33.9535, longitude: -118.3392, roof: 'canopy' })
    expect(getVenueWeatherProfile('Nowhere')).toBeNull()
    expect(getVenueWeatherProfile()).toBeNull()
  })
})
