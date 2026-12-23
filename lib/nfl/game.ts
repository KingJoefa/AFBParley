import { z } from 'zod'
import { NFL_TEAM_CODES, type TeamCode } from '@/lib/nfl/teams'

export const SeasonSchema = z.number().int().min(2000).max(2100)
export const WeekSchema = z.number().int().min(1).max(25)
export const TeamCodeSchema = z.enum(NFL_TEAM_CODES as [TeamCode, ...TeamCode[]])
export const GameStatusSchema = z.enum(['scheduled', 'live', 'final', 'postponed', 'canceled'])

export const GameSchema = z.object({
  game_id: z.string().regex(/^\d{4}-wk\d{2}-[A-Z]{2,3}-at-[A-Z]{2,3}$/),
  season: SeasonSchema,
  week: WeekSchema,
  round: z.string().min(1).optional(),
  away_team: TeamCodeSchema,
  home_team: TeamCodeSchema,
  kickoff: z.string().datetime({ offset: true }),
  neutral_site: z.boolean().default(false),
  status: GameStatusSchema.default('scheduled'),
  venue: z.string().min(1).optional(),
  display: z.string().min(1),
}).refine(game => game.away_team !== game.home_team, {
  message: 'A game must contain two different teams',
  path: ['home_team'],
})

export type Game = z.infer<typeof GameSchema>

const GAME_WINDOW_MS = 6 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const EASTERN_CLOCK = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'America/New_York',
})

// Schedule sources publish midnight Eastern for games whose time the league
// has not set. No NFL game kicks off then, so only the date is meaningful.
export function isKickoffTbd(kickoff: string): boolean {
  return EASTERN_CLOCK.format(new Date(kickoff)) === '00:00'
}

// When a game stops counting as current. A TBD game may start at any time that day.
export function gameWindowEnd(kickoff: string): number {
  return Date.parse(kickoff) + GAME_WINDOW_MS + (isKickoffTbd(kickoff) ? DAY_MS : 0)
}

export function createGameId(params: {
  season: number
  week: number
  awayTeam: TeamCode
  homeTeam: TeamCode
}): string {
  const week = String(params.week).padStart(2, '0')
  return `${params.season}-wk${week}-${params.awayTeam}-at-${params.homeTeam}`
}
