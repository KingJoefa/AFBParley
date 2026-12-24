import {
  chooseWeek, currentSeason, easternToIso, espnRequests, fetchEspn, mergeSchedule, parseEspnScoreboard, placeholderWeeks,
  roundLabel, type EspnGame, type NflverseGame, type SavedSchedule,
} from '@/pipeline/schedule'
import type { TeamCode } from '@/lib/nfl/teams'

const SEASON = 2026

function event(away: string, home: string, date: string, extra: Record<string, unknown> = {}) {
  return {
    id: `${away}${home}`,
    name: `${away} at ${home}`,
    date,
    competitions: [{
      date,
      neutralSite: false,
      venue: { fullName: 'Lambeau Field' },
      status: { type: { name: 'STATUS_SCHEDULED', state: 'pre', completed: false } },
      competitors: [
        { homeAway: 'home', team: { abbreviation: home } },
        { homeAway: 'away', team: { abbreviation: away } },
      ],
      ...extra,
    }],
  }
}
const payload = (type: number, week: number, events: unknown[]) => ({ season: { year: SEASON, type }, week: { number: week }, events })
const headline = (text: string) => ({ notes: [{ type: 'event', headline: text }] })

const row = (week: number, away: TeamCode, home: TeamCode, gameday: string, gametime: string, extra: Partial<NflverseGame> = {}): NflverseGame => ({
  week, gameday, gametime, away_team: away, home_team: home, away_score: null, home_score: null, location: 'Home',
  stadium: 'Lambeau Field', home_spread: -3, total_line: 44, away_rest: 7, home_rest: 7,
  away_qb_id: 'a', home_qb_id: 'h', away_qb_name: 'Away Passer', home_qb_name: 'Home Passer', ...extra,
})
const blank = { home_spread: null, total_line: null, away_qb_id: null, home_qb_id: null, away_qb_name: null, home_qb_name: null }
const espnGame = (week: number, away: TeamCode, home: TeamCode, kickoff: string, extra: Partial<EspnGame> = {}): EspnGame =>
  ({ week, away, home, kickoff, neutral: false, status: 'scheduled', venue: 'Lambeau Field', ...extra })
const merge = (nflverse: NflverseGame[], espn: EspnGame[] = [], saved: SavedSchedule['games'] = []) => mergeSchedule({
  nflverse, espn, nflverseFetchedAt: '2026-12-24T09:00:00.000Z',
  saved: { season: SEASON, imported_at: '2026-12-22T00:00:00.000Z', games: saved },
})

describe('ESPN scoreboard', () => {
  it('reads a regular-season week', () => {
    const { games, skipped } = parseEspnScoreboard(payload(2, 16, [
      event('WSH', 'LAR', '2026-12-27T18:00Z', { neutralSite: true, status: { type: { name: 'STATUS_FINAL', state: 'post', completed: true } } }),
    ]), { season: SEASON, type: 2, week: 16 })
    expect(skipped).toEqual([])
    expect(games).toEqual([{
      week: 16, away: 'WAS', home: 'LAR', kickoff: '2026-12-27T18:00:00.000Z', neutral: true, status: 'final', venue: 'Lambeau Field',
    }])
  })

  it('treats a time ESPN marks as invalid as date only', () => {
    const { games } = parseEspnScoreboard(payload(2, 18, [event('CHI', 'GB', '2027-01-10T18:00Z', { timeValid: false })]),
      { season: SEASON, type: 2, week: 18 })
    expect(games[0].kickoff).toBe('2027-01-10T05:00:00.000Z')
  })

  it('rejects an answer for another week or season', () => {
    expect(() => parseEspnScoreboard(payload(2, 15, []), { season: SEASON, type: 2, week: 16 })).toThrow(/ESPN answered for/)
    expect(() => parseEspnScoreboard({ error: 'no' }, { season: SEASON, type: 2, week: 16 })).toThrow()
  })

  it('skips one broken event and keeps the rest', () => {
    const { games, skipped } = parseEspnScoreboard(payload(2, 16, [{ id: 1 }, event('CHI', 'GB', '2026-12-27T18:00Z'), event('DAL', 'NYG', 'soon')]),
      { season: SEASON, type: 2, week: 16 })
    expect(games).toHaveLength(1)
    expect(skipped).toHaveLength(2)
  })

  it.each([
    [1, 'NFC Wild Card Playoffs', 19, 'Wild Card'],
    [2, 'AFC Divisional Playoffs', 20, 'Divisional'],
    [3, 'AFC Championship', 21, 'Conference Championship'],
    [4, 'Super Bowl LXI', 22, 'Super Bowl'],
    [5, 'Super Bowl LXI', 22, 'Super Bowl'],
    [5, '', 22, 'Super Bowl'],
    [1, '', 19, 'Wild Card'],
  ])('maps ESPN playoff week %i "%s" to week %i', (espnWeek, title, week, label) => {
    const { games } = parseEspnScoreboard(payload(3, espnWeek, [event('CHI', 'GB', '2027-01-17T18:00Z', headline(title))]),
      { season: SEASON, type: 3, week: espnWeek })
    expect(games[0].week).toBe(week)
    expect(roundLabel(SEASON, week)).toBe(label)
  })

  it('drops the Pro Bowl and reports matchups that are not set', () => {
    const request = { season: SEASON, type: 3 as const, week: 4 }
    expect(parseEspnScoreboard(payload(3, 4, [event('AFC', 'NFC', '2027-02-07T20:00Z', headline('Pro Bowl Games'))]), request))
      .toEqual({ games: [], skipped: [] })
    const { games, skipped } = parseEspnScoreboard(payload(3, 2, [event('TBD', 'GB', '2027-01-23T21:30Z', headline('NFC Divisional Playoffs'))]),
      { season: SEASON, type: 3, week: 2 })
    expect(games).toEqual([])
    expect(skipped[0]).toMatch(/^Divisional: .*no confirmed matchup yet$/)
  })

  it('asks for both possible Super Bowl weeks', () => {
    expect(espnRequests(SEASON, 16)).toEqual([{ season: SEASON, type: 2, week: 16 }])
    expect(espnRequests(SEASON, 22).map(request => request.week)).toEqual([4, 5])
  })

  it('reports an outage without throwing', async () => {
    const down = (async () => { throw new Error('blocked') }) as typeof fetch
    const result = await fetchEspn(SEASON, [16], down)
    expect(result.weeks.has(16)).toBe(false)
    expect(result.errors).toEqual(['Week 16: blocked'])
  })
})

describe('merging sources', () => {
  it('converts Eastern times on both sides of the clock change', () => {
    expect(easternToIso('2026-10-25', '13:00')).toBe('2026-10-25T17:00:00.000Z')
    expect(easternToIso('2026-12-27', '13:00')).toBe('2026-12-27T18:00:00.000Z')
    expect(easternToIso('2026-09-13', '9:30')).toBe('2026-09-13T13:30:00.000Z')
  })

  it('shows the ESPN time and names nflverse when both have a real, different one', () => {
    const [game] = merge([row(17, 'KC', 'LAC', '2027-01-03', '13:00')], [espnGame(17, 'KC', 'LAC', '2027-01-03T01:00:00.000Z')])
    expect(game.kickoff).toBe('2027-01-03T01:00:00.000Z')
    expect(game.notes).toEqual([
      'The kickoff shown, Saturday, January 2 at 8:00 PM ET, comes from ESPN. nflverse lists Sunday, January 3 at 1:00 PM ET.',
    ])
    expect(game.homeRest).toBe(6)
  })

  it('never lets a placeholder replace a real time, and says nothing about it', () => {
    const [game] = merge([row(17, 'KC', 'LAC', '2027-01-03', '16:25')], [espnGame(17, 'KC', 'LAC', '2027-01-03T05:00:00.000Z')])
    expect(game.kickoff).toBe('2027-01-03T21:25:00.000Z')
    expect(game.kickoffSource).toBe('nflverse')
    expect(game.notes).toEqual([])
  })

  it('ignores the 13:00 placeholders of an unscheduled week', () => {
    const rows = [row(18, 'CHI', 'MIN', '2027-01-10', '13:00', blank), row(18, 'DET', 'GB', '2027-01-10', '13:00', blank)]
    expect(placeholderWeeks(rows)).toEqual(new Set([18]))
    const games = merge(rows, [espnGame(18, 'CHI', 'MIN', '2027-01-10T01:15:00.000Z')])
    expect(games.map(game => game.kickoff)).toEqual(['2027-01-10T01:15:00.000Z', '2027-01-10T05:00:00.000Z'])
    expect(games[0].notes).toEqual([])
    // ESPN answered for the week but left this one out.
    expect(games[1].notes).toEqual(['ESPN did not list this game, so its kickoff comes from nflverse.'])
  })

  it('still sees placeholders once lines are posted but every game has the same time', () => {
    const rows = [row(18, 'CHI', 'MIN', '2027-01-10', '13:00'), row(18, 'DET', 'GB', '2027-01-10', '13:00'), row(18, 'SEA', 'LAR', '2027-01-10', '13:00')]
    expect(placeholderWeeks(rows)).toEqual(new Set([18]))
  })

  it('keeps the nflverse home team, whose side the line is written for', () => {
    const games = merge([row(22, 'SEA', 'NE', '2027-02-14', '18:30')], [espnGame(22, 'NE', 'SEA', '2027-02-14T23:30:00.000Z', { neutral: true })])
    expect(games).toHaveLength(1)
    expect(games[0]).toMatchObject({ home: 'NE', away: 'SEA', neutral: true, line: { home_spread: -3 } })
  })

  it('takes a playoff game only ESPN has, without a line', () => {
    const [game] = merge([], [espnGame(19, 'CHI', 'GB', '2027-01-17T18:00:00.000Z')])
    expect(game).toMatchObject({ week: 19, line: null, homeStarter: null, homeRest: null })
  })

  it('drops an implausible line', () => {
    expect(merge([row(16, 'CHI', 'GB', '2026-12-27', '13:00', { total_line: 4 })])[0].line).toBeNull()
  })
})

describe('choosing the week', () => {
  const played = { away_score: 10, home_score: 20 }
  const season = merge([
    row(16, 'HOU', 'PHI', '2026-12-24', '20:15'), row(16, 'NYG', 'DET', '2026-12-28', '20:15'),
    row(17, 'BAL', 'CIN', '2026-12-31', '20:15'),
    row(18, 'CHI', 'MIN', '2027-01-10', '20:20'),
  ])
  const wildCard = espnGame(19, 'CHI', 'GB', '2027-01-16T21:30:00.000Z')
  const superBowl = espnGame(22, 'NE', 'SEA', '2027-02-14T23:30:00.000Z')
  const withPlayoffs = (...espn: EspnGame[]) => [...season, ...merge([], espn)]
  const at = (games: typeof season, now: string) => chooseWeek(SEASON, games, new Date(now))

  it('stays on a week until its last game window ends', () => {
    expect(at(season, '2026-12-26T12:00:00Z')).toEqual({ week: 16, phase: 'current' })
    expect(at(season, '2026-12-29T07:14:00Z').week).toBe(16)
    expect(at(season, '2026-12-29T07:16:00Z').week).toBe(17)
  })
  it('handles Week 18', () => {
    expect(at(season, '2027-01-08T12:00:00Z')).toEqual({ week: 18, phase: 'current' })
  })
  it('waits on Week 18 until a Wild Card matchup is known', () => {
    expect(at(season, '2027-01-11T12:00:00Z')).toEqual({ week: 18, phase: 'waiting' })
    expect(at(withPlayoffs(wildCard), '2027-01-11T12:00:00Z')).toEqual({ week: 19, phase: 'current' })
  })
  it('handles the two weeks around the Super Bowl', () => {
    const all = withPlayoffs(wildCard, superBowl)
    expect(at(all, '2027-02-03T12:00:00Z')).toEqual({ week: 22, phase: 'current' })
    expect(at(all, '2027-02-15T12:00:00Z')).toEqual({ week: 22, phase: 'waiting' })
  })
  it('stops after the season', () => {
    expect(at(withPlayoffs(superBowl), '2027-02-20T12:00:00Z').phase).toBe('over')
    expect(at(withPlayoffs(superBowl), '2027-07-01T12:00:00Z').phase).toBe('over')
  })
  it('is not held back by a postponed game', () => {
    const games = [...season, ...merge([row(15, 'BUF', 'NYJ', '2026-12-30', '20:15')], [espnGame(15, 'BUF', 'NYJ', '2026-12-31T01:15:00.000Z', { status: 'postponed' })])]
    expect(at(games, '2026-12-26T12:00:00Z').week).toBe(16)
  })
  it('moves to a new season two weeks before it starts', () => {
    const list = [{ season: 2026, gameday: '2027-02-14' }, { season: 2027, gameday: '2027-09-09' }]
    expect(currentSeason(list, new Date('2027-08-20T00:00:00Z'))).toBe(2026)
    expect(currentSeason(list, new Date('2027-08-27T00:00:00Z'))).toBe(2027)
  })
  it('marks a scored game as final', () => {
    expect(merge([row(16, 'HOU', 'PHI', '2026-12-24', '20:15', played)])[0].status).toBe('final')
  })
})
