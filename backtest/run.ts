import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { LENS_IDS, LENS_LABELS, type LeadBack, type LensInput, type OutcomeId } from '@/engine/contracts'
import { runLenses } from '@/engine/lenses'
import { bigplaysClaims } from '@/engine/lenses/bigplays'
import { blitzClaims } from '@/engine/lenses/blitz'
import { EFFICIENCY_RULES } from '@/engine/lenses/efficiency'
import { INJURIES_RULES, shortHanded } from '@/engine/lenses/injuries'
import { PACE_RULES } from '@/engine/lenses/pace'
import { absences, LEAD_SHARE, type NextTrack } from '@/engine/lenses/roles'
import { playcallingClaims } from '@/engine/lenses/playcalling'
import { PRESSURE_RULES, pressureClaims } from '@/engine/lenses/pressure'
import { CLAIM_IDS, type Claim, type ClaimId, type Track } from '@/engine/lenses/track'
import { WEATHER_RULES } from '@/engine/lenses/weather'
import { FIRST_ROSTER_SEASON } from '@/pipeline/store'
import { replay, type Replayed, type Split } from '@/backtest/replay'

// npx tsx backtest/run.ts          everything; rewrites the results section of RESULTS.md
// npx tsx backtest/run.ts --rates  how often each lens is material, and nothing about results

const SPLITS: [Split, string][] = [
  ['tune', '2021-24'], ['check', '2025-26'], ['untouched', '2013-20'], ['postseason', 'Postseason'],
]
const RULES: Record<string, (input: LensInput) => OutcomeId | null> = {
  ...EFFICIENCY_RULES, ...PACE_RULES, ...WEATHER_RULES, ...PRESSURE_RULES, ...INJURIES_RULES,
}
export const BLOWOUT_MARGIN = 14
export const ONE_SCORE_MARGIN = 8

// true, false, or null for a push, a tie or a missing line.
function grade(outcome: OutcomeId, { home, away, input }: Replayed): boolean | null {
  const margin = home - away
  const line = input.game.line
  const signed = (value: number): boolean | null => (value === 0 ? null : value > 0)
  switch (outcome) {
    case 'home_win': return signed(margin)
    case 'away_win': return signed(-margin)
    case 'home_cover': return line && signed(margin + line.home_spread)
    case 'away_cover': return line && signed(-margin - line.home_spread)
    case 'game_over': return line && signed(home + away - line.total)
    case 'game_under': return line && signed(line.total - home - away)
    case 'blowout': return Math.abs(margin) >= BLOWOUT_MARGIN
    case 'one_score': return Math.abs(margin) <= ONE_SCORE_MARGIN
  }
}

function wilson(hits: number, n: number): [number, number] {
  const z = 1.96
  const p = hits / n
  const center = (p + z * z / (2 * n)) / (1 + z * z / n)
  const half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
  return [center - half, center + half]
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const pct = (value: number) => `${(value * 100).toFixed(1)}%`

type Result = { n: number; hits: number; rate: number; baseline: number; low: number; high: number; similarSpread: number | null }

function test(rule: (input: LensInput) => OutcomeId | null, games: Replayed[]): Result | null {
  const fired = games.flatMap(game => {
    const outcome = rule(game.input)
    const hit = outcome && grade(outcome, game)
    if (!outcome || hit === null) return []
    const favorite = game.input.game.line?.home_spread ?? 0
    // A game with no favorite cannot be compared with the favorite's record.
    if (outcome.endsWith('_win') && favorite === 0) return []
    return [{ game, outcome, hit: Boolean(hit), favoriteWon: grade(favorite < 0 ? 'home_win' : 'away_win', game) }]
  })
  if (fired.length === 0) return null
  const { outcome } = fired[0]
  const hits = fired.filter(item => item.hit).length
  const margin = outcome === 'blowout' || outcome === 'one_score'
  const rateOf = (pool: Replayed[]) => mean(pool.map(game => Number(grade(outcome, game))))
  const spread = (game: Replayed) => Math.abs(game.input.game.line?.home_spread ?? 0)
  const baseline = outcome.endsWith('_win') ? mean(fired.map(item => Number(item.favoriteWon))) : margin ? rateOf(games) : 0.5
  const similarSpread = margin
    ? mean(fired.map(item => rateOf(games.filter(other => Math.abs(spread(other) - spread(item.game)) <= 1))))
    : null
  const [low, high] = wilson(hits, fired.length)
  return { n: fired.length, hits, rate: hits / fired.length, baseline, low, high, similarSpread }
}

// Did the football a finding describes happen? "Typical" is the middle team-game of that
// season, regular season or playoffs, so chance is about half (less where many games have none).
const CLAIM_LABELS: Record<ClaimId, string> = {
  pressure: 'Pressure: quarterback hit or sacked more', pass_lean: 'Play calling: offense passes more',
  big_pass: 'Big plays: more passes of 20+ yards', blitz: 'Blitz: defense blitzes more',
}
const claimsOf = (input: LensInput): Claim[] => [pressureClaims, playcallingClaims, bigplaysClaims, blitzClaims].flatMap(claims => claims(input))

function gradeClaims(games: Replayed[]): { lines: string[]; tracks: Partial<Record<ClaimId, Track>> } {
  const group = (game: Replayed) => `${game.input.game.game.season} ${game.split === 'postseason'}`
  const middles = new Map<string, number>()
  const middle = (game: Replayed, id: ClaimId) => {
    const key = `${group(game)} ${id}`
    if (!middles.has(key)) {
      const values = games.filter(other => group(other) === group(game))
        .flatMap(other => [other.offense.home[id], other.offense.away[id]]).filter(value => value !== null).sort((a, b) => a - b)
      const half = values.length / 2
      middles.set(key, (values[Math.floor(half - 0.5)] + values[Math.floor(half)]) / 2)
    }
    return middles.get(key)!
  }
  const above = (game: Replayed, side: 'home' | 'away', id: ClaimId): boolean | null => {
    const value = game.offense[side][id]
    return value === null ? null : value > middle(game, id)
  }
  const claims = new Map(games.map(game => [game, claimsOf(game.input)]))
  const tracks: Partial<Record<ClaimId, Track>> = {}
  const lines = ['| Finding | 2021-24 | 2025-26 | 2013-20 | 95% interval | Postseason | Passes |', '| --- | --- | --- | --- | --- | --- | --- |']
  for (const id of CLAIM_IDS) {
    const results = SPLITS.map(([split]) => {
      const pool = games.filter(game => game.split === split)
      const all = pool.flatMap(game => [above(game, 'home', id), above(game, 'away', id)]).filter(value => value !== null)
      const fired = pool.flatMap(game => claims.get(game)!.filter(claim => claim.id === id).map(claim => above(game, claim.offense, id)))
        .filter(value => value !== null)
      return { n: fired.length, hits: fired.filter(Boolean).length, base: all.length ? mean(all.map(Number)) : 0 }
    })
    const [tune, check, untouched] = results
    const cell = ({ n, hits, base }: (typeof results)[number]) => (n ? `${pct(hits / n)} (${hits} of ${n}) vs ${pct(base)}` : 'not charted')
    // Blitzes are charted from 2022, so its interval has to come from 2022-24.
    const judge = untouched.n ? untouched : tune
    const [low, high] = wilson(judge.hits, judge.n)
    const passes = [tune, check, ...(untouched.n ? [untouched] : [])].every(({ n, hits, base }) => hits / n > base) && low > judge.base
    lines.push(`| ${CLAIM_LABELS[id]} | ${results.slice(0, 3).map(cell).join(' | ')} | ${pct(low)} to ${pct(high)}${untouched.n ? '' : ' (2022-24)'} | ${cell(results[3])} | ${passes ? 'Yes' : 'No'} |`)
    // A claim that fails gets no track record on the page.
    if (passes) {
      const regular = [tune, check, untouched]
      tracks[id] = {
        hits: regular.reduce((sum, { hits }) => sum + hits, 0), games: regular.reduce((sum, { n }) => sum + n, 0), since: untouched.n ? 2013 : 2022,
      }
    }
  }
  return { lines, tracks }
}

// When the lead back is missing, does the next back get a bigger share of the carries than
// he had with him? The comparison is the next back in games the lead back plays.
function gradeNextBack(games: Replayed[]): { lines: string[]; tracks: { next_back?: NextTrack } } {
  type Case = { usual: number; got: number; first: boolean }
  const caseOf = (game: Replayed, { missed, next }: LeadBack): Case[] =>
    (next ? [{ usual: next.usual, got: game.carries.get(next.player_id) ?? 0, first: missed === 0 }] : [])
  const rate = (cases: Case[]) => (cases.length ? mean(cases.map(({ usual, got }) => Number(got > usual))) : 0)
  const lines = ['| Seasons | Next back beats his usual share | First missed game only | When the lead back plays | Average share |', '| --- | --- | --- | --- | --- |']
  const results = SPLITS.map(([split, label]) => {
    const pool = games.filter(game => game.split === split)
    const missing = pool.flatMap(game => absences(game.input).flatMap(({ back }) => caseOf(game, back)))
    const present = pool.flatMap(game => [game.input.game.home, game.input.game.away]
      .flatMap(({ lead_back: back }) => (back && back.share >= LEAD_SHARE && back.status === 'none' && back.missed === 0 ? caseOf(game, back) : [])))
    const first = missing.filter(item => item.first)
    lines.push(`| ${split === 'untouched' ? '2017-20' : label} | ${pct(rate(missing))} of ${missing.length} | ${pct(rate(first))} of ${first.length} | ${pct(rate(present))} of ${present.length} | ${pct(mean(missing.map(item => item.usual)))} to ${pct(mean(missing.map(item => item.got)))} |`)
    return { missing, present, first }
  })
  // One long absence repeats for weeks, so the verdict uses first missed games only.
  const regular = results.slice(0, 3)
  const untouched = regular[2]
  const [low, high] = wilson(untouched.first.filter(({ usual, got }) => got > usual).length, untouched.first.length)
  const passes = regular.every(({ first, present }) => rate(first) > rate(present)) && low > rate(untouched.present)
  lines.push('', `95% interval for first missed games in 2017-20: ${pct(low)} to ${pct(high)}. Passes: ${passes ? 'Yes' : 'No'}.`)
  if (!passes) return { lines, tracks: {} }
  const all = regular.flatMap(({ missing }) => missing)
  const round = (value: number) => Number(value.toFixed(3))
  return {
    lines,
    tracks: {
      next_back: {
        hits: all.filter(({ usual, got }) => got > usual).length, games: all.length, since: FIRST_ROSTER_SEASON,
        base: round(rate(regular.flatMap(({ present }) => present))), usual: round(mean(all.map(item => item.usual))), got: round(mean(all.map(item => item.got))),
      },
    },
  }
}

async function main() {
  const games = await replay()
  const bySplit = new Map(SPLITS.map(([split]) => [split, games.filter(game => game.split === split)]))
  const findings = new Map(games.map(game => [game, runLenses(game.input, LENS_IDS)]))

  const share = (pool: Replayed[], index: number, state: string) =>
    mean(pool.map(game => Number(LENS_IDS[index] === 'injuries' && state === 'material'
      ? shortHanded(game.input).length > 0 // never stands out on the page, but its size is still worth watching
      : findings.get(game)![index].state === state)))
  const lines = [
    '## How often each lens is material',
    '',
    `| Lens | ${SPLITS.map(([split, label]) => `${label} (${bySplit.get(split)!.length})`).join(' | ')} |`,
    `| --- | ${SPLITS.map(() => '---').join(' | ')} |`,
    ...LENS_IDS.map((id, index) => `| ${LENS_LABELS[id]} | ${SPLITS.map(([split]) => {
      const pool = bySplit.get(split)!
      const missing = share(pool, index, 'no_data')
      return pct(share(pool, index, 'material')) + (missing > 0 ? ` (no data ${pct(missing)})` : '')
    }).join(' | ')} |`),
    '',
    'Highest single season, regular season only: '
      + LENS_IDS.map((id, index) => {
        const seasons = [...new Set(games.map(game => game.input.game.game.season))].map(season => ({
          season, rate: share(games.filter(game => game.split !== 'postseason' && game.input.game.game.season === season), index, 'material'),
        })).sort((a, b) => b.rate - a.rate)
        return `${LENS_LABELS[id]} ${pct(seasons[0].rate)} (${seasons[0].season})`
      }).join(', ') + '.',
  ]
  if (!process.argv.includes('--rates')) {
    lines.push(
      '', '## Rules against results', '',
      'Each cell: hit rate, (hits of games), then the baseline. The interval is 95% on 2013-20.', '',
      '| Rule | 2021-24 | 2025-26 | 2013-20 | 2013-20 interval | Postseason | Passes |',
      '| --- | --- | --- | --- | --- | --- | --- |',
    )
    const similar: string[] = []
    for (const [name, rule] of Object.entries(RULES)) {
      const [tune, check, untouched, postseason] = SPLITS.map(([split]) => test(rule, bySplit.get(split)!))
      const cell = (result: Result | null) =>
        result ? `${pct(result.rate)} (${result.hits} of ${result.n}) vs ${pct(result.baseline)}` : 'never fired'
      const beats = [tune, check, untouched].every(result => result !== null && result.rate > result.baseline)
      const passes = beats && untouched!.low > untouched!.baseline
      const interval = untouched ? `${pct(untouched.low)} to ${pct(untouched.high)}` : ''
      lines.push(`| ${name} | ${cell(tune)} | ${cell(check)} | ${cell(untouched)} | ${interval} | ${cell(postseason)} | ${passes ? 'Yes' : 'No'} |`)
      if (untouched?.similarSpread) {
        similar.push(`${name}, against games with a spread within a point: `
          + ([[tune, '2021-24'], [check, '2025-26'], [untouched, '2013-20']] as const)
            .map(([result, label]) => `${label} ${pct(result!.rate)} vs ${pct(result!.similarSpread!)}`).join(', ') + '.')
      }
    }
    lines.push('', ...similar)
    const graded = gradeClaims(games)
    lines.push(
      '', '## Do matchup findings come true', '',
      'Graded on what happened on the field, not on the score or the line. Each cell: how often the offense (or the defense, for blitz) was above the middle team-game of its season, then how often any team was. The interval is on 2013-20.', '',
      ...graded.lines,
    )
    const next = gradeNextBack(games)
    lines.push(
      '', '## Next man up', '',
      'How often the next running back had a bigger share of the carries than he averaged with the lead back in. Usable rosters start in 2017. The verdict uses only the first game a lead back missed, because one long absence repeats for weeks.', '',
      ...next.lines,
    )
    writeFileSync(path.resolve(process.cwd(), 'engine/track-record.json'), `${JSON.stringify({ ...graded.tracks, ...next.tracks }, null, 2)}\n`)
  }
  console.log(lines.join('\n'))
  if (process.argv.includes('--rates')) return

  const file = path.resolve(process.cwd(), 'backtest/RESULTS.md')
  const [before, after] = readFileSync(file, 'utf8').split(/<!-- results:start -->[\s\S]*<!-- results:end -->/)
  writeFileSync(file, `${before}<!-- results:start -->\n${lines.join('\n')}\n<!-- results:end -->${after}`)
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
