import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { LENS_IDS, LENS_LABELS, type LensId, type TeamFeatures } from '@/engine/contracts'
import { runLenses } from '@/engine/lenses'
import { bigplaysClaims } from '@/engine/lenses/bigplays'
import { blitzClaims } from '@/engine/lenses/blitz'
import { efficiencyEdge } from '@/engine/lenses/efficiency'
import { expectedExtraPlays } from '@/engine/lenses/pace'
import { playcallingClaims } from '@/engine/lenses/playcalling'
import { pressureClaims } from '@/engine/lenses/pressure'
import { absences } from '@/engine/lenses/roles'
import { nickname } from '@/engine/lenses/shared'
import type { ClaimId } from '@/engine/lenses/track'
import { replay, SEASONS, type Replayed } from '@/backtest/replay'

// npx tsx backtest/report-card.ts <out folder> [season ...]
// Grades every angle that stood out, on the football it describes. Never on the
// score, the spread or the total. It changes no threshold and no file the app reads.
//
// Rules written 2026-12-27, before any result from this file was seen.
//
//   pressure, playcalling, bigplays, blitz   as in backtest/run.ts: above the middle team-game
//                 of the season in the thing named
//   roles         the next back's share of carries beats his usual share
//   efficiency    the better team adds more points per play than the other in this game
//   pace          more (or fewer) total plays than the season's middle game
//   weather       both teams' pass plays together are worth less than in the middle game
//   injuries      the short-handed team's points per play, for minus against, are below its own
//                 season average before the game. The lens never says so; a reader would assume it.
//
// "Without it" is the same check where the angle did not stand out, so a hit rate is
// compared with what usually happens. Verdict, on one season:
//   too few          under 15 cases
//   holding up       the 95% interval sits wholly above "without it"
//   leaning right    above it, but the interval includes it
//   no sign of it    at or below it
// Added after the first run, so not blind: "shortcut", what a fan gets from half the angle.
//   pressure, playcalling, bigplays   the offense's own habit, when the defense does not match
//   efficiency                        the betting favorite, in the same games
// and "teams", how many different teams the cases come from, because one team repeats for weeks.
//
// Sample games: three a week among games where something stood out, in the order of a
// hash of the game id, so nobody chooses them.

export const MIN_CASES = 15
const SAMPLES = 3
const CLAIMS = { pressure: pressureClaims, playcalling: playcallingClaims, bigplays: bigplaysClaims, blitz: blitzClaims } as const
const MEASURE: Record<keyof typeof CLAIMS, ClaimId> = { pressure: 'pressure', playcalling: 'pass_lean', bigplays: 'big_pass', blitz: 'blitz' }

type Side = 'home' | 'away'
// The offense's half of each pairing, with the cutoffs the lenses use.
const HABIT = {
  pressure: (features: TeamFeatures) => (features.off_pressure_allowed?.rank ?? 0) >= 23,
  playcalling: (features: TeamFeatures) => (features.pass_rate_over_expected?.rank ?? 99) <= 10,
  bigplays: (features: TeamFeatures) => (features.off_big_pass?.rank ?? 99) <= 8,
  blitz: () => false,
}
type Case = { lens: LensId; fired: boolean; shortcut?: boolean; team: string; hit: boolean; who: string; got: string; bar: string }

const other = (side: Side): Side => (side === 'home' ? 'away' : 'home')
const middle = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  return (sorted[Math.floor(sorted.length / 2 - 0.5)] + sorted[Math.floor(sorted.length / 2)]) / 2
}
const pct = (value: number, digits = 0) => `${(value * 100).toFixed(digits)}%`
const points = (value: number) => `${value < 0 ? '-' : '+'}${Math.abs(value).toFixed(2)}`
const notNull = <T,>(value: T | null): value is T => value !== null

function wilson(hits: number, n: number): [number, number] {
  const z = 1.96
  const p = hits / n
  const center = (p + z * z / (2 * n)) / (1 + z * z / n)
  const half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
  return [center - half, center + half]
}

// FNV-1a, to put games in an order that has nothing to do with how they went.
function hash(text: string): number {
  let value = 2166136261
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0
  return value
}

export function casesOf(season: Replayed[]): { cases: Map<Replayed, Case[]>; favorites: boolean[] } {
  const favorites: boolean[] = []
  const sides = ['away', 'home'] as const
  const passValue = ({ value }: Replayed) => (value.home.pass === null || value.away.pass === null ? null : (value.home.pass + value.away.pass) / 2)
  const typical = Object.fromEntries(Object.values(MEASURE).map(id => [id, middle(season.flatMap(game => sides.map(side => game.offense[side][id])).filter(notNull))]))
  const typicalPlays = middle(season.map(game => game.plays))
  const typicalPass = middle(season.map(passValue).filter(notNull))
  const show = (id: ClaimId, value: number) => (id === 'pass_lean' ? `${points(value).replace(/(\.\d)\d$/, '$1')} points` : pct(value, id === 'big_pass' ? 1 : 0))

  const cases = new Map(season.map((game): [Replayed, Case[]] => {
    const { input, offense, value, plays, carries } = game
    const week = input.game
    const name = (side: Side) => nickname(week.game[`${side}_team`])
    const stood = new Map(runLenses(input, LENS_IDS).map(finding => [finding.lens_id, finding.state]))
    const cases: Case[] = []

    for (const lens of Object.keys(CLAIMS) as (keyof typeof CLAIMS)[]) {
      if (stood.get(lens) === 'no_data') continue
      const id = MEASURE[lens]
      const claimed = CLAIMS[lens](input).map(claim => claim.offense)
      for (const side of sides) {
        const got = offense[side][id]
        if (got === null) continue
        const { features } = week[side]
        cases.push({ lens, fired: claimed.includes(side), shortcut: !claimed.includes(side) && features !== null && HABIT[lens](features), team: name(lens === 'blitz' ? other(side) : side), hit: got > typical[id], who: name(lens === 'blitz' ? other(side) : side), got: show(id, got), bar: show(id, typical[id]) })
      }
    }

    const missing = absences(input)
    for (const side of sides) {
      const back = missing.find(item => item.key === side)?.back ?? week[side].lead_back
      if (!back?.next || back.share < 0.4) continue
      const fired = missing.some(item => item.key === side)
      if (!fired && (back.status !== 'none' || back.missed > 0)) continue
      const got = carries.get(back.next.player_id) ?? 0
      cases.push({ lens: 'roles', fired, team: name(side), hit: got > back.next.usual, who: back.next.player, got: pct(got), bar: pct(back.next.usual) })
    }

    const edge = efficiencyEdge(week)
    if (edge !== null && stood.get('efficiency') !== 'no_data' && value.home.all !== null && value.away.all !== null) {
      const better: Side = edge > 0 ? 'home' : 'away'
      cases.push({
        lens: 'efficiency', fired: stood.get('efficiency') === 'material', team: name(better), hit: value[better].all! > value[other(better)].all!,
        who: name(better), got: points(value[better].all!), bar: `${points(value[other(better)].all!)} (${name(other(better))})`,
      })
      const spread = week.line?.home_spread ?? 0
      if (stood.get('efficiency') === 'material' && spread !== 0) {
        const favorite: Side = spread < 0 ? 'home' : 'away'
        favorites.push(value[favorite].all! > value[other(favorite)].all!)
      }
    }

    const extra = expectedExtraPlays(week)
    if (extra !== null && stood.get('pace') !== 'no_data') {
      cases.push({
        lens: 'pace', fired: stood.get('pace') === 'material', team: `${name('away')} at ${name('home')}`, hit: extra > 0 ? plays > typicalPlays : plays < typicalPlays,
        who: extra > 0 ? 'More plays' : 'Fewer plays', got: `${plays} plays`, bar: `${typicalPlays}`,
      })
    }

    const passing = passValue(game)
    if (passing !== null && input.weather) {
      cases.push({ lens: 'weather', fired: stood.get('weather') === 'material', team: `${name('away')} at ${name('home')}`, hit: passing < typicalPass, who: 'Both passing games', got: points(passing), bar: points(typicalPass) })
    }

    if (stood.get('injuries') !== 'no_data') {
      const hurt = runLenses(input, ['injuries'])[0]
      for (const side of sides) {
        const { features } = week[side]
        const mine = value[side].all
        const theirs = value[other(side)].all
        if (!features?.off_epa || !features.def_epa || mine === null || theirs === null) continue
        const usual = features.off_epa.value - features.def_epa.value
        // The headline names every short-handed team and nobody else.
        const fired = hurt.state === 'material' && hurt.headline.includes(name(side))
        cases.push({ lens: 'injuries', fired, team: name(side), hit: mine - theirs < usual, who: name(side), got: points(mine - theirs), bar: points(usual) })
      }
    }
    return [game, cases]
  }))
  return { cases, favorites }
}

type Tally = { n: number; hits: number; rate: number; without: number; withoutN: number; shortcut: number; shortcutN: number; teams: number; low: number; high: number; verdict: string }
export function tally(cases: Case[]): Tally {
  const fired = cases.filter(item => item.fired)
  const rest = cases.filter(item => !item.fired)
  const easy = cases.filter(item => item.shortcut)
  const share = (list: Case[]) => (list.length ? list.filter(item => item.hit).length / list.length : 0)
  const n = fired.length
  const hits = fired.filter(item => item.hit).length
  const [low, high] = n ? wilson(hits, n) : [0, 1]
  const without = share(rest)
  const rate = share(fired)
  const verdict = n < MIN_CASES ? 'too few' : low > without ? 'holding up' : rate > without ? 'leaning right' : 'no sign of it'
  return { n, hits, rate, without, withoutN: rest.length, shortcut: share(easy), shortcutN: easy.length, teams: new Set(fired.map(item => item.team)).size, low, high, verdict }
}

async function main() {
  const [out, ...asked] = process.argv.slice(2)
  if (!out) throw new Error('Usage: npx tsx backtest/report-card.ts <out folder> [season ...]')
  mkdirSync(out, { recursive: true })
  for (const season of asked.length ? asked.map(Number) : SEASONS) {
    const games = (await replay([season])).filter(game => game.split !== 'postseason')
    const { cases, favorites } = casesOf(games)
    const all = [...cases.values()].flat()
    const lenses = Object.fromEntries(LENS_IDS.map(id => [id, tally(all.filter(item => item.lens === id))]))
    Object.assign(lenses.efficiency, { shortcut: favorites.filter(Boolean).length / Math.max(favorites.length, 1), shortcutN: favorites.length })
    const rows = games.map(game => {
      const { game: { game_id, week, away_team, home_team }, line } = game.input.game
      const findings = runLenses(game.input, LENS_IDS).filter(finding => finding.state === 'material')
      return {
        game_id, week, away: nickname(away_team), home: nickname(home_team), score: [game.away, game.home], line,
        angles: findings.map(({ lens_id, headline, detail }) => ({
          lens: lens_id, label: LENS_LABELS[lens_id], headline, detail,
          results: cases.get(game)!.filter(item => item.lens === lens_id && item.fired).map(({ who, got, bar, hit }) => ({ who, got, bar, hit })),
        })),
      }
    })
    const samples = [...new Set(rows.map(row => row.week))].flatMap(week => rows
      .filter(row => row.week === week && row.angles.length).sort((a, b) => hash(a.game_id) - hash(b.game_id)).slice(0, SAMPLES).map(row => row.game_id))
    writeFileSync(path.join(out, `${season}.json`), JSON.stringify({ season, games: rows.length, cases: all.filter(item => item.fired).length, lenses, samples, rows }))
    console.log(season, rows.length)
  }
}

if (process.argv[1]?.endsWith('report-card.ts')) main().catch(error => {
  console.error(error)
  process.exit(1)
})
