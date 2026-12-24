import { FindingSchema, WeekFileSchema, type WeekGame } from '@/engine/contracts'
import { pace, PACE_RULES } from '@/engine/lenses/pace'
import sample from '@/engine/sample-week.json'

const week = WeekFileSchema.parse(sample)
const find = (id: string): WeekGame => structuredClone(week.games.find(item => item.game.game_id.includes(id))!)
const run = (game: WeekGame) => FindingSchema.parse(pace({ game, weather: null, weatherNote: null }))
const numbers = (text: string) => text.replace(/49ers/g, '').match(/\d+(\.\d+)?/g) ?? []

function setPlays(game: WeekGame, z: number) {
  for (const { features } of [game.home, game.away]) {
    features!.neutral_seconds_per_play!.z = 0
    features!.pass_rate_over_expected!.z = 0
    features!.plays_per_game!.z = z
  }
}

describe('pace lens', () => {
  it('supports every number it shows and suggests no outcome', () => {
    for (const game of week.games) {
      const finding = run(game)
      const known = new Set(finding.facts.flatMap(fact => numbers(fact.text)))
      expect(numbers(`${finding.headline} ${finding.detail}`).filter(number => !known.has(number))).toEqual([])
      expect(finding.facts).toHaveLength(9)
      expect(finding.suggested_outcome).toBeNull()
    }
  })

  it('calls out fast and slow games', () => {
    const game = find('GB-at-CHI')
    setPlays(game, 2)
    expect(run(game)).toMatchObject({ state: 'material', headline: 'Expect a busier game: about 4 more plays than a typical game.' })
    setPlays(game, -2)
    expect(run(game)).toMatchObject({ state: 'material', headline: 'Expect a slower game: about 4 fewer plays than a typical game.' })
  })

  it('is quiet, and points nowhere, at exactly average', () => {
    const game = find('GB-at-CHI')
    setPlays(game, 0)
    expect(run(game)).toMatchObject({ state: 'quiet', headline: 'Nothing unusual about the pace: about as many plays as a typical game.' })
    const input = { game, weather: null, weatherNote: null }
    expect([PACE_RULES.pace_over(input), PACE_RULES.pace_under(input)]).toEqual([null, null])
  })

  it('says nothing without tempo numbers', () => {
    const game = find('GB-at-CHI')
    game.away.features = null
    const finding = run(game)
    expect(finding).toMatchObject({ state: 'no_data', facts: [], suggested_outcome: null })
    expect(finding.detail).toContain('Packers')
  })

  it('is not material before three games', () => {
    const game = find('GB-at-CHI')
    setPlays(game, 2)
    game.home.features!.games = 2
    expect(run(game).state).toBe('quiet')
  })

  it('warns when the quarterback is ruled out or new', () => {
    expect(run(find('HOU-at-PHI')).caveats.join(' ')).toContain('Joe Milton III is listed as out')
    expect(run(find('TB-at-ATL')).caveats.join(' ')).toContain('Daniel Jones did not start')
  })
})
