import type { LensInput, OutcomeId, Side, WeekGame } from '@/engine/contracts'
import type { TeamCode } from '@/lib/nfl/teams'
import { factsFor, nickname, noData, ordinal, percent, rankText, type Fact, type Lens, type Metric } from '@/engine/lenses/shared'

// Each offense against the defense it faces, with the offense re-weighted to the
// expected quarterback. Net edge = (home offense z - away defense z) minus
// (away offense z - home defense z); positive favors the home team.

// Fixed on the 2021-24 regular season only. See backtest/RESULTS.md.
export const EFFICIENCY_MATERIAL_EDGE = 2.5
// Fewer games than this was never tested.
const MIN_GAMES = 3
// Below this the season's passing numbers mostly describe someone else.
const MAIN_PASSER_SHARE = 0.5
const FEW_DROPBACKS = 150
const FORM_SHIFT_Z = 1

type Half = {
  team: TeamCode
  name: string
  side: Side
  offenseZ: number
  offense: Metric
  defense: Metric
  ruledOut: boolean
}

function half(team: TeamCode, side: Side): Half | null {
  const { features, quarterback } = side
  if (!features?.off_epa || !features.def_epa) return null
  return {
    team,
    name: nickname(team),
    side,
    offenseZ: quarterback?.team_off_epa_z ?? features.off_epa.z,
    offense: features.off_epa,
    defense: features.def_epa,
    ruledOut: quarterback?.report_status === 'out' || quarterback?.report_status === 'doubtful',
  }
}

export function efficiencyEdge(game: WeekGame): number | null {
  const home = half(game.game.home_team, game.home)
  const away = half(game.game.away_team, game.away)
  if (!home || !away) return null
  return (home.offenseZ - away.defense.z) - (away.offenseZ - home.defense.z)
}

// +1 when the home team has a material edge, -1 for the away team, 0 otherwise.
function materialSide(game: WeekGame): -1 | 0 | 1 {
  const edge = efficiencyEdge(game)
  const usable = [game.home, game.away].every(({ features, quarterback }) => (features?.games ?? 0) >= MIN_GAMES
    && quarterback?.report_status !== 'out' && quarterback?.report_status !== 'doubtful')
  if (edge === null || !usable || Math.abs(edge) < EFFICIENCY_MATERIAL_EDGE) return 0
  return edge > 0 ? 1 : -1
}

// Rules tried in the backtest. None is used. The last one passed its
// written test, as these games end 14 or more
// points apart about 43% of the time, against about 35% of all games. That is no
// more than the spread already implies.
const pointAt = (home: OutcomeId, away: OutcomeId) => ({ game }: LensInput): OutcomeId | null => {
  const side = materialSide(game)
  return side === 0 ? null : side > 0 ? home : away
}
export const EFFICIENCY_RULES: Record<string, (input: LensInput) => OutcomeId | null> = {
  efficiency_winner: pointAt('home_win', 'away_win'),
  efficiency_cover: pointAt('home_cover', 'away_cover'),
  efficiency_blowout: pointAt('blowout', 'blowout'),
}

// Share of a normal distribution above z (Abramowitz and Stegun 26.2.17).
function shareAbove(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const tail = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI)
    * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return z >= 0 ? tail : 1 - tail
}

// The week file ranks offenses with all their quarterbacks. Move that rank by
// however many places the quarterback adjustment is worth.
function adjustedRank(offense: Metric, z: number): number {
  const moved = offense.rank + 32 * (shareAbove(z) - shareAbove(offense.z))
  return Math.min(32, Math.max(1, Math.round(moved)))
}

export const efficiency: Lens = ({ game }) => {
  const home = half(game.game.home_team, game.home)
  const away = half(game.game.away_team, game.away)
  if (!home || !away) {
    const missing = [away ? null : game.game.away_team, home ? null : game.game.home_team]
      .filter((team): team is TeamCode => team !== null).map(nickname)
    return noData('efficiency', `There are no play-by-play numbers yet this season for the ${missing.join(' or the ')}.`)
  }

  const fact = factsFor('efficiency')
  const facts: Fact[] = []
  const caveats: string[] = []
  const key = (one: Half) => (one === home ? 'home' : 'away')

  // Overall ranks, and the wording used for each in a sentence.
  const offenseRank = new Map<Half, string>()
  for (const one of [away, home]) {
    const { quarterback, features } = one.side
    facts.push(fact(`${key(one)}_offense`, {
      subject: `${one.name} offense`, measure: 'season rank in points added per play (EPA), all quarterbacks',
      text: rankText(one.offense), team: one.team, source: 'pbp',
    }), fact(`${key(one)}_defense`, {
      subject: `${one.name} defense`, measure: 'season rank in points allowed per play (EPA), 1st is best',
      text: rankText(one.defense), team: one.team, source: 'pbp',
    }))
    offenseRank.set(one, ordinal(one.offense.rank))
    if (features!.games < MIN_GAMES) caveats.push(`The ${one.name} have played too few games for these ranks to mean much.`)
    if (!quarterback) {
      caveats.push(`No starting quarterback is listed for the ${one.name}, so their offense is judged on everyone who has played.`)
      continue
    }
    const { name, share, dropbacks, report_status: status } = quarterback
    if (one.ruledOut) {
      caveats.push(`${name} is still named as the ${one.name} starter but is listed as ${status}. We do not know who replaces him.`)
      facts.push(fact(`${key(one)}_qb_status`, {
        subject: `${one.name} quarterback`, measure: `listed starter, ${status}; the replacement is not known`,
        text: name, team: one.team, source: 'injuries',
      }))
      continue
    }
    const adjusted = adjustedRank(one.offense, one.offenseZ)
    if (Math.abs(adjusted - one.offense.rank) >= 2) {
      const text = `about ${ordinal(adjusted)}`
      offenseRank.set(one, text)
      facts.push(fact(`${key(one)}_offense_qb`, {
        subject: `${one.name} offense with ${name} at quarterback`, measure: 'estimated rank in points added per play (EPA)',
        text: `${text} in the league`, team: one.team, source: 'pbp',
      }))
    }
    if (share < MAIN_PASSER_SHARE || dropbacks < FEW_DROPBACKS) {
      if (dropbacks === 0) {
        caveats.push(`${name} has not thrown a pass for the ${one.name} this season, so their offense is an estimate.`)
      } else {
        const text = `${percent(share)} of the team's pass plays`
        facts.push(fact(`${key(one)}_qb_share`, {
          subject: `${name}`, measure: `share of ${one.name} pass plays this season`, text, team: one.team, source: 'pbp',
        }))
        caveats.push(`${name} has run only ${text} for the ${one.name} this season, so their offense is partly an estimate.`)
      }
    }
    if (quarterback.changed) caveats.push(`${name} did not start the ${one.name}' last game.`)
    if (status === 'questionable') caveats.push(`${name} is listed as questionable for the ${one.name}.`)
  }

  // The better of passing and running for an offense, against the defense it faces.
  const matchup = (offense: Half, defense: Half): string | null => {
    const quarterback = offense.side.quarterback
    const passKnown = !offense.ruledOut && (!quarterback || quarterback.share >= MAIN_PASSER_SHARE)
    const own = offense.side.features!
    const other = defense.side.features!
    const options = [
      { kind: 'pass', gerund: 'throwing', off: passKnown ? own.off_pass_epa : null, def: other.def_pass_epa },
      { kind: 'run', gerund: 'running', off: own.off_rush_epa, def: other.def_rush_epa },
    ].filter((item): item is typeof item & { off: Metric; def: Metric } => item.off !== null && item.def !== null)
      .sort((a, b) => (b.off.z - b.def.z) - (a.off.z - a.def.z))
    const best = options[0]
    if (!best) return null
    facts.push(fact(`${key(offense)}_${best.kind}_offense`, {
      subject: `${offense.name} ${best.kind} offense`, measure: 'season rank in points added per play (EPA)',
      text: rankText(best.off), team: offense.team, source: 'pbp',
    }), fact(`${key(defense)}_${best.kind}_defense`, {
      subject: `${defense.name} ${best.kind} defense`, measure: 'season rank in points allowed per play (EPA), 1st is best',
      text: rankText(best.def), team: defense.team, source: 'pbp',
    }))
    const lead = options.length > 1 ? `The ${offense.name}' better matchup is` : `The ${offense.name} matchup we can judge is`
    return `${lead} ${best.gerund} the ball: ${ordinal(best.off.rank)} against a ${best.kind} defense ranked ${ordinal(best.def.rank)}.`
  }

  // The one unit whose last four games look least like its season.
  const form = (): string | null => {
    const moves = [away, home].flatMap(one => [
      { one, unit: 'offense', season: one.offense, recent: one.ruledOut ? null : one.side.features!.off_epa_recent },
      { one, unit: 'defense', season: one.defense, recent: one.side.features!.def_epa_recent },
    ]).filter((move): move is typeof move & { recent: Metric } => move.recent !== null)
      .map(move => ({ ...move, shift: move.recent.z - move.season.z }))
      .filter(move => Math.abs(move.shift) >= FORM_SHIFT_Z && Math.sign(move.season.rank - move.recent.rank) === Math.sign(move.shift))
      .sort((a, b) => Math.abs(b.shift) - Math.abs(a.shift))
    const top = moves[0]
    if (!top) return null
    const text = `${ordinal(top.recent.rank)} over the last four games`
    facts.push(fact(`${key(top.one)}_${top.unit}_recent`, {
      subject: `${top.one.name} ${top.unit}`, measure: 'rank in points per play (EPA) over the last four games, 1st is best',
      text, team: top.one.team, source: 'pbp',
    }))
    return `The ${top.one.name} ${top.unit} has been ${top.shift > 0 ? 'better' : 'worse'} lately: ${text}.`
  }

  const sentences = [
    'Ranks use points added per play (EPA): how much each play helped or hurt a team\'s expected score.',
    matchup(away, home), matchup(home, away), form(),
  ].filter((text): text is string => text !== null)
  const base = { lens_id: 'efficiency' as const, facts, caveats }

  const out = [away, home].filter(one => one.ruledOut)
  if (out.length > 0) {
    const who = out.map(one => `${one.side.quarterback!.name} is listed as ${one.side.quarterback!.report_status}`).join(' and ')
    return {
      ...base,
      state: 'quiet',
      headline: `${who}, so there is no fair read on the ${out.map(one => one.name).join(' or ')} offense.`,
      detail: sentences.join(' '),
    }
  }

  const lean = materialSide(game)
  const ranks = (one: Half) => `${offenseRank.get(one)} on offense and ${ordinal(one.defense.rank)} on defense`
  if (lean !== 0) {
    const [better, worse] = lean > 0 ? [home, away] : [away, home]
    return {
      ...base,
      state: 'material',
      headline: `The ${better.name} have been clearly better per play: ${ranks(better)}, against ${ranks(worse)} for the ${worse.name}.`,
      detail: sentences.join(' '),
    }
  }
  return {
    ...base,
    state: 'quiet',
    headline: `No clear gap per play: the ${away.name} are ${ranks(away)}, the ${home.name} ${ranks(home)}.`,
    detail: sentences.join(' '),
  }
}
