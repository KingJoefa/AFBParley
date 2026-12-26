import type { Fact, Finding, Lens, LensId, Metric, Side, WeekGame } from '@/engine/contracts'
import { getTeamDisplayName, type TeamCode } from '@/lib/nfl/teams'

export type { Fact, Finding, Lens, LensId, LensInput, Metric } from '@/engine/contracts'

// 1 -> "1st", 22 -> "22nd"
export function ordinal(value: number): string {
  const teens = value % 100 >= 11 && value % 100 <= 13
  const suffix = teens ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[value % 10] ?? 'th')
  return `${value}${suffix}`
}

// Metric.rank is 1-32 with 1 = best (or "most"), so "4th in the league".
export const rankText = (metric: Metric): string => `${ordinal(metric.rank)} in the league`

// For habits, where rank 1 means "most" and says nothing about good or bad. Not worded
// like rankText, because the writer is told what those ranks are worth.
export const howOften = ({ rank }: Metric): string => (rank === 1 ? 'the most in the league'
  : rank === 32 ? 'the least in the league'
    : rank <= 16 ? `${ordinal(rank)}-most in the league` : `${ordinal(33 - rank)}-least in the league`)

// "+0.12" / "-0.05", without a "-0.00".
export function signed(value: number, digits = 2): string {
  const text = Math.abs(value).toFixed(digits)
  return Number(text) === 0 ? text : `${value < 0 ? '-' : '+'}${text}`
}

export const percent = (share: number): string => `${Math.round(share * 100)}%`

// "Eagles". Every team name ends in its nickname. "49ers" has digits: a check
// that looks for stray numbers has to drop team names first.
export const nickname = (team: TeamCode): string => getTeamDisplayName(team).split(' ').at(-1)!

export type FactInput = {
  subject: string // who or what it describes: "Eagles offense", "Jalen Hurts", "Forecast wind"
  measure: string // what is measured: "rank in points added per play"
  text: string // drops into a sentence: "4th in the league"
  value?: string // the number behind a rank, for the screen only
  team: TeamCode | null
  source: string // "pbp", "games", "injuries", "schedule", "ftn" or "nws"
}

// const fact = factsFor('pressure'); fact('home_rush', { ... }) -> id "pressure_home_rush",
// label "Eagles pass rush, rank in hits and sacks". The label cannot lose its subject.
export function factsFor(lens: LensId) {
  return (key: string, input: FactInput): Fact => {
    if (!input.subject.trim()) throw new Error(`Fact ${lens}_${key} has no subject`)
    return {
      id: `${lens}_${key}`,
      text: input.text,
      ...(input.value && { value: input.value }),
      label: `${input.subject}, ${input.measure}`,
      team: input.team,
      source_id: input.source,
    }
  }
}

const NO_DATA_HEADLINE: Record<LensId, string> = {
  efficiency: 'No efficiency read for this game yet.',
  weather: 'No weather read for this game yet.',
  pressure: 'No pressure read for this game yet.',
  pace: 'No pace read for this game yet.',
  injuries: 'No injury read for this game yet.',
  playcalling: 'No play-calling read for this game yet.',
  bigplays: 'No big-play read for this game yet.',
  blitz: 'No blitz read for this game yet.',
  roles: 'No read on who is next in line yet.',
}

// `reason` is a finished sentence the reader sees.
export const noData = (lens: LensId, reason: string): Finding => ({
  lens_id: lens,
  state: 'no_data',
  headline: NO_DATA_HEADLINE[lens],
  detail: reason,
  facts: [],
  caveats: [],
})

/**
 * What a reader must know about either quarterback. Said once per game, not once
 * per lens. The writer gets it without the likely replacement's name, because a
 * guess must not become the starter in a story.
 */
export function quarterbackNotes(game: WeekGame, { nameReplacement = true } = {}): string[] {
  return (['away', 'home'] as const).flatMap(key => {
    const { quarterback } = game[key]
    if (!quarterback) return []
    const team = nickname(game.game[`${key}_team`])
    const { name, report_status: status, changed, likely_replacement: next } = quarterback
    if (status === 'out' || status === 'doubtful') {
      const who = nameReplacement && next
        ? `The replacement is not confirmed, but ${next} was the last other quarterback to play for them.`
        : 'The replacement is not confirmed.'
      return [`${name} is still named as the ${team} starter but is listed as ${status}. ${who} Read the ${team} offense numbers with care.`]
    }
    return [
      ...(changed ? [`${name} did not start the ${team}' last game, so their recent numbers may not fit.`] : []),
      ...(status === 'questionable' ? [`${name} is listed as questionable for the ${team}.`] : []),
    ]
  })
}

// For season numbers that depend on who was throwing.
export function quarterbackCaveat(side: Side, team: TeamCode): string[] {
  const { quarterback } = side
  if (!quarterback) return []
  const name = nickname(team)
  // quarterbackNotes already covers a starter who is out.
  if (quarterback.report_status === 'out' || quarterback.report_status === 'doubtful') return []
  return quarterback.share < 0.5
    ? [`The ${name}' numbers mostly come from games with other quarterbacks, not ${quarterback.name}.`]
    : []
}
