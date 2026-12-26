import { z } from 'zod'
import { GameSchema, TeamCodeSchema } from '@/lib/nfl/game'

// The frozen interface between the scheduled job, the backtest, the app and the
// screen. engine/ is pure: no network, no clock, no environment, no Next.

export const WEEK_FILE_VERSION = 1

const Iso = z.string().datetime({ offset: true })
const Num = z.number().finite()

// ---------- What a user can pick ----------

export const LENS_IDS = ['efficiency', 'weather', 'pressure', 'pace', 'injuries', 'playcalling', 'bigplays', 'blitz', 'roles'] as const
export const LensIdSchema = z.enum(LENS_IDS)
export type LensId = z.infer<typeof LensIdSchema>

export const LENS_LABELS: Record<LensId, string> = {
  efficiency: 'Efficiency',
  weather: 'Weather',
  pressure: 'Pressure',
  pace: 'Pace',
  injuries: 'Injuries',
  playcalling: 'Play calling',
  bigplays: 'Big plays',
  blitz: 'Blitz',
  roles: 'Next man up',
}

// Every outcome can be graded from a final score and the closing line.
export const OUTCOME_IDS = [
  'home_win', 'away_win', 'home_cover', 'away_cover',
  'game_over', 'game_under', 'blowout', 'one_score',
] as const
export const OutcomeIdSchema = z.enum(OUTCOME_IDS)
export type OutcomeId = z.infer<typeof OutcomeIdSchema>
// At most one outcome per group may be selected.
export const OUTCOME_GROUP: Record<OutcomeId, 'winner' | 'spread' | 'total' | 'margin'> = {
  home_win: 'winner', away_win: 'winner',
  home_cover: 'spread', away_cover: 'spread',
  game_over: 'total', game_under: 'total',
  blowout: 'margin', one_score: 'margin',
}

// ---------- Published by the scheduled job ----------

// League distribution of one metric, so a lens can say "4th" or "1.3 SD".
export const MetricSchema = z.object({
  value: Num,
  rank: z.number().int().min(1).max(32), // 1 = best for the team that owns it
  z: Num, // positive = better for the team that owns it
})
export type Metric = z.infer<typeof MetricSchema>
const M = MetricSchema.nullable()

// Season to date, regular season and playoffs, through the week before the game.
// Garbage time (win probability under 5% or over 95%) is left out.
export const TeamFeaturesSchema = z.object({
  team: TeamCodeSchema,
  games: z.number().int().min(0),
  through_week: z.number().int().min(0),
  // Offense, all quarterbacks
  off_pass_epa: M, // per dropback
  off_rush_epa: M, // per designed run
  off_epa: M, // per play
  off_success: M,
  // Defense (z and rank already flipped: positive z = good defense)
  def_pass_epa: M,
  def_rush_epa: M,
  def_epa: M,
  def_success: M,
  // Last four games
  off_epa_recent: M,
  def_epa_recent: M,
  // Share of dropbacks where the quarterback was hit or sacked
  off_pressure_allowed: M,
  def_pressure: M,
  // Tempo and tendency. Higher z = faster / more pass-heavy, not "better".
  neutral_seconds_per_play: M,
  pass_rate_over_expected: M,
  plays_per_game: M, // both teams combined
  // Added 2026-12-26. Optional, so a file published before then still loads.
  // Pass rate over expected by this team's opponents. Higher z = opponents throw more.
  def_pass_lean: M.optional(),
  // Share of dropbacks with a completion of 20+ yards
  off_big_pass: M.optional(),
  def_big_pass: M.optional(), // allowed; z and rank flipped, like def_epa
  // Share of charted dropbacks with a blitz (FTN, 2022 on). Higher z = blitzes more.
  def_blitz: M.optional(),
})
export type TeamFeatures = z.infer<typeof TeamFeaturesSchema>

// The quarterback expected to start, and what the offense has been with him.
export const QuarterbackSchema = z.object({
  player_id: z.string().min(1),
  name: z.string().min(1),
  dropbacks: z.number().int().min(0), // this season, this team
  share: z.number().min(0).max(1), // of the team's season dropbacks
  // EPA per dropback, shrunk toward replacement level for small samples
  epa: Num,
  // Team off_epa re-weighted to this quarterback, on the same z scale as off_epa
  team_off_epa_z: Num,
  changed: z.boolean(), // differs from the quarterback who started the last game
  report_status: z.enum(['none', 'questionable', 'doubtful', 'out']),
  // When the starter is out or doubtful: the last other quarterback to play. A guess, not an announcement.
  likely_replacement: z.string().min(1).nullable().optional(),
})
export type Quarterback = z.infer<typeof QuarterbackSchema>

export const InjurySchema = z.object({
  player: z.string().min(1),
  position: z.string().min(1),
  unit: z.enum(['offense', 'defense']),
  status: z.enum(['out', 'doubtful', 'questionable']),
  injury: z.string().min(1).nullable(),
  snap_share: z.number().min(0).max(1), // unit snap share in games played
})
export type Injury = z.infer<typeof InjurySchema>

const Share = z.number().min(0).max(1) // of the team's carries
export const LeadBackSchema = z.object({
  player_id: z.string().min(1),
  player: z.string().min(1),
  share: Share, // average in the games he played
  missed: z.number().int().min(0), // team games since he last carried the ball
  // reserve: on the reserve list, so he cannot play and is not on the game report
  status: z.enum(['none', 'questionable', 'doubtful', 'out', 'reserve']),
  updated_at: Iso.optional(), // latest ESPN update on him, when it agrees he is out
  next: z.object({
    player_id: z.string().min(1),
    player: z.string().min(1),
    usual: Share, // average over the games the lead back played
    since: Share.nullable(), // average since; null when he has not missed one
  }).nullable(),
})
export type LeadBack = z.infer<typeof LeadBackSchema>

export const SideSchema = z.object({
  features: TeamFeaturesSchema.nullable(),
  quarterback: QuarterbackSchema.nullable(),
  injuries: z.array(InjurySchema),
  // false until the team's report for this week exists; [] then means "none listed"
  injury_report: z.boolean(),
  // Added 2026-12-26. Absent when player or roster files could not be read; null when nobody leads.
  lead_back: LeadBackSchema.nullable().optional(),
  rest_days: z.number().int().min(0).nullable(),
})
export type Side = z.infer<typeof SideSchema>

export const LineSchema = z.object({
  home_spread: Num, // betting convention: -3.5 means the home team is favored by 3.5
  total: Num,
  source: z.string().min(1),
  as_of: Iso, // when we read it, not when the book set it
})

export const VenueSchema = z.object({
  name: z.string().min(1),
  roof: z.enum(['outdoor', 'canopy', 'retractable', 'enclosed']),
  latitude: Num,
  longitude: Num,
})

export const WeekGameSchema = z.object({
  game: GameSchema,
  kickoff_tbd: z.boolean(),
  venue: VenueSchema.nullable(),
  line: LineSchema.nullable(),
  home: SideSchema,
  away: SideSchema,
  notes: z.array(z.string()), // plain reasons for anything missing or in dispute
})
export type WeekGame = z.infer<typeof WeekGameSchema>

export const SourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  url: z.string().url(),
  fetched_at: Iso,
  covers: z.string().min(1), // e.g. "Plays through Week 15"
  state: z.enum(['ok', 'stale', 'failed']),
})

export const WeekFileSchema = z.object({
  schema_version: z.literal(WEEK_FILE_VERSION),
  generated_at: Iso,
  season: z.number().int(),
  week: z.number().int().min(1).max(25),
  round: z.string().min(1), // "Week 16", "Wild Card", ..., "Super Bowl"
  sources: z.array(SourceSchema).min(1),
  games: z.array(WeekGameSchema),
})
export type WeekFile = z.infer<typeof WeekFileSchema>

// ---------- Added on request ----------

export const WeatherSchema = z.object({
  temperature_f: Num,
  wind_mph: Num, // highest value in the forecast text
  gust_mph: Num.nullable(),
  precipitation_probability: z.number().min(0).max(100).nullable(),
  summary: z.string().min(1),
  forecast_at: Iso,
  source_url: z.string().url(),
})
export type Weather = z.infer<typeof WeatherSchema>

// ---------- What a lens returns ----------

// The only way a number, team or player reaches a story.
export const FactSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/), // unique within a game; prefix with the lens id
  text: z.string().min(1), // drops into a sentence: "4th in the league", "18 mph"
  value: z.string().min(1).optional(), // the number behind a rank, for the screen only; the writer never sees it
  label: z.string().min(1), // always names its subject: "Eagles offense, rank in EPA per play"
  team: TeamCodeSchema.nullable(), // the team it describes, so a story cannot credit the other one
  source_id: z.string().min(1), // a SourceSchema id, or "nws"
})
export type Fact = z.infer<typeof FactSchema>

export const FindingSchema = z.object({
  lens_id: LensIdSchema,
  // material: worth a story. quiet: data exists, nothing stands out. no_data: cannot say.
  state: z.enum(['material', 'quiet', 'no_data']),
  headline: z.string().min(1), // finished sentence for the screen, values filled in
  detail: z.string().min(1),
  facts: z.array(FactSchema), // empty when state is no_data
  caveats: z.array(z.string()), // e.g. an untested quarterback
  // How often this kind of finding came true in past games. For the screen; the writer never sees it.
  track_record: z.string().min(1).optional(),
})
export type Finding = z.infer<typeof FindingSchema>

export type LensInput = { game: WeekGame; weather: Weather | null; weatherNote: string | null }
export type Lens = (input: LensInput) => Finding

// ---------- Story ----------

// What the model returns. Values appear only as {{fact_id}}, teams only as
// {{home}} and {{away}}. No digits, number words or names of its own.
export const StoryDraftSchema = z.object({
  title: z.string(),
  summary: z.string(),
  steps: z.array(z.object({ lens_id: LensIdSchema, text: z.string() })),
  breaks_if: z.array(z.string()),
})
export type StoryDraft = z.infer<typeof StoryDraftSchema>

export const StorySchema = StoryDraftSchema.extend({
  fact_ids: z.array(z.string()), // facts actually cited
})
export type Story = z.infer<typeof StorySchema>

// ---------- API ----------

export const ScriptRequestSchema = z.object({
  game_id: GameSchema.shape.game_id,
  lens_ids: z.array(LensIdSchema).min(1).max(LENS_IDS.length),
  outcome_ids: z.array(OutcomeIdSchema).max(4),
}).strict()

export const NoStoryReasonSchema = z.enum([
  'not_configured', 'rate_limited', 'budget_spent', 'model_unavailable', 'failed_checks', 'nothing_material',
])
export type NoStoryReason = z.infer<typeof NoStoryReasonSchema>

// Every lens for one game, with no model call.
export const GameResponseSchema = z.object({
  game_id: z.string(),
  findings: z.array(FindingSchema),
  weather: WeatherSchema.nullable(),
  weather_note: z.string().nullable(),
})
export type GameResponse = z.infer<typeof GameResponseSchema>

export const ScriptResponseSchema = z.object({
  game_id: z.string(),
  findings: z.array(FindingSchema),
  story: StorySchema.nullable(),
  no_story: z.object({
    reason: NoStoryReasonSchema,
    message: z.string().min(1),
    problems: z.array(z.string()).optional(), // why the drafts were rejected; not shown on the page
  }).nullable(),
})
export type ScriptResponse = z.infer<typeof ScriptResponseSchema>

export const WeekResponseSchema = z.object({
  week: WeekFileSchema,
  // published: from the data branch. bundled: the copy shipped with the app.
  origin: z.enum(['published', 'bundled']),
  age_hours: z.number().min(0),
  stale: z.boolean(),
  scripts: z.boolean(), // whether written scripts are switched on
})
export type WeekResponse = z.infer<typeof WeekResponseSchema>
