// Injuries lens: regular starters ruled out or doubtful, weighted by how much
// they play. Quarterbacks belong to the efficiency lens. Questionable players are
// mentioned but never decide anything.
//
// It never stands out. Short-handed teams played about as well as usual, in 2026 and in
// 2013-25 (backtest/RESULTS.md, "Report card"), so who is out is context, not an edge.
//
// What counts as short-handed comes from the 2021-24 distribution, not from results: a team
// missing 2.25 full-time players' worth of snaps, or two starters from the same
// position group, happens in about 24% of regular-season games from Week 5 on.
//
// Outcome rules, written down before looking at results:
//   injuries_cover  one team is missing 1.5+ more full-time players' worth of
//                   snaps than the other -> the healthier team covers
//   injuries_under  either team is missing 2+ starting offensive linemen
//                   -> game_under
// Neither passed, so nothing is suggested. Wins in 2021-24, 2025-26, 2013-20:
//   injuries_cover  70 of 122, 31 of 65, 101 of 193
//   injuries_under  30 of 46, 20 of 33, 45 of 92
import type { Fact, Injury, Lens, LensInput, OutcomeId, Side } from '@/engine/contracts'
import { factsFor, nickname, noData } from '@/engine/lenses/shared'
import type { TeamCode } from '@/lib/nfl/teams'

const STARTER_SHARE = 0.5
// Backs split the work, so a lead back can sit under the starter line. Named, but
// kept out of the count and the threshold above, which were set without them.
const BACK_SHARE = 0.3
const HEAVY_LOSS = 2.25
const CLUSTER = 2
const LOPSIDED = 1.5

type Group = 'offensive linemen' | 'pass catchers' | 'running backs' | 'defensive linemen' | 'linebackers' | 'defensive backs'

const POSITIONS: Record<string, { name: string; group: Group }> = {
  T: { name: 'tackle', group: 'offensive linemen' },
  OT: { name: 'tackle', group: 'offensive linemen' },
  G: { name: 'guard', group: 'offensive linemen' },
  OG: { name: 'guard', group: 'offensive linemen' },
  C: { name: 'center', group: 'offensive linemen' },
  OL: { name: 'offensive lineman', group: 'offensive linemen' },
  WR: { name: 'wide receiver', group: 'pass catchers' },
  TE: { name: 'tight end', group: 'pass catchers' },
  RB: { name: 'running back', group: 'running backs' },
  HB: { name: 'running back', group: 'running backs' },
  FB: { name: 'fullback', group: 'running backs' },
  DE: { name: 'defensive end', group: 'defensive linemen' },
  DT: { name: 'defensive tackle', group: 'defensive linemen' },
  NT: { name: 'nose tackle', group: 'defensive linemen' },
  DL: { name: 'defensive lineman', group: 'defensive linemen' },
  EDGE: { name: 'edge rusher', group: 'defensive linemen' },
  LB: { name: 'linebacker', group: 'linebackers' },
  ILB: { name: 'linebacker', group: 'linebackers' },
  OLB: { name: 'linebacker', group: 'linebackers' },
  MLB: { name: 'linebacker', group: 'linebackers' },
  CB: { name: 'cornerback', group: 'defensive backs' },
  S: { name: 'safety', group: 'defensive backs' },
  FS: { name: 'safety', group: 'defensive backs' },
  SS: { name: 'safety', group: 'defensive backs' },
  SAF: { name: 'safety', group: 'defensive backs' },
  DB: { name: 'defensive back', group: 'defensive backs' },
}

type Report = {
  key: 'home' | 'away'
  team: TeamCode
  filed: boolean
  missing: Injury[] // regular starters, out or doubtful
  questionable: Injury[] // regular starters
  backs: Injury[] // running backs who share the work, out or doubtful
  quarterback: Injury | undefined
  weight: number
  cluster: { group: Group; count: number } | null
  hurt: boolean
}

function read(key: 'home' | 'away', side: Side, team: TeamCode): Report {
  const starters = side.injuries
    .filter(injury => injury.position !== 'QB' && injury.snap_share >= STARTER_SHARE)
    .sort((a, b) => b.snap_share - a.snap_share)
  const missing = starters.filter(injury => injury.status !== 'questionable')
  const weight = missing.reduce((sum, injury) => sum + injury.snap_share, 0)
  const counts = new Map<Group, number>()
  for (const injury of missing) {
    const group = POSITIONS[injury.position]?.group
    if (group) counts.set(group, (counts.get(group) ?? 0) + 1)
  }
  const [largest] = [...counts].sort((a, b) => b[1] - a[1])
  const cluster = largest && largest[1] >= CLUSTER ? { group: largest[0], count: largest[1] } : null
  return {
    key,
    team,
    filed: side.injury_report,
    missing,
    questionable: starters.filter(injury => injury.status === 'questionable'),
    backs: side.injuries
      .filter(injury => POSITIONS[injury.position]?.group === 'running backs' && injury.status !== 'questionable'
        && injury.snap_share >= BACK_SHARE && injury.snap_share < STARTER_SHARE)
      .sort((a, b) => b.snap_share - a.snap_share),
    quarterback: side.injuries.find(injury => injury.position === 'QB' && injury.status !== 'questionable' && injury.snap_share >= STARTER_SHARE),
    weight,
    cluster,
    hurt: side.injury_report && (weight >= HEAVY_LOSS || cluster !== null),
  }
}

const reports = ({ game }: LensInput): [home: Report, away: Report] => [
  read('home', game.home, game.game.home_team),
  read('away', game.away, game.game.away_team),
]

// Candidates for the backtest. None passed, so the lens suggests nothing.
export const INJURIES_RULES: Record<string, (input: LensInput) => OutcomeId | null> = {
  injuries_cover: input => {
    const [home, away] = reports(input)
    if (!home.filed || !away.filed || !(home.hurt || away.hurt)) return null
    if (Math.abs(home.weight - away.weight) < LOPSIDED) return null
    return home.weight > away.weight ? 'away_cover' : 'home_cover'
  },
  injuries_under: input => {
    const thinLine = ({ filed, missing }: Report) =>
      filed && missing.filter(injury => POSITIONS[injury.position]?.group === 'offensive linemen').length >= CLUSTER
    return reports(input).some(thinLine) ? 'game_under' : null
  },
}

const list = (names: string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

const described = (injury: Injury): string =>
  `${POSITIONS[injury.position]?.name ?? injury.unit} ${injury.player}`

const starterCount = (count: number): string => `${count} regular ${count === 1 ? 'starter' : 'starters'}`

const STATUS_TEXT: Record<Injury['status'], string> = { out: 'ruled out', doubtful: 'doubtful', questionable: 'questionable' }

function describe({ team, filed, missing, questionable, backs, quarterback }: Report): string {
  const name = nickname(team)
  if (!filed) return `The ${name} have not said who will miss this game yet.`
  const byStatus = (status: Injury['status']) => list(missing.filter(injury => injury.status === status).map(described))
  const [out, doubtful] = [byStatus('out'), byStatus('doubtful')]
  return [
    out ? `Out for the ${name}: ${out}.` : `The ${name} have not ruled out any regular starters${quarterback?.status === 'out' ? ' besides a quarterback' : ''}.`,
    doubtful ? `Doubtful for the ${name}: ${doubtful}.` : '',
    ...(['out', 'doubtful'] as const).map(status => {
      const names = backs.filter(injury => injury.status === status).map(described)
      return names.length ? `Also ${status} for the ${name}: ${list(names)}, part of a shared backfield.` : ''
    }),
    questionable.length ? `Questionable for the ${name}: ${list(questionable.map(described))}.` : '',
  ].filter(Boolean).join(' ')
}

function factsOf({ key, team, filed, missing, questionable, backs, cluster }: Report): Fact[] {
  if (!filed) return []
  const fact = factsFor('injuries')
  const name = nickname(team)
  const player = (injury: Injury, id: string) => fact(id, {
    subject: `${name} ${POSITIONS[injury.position]?.name ?? `${injury.unit} player`}`,
    measure: STATUS_TEXT[injury.status],
    text: injury.player,
    team,
    source: 'injuries',
  })
  return [
    fact(`${key}_missing`, {
      subject: name, measure: 'regular starters out or doubtful, not counting quarterbacks',
      text: starterCount(missing.length), team, source: 'injuries',
    }),
    ...(cluster ? [fact(`${key}_group`, {
      subject: name, measure: 'starters out or doubtful in one position group',
      text: `${cluster.count} starting ${cluster.group}`, team, source: 'injuries',
    })] : []),
    ...missing.map((injury, index) => player(injury, `${key}_missing_${index + 1}`)),
    ...backs.map((injury, index) => player(injury, `${key}_back_${index + 1}`)),
    ...questionable.map((injury, index) => player(injury, `${key}_questionable_${index + 1}`)),
  ]
}

function headline(hurt: Report[]): string {
  if (!hurt.length) return 'Neither team is missing an unusual number of regular starters.'
  if (hurt.length === 2) {
    return `Both teams are short-handed: ${hurt.map(({ team, missing }) => `the ${nickname(team)} could miss ${starterCount(missing.length)}`).join(', ')}.`
  }
  const [{ team, missing, cluster }] = hurt
  const verb = missing.every(injury => injury.status === 'out') ? 'will be' : 'will likely be'
  const what = cluster ? `${cluster.count} starting ${cluster.group}` : starterCount(missing.length)
  return `The ${nickname(team)} ${verb} without ${what}.`
}

/** Teams missing an unusual number of regular starters. For the backtest and report card. */
export const shortHanded = (input: LensInput): ('home' | 'away')[] => reports(input).filter(report => report.hurt).map(report => report.key)

export const injuries: Lens = input => {
  const both = reports(input)
  const ordered = [...both].sort((a, b) => Number(b.hurt) - Number(a.hurt) || b.weight - a.weight)
  const hurt = ordered.filter(report => report.hurt)
  const waiting = both.filter(report => !report.filed)
  // With one report in, a hurt team is already news. "Nobody is hurt" is not.
  if (waiting.length && !hurt.length) {
    return noData('injuries', `The ${waiting.map(({ team }) => nickname(team)).join(' and the ')} have not said who will miss this game yet. Teams usually do a day or two before kickoff.`)
  }
  return {
    lens_id: 'injuries',
    state: 'quiet',
    headline: headline(hurt),
    detail: ordered.map(describe).join(' '),
    facts: ordered.flatMap(factsOf),
    caveats: [
      // quarterbackNotes already covers the listed starter.
      ...both.flatMap(({ key, team, filed, quarterback }) => (filed && quarterback && quarterback.player !== input.game[key].quarterback?.name
        ? [`Quarterback ${quarterback.player} (${nickname(team)}, ${STATUS_TEXT[quarterback.status]}) is not in this count.`]
        : [])),
      'Players on injured reserve are not counted.',
      ...(hurt.length ? ['In past seasons, teams this short-handed played about as well as they usually do.'] : []),
    ],
  }
}
