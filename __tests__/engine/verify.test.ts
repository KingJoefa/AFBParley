import { describe, expect, it } from 'vitest'
import { ATTACKS, NATURAL, attackPatch } from '@/engine/evals/attacks'
import { BAD, BASES, GOOD, caseInput, patched } from '@/engine/evals/cases'
import { MATCHUPS, stubDraft } from '@/engine/evals/matchups'
import { LENSES } from '@/engine/lenses'
import { EXAMPLE_DRAFT, EXAMPLE_FACTS, renderStory } from '@/engine/story'
import { sampleGame } from '@/engine/evals/fixtures'
import type { Finding } from '@/engine/contracts'
import { buildRetryMessage, verifyDraft, verifyTrimmed } from '@/engine/verify'

describe('verifyDraft on the labelled set', () => {
  it('has enough cases to mean something', () => {
    expect(GOOD.length).toBeGreaterThanOrEqual(20)
    expect(BAD.length).toBeGreaterThanOrEqual(40)
  })

  it.each(GOOD.map(entry => [entry.name, entry] as const))('accepts: %s', (_, entry) => {
    expect(verifyDraft(entry.draft, caseInput(entry))).toEqual({ ok: true })
  })

  it.each(BAD.map(entry => [`${entry.category}: ${entry.name}`, entry] as const))('rejects %s', (_, entry) => {
    const verdict = verifyDraft(entry.draft, caseInput(entry))
    expect(verdict.ok).toBe(false)
    if (!verdict.ok) expect(verdict.problems.join('\n')).toMatch(entry.because)
  })
})

describe('verifyDraft on the attack rounds', () => {
  const run = (entry: (typeof ATTACKS)[number] | (typeof NATURAL)[number]) => {
    const value = { name: '', ...patched(BASES[entry.base], attackPatch(entry)) }
    return verifyDraft(value.draft, caseInput(value))
  }
  // caught: false entries are documented gaps. If one starts being caught, update the list.
  it.each(ATTACKS.map(entry => [entry.caught ? 'catches' : 'KNOWN GAP', entry.text, entry] as const))('%s: %s', (_, __, entry) => {
    expect(run(entry).ok).toBe(!entry.caught)
  })
  it.each(NATURAL.map(entry => [entry.text, entry] as const))('accepts natural prose: %s', (_, entry) => {
    expect(run(entry)).toEqual({ ok: true })
  })
})

describe('time of day', () => {
  const says = (base: keyof typeof BASES, words: string, change = {}) => {
    const value = { name: '', ...patched(BASES[base], { summary: `Both offenses get what they want early. The {{home}} are better built for ${words}.` }) }
    const input = caseInput(value)
    const result = verifyDraft(value.draft, { ...input, game: { ...input.game, ...change } })
    return !JSON.stringify(result).includes('time of day')
  }
  it('is rejected only when the kickoff says otherwise', () => {
    expect(says('DETROIT', 'a long afternoon')).toBe(false) // Monday night
    expect(says('DETROIT', 'a long evening')).toBe(true)
    expect(says('ATLANTA', 'a long evening')).toBe(false) // early Sunday
    expect(says('ATLANTA', 'a long afternoon')).toBe(true)
    expect(says('KANSAS_CITY', 'a long evening')).toBe(true) // late Sunday runs into the evening
    expect(says('DETROIT', 'a long afternoon', { kickoff_tbd: true })).toBe(true)
  })
})

describe('verifyDraft with other inputs', () => {
  it('accepts the example the prompt teaches from', () => {
    const base = sampleGame('CAR-at-PIT')
    const facts = EXAMPLE_FACTS.map(({ lens, id, label, text, team }) => ({
      lens, fact: { id, label, text, source_id: 'test', team: team === 'home' ? base.game.home_team : team === 'away' ? base.game.away_team : null },
    }))
    const findings: Finding[] = (['pressure', 'weather'] as const).map(lens_id => ({
      lens_id, state: 'material', headline: 'x', detail: 'x', caveats: [],
      facts: facts.filter(entry => entry.lens === lens_id).map(entry => entry.fact),
    }))
    expect(verifyDraft(EXAMPLE_DRAFT, { game: base, findings, outcomeIds: ['game_under'] })).toEqual({ ok: true })
  })

  it.each(MATCHUPS.map(entry => [entry.game.game.game_id, entry] as const))('stub draft from the real lenses verifies and renders: %s', (_, { game, lens_ids }) => {
    const weather = game.venue?.roof === 'outdoor' ? {
      temperature_f: 24, wind_mph: 22, gust_mph: 35, precipitation_probability: 70, summary: 'Snow showers and windy',
      forecast_at: '2026-12-24T00:00:00Z', source_url: 'https://api.weather.gov/x',
    } : null
    const findings = lens_ids.map(id => LENSES[id]({ game, weather, weatherNote: null }))
    const input = { game, findings, outcomeIds: [] }
    const value = stubDraft(findings, game)
    expect(verifyDraft(value, input)).toEqual({ ok: true })
    expect(JSON.stringify(renderStory(value, input))).not.toContain('{{')
  })

  it('checks real efficiency facts against labels and sides', () => {
    const game = sampleGame('SF-at-KC') // the Chiefs defense ranks 4th
    const findings = [LENSES.efficiency({ game, weather: null, weatherNote: null })]
    const input = { game, findings, outcomeIds: [] }
    const good = stubDraft(findings, game)
    expect(verifyDraft({ ...good, title: 'A leaky {{home}} defense' }, input)).toMatchObject({ ok: false, problems: [expect.stringContaining('rank is good')] })
    const step = (text: string) => ({ ...good, steps: [{ lens_id: 'efficiency' as const, text }, ...good.steps.slice(1)] })
    expect(verifyDraft(step('The {{home}} offense is {{efficiency_home_offense}}, and it goes at a visiting defense that is {{efficiency_away_run_defense}}.'), input)).toEqual({ ok: true })
    expect(verifyDraft(step('The {{home}} offense is {{efficiency_home_offense}}, with a plan that is {{efficiency_away_run_defense}}.'), input).ok).toBe(false)
  })

  it('refuses when no finding has facts', () => {
    expect(verifyDraft(GOOD[0].draft, { ...caseInput(GOOD[0]), findings: [] }).ok).toBe(false)
  })
})

describe('verifyTrimmed', () => {
  const [entry] = GOOD
  const input = caseInput(entry)
  const fine = 'The {{away}} run well enough on early downs to control the clock.'
  const bad = 'The {{home}} win 27 to 13.'

  it('drops a breaks_if line that fails and keeps the rest', () => {
    const result = verifyTrimmed({ ...entry.draft, breaks_if: [fine, bad] }, input)
    expect(result.verdict).toEqual({ ok: true })
    expect(result.draft.breaks_if).toEqual([fine])
  })

  it('still rejects a story with no good line left, or a problem anywhere else', () => {
    expect(verifyTrimmed({ ...entry.draft, breaks_if: [bad, bad] }, input).verdict.ok).toBe(false)
    const draft = { ...entry.draft, summary: bad, breaks_if: [fine, bad] }
    const result = verifyTrimmed(draft, input)
    expect(result.verdict.ok).toBe(false)
    expect(result.draft).toBe(draft)
  })
})

describe('buildRetryMessage', () => {
  it('lists the problems and caps their number', () => {
    const message = buildRetryMessage(Array.from({ length: 30 }, (_, index) => `problem ${index}`))
    expect(message).toContain('- problem 0')
    expect(message).not.toContain('- problem 10')
  })
})
