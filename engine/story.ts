import {
  LENS_LABELS,
  type Fact, type Finding, type LensId, type OutcomeId, type Story, type StoryDraft, type WeekGame,
} from '@/engine/contracts'
import { nickname, quarterbackNotes } from '@/engine/lenses/shared'
import { getTeamDisplayName, type TeamCode } from '@/lib/nfl/teams'

// The model writes placeholders; this file decides what it sees and fills the
// values in afterwards. Pure: no network, no clock, no environment. The same
// input always gives the same prompt, because its hash is the app's cache key.

/** The one input object shared by the prompt, the verifier and the renderer. */
export type StoryInput = {
  game: WeekGame
  findings: readonly Finding[]
  outcomeIds: readonly OutcomeId[]
}

/** A well-formed placeholder. Spaces inside the braces are tolerated. */
export const PLACEHOLDER = /\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g

const RESERVED_IDS = new Set(['home', 'away'])

// The page shows every fact. A story gets one offense rank per team, the one for
// tonight's quarterback when there is one, and not how much he has played: that
// is a reason for care, already said in a caveat, and nothing happens because of it.
const tellable = (fact: Fact, all: readonly Fact[]): boolean =>
  !fact.id.endsWith('_qb_share') && !all.some(other => other.id === `${fact.id}_qb`)

/**
 * The findings a story may use: every one the reader chose that has facts, with
 * what stands out first. verifyDraft applies the same choice, so a draft cannot
 * cite a finding the model was never shown.
 */
export function storyFindings(findings: readonly Finding[]): Finding[] {
  const usable = findings
    .filter(finding => finding.state !== 'no_data')
    .map(finding => ({ ...finding, facts: finding.facts.filter(fact => tellable(fact, finding.facts)) }))
    .filter(finding => finding.facts.length > 0)
  return [...usable.filter(finding => finding.state === 'material'), ...usable.filter(finding => finding.state === 'quiet')]
}

/** Every fact in the given findings. Throws on a duplicate or reserved id. */
export function storyFacts(findings: readonly Finding[]): Fact[] {
  const facts = findings.flatMap(finding => finding.facts)
  const seen = new Set<string>()
  for (const fact of facts) {
    if (RESERVED_IDS.has(fact.id)) throw new Error(`Fact id "${fact.id}" is reserved for a team`)
    if (seen.has(fact.id)) throw new Error(`Duplicate fact id "${fact.id}"`)
    seen.add(fact.id)
  }
  return facts
}

/** "Philadelphia Eagles" -> "Eagles". Every NFL nickname is the last word. */
export function teamNickname(code: TeamCode): string {
  return getTeamDisplayName(code).split(' ').at(-1) ?? code
}

// ---------- Prompt ----------

// Used in the prompt and tested against the real verifier, so the example can
// never teach the model something the verifier rejects.
export const EXAMPLE_FACTS: { lens: LensId; id: string; label: string; text: string; team: 'home' | 'away' | null }[] = [
  { lens: 'pressure', id: 'pressure_example_rush', label: 'Home defense, share of dropbacks where it hits or sacks the quarterback', text: '31% of dropbacks', team: 'home' },
  { lens: 'pressure', id: 'pressure_example_protection', label: 'Away offense, rank in keeping its quarterback clean', text: '29th in the league', team: 'away' },
  { lens: 'weather', id: 'weather_example_wind', label: 'Forecast wind at kickoff', text: '21 mph', team: null },
]

export const EXAMPLE_DRAFT: StoryDraft = {
  title: 'Nowhere to throw and no time to do it',
  summary: 'The {{away}} want to push the ball downfield, and everything about this setting argues against it. The {{home}} rush arrives before deep routes open, and the wind takes away the throws that usually bail a quarterback out. What is left is a short field and a tired defense.',
  steps: [
    { lens_id: 'pressure', text: 'The {{home}} hit or sack the passer on {{pressure_example_rush}}, and they get there without blitzing, so coverage stays intact behind the rush.' },
    { lens_id: 'pressure', text: 'The {{away}} protection sits {{pressure_example_protection}}. Extra blockers stay in to help, which leaves fewer receivers for the {{home}} to cover.' },
    { lens_id: 'weather', text: 'With wind at {{weather_example_wind}}, the deep ball stops being the answer to a crowded short zone. Drives stall and the punts start to add up.' },
  ],
  breaks_if: [
    'The {{away}} run well enough on early downs to keep the rush honest.',
    'The {{away}} get the ball out on quick throws before the {{home}} front can arrive.',
  ],
}

const SYSTEM_PROMPT = `You write short game scripts for football fans: one believable way a game could unfold, told as cause and effect. Sound like a sharp friend who watches film. Be plain, concrete and a little wry. You are not a tout, and nobody is asking you what to bet.

You are given one game, a list of facts, and sometimes a scenario the reader chose. Use only those facts. Tell the story they support.

HOW TO WRITE VALUES
- To use a fact, write its id in double braces: {{fact_id}}. The fact's text is dropped in exactly there, so build the sentence around that text and do not repeat its words. If the text is "4th in the league", write "the defense sits {{fact_id}}", not "ranks {{fact_id}} in the league".
- Write teams only as {{home}} and {{away}}, in the title too. They become plural nicknames, as in "the {{home}} are" and "the {{home}} offense".
- Never type a digit, a number word, a fraction or a ranking. This includes "twenty", "half of", "top-five", "double-digit" and "twice as". Ordinary football phrases are fine: third down, second half, fourth quarter, four-man rush, one-score game.
- Never type the name of a team, city, stadium, player, coach or day. A player appears only as his fact id in braces, even when you can read his name in the fact. Otherwise say his position.
- Write everything, including the title, in sentence case. The only capitals are sentence starts, "EPA" and "NFL". Open sentences with a plain word such as "the", "a", "with", "when" or "if".

HOW TO STAY TRUE
- Each fact has a team: "home", "away" or null. Credit it to that team and name that team in the same step.
- A fact about an offense is not a fact about the defense.
- Ranks run from 1st, the best, to 32nd, the worst. "means" says in a word what a rank is worth. Never write it out as a quote, and never argue against it: a good offense is not a reason a team struggles.
- Before you write "so", "which means" or "because", check that the fact really points that way. If it does not, say "even so" or use another fact.
- An offense faces the other team's defense: a run offense meets a run defense, a pass offense meets a pass defense. A team's offense does not slow the other team's offense, except by keeping the ball.
- If a fact cuts against your story, admit it in a step or in breaks_if rather than leave it out.
- Mention injuries, absences or a quarterback change only if a fact says so, and cite that fact in the same field. That includes the title and the summary, so leave it out of those if you do not cite it there.
- Mention wind, rain, snow or temperature only if a weather fact says so, and cite it. Never mention them for an indoor game.
- A player whose fact says he is out or doubtful is not on the field in this story. Say who is missing; never have him make a play.
- How often a defense blitzes is not how well it works. Extra rushers can arrive or leave receivers open, so never say a blitz means pressure, sacks or turnovers.
- Both teams share the pace. More plays or fewer plays come to both offenses, so neither is an edge for one team by itself.
- A share of carries is what a back had in past games. Say he had it, never that he takes it in this game.
- Never say what time of day it is: no "afternoon", "evening" or "tonight".
- Do not bring in history, records, streaks, rest, travel, rivalry, coaching or anything else you may know about these teams. It may be out of date.
- Stay inside the game. Never mention the facts, the data, the numbers, the scenario or how certain the story is.
- You may reason about what a fact causes on the field: down and distance, play calling, protection, field position, tempo, fatigue. That reasoning is your job. Say it as part of the scenario, not as a statistic.
- A caveat marks a limit on the facts. Respect it.

THE SCENARIO
- If the reader chose a scenario, tell the version of the game where it happens. It is a premise, not a prediction. If the facts lean the other way, say what has to go right.
- If no scenario is given, follow the facts and leave the result open.
- No betting advice, no odds, no probabilities, no confidence levels, no "lock", "value" or "guaranteed", and do not call a team the favorite or the underdog.

WHAT TO RETURN
- title: a short, specific phrase of about four to nine words. No team needed.
- summary: two or three sentences giving the shape of the game. The steps must tell that same story: if the summary says a team wins through the air, no step has it leaning on the run.
- steps: two to five steps in causal order. Each one follows from the last. Each has the lens_id of the facts it rests on; if it cites facts, at least one must be from that lens. One or two sentences each.
- breaks_if: two or three specific on-field events that would undo this story. Read each one back: if it would help the story along, it does not belong here.
- Cite at least two different facts overall when three or more are available. Prefer the few that matter over listing all of them. The reader should be able to tell this game from any other.
- Plain text only: no markup, links, lists or emoji.

EXAMPLE
The ids below are made up. Never use them for a real game.
Facts:
${EXAMPLE_FACTS.map(fact => JSON.stringify(fact)).join('\n')}
Scenario: tell the version of the game where the scoring stays low.
Answer:
${JSON.stringify(EXAMPLE_DRAFT)}`

/** How each selected outcome is described to the model: a premise, never a pick. */
export function outcomePremise(outcome: OutcomeId, game: WeekGame): string {
  const cover = (side: 'home' | 'away') => {
    const spread = game.line?.home_spread
    if (spread === undefined || spread === 0) return `the {{${side}}} beat the spread`
    const favored = side === 'home' ? spread < 0 : spread > 0
    return favored
      ? `the {{${side}}}, who are favored, win by more than the spread asks, which here is ${Math.abs(spread) <= 3.5 ? 'a small margin, not a rout' : Math.abs(spread) <= 7.5 ? 'a comfortable margin, not a rout' : 'a wide margin'}`
      : `the {{${side}}}, who are the underdog, keep it closer than the spread says or win outright`
  }
  switch (outcome) {
    case 'home_win': return 'the {{home}} win'
    case 'away_win': return 'the {{away}} win'
    case 'home_cover': return cover('home')
    case 'away_cover': return cover('away')
    case 'game_over': return 'there is more scoring than the market total expects'
    case 'game_under': return 'there is less scoring than the market total expects'
    case 'blowout': return 'one team pulls away and the margin is lopsided'
    case 'one_score': return 'it stays a one-score game to the end'
  }
}

function setting(game: WeekGame): string {
  switch (game.venue?.roof) {
    case 'enclosed': return 'Indoors. Weather plays no part.'
    case 'retractable': return 'Retractable roof, position not known. Do not say whether it is open.'
    case 'canopy':
    case 'outdoor': return 'Outdoors.'
    default: return 'Not known. Do not describe it.'
  }
}

// Small models misread ranks ("only 12th"), so say in a word what each one means.
function rankMeaning(text: string, id: string): string | null {
  const match = text.match(/^(?:about )?(\d+)(?:st|nd|rd|th)( in the league(?: (?:in|at) .+)?)?$/)
  if (!match || !match[2] && !id.endsWith('_recent')) return null
  const rank = Number(match[1])
  return rank <= 8 ? 'strong' : rank <= 12 ? 'good' : rank <= 20 ? 'average' : rank <= 24 ? 'below average' : 'weak'
}

// The writer may not type a quarterback's name, so do not show it one outside a fact.
function withoutQuarterbacks(text: string, game: WeekGame): string {
  return (['home', 'away'] as const).reduce((result, side) => {
    const name = game[side].quarterback?.name
    return name ? result.split(name).join(`the {{${side}}} quarterback`) : result
  }, text)
}

const role = ({ lens_id, state }: Finding): string => (state === 'material' ? 'Stands out: build the story on this.'
  : lens_id === 'injuries' ? 'Context: who is out. Do not build the story on it or call it an edge for the other team.'
    : 'Context: nothing unusual here, so do not oversell it.')

export function buildStoryPrompt({ game, findings, outcomeIds }: StoryInput): { system: string; user: string } {
  const used = storyFindings(findings)
  if (used.length === 0) throw new Error('No finding has facts, so there is nothing to write a story from')
  storyFacts(used) // asserts unique ids

  const { home_team, away_team } = game.game
  const side = (team: TeamCode | null) => team === home_team ? 'home' : team === away_team ? 'away' : null

  const blocks = used.map(finding => [
    `lens_id: ${finding.lens_id} (${LENS_LABELS[finding.lens_id]}). ${role(finding)}`,
    ...finding.facts.map(({ id, label, text, team }) => {
      const means = rankMeaning(text, id)
      return JSON.stringify({ id, label: withoutQuarterbacks(label, game), text, team: side(team), ...(means && { means }) })
    }),
    ...finding.caveats
      .filter(caveat => !caveat.endsWith('is not in this count.')) // explains the page's count, and names a player
      .map(caveat => `Caveat: ${withoutQuarterbacks(caveat, game)}`),
  ].join('\n'))

  const scenario = outcomeIds.length > 0
    ? `Tell the version of the game where ${outcomeIds.map(id => outcomePremise(id, game)).join(', and ')}. This is a scenario the reader chose, not a prediction or advice.`
    : 'None chosen. Follow the facts and leave the result open.'

  return {
    system: SYSTEM_PROMPT,
    user: [
      `Game: {{away}} is the ${getTeamDisplayName(away_team)}${game.game.neutral_site ? '' : ', visiting'}. {{home}} is the ${getTeamDisplayName(home_team)}${game.game.neutral_site ? '. Neutral site.' : ', at home.'}`,
      `Setting: ${setting(game)}`,
      `The only lens_id values you may use: ${used.map(finding => finding.lens_id).join(', ')}.`,
      'Facts:',
      blocks.join('\n\n'),
      ...quarterbackNotes(game, { nameReplacement: false }).map(note => `Caveat: ${withoutQuarterbacks(note, game)}`),
      `Scenario: ${scenario}`,
    ].join('\n\n'),
  }
}

// ---------- Rendering ----------

/** Fills placeholders in one field. Throws on an unknown id: verify first. */
export function renderText(text: string, values: ReadonlyMap<string, string>): string {
  const article = (match: string, word: string, id: string) => {
    const right = /^[aeiou]/i.test(values.get(id) ?? '') ? 'an' : 'a'
    return match.replace(word, word[0] === 'A' ? right.replace('a', 'A') : right)
  }
  return text
    .replace(/\b(an?) \{\{\s*(home|away)\s*\}\}/gi, article)
    // Every nickname ends in s, so "{{home}}'s" becomes "Eagles'".
    .replace(/(\{\{\s*(?:home|away)\s*\}\})['\u2019]s\b/g, "$1'")
    .replace(PLACEHOLDER, (match: string, id: string, offset: number, whole: string) => {
      const value = values.get(id)
      if (value === undefined) throw new Error(`Unknown fact id "${id}"`)
      const startsSentence = /(?:^|[.!?]\s+)$/.test(whole.slice(0, offset))
      return startsSentence ? value.charAt(0).toUpperCase() + value.slice(1) : value
    })
}

export function storyValues(game: WeekGame, facts: readonly Fact[]): Map<string, string> {
  return new Map([
    ...facts.map(fact => [fact.id, fact.text] as const),
    ['home', teamNickname(game.game.home_team)] as const,
    ['away', teamNickname(game.game.away_team)] as const,
  ])
}

/**
 * Swaps a typed nickname of either team in this game for its placeholder. The
 * two read the same, so it saves a retry; every other name is still rejected.
 */
export function useTeamPlaceholders(draft: StoryDraft, game: WeekGame): StoryDraft {
  const { home, away } = Object.fromEntries((['home', 'away'] as const).map(side => (
    [side, new RegExp(`(?<![\\p{L}\\p{N}])${nickname(game.game[`${side}_team`])}(?![\\p{L}\\p{N}])`, 'gu')]
  )))
  const swap = (text: string) => text.replace(home, '{{home}}').replace(away, '{{away}}')
  return {
    title: swap(draft.title),
    summary: swap(draft.summary),
    steps: draft.steps.map(step => ({ ...step, text: swap(step.text) })),
    breaks_if: draft.breaks_if.map(swap),
  }
}

/** Ids cited anywhere in the draft, in order of first use, without the teams. */
export function citedIds(draft: StoryDraft): string[] {
  const all = [draft.title, draft.summary, ...draft.steps.map(step => step.text), ...draft.breaks_if].join('\n')
  return [...new Set([...all.matchAll(PLACEHOLDER)].map(match => match[1]))].filter(id => !RESERVED_IDS.has(id))
}

/** Turns a verified draft into the story users see. */
export function renderStory(draft: StoryDraft, { game, findings }: StoryInput): Story {
  const values = storyValues(game, storyFacts(storyFindings(findings)))
  const render = (text: string) => renderText(text.trim(), values)
  return {
    title: render(draft.title),
    summary: render(draft.summary),
    steps: draft.steps.map(step => ({ lens_id: step.lens_id, text: render(step.text) })),
    breaks_if: draft.breaks_if.map(render),
    fact_ids: citedIds(draft),
  }
}
