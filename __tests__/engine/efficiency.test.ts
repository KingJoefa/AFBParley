import { FindingSchema, WeekFileSchema, type Finding, type WeekGame } from '@/engine/contracts'
import { efficiency, EFFICIENCY_RULES } from '@/engine/lenses/efficiency'
import sample from '@/engine/sample-week.json'
import { quarterbackNotes } from '@/engine/lenses/shared'

const week = WeekFileSchema.parse(sample)
const find = (id: string): WeekGame => structuredClone(week.games.find(item => item.game.game_id.includes(id))!)
const run = (game: WeekGame) => FindingSchema.parse(efficiency({ game, weather: null, weatherNote: null }))

// "49ers" is a name, not a number.
const numbers = (text: string) => text.replace(/49ers/g, '').match(/\d+(\.\d+)?/g) ?? []
const unsupported = (finding: Finding) => {
  const known = new Set(finding.facts.flatMap(fact => numbers(fact.text)))
  return numbers(`${finding.headline} ${finding.detail}`).filter(number => !known.has(number))
}

function setEdge(game: WeekGame, homeOffense: number) {
  for (const side of [game.home, game.away]) {
    side.features!.off_epa!.z = 0
    side.features!.def_epa!.z = 0
    side.quarterback!.team_off_epa_z = 0
  }
  game.home.quarterback!.team_off_epa_z = homeOffense
}

describe('efficiency lens', () => {
  it('has something specific, and only supported numbers, for every sample game', () => {
    for (const game of week.games) {
      const finding = run(game)
      expect(unsupported(finding)).toEqual([])
      expect(finding.facts.length).toBeGreaterThanOrEqual(4)
      expect(new Set(finding.facts.map(fact => fact.id)).size).toBe(finding.facts.length)
    }
  })

  it('names the better team when the gap is material', () => {
    const finding = run(find('JAX-at-DAL'))
    expect(finding.state).toBe('material')
    expect(finding.headline).toBe('The Jaguars have been clearly better than the Cowboys, play for play.')
    expect(finding.detail).toMatch(/^The Jaguars rank .+ on offense and .+ on defense\. The Cowboys rank /)
  })

  it('is quiet when the teams are close', () => {
    const finding = run(find('GB-at-CHI'))
    expect(finding).toMatchObject({ state: 'quiet', headline: 'No clear gap between these teams, play for play.' })
    expect(finding.detail).toMatch(/^The Packers rank .+ The Bears rank /)
  })

  it('favors nobody in a dead heat', () => {
    const game = find('GB-at-CHI')
    setEdge(game, 0)
    expect(run(game).state).toBe('quiet')
    expect(EFFICIENCY_RULES.efficiency_winner({ game, weather: null, weatherNote: null })).toBeNull()
  })

  it('says nothing without play-by-play', () => {
    const game = find('GB-at-CHI')
    game.home.features = null
    const finding = run(game)
    expect(finding).toMatchObject({ state: 'no_data', facts: [] })
    expect(finding.detail).toContain('Bears')
    expect(finding.detail).not.toContain('Packers')
  })

  it.each(['out', 'doubtful'] as const)('is never material around a quarterback listed as %s', status => {
    const game = find('HOU-at-PHI')
    setEdge(game, 9)
    game.home.quarterback!.report_status = status
    const finding = run(game)
    expect(finding).toMatchObject({ state: 'quiet' })
    expect(finding.headline).toContain('no fair read on the Eagles offense')
    expect(quarterbackNotes(game).join(' ')).toMatch(new RegExp(`Joe Milton III.*listed as ${status}`))
    expect(finding.facts.some(fact => fact.id === 'efficiency_home_pass_offense')).toBe(false)
    expect(finding.facts.find(fact => fact.id === 'efficiency_home_qb_status')).toMatchObject({ text: 'Joe Milton III' })
    game.home.quarterback!.report_status = 'questionable'
    expect(run(game).state).toBe('material')
    expect(quarterbackNotes(game).join(' ')).toContain('questionable')
  })

  it('warns when the quarterback is new, barely used or unknown', () => {
    expect(run(find('TB-at-ATL')).caveats.join(' ')).toContain('Daniel Jones has not thrown')
    expect(quarterbackNotes(find('TB-at-ATL')).join(' ')).toContain('Daniel Jones did not start')
    expect(run(find('CIN-at-IND')).caveats.join(' ')).toContain('21%')
    const game = find('GB-at-CHI')
    game.home.quarterback = null
    expect(run(game).caveats.join(' ')).toContain('No starting quarterback is listed for the Bears')
  })

  it('shows the number behind each season rank', () => {
    const { facts } = run(find('JAX-at-DAL'))
    expect(facts.find(fact => fact.id === 'efficiency_home_offense')).toMatchObject({ value: expect.stringMatching(/^[+-]?0\.\d\d per play$/) })
  })

  it('is not material before three games', () => {
    const game = find('JAX-at-DAL')
    game.home.features!.games = 2
    expect(run(game).state).toBe('quiet')
  })
})
