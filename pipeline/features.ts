import type { Injury, Metric, Quarterback, TeamFeatures } from '@/engine/contracts'
import type { TeamCode } from '@/lib/nfl/teams'
import type { Store } from '@/pipeline/store'

// Used by the weekly job and by the backtest, so both see the same numbers.
// Everything here uses only games from weeks before `week`.

const RECENT_WEEKS = 4
// Dropbacks of evidence before a quarterback's own rate outweighs replacement level.
const QB_PRIOR_DROPBACKS = 150
const LAST_SEASON_WEIGHT = 0.5
const MIN_CHARTED_GAMES = 3

export const finalRegularWeek = (season: number) => (season >= 2021 ? 18 : 17)

type Raw = Record<string, number | string | null> & { team: TeamCode }
type MetricKey = Exclude<keyof TeamFeatures, 'team' | 'games' | 'through_week'>

// Direction: 1 when a high value is good for (or simply "more" of) the owner.
const DIRECTION: Record<MetricKey, 1 | -1> = {
  off_pass_epa: 1, off_rush_epa: 1, off_epa: 1, off_success: 1,
  def_pass_epa: -1, def_rush_epa: -1, def_epa: -1, def_success: -1,
  off_epa_recent: 1, def_epa_recent: -1,
  off_pressure_allowed: -1, def_pressure: 1,
  def_pass_lean: 1, off_big_pass: 1, def_big_pass: -1, def_blitz: 1,
  neutral_seconds_per_play: -1, pass_rate_over_expected: 1, plays_per_game: 1,
}

export type WeekFeatures = {
  teams: Map<TeamCode, TeamFeatures>
  quarterback(team: TeamCode, playerId: string, name: string, status?: Quarterback['report_status']): Quarterback | null
}

const number = (value: unknown): number | null => {
  if (value === null || value === undefined) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export async function computeFeatures(store: Store, season: number, week: number): Promise<WeekFeatures> {
  const before = `season = ${season} and week < ${week}`
  // Many teams rest starters in the last regular week, so it says little about playoff form.
  const lastWeek = finalRegularWeek(season)
  const restingWeek = week > lastWeek ? `where week <> ${lastWeek}` : ''
  const rows = await store.all<Raw>(`
    with base as (select * from plays where ${before}),
    lastweeks as (select team, week, row_number() over (partition by team order by week desc) r
      from (select distinct off as team, week from base ${restingWeek})),
    o as (select off as team, count(distinct game_id) games, max(week) through_week,
        avg(epa) filter (live and dropback) off_pass_epa,
        avg(epa) filter (live and not dropback) off_rush_epa,
        avg(epa) filter (live) off_epa, avg(success) filter (live) off_success,
        avg(dropback::int) filter (live) dropback_share,
        avg(neutral_gap) neutral_seconds_per_play,
        avg(pass_oe) filter (live) / 100 pass_rate_over_expected,
        avg(hit::int) filter (dropback) off_pressure_allowed,
        avg(big_pass::int) filter (dropback) off_big_pass
      from base group by 1),
    d as (select def as team,
        avg(epa) filter (live and dropback) def_pass_epa,
        avg(epa) filter (live and not dropback) def_rush_epa,
        avg(epa) filter (live) def_epa, avg(success) filter (live) def_success,
        avg(hit::int) filter (dropback) def_pressure,
        avg(pass_oe) filter (live) / 100 def_pass_lean,
        avg(big_pass::int) filter (dropback) def_big_pass,
        case when count(distinct game_id) filter (blitz is not null) >= ${MIN_CHARTED_GAMES} then avg(blitz::int) end def_blitz
      from base group by 1),
    recent as (select l.team, avg(p.epa) filter (p.off = l.team and p.live) off_epa_recent,
        avg(p.epa) filter (p.def = l.team and p.live) def_epa_recent
      from lastweeks l join base p on p.week = l.week and (p.off = l.team or p.def = l.team)
      where l.r <= ${RECENT_WEEKS} group by 1),
    tempo as (select team, avg(n) plays_per_game from (
        select game_id, count(*) n from base group by 1) g
      join (select distinct game_id, off as team from base) t using (game_id) group by 1)
    select o.*, d.* exclude (team), recent.* exclude (team), tempo.plays_per_game
    from o join d using (team) join recent using (team) join tempo using (team)`)

  const spread = {} as Record<MetricKey, { mean: number; sd: number; sorted: number[] }>
  const keys = Object.keys(DIRECTION) as MetricKey[]
  for (const key of keys) {
    const values = rows.map(row => number(row[key])).filter((value): value is number => value !== null)
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length
    const sd = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length)
    spread[key] = { mean, sd, sorted: values.sort((a, b) => (b - a) * DIRECTION[key]) }
  }
  const metric = (row: Raw, key: MetricKey): Metric | null => {
    const value = number(row[key])
    const { mean, sd, sorted } = spread[key]
    if (value === null || !(sd > 0)) return null
    return { value, rank: sorted.indexOf(value) + 1, z: ((value - mean) / sd) * DIRECTION[key] }
  }
  const teams = new Map(rows.map(row => [row.team, {
    team: row.team,
    games: Number(row.games),
    through_week: Number(row.through_week),
    ...Object.fromEntries(keys.map(key => [key, metric(row, key)])),
  } as TeamFeatures]))

  // Quarterbacks: this season plus half-weighted last season, any team.
  const passers = await store.all<{ player_id: string; now: string; now_epa: number | null; prev: string; prev_epa: number | null }>(`
    select player_id, count(*) filter (season = ${season}) now, sum(qb_epa) filter (season = ${season}) now_epa,
      count(*) filter (season = ${season - 1}) prev, sum(qb_epa) filter (season = ${season - 1}) prev_epa
    from plays where dropback and player_id is not null
      and ((${before}) or season = ${season - 1}) group by 1`)
  // Replacement level: last season's passers outside the 32 busiest. Known before the season starts.
  const [{ replacement }] = await store.all<{ replacement: number | null }>(`
    select sum(e) / sum(n) replacement from (
      select sum(qb_epa) e, count(*) n, row_number() over (order by count(*) desc, player_id) r
      from plays where dropback and player_id is not null and season = ${season - 1} group by player_id) where r > 32`)
  const prior = number(replacement) ?? -0.1
  const rate = new Map(passers.map(row => {
    const prev = LAST_SEASON_WEIGHT * Number(row.prev)
    const total = (number(row.now_epa) ?? 0) + LAST_SEASON_WEIGHT * (number(row.prev_epa) ?? 0)
    return [row.player_id, (total + prior * QB_PRIOR_DROPBACKS) / (Number(row.now) + prev + QB_PRIOR_DROPBACKS)]
  }))
  const usage = await store.all<{ team: TeamCode; player_id: string; n: string }>(`
    select off as team, player_id, count(*) n from plays
    where dropback and player_id is not null and ${before} group by 1, 2`)
  const lastStarter = new Map((await store.all<{ team: TeamCode; player_id: string }>(`
    select team, arg_max(player_id, week) player_id from starts where ${before} ${restingWeek.replace('where', 'and')} group by 1`))
    .map(row => [row.team, row.player_id]))

  return {
    teams,
    quarterback(team, playerId, name, status = 'none') {
      const features = teams.get(team)
      const row = rows.find(candidate => candidate.team === team)
      if (!features?.off_epa || !row) return null
      const mix = usage.filter(entry => entry.team === team)
      const all = mix.reduce((sum, entry) => sum + Number(entry.n), 0)
      const own = Number(mix.find(entry => entry.player_id === playerId)?.n ?? 0)
      const epa = rate.get(playerId) ?? prior
      const seasonEpa = mix.reduce((sum, entry) => sum + Number(entry.n) * (rate.get(entry.player_id) ?? prior), 0) / all
      const shift = (number(row.dropback_share) ?? 0) * (epa - seasonEpa)
      return {
        player_id: playerId,
        name,
        dropbacks: own,
        share: own / all,
        epa,
        team_off_epa_z: features.off_epa.z + shift / spread.off_epa.sd,
        changed: lastStarter.get(team) !== playerId,
        report_status: status,
      }
    },
  }
}

const OFFENSE = new Set(['QB', 'RB', 'FB', 'HB', 'WR', 'TE', 'T', 'OT', 'G', 'OG', 'C', 'OL'])
const DEFENSE = new Set(['DE', 'DT', 'NT', 'DL', 'EDGE', 'LB', 'ILB', 'OLB', 'MLB', 'CB', 'S', 'FS', 'SS', 'SAF', 'DB'])

// A quarterback last seen longer ago than this may be hurt or gone.
const REPLACEMENT_WEEKS = 4

// The same rule as nameKey below, for names already in hand.
const keyOf = (name: string) => name.toLowerCase().replace(/ (jr|sr|ii+|iv|v)\.?$/, '').replace(/[^a-z]/g, '')
const nameKey = (column: string) =>
  `regexp_replace(regexp_replace(lower(${column}), ' (jr|sr|ii+|iv|v)\\.?$', ''), '[^a-z]', '', 'g')`

// Snap share is the average over games the player appeared in, matched by name within team.
export async function computeInjuries(store: Store, season: number, week: number): Promise<{
  byTeam: Map<TeamCode, Injury[]>
  // Teams with at least one game status this week. Before that, "none listed" means nothing.
  reported: Set<TeamCode>
  quarterbackStatus: Map<string, Quarterback['report_status']>
  likelyReplacement(team: TeamCode, starter: string): string | null
}> {
  const rows = await store.all<{
    team: TeamCode; gsis_id: string | null; full_name: string; position: string
    report_status: string; injury: string | null; off_share: number | null; def_share: number | null
  }>(`
    with s as (select team, ${nameKey('player')} k,
        avg(offense_pct) off_share, avg(defense_pct) def_share
      from snaps where season = ${season} and week < ${week} group by 1, 2)
    select distinct i.*, s.off_share, s.def_share from injuries i
    left join s on s.team = i.team
      and s.k = ${nameKey('i.full_name')}
    where i.season = ${season} and i.week = ${week} and i.report_status in ('Out', 'Doubtful', 'Questionable')`)
  const byTeam = new Map<TeamCode, Injury[]>()
  const quarterbackStatus = new Map<string, Quarterback['report_status']>()
  for (const row of rows) {
    const status = row.report_status.toLowerCase() as Injury['status']
    if (row.position === 'QB' && row.gsis_id) quarterbackStatus.set(row.gsis_id, status)
    const unit = OFFENSE.has(row.position) ? 'offense' : DEFENSE.has(row.position) ? 'defense' : null
    if (!unit) continue
    byTeam.set(row.team, [...(byTeam.get(row.team) ?? []), {
      player: row.full_name,
      position: row.position,
      unit,
      status,
      injury: row.injury,
      snap_share: Number((unit === 'offense' ? row.off_share : row.def_share) ?? 0),
    }])
  }
  for (const list of byTeam.values()) list.sort((a, b) => b.snap_share - a.snap_share)

  const played = await store.all<{ team: TeamCode; player: string }>(`
    select team, player from snaps where season = ${season} and week < ${week} and week >= ${week - REPLACEMENT_WEEKS}
      and position = 'QB' and offense_pct > 0
    order by week desc, offense_pct desc, player`)
  const missing = new Set(rows.filter(row => row.report_status !== 'Questionable').map(row => `${row.team} ${keyOf(row.full_name)}`))
  return {
    byTeam,
    reported: new Set(rows.map(row => row.team)),
    quarterbackStatus,
    likelyReplacement: (team, starter) => played.find(row => (
      row.team === team && keyOf(row.player) !== keyOf(starter) && !missing.has(`${team} ${keyOf(row.player)}`)
    ))?.player ?? null,
  }
}
