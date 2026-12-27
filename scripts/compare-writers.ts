// The same games through several writers, with the app's own prompt and checker.
//   npx tsx scripts/compare-writers.ts <folder with week.json>        shows the games, free
//   npx tsx scripts/compare-writers.ts <folder with week.json> live   writes the scripts; needs ANTHROPIC_API_KEY
// Makes no new calls after CAP_USD.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { LENS_IDS, StoryDraftSchema, WeekFileSchema, type OutcomeId } from '@/engine/contracts'
import { runLenses } from '@/engine/lenses'
import { chosenLenses } from '@/engine/standouts'
import { buildStoryPrompt, renderStory, useTeamPlaceholders } from '@/engine/story'
import { buildRetryMessage, verifyTrimmed } from '@/engine/verify'

const OUT = process.argv[2]
const LIVE = process.argv[3] === 'live'
const CAP_USD = 3
// Fixed before any draft was written. Two of the three games the prompt was last tuned on are left out.
const GAMES: [string, OutcomeId[]][] = [
  ['HOU-at-PHI', []], ['BUF-at-DEN', ['home_win']], ['LAR-at-SEA', ['one_score']], ['WAS-at-MIN', ['game_under']],
  ['LAC-at-MIA', ['away_win']], ['SF-at-KC', []], ['NYG-at-DET', ['game_over']], ['JAX-at-DAL', []],
]
const WRITERS = [
  { id: 'haiku-low', model: 'claude-haiku-5-5', effort: 'low', max: 4000, price: [0.1, 0.5] },
  { id: 'haiku-high', model: 'claude-haiku-5-5', effort: 'high', max: 12000, price: [0.1, 0.5] },
  { id: 'sonnet-medium', model: 'claude-sonnet-5-6', effort: 'medium', max: 12000, price: [2, 10] },
  { id: 'opus-low', model: 'claude-opus-5-6', effort: 'low', max: 12000, price: [4, 20] },
] as const
const week = WeekFileSchema.parse(JSON.parse(readFileSync(`${OUT}/week.json`, 'utf8')))
const client = LIVE ? new Anthropic({ maxRetries: 1 }) : null
let spent = 0

async function run(writer: (typeof WRITERS)[number], [matchup, outcomeIds]: (typeof GAMES)[number]) {
  const file = `${OUT}/out/${writer.id}_${matchup}.json`
  if (existsSync(file)) return
  const game = week.games.find(item => item.game.game_id.endsWith(matchup))!
  const all = runLenses({ game, weather: null, weatherNote: null }, LENS_IDS)
  const findings = runLenses({ game, weather: null, weatherNote: null }, chosenLenses(all, {}))
  const input = { game, findings, outcomeIds }
  const { system, user } = buildStoryPrompt(input)
  if (!client) { if (writer.id === 'haiku-low') console.log(matchup, outcomeIds.join() || 'open', findings.map(f => `${f.lens_id}:${f.state}`).join(' '), 'chars', system.length + user.length); return }
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: user }]
  const record = { writer: writer.id, matchup, outcomeIds, attempts: 0, ms: 0, usd: 0, output_tokens: 0, stops: [] as string[], problems: [] as string[][], story: null as unknown }
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    if (spent > CAP_USD) { record.stops.push('cost cap'); break }
    const start = Date.now()
    try {
      const response = await client.messages.parse({ model: writer.model, max_tokens: writer.max, system, messages,
        output_config: { effort: writer.effort, format: zodOutputFormat(StoryDraftSchema) } }, { timeout: 120_000 })
      const usd = (response.usage.input_tokens * writer.price[0] + response.usage.output_tokens * writer.price[1]) / 1e6
      spent += usd; record.usd += usd; record.output_tokens += response.usage.output_tokens
      record.attempts = attempt; record.ms += Date.now() - start; record.stops.push(response.stop_reason ?? '')
      if (response.stop_reason !== 'end_turn' || !response.parsed_output) break
      const { draft, verdict } = verifyTrimmed(useTeamPlaceholders(response.parsed_output, game), input)
      if (verdict.ok) { record.story = renderStory(draft, input); break }
      record.problems.push(verdict.problems)
      messages.push({ role: 'assistant', content: response.content }, { role: 'user', content: buildRetryMessage(verdict.problems) })
    } catch (error) {
      record.stops.push(error instanceof Anthropic.APIError ? `error ${error.status}` : `error ${(error as Error).name}`)
      break
    }
  }
  mkdirSync(`${OUT}/out`, { recursive: true })
  writeFileSync(file, JSON.stringify(record, null, 1))
}
async function main() {
  // One game at a time, writers side by side.
  for (const game of GAMES) await Promise.all(WRITERS.map(writer => run(writer, game)))
  console.log('spent', spent.toFixed(3))
}
void main()
