import { describe, expect, it } from 'vitest'
import { GOOD, caseInput } from '@/engine/evals/cases'
import { WeekFileSchema, type LensId } from '@/engine/contracts'
import { fixtureFindings, sampleGame } from '@/engine/evals/fixtures'
import { runLenses } from '@/engine/lenses'
import { quarterbackNotes } from '@/engine/lenses/shared'
import sampleWeek from '@/engine/sample-week.json'
import { buildStoryPrompt, renderStory, renderText, storyFacts, storyFindings, useTeamPlaceholders } from '@/engine/story'

const sample = WeekFileSchema.parse(sampleWeek)
const game = sampleGame('HOU-at-PHI')
const findings = fixtureFindings(game, ['efficiency', 'pressure', 'weather'])
const quiet = (index: number) => findings.map((finding, at) => at === index ? { ...finding, state: 'quiet' as const } : finding)

describe('buildStoryPrompt', () => {
  it('keeps the system prompt identical across games and outcomes', () => {
    const other = sampleGame('NYG-at-DET')
    const a = buildStoryPrompt({ game, findings, outcomeIds: ['home_win'] })
    const b = buildStoryPrompt({ game: other, findings: fixtureFindings(other, ['pace']), outcomeIds: [] })
    expect(a.system).toBe(b.system)
    expect(a.user).not.toBe(b.user)
    expect(a).toEqual(buildStoryPrompt({ game, findings, outcomeIds: ['home_win'] }))
  })

  it('sends every chosen finding, what stands out first and the rest marked as context', () => {
    const { user } = buildStoryPrompt({ game, findings: quiet(0), outcomeIds: [] })
    expect(user).toMatch(/lens_id: pressure .*Stands out[\s\S]*lens_id: weather .*Stands out[\s\S]*lens_id: efficiency .*Context/)
    expect(user).toContain('efficiency_home_off_rank')
  })

  it('phrases an outcome as a scenario and knows who is favored', () => {
    // Philadelphia is a seven-point home underdog in the sample.
    const { user } = buildStoryPrompt({ game, findings, outcomeIds: ['home_cover', 'game_under'] })
    expect(user).toContain('Tell the version of the game where the {{home}}, who are the underdog')
    expect(user).toContain('not a prediction or advice')
  })

  it('says the game is indoors when it is', () => {
    const dome = sampleGame('NYG-at-DET')
    expect(buildStoryPrompt({ game: dome, findings: fixtureFindings(dome, ['pace']), outcomeIds: [] }).user).toContain('Indoors')
  })

  it('throws when there is nothing to write from', () => {
    expect(() => buildStoryPrompt({ game, findings: [], outcomeIds: [] })).toThrow()
  })
})

describe('renderText', () => {
  it('picks the article that fits the team', () => {
    const values = new Map([['home', 'Eagles'], ['away', 'Giants']])
    expect(renderText('A {{home}} drive against an {{away}} front', values)).toBe('An Eagles drive against a Giants front')
  })
})

describe('useTeamPlaceholders', () => {
  it('swaps typed nicknames of this game only', () => {
    const draft = { title: 'Texans lean on the run', summary: "The Eagles' line and the Cowboys", steps: [], breaks_if: [] }
    expect(useTeamPlaceholders(draft, game)).toMatchObject({ title: '{{away}} lean on the run', summary: "The {{home}}' line and the Cowboys" })
  })
})

describe('facts', () => {
  it('rejects duplicate and reserved ids', () => {
    expect(() => storyFacts([findings[0], findings[0]])).toThrow(/Duplicate/)
    const [first] = findings
    expect(() => storyFacts([{ ...first, facts: [{ ...first.facts[0], id: 'home' }] }])).toThrow(/reserved/)
  })
  it('never offers a finding with no data', () => {
    expect(storyFindings([{ ...findings[0], state: 'no_data', facts: [] }])).toEqual([])
  })
})

describe('what the writer is told beyond the facts', () => {
  it('gets the quarterback note whichever findings are used, and never the screen-only numbers', () => {
    const [first] = fixtureFindings(game, ['pressure'])
    const shown = { ...first, facts: first.facts.map(fact => ({ ...fact, value: '+9.99 per play' })) }
    const { user } = buildStoryPrompt({ game, findings: [shown], outcomeIds: [] })
    expect(user).toMatch(/Caveat: the \{\{home\}\} quarterback.*listed as out/)
    expect(user).not.toContain('9.99')
  })

  it('gets one offense rank and no name when a new quarterback starts', () => {
    const fact = (id: string, label: string, text: string) => ({ id, label, text, team: 'PHI' as const, source_id: 'pbp' as const })
    const name = game.home.quarterback!.name
    const efficiency = {
      lens_id: 'efficiency' as const, state: 'quiet' as const, headline: 'x', detail: 'x', outcome_id: null,
      facts: [
        fact('efficiency_home_offense', 'Eagles offense', '26th in the league'),
        fact('efficiency_home_offense_qb', `Eagles offense with ${name}`, 'about 29th in the league'),
        fact('efficiency_home_qb_share', name, '28%'),
      ],
      caveats: [`${name} has run only 28% of the pass plays.`],
    } as unknown as (typeof findings)[number]
    expect(storyFindings([efficiency])[0].facts.map(item => item.id)).toEqual(['efficiency_home_offense_qb'])
    const { user } = buildStoryPrompt({ game, findings: [efficiency], outcomeIds: [] })
    expect(user).not.toContain(name)
    expect(user).toContain('Eagles offense with the {{home}} quarterback')
  })

  it('never learns the name of a likely replacement', () => {
    const home = { ...game.home, quarterback: { ...game.home.quarterback!, report_status: 'out' as const, likely_replacement: 'Tanner McKee' } }
    const changed = { ...game, home }
    expect(quarterbackNotes(changed).join(' ')).toContain('not confirmed, but Tanner McKee was the last other quarterback')
    expect(buildStoryPrompt({ game: changed, findings, outcomeIds: [] }).user).not.toContain('McKee')
  })
})

describe('renderStory', () => {
  it('fills every placeholder and lists the facts used', () => {
    for (const entry of GOOD) {
      const story = renderStory(entry.draft, caseInput(entry))
      expect(JSON.stringify(story)).not.toContain('{{')
      expect(story.fact_ids.length).toBeGreaterThan(0)
      expect(story.fact_ids).not.toContain('home')
    }
  })
  it('handles possessives, sentence starts and replacement characters', () => {
    const values = new Map([['home', 'Eagles'], ['x', "about $& more"]])
    expect(renderText("The {{home}}'s line. {{x}} than {{x}}.", values)).toBe("The Eagles' line. About $& more than about $& more.")
    expect(() => renderText('{{nope}}', values)).toThrow(/Unknown/)
  })
})

describe('what the writer is told', () => {
  const texts = (ids: LensId[]) => sample.games.flatMap(item =>
    runLenses({ game: item, weather: null, weatherNote: null }, ids).flatMap(finding => finding.facts))

  it('puts the rank, the kind of pass and the period in the words a sentence gets', () => {
    for (const fact of texts(['blitz'])) expect(fact.text).toMatch(/^\d+% of pass plays, .*in the league$/)
    for (const fact of texts(['playcalling'])) expect(fact.text).toMatch(/than the situation calls for, .*in the league$|^about as often .*in the league$/)
    for (const fact of texts(['bigplays'])) expect(fact.text).toMatch(/in the league (?:in|at preventing) passes of 20 or more yards$/)
    const shares = texts(['roles']).filter(fact => fact.id.endsWith('_next_share'))
    expect(shares.length).toBeGreaterThan(0)
    for (const { text } of shares) expect(text).toMatch(/of the carries (?:before this absence|in the (?:one game|\d games) since)$/)
  })

  it('still says what a rank is worth when the text goes on', () => {
    const item = sample.games.find(each => runLenses({ game: each, weather: null, weatherNote: null }, ['bigplays'])[0].facts.length)!
    const { user } = buildStoryPrompt({ game: item, findings: runLenses({ game: item, weather: null, weatherNote: null }, ['bigplays']), outcomeIds: [] })
    expect(user.match(/"means"/g)).toHaveLength(4)
  })
})
