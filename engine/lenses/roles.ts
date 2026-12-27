// Next man up lens: the lead back cannot play, and who gets his carries.
//
// The cutoff, 40% of the team's carries, was written down on 2026-12-26 before the test.
// After three games without him it is no longer news, so pipeline/lead-back.ts names a
// new lead back. A version for each team's top target failed the test and was dropped:
// see backtest/RESULTS.md.
//
// It speaks of the share of carries, never of yards, scoring or who wins. No outcome is
// suggested.
import type { Fact, LeadBack, Lens, LensInput } from '@/engine/contracts'
import { factsFor, nickname, noData, percent } from '@/engine/lenses/shared'
import table from '@/engine/track-record.json'
import type { TeamCode } from '@/lib/nfl/teams'

export const LEAD_SHARE = 0.4

export type NextTrack = {
  hits: number; games: number; since: number
  base: number // how often the same man beats his usual share when the lead back plays
  usual: number; got: number // average shares, before and in these games
}
const track = (table as { next_back?: NextTrack }).next_back

type Side = { key: 'home' | 'away'; team: TeamCode; filed: boolean; back: LeadBack | null }
export type Absence = { key: 'home' | 'away'; team: TeamCode; back: LeadBack; next: NonNullable<LeadBack['next']> }

function sides({ game }: LensInput): Side[] {
  return (['away', 'home'] as const).flatMap((key): Side[] => {
    const { lead_back: back, injury_report: filed } = game[key]
    return back === undefined ? [] : [{ key, team: game.game[`${key}_team`], filed, back: back && back.share >= LEAD_SHARE ? back : null }]
  })
}

export const absences = (input: LensInput): Absence[] => sides(input).flatMap(({ key, team, back }) => (
  back?.next && ['reserve', 'out', 'doubtful'].includes(back.status) ? [{ key, team, back, next: back.next }] : []))

const STATUS = { reserve: 'on the reserve list', out: 'ruled out', doubtful: 'doubtful', questionable: 'questionable', none: '' } as const

const day = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric' }).format(new Date(iso))

function describe({ team, back, next }: Absence): string {
  const dated = back.updated_at ? ` (latest update ${day(back.updated_at)})` : ''
  const since = next.since === null ? '' : ` and ${percent(next.since)} in the ${back.missed === 1 ? 'game' : `${back.missed} games`} since`
  return `${back.player}, who had ${percent(back.share)} of the ${nickname(team)}' carries, is ${STATUS[back.status]}${dated}.`
    + ` ${next.player} had ${percent(next.usual)} of the carries with him${since}.`
}

const headlineOf = ({ team, back, next }: Absence): string =>
  `The ${nickname(team)} ${back.status === 'doubtful' ? 'will likely be' : 'are'} without lead back ${back.player}, and ${next.player} is next in line.`

function factsOf({ key, team, back, next }: Absence): Fact[] {
  const fact = factsFor('roles')
  const name = nickname(team)
  // The writer sees labels and may not type a name, so none appears in one.
  return [
    // "out" or "doubtful" in this label is what stops the writer from having him play.
    fact(`${key}_back_out`, {
      subject: `${name} lead back`, measure: back.status === 'reserve' ? 'out, on the reserve list' : STATUS[back.status],
      text: back.player, team, source: back.status === 'reserve' ? 'players' : 'injuries',
    }),
    fact(`${key}_back_share`, {
      subject: `${name} lead back who is missing`, measure: 'share of the team\'s carries in the games he played',
      text: `${percent(back.share)} of the carries`, team, source: 'players',
    }),
    fact(`${key}_next`, { subject: `${name} next running back`, measure: 'in line for more carries', text: next.player, team, source: 'players' }),
    fact(`${key}_next_share`, {
      subject: `${name} next running back`,
      measure: 'share of the team\'s carries',
      // When it was goes in the sentence too, or a story reads one game as his role.
      text: next.since === null ? `${percent(next.usual)} of the carries before this absence`
        : `${percent(next.since)} of the carries in the ${back.missed === 1 ? 'one game' : `${back.missed} games`} since`, team, source: 'players',
    }),
  ]
}

export const roles: Lens = input => {
  const both = sides(input)
  if (both.length < 2) return noData('roles', 'There are no numbers yet for who carries the ball.')
  const found = absences(input)
  const waiting = both.filter(side => !side.filed).map(({ team }) => nickname(team))
  // A man on the reserve list is known early. "Nobody is missing" is not, until teams report.
  if (!found.length && waiting.length) {
    return noData('roles', `The ${waiting.join(' and the ')} have not said who will miss this game yet.`)
  }
  if (!found.length) {
    const known = both.flatMap(({ team, back }) => (back
      ? [`${back.player} has ${percent(back.share)} of the ${nickname(team)}' carries${back.status === 'questionable' ? ' and is questionable' : ''}.`]
      : [`The ${nickname(team)} have no clear lead back.`]))
    return { lens_id: 'roles', state: 'quiet', headline: 'Neither team is missing its lead back.', detail: known.join(' '), facts: [], caveats: [] }
  }
  return {
    lens_id: 'roles',
    state: 'material',
    headline: found.map(headlineOf).join(' '),
    detail: found.map(describe).join(' '),
    facts: found.flatMap(factsOf),
    caveats: [
      'A coach can still split the carries. This is what usually happens, not what the team has said.',
      ...waiting.map(name => `The ${name} have not filed game statuses yet, so others may be missing too.`),
    ],
    track_record: track && `In ${track.games} past games without a lead back, the next back beat his usual share of carries ${percent(track.hits / track.games)} of the time, against ${percent(track.base)} when the lead back played. On average his share went from ${percent(track.usual)} to ${percent(track.got)}. Counted since ${track.since}.`,
  }
}
