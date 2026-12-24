import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { LENS_IDS, LENS_LABELS, type LensInput, type OutcomeId } from '@/engine/contracts'
import { runLenses } from '@/engine/lenses'
import { EFFICIENCY_RULES } from '@/engine/lenses/efficiency'
import { INJURIES_RULES } from '@/engine/lenses/injuries'
import { PACE_RULES } from '@/engine/lenses/pace'
import { PRESSURE_RULES } from '@/engine/lenses/pressure'
import { WEATHER_RULES } from '@/engine/lenses/weather'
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

async function main() {
  const games = await replay()
  const bySplit = new Map(SPLITS.map(([split]) => [split, games.filter(game => game.split === split)]))
  const findings = new Map(games.map(game => [game, runLenses(game.input, LENS_IDS)]))

  const share = (pool: Replayed[], index: number, state: string) =>
    mean(pool.map(game => Number(findings.get(game)![index].state === state)))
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
  const invented = [...findings.values()].flat().filter(finding => finding.state !== 'material' && finding.suggested_outcome)
  if (invented.length) throw new Error(`${invented.length} findings suggest an outcome without being material`)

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
