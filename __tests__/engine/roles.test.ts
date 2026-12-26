import { describe, expect, it } from 'vitest'
import sample from '@/engine/sample-week.json'
import { FindingSchema, WeekFileSchema, type LeadBack, type StoryDraft, type WeekGame } from '@/engine/contracts'
import { roles } from '@/engine/lenses/roles'
import { buildStoryPrompt } from '@/engine/story'
import { verifyDraft } from '@/engine/verify'

const base = WeekFileSchema.parse(sample).games[0] // Texans at Eagles
const back = (change: Partial<LeadBack> = {}): LeadBack => ({
  player_id: 'a', player: 'Larry Leadman', share: 0.6, missed: 0, status: 'none',
  next: { player_id: 'b', player: 'Ned Nextup', usual: 0.12, since: null }, ...change,
})
const game = (home: LeadBack | null | undefined, away: LeadBack | null | undefined = back(), filed = true): WeekGame => ({
  ...base,
  home: { ...base.home, lead_back: home, injury_report: filed },
  away: { ...base.away, lead_back: away, injury_report: filed },
})
const input = (value: WeekGame) => ({ game: value, weather: null, weatherNote: null })
const run = (value: WeekGame) => FindingSchema.parse(roles(input(value)))

describe('next man up lens', () => {
  it('names who is out and who is next, with the shares and the record', () => {
    const finding = run(game(back({ status: 'out', updated_at: '2026-12-25T23:55:00.000Z' })))
    expect(finding.state).toBe('material')
    expect(finding.headline).toBe('The Eagles are without lead back Larry Leadman, and Ned Nextup is next in line.')
    expect(finding.detail).toBe("Larry Leadman, who had 60% of the Eagles' carries, is ruled out (latest update December 25). Ned Nextup had 12% of the carries with him.")
    expect(finding.track_record).toMatch(/^In \d+ past games without a lead back, the next back beat his usual share of carries \d+% of the time, against \d+% when/)
  })
  it('uses what has happened since when he has already missed games', () => {
    const next = { player_id: 'b', player: 'Ned Nextup', usual: 0.04, since: 0.75 }
    expect(run(game(back({ status: 'reserve', missed: 1, next }))).detail).toContain('on the reserve list. Ned Nextup had 4% of the carries with him and 75% in the game since.')
    expect(run(game(back({ status: 'doubtful' }))).headline).toContain('will likely be without')
  })
  it.each([
    ['a back under 40% of the carries', back({ status: 'out', share: 0.39 })],
    ['a questionable back', back({ status: 'questionable' })],
    ['nobody left to name', back({ status: 'out', next: null })],
    ['no lead back', null],
  ])('stays quiet for %s', (_name, value) => {
    const finding = run(game(value))
    expect(finding.state).toBe('quiet')
    expect(finding.facts).toEqual([])
    expect(finding.track_record).toBeUndefined()
  })
  it('does not say nobody is missing before teams report, but does report the reserve list', () => {
    expect(run(game(back(), back(), false)).state).toBe('no_data')
    const early = run(game(back({ status: 'reserve' }), back(), false))
    expect(early.state).toBe('material')
    expect(early.caveats.join()).toContain('have not filed')
  })
  it('has no data when a published file predates it', () => {
    expect(run(game(undefined, undefined)).state).toBe('no_data')
    const { lead_back: _, ...home } = base.home
    expect(run({ ...base, home }).state).toBe('no_data')
  })
})

describe('next man up in a script', () => {
  const value = game(back({ status: 'out' }))
  const story = { game: value, findings: [run(value)], outcomeIds: [] }
  const draft = (step: string): StoryDraft => ({
    title: 'A new pair of legs in the backfield',
    summary: 'The {{home}} hand the ball to {{roles_home_next}} and find out early whether the plan still works without {{roles_home_back_out}}.',
    steps: [{ lens_id: 'roles', text: step }, { lens_id: 'roles', text: 'The {{home}} lean on {{roles_home_next}}, who had {{roles_home_next_share}} before this.' }],
    breaks_if: ['The {{home}} split the carries and nobody finds a rhythm.', 'The {{away}} jump ahead and the run game never matters.'],
  })
  it('gives the writer no names in labels', () => {
    for (const fact of story.findings[0].facts) expect(fact.label).not.toMatch(/Leadman|Nextup/)
    expect(buildStoryPrompt(story).user).not.toMatch(/past games|of the time/)
  })
  it('lets a story say the lead back is out only with his fact, and never lets him play', () => {
    expect(verifyDraft(draft('With {{roles_home_back_out}} ruled out, the {{home}} start with a different runner on first down.'), story)).toEqual({ ok: true })
    expect(verifyDraft(draft('The {{home}} are without an injured starter, so {{roles_home_next}} gets the first carry.'), story).ok).toBe(false)
    expect(verifyDraft(draft('The {{home}} give it to {{roles_home_back_out}} on first down and he keeps the chains moving.'), story).ok).toBe(false)
    expect(verifyDraft(draft('The {{home}} trust Nextup to carry it on first down and keep the chains moving.'), story).ok).toBe(false)
  })
})
