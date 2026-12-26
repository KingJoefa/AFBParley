import type { LeadBack } from '@/engine/contracts'
import type { TeamCode } from '@/lib/nfl/teams'
import type { Store } from '@/pipeline/store'

// Who carries the ball, whether he can play this week, and who is next. Used by the
// weekly job and the backtest. What counts as news is the lens's decision
// (engine/lenses/roles.ts), not this file's.

const MIN_GAMES = 4 // before a back can be called the lead
// After this many team games without him, the offense has a new lead back.
const MAX_MISSED = 3

export type CarryRow = { week: number; player_id: string; player: string; share: number }
export type Availability = {
  roster: Map<string, { team: TeamCode; reserve: boolean }> // this week, players on a team only
  report: Map<string, 'out' | 'doubtful' | 'questionable'>
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

/** `weeks`: every earlier week this team played. `rows`: its running backs' carries in them. */
export function findLeadBack(team: TeamCode, weeks: number[], rows: CarryRow[], { roster, report }: Availability): LeadBack | null {
  const backs = new Map<string, { name: string; shares: Map<number, number> }>()
  for (const row of rows) {
    if (roster.get(row.player_id)?.team !== team) continue
    const back = backs.get(row.player_id) ?? { name: row.player, shares: new Map() }
    back.shares.set(row.week, row.share)
    backs.set(row.player_id, back)
  }
  const [lead] = [...backs]
    .map(([id, { name, shares }]) => ({
      id, name, shares, average: mean([...shares.values()]),
      since: weeks.filter(week => week > Math.max(...shares.keys())),
    }))
    .filter(({ shares, since }) => shares.size >= MIN_GAMES && since.length <= MAX_MISSED)
    .sort((a, b) => b.average - a.average || a.id.localeCompare(b.id))
  if (!lead) return null
  const over = (shares: Map<number, number>, chosen: number[]) => mean(chosen.map(week => shares.get(week) ?? 0))
  const [next] = [...backs]
    .filter(([id]) => id !== lead.id && !roster.get(id)!.reserve && !['out', 'doubtful'].includes(report.get(id) ?? ''))
    .map(([id, { name, shares }]) => ({
      player_id: id, player: name,
      usual: over(shares, [...lead.shares.keys()]),
      since: lead.since.length ? over(shares, lead.since) : null,
    }))
    .filter(back => (back.since ?? back.usual) > 0)
    .sort((a, b) => (b.since ?? b.usual) - (a.since ?? a.usual) || a.player_id.localeCompare(b.player_id))
  return {
    player_id: lead.id, player: lead.name, share: lead.average, missed: lead.since.length,
    status: roster.get(lead.id)!.reserve ? 'reserve' : report.get(lead.id) ?? 'none',
    next: next ?? null,
  }
}

/** Null when the player or roster file is missing: without both, "available" would be a guess. */
export async function computeLeadBacks(store: Store, season: number, week: number): Promise<((team: TeamCode) => LeadBack | null) | null> {
  const listed = await store.all<{ player_id: string; team: TeamCode; status: string }>(
    `select player_id, team, status from rosters where season = ${season} and week = ${week} and player_id is not null`)
  const carries = await store.all<CarryRow & { team: TeamCode; position: string }>(`
    select week, team, player_id, player, position, carries / greatest(sum(carries) over (partition by week, team), 1) as share
    from usage where season = ${season} and week < ${week} qualify carries > 0`)
  if (!listed.length || !carries.length) return null
  const report = await store.all<{ player_id: string; status: 'out' | 'doubtful' | 'questionable' }>(`
    select gsis_id as player_id, lower(report_status) as status from injuries
    where season = ${season} and week = ${week} and gsis_id is not null and report_status in ('Out', 'Doubtful', 'Questionable')`)
  const availability: Availability = {
    // INA is decided at the stadium, so it says nothing before the game.
    roster: new Map(listed.filter(row => ['ACT', 'INA', 'RES'].includes(row.status))
      .map(row => [row.player_id, { team: row.team, reserve: row.status === 'RES' }])),
    report: new Map(report.map(row => [row.player_id, row.status])),
  }
  return team => {
    const rows = carries.filter(row => row.team === team).map(row => ({ ...row, week: Number(row.week) }))
    const weeks = [...new Set(rows.map(row => row.week))]
    return findLeadBack(team, weeks, rows.filter(row => ['RB', 'HB', 'FB'].includes(row.position)), availability)
  }
}
