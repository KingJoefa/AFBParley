import { describe, expect, it } from 'vitest'
import sample from '@/engine/sample-week.json'
import { FindingSchema, WeekFileSchema, type Injury, type WeekGame } from '@/engine/contracts'
import { injuries } from '@/engine/lenses/injuries'

const base = WeekFileSchema.parse(sample).games[0] // Texans at Eagles
const hurt = (player: string, position: string, snap_share = 0.9, status: Injury['status'] = 'out'): Injury =>
  ({ player, position, unit: ['CB', 'S', 'LB', 'DT'].includes(position) ? 'defense' : 'offense', status, injury: 'Knee', snap_share })
const game = (home: Injury[] | null, away: Injury[] | null): WeekGame => ({
  ...base,
  home: { ...base.home, injuries: home ?? [], injury_report: home !== null },
  away: { ...base.away, injuries: away ?? [], injury_report: away !== null },
})
const run = (home: Injury[] | null, away: Injury[] | null) =>
  FindingSchema.parse(injuries({ game: game(home, away), weather: null, weatherNote: null }))

const wideout = hurt('Will Wideout', 'WR')

describe('injuries lens', () => {
  it('says who is out without ever standing out, when two starters go down in one position group', () => {
    const finding = run([hurt('Lane Johnson', 'T'), hurt('Gary Guard', 'G', 0.5)], [])
    expect(finding.state).toBe('quiet')
    expect(finding.caveats).toContain('In past seasons, teams this short-handed played about as well as they usually do.')
    expect(finding.headline).toBe('The Eagles will be without 2 starting offensive linemen.')
    expect(finding.facts).toContainEqual({
      id: 'injuries_home_missing_1', text: 'Lane Johnson', label: 'Eagles tackle, ruled out', team: 'PHI', source_id: 'injuries',
    })
  })

  it('counts heavy losses spread around, and softens for doubtful players', () => {
    const finding = run([], [wideout, hurt('Carl Corner', 'CB', 0.9, 'doubtful'), hurt('Lou Backer', 'LB')])
    expect(finding.headline).toBe('The Texans will likely be without 3 regular starters.')
  })

  it('does not call one or two scattered starters short-handed', () => {
    const finding = run([wideout, hurt('Carl Corner', 'CB')], [hurt('Lou Backer', 'LB')])
    expect(finding.headline).toBe('Neither team is missing an unusual number of regular starters.')
    expect(finding.caveats).toEqual(['Players on injured reserve are not counted.'])
  })

  it('ignores part-time players and never counts questionable ones, but mentions them', () => {
    const questionable = ['T', 'G', 'C'].map((position, index) => hurt(`Player ${'ABC'[index]}`, position, 1, 'questionable'))
    const finding = run([...questionable, hurt('Ben Bench', 'CB', 0.4), hurt('Bo Backup', 'S', 0.49)], [])
    expect(finding.state).toBe('quiet')
    expect(finding.detail).toContain('Questionable for the Eagles: tackle Player A, guard Player B and center Player C.')
    expect(JSON.stringify(finding)).not.toContain('Bench')
  })

  it('names backs who share the work without counting them', () => {
    const lead = hurt('Lead Back', 'RB', 0.41)
    const finding = run([lead, hurt('Second Back', 'RB', 0.4), hurt('Third Back', 'RB', 0.2)], [])
    expect(finding.state).toBe('quiet')
    expect(finding.detail).toContain('Also out for the Eagles: running back Lead Back and running back Second Back, part of a shared backfield.')
    expect(finding.facts.find(fact => fact.id === 'injuries_home_missing')?.text).toBe('0 regular starters')
    expect(finding.facts.filter(fact => fact.id.includes('_back_')).map(fact => fact.text)).toEqual(['Lead Back', 'Second Back'])
    expect(run([{ ...lead, status: 'questionable' }], []).detail).not.toContain('Lead Back')
  })

  it('leaves quarterbacks out of the count, with a note', () => {
    const finding = run([hurt('Joe Thrower', 'QB', 1), wideout], [])
    expect(finding.state).toBe('quiet')
    expect(finding.caveats[0]).toBe('Quarterback Joe Thrower (Eagles, ruled out) is not in this count.')
    expect(finding.facts.some(fact => fact.text === 'Joe Thrower')).toBe(false)
  })

  it('does not read a missing report as healthy', () => {
    expect(run(null, null)).toMatchObject({ state: 'no_data', facts: [] })
    expect(run([wideout], null).state).toBe('no_data')
    const oneSided = run([hurt('Lane Johnson', 'T'), hurt('Gary Guard', 'G')], null)
    expect(oneSided.headline).toBe('The Eagles will be without 2 starting offensive linemen.')
    expect(oneSided.detail).toContain('The Texans have not said who will miss this game yet.')
  })

  it('keeps every number it states in the facts', () => {
    const finding = run([hurt('A', 'T'), hurt('B', 'G')], [hurt('C', 'CB'), hurt('D', 'S'), hurt('E', 'LB')])
    expect(finding.headline).toMatch(/^Both teams are short-handed: the Texans could miss 3/)
    const texts = finding.facts.map(fact => fact.text).join(' ')
    for (const number of `${finding.headline} ${finding.detail}`.match(/\d+/g)!) expect(texts).toContain(number)
  })
})
