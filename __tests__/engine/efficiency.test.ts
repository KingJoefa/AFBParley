import { FindingSchema, WeekFileSchema, type Finding, type WeekGame } from '@/engine/contracts'
import { efficiency, EFFICIENCY_RULES } from '@/engine/lenses/efficiency'
import sample from '@/engine/sample-week.json'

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
      if (finding.state !== 'material') expect(finding.suggested_outcome).toBeNull()
    }
  })

  it('names the better team when the gap is material', () => {
    const finding = run(find('JAX-at-DAL'))
    expect(finding.state).toBe('material')
    expect(finding.headline).toContain('The Jaguars have been clearly better')
    expect(finding.suggested_outcome).toBe('blowout')
  })

  it('is quiet when the teams are close', () => {
    expect(run(find('GB-at-CHI'))).toMatchObject({ state: 'quiet', suggested_outcome: null })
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
    expect(finding).toMatchObject({ state: 'no_data', facts: [], suggested_outcome: null })
    expect(finding.detail).toContain('Bears')
    expect(finding.detail).not.toContain('Packers')
  })

  it.each(['out', 'doubtful'] as const)('is never material around a quarterback listed as %s', status => {
    const game = find('HOU-at-PHI')
    setEdge(game, 9)
    game.home.quarterback!.report_status = status
    const finding = run(game)
    expect(finding).toMatchObject({ state: 'quiet', suggested_outcome: null })
    expect(finding.headline).toContain(`Joe Milton III is listed as ${status}`)
    expect(finding.facts.some(fact => fact.id === 'efficiency_home_pass_offense')).toBe(false)
    game.home.quarterback!.report_status = 'questionable'
    expect(run(game).state).toBe('material')
    expect(run(game).caveats.join(' ')).toContain('questionable')
  })

  it('warns when the quarterback is new, barely used or unknown', () => {
    expect(run(find('TB-at-ATL')).caveats.join(' ')).toMatch(/Daniel Jones has not thrown.*did not start/)
    expect(run(find('CIN-at-IND')).caveats.join(' ')).toContain('21%')
    const game = find('GB-at-CHI')
    game.home.quarterback = null
    expect(run(game).caveats.join(' ')).toContain('No starting quarterback is listed for the Bears')
  })

  it('is not material before three games', () => {
    const game = find('JAX-at-DAL')
    game.home.features!.games = 2
    expect(run(game).state).toBe('quiet')
  })
})
