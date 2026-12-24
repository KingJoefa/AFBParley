import { createHash } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { unstable_cache } from 'next/cache'
import {
  StoryDraftSchema,
  type Finding,
  type NoStoryReason,
  type OutcomeId,
  type Story,
  type WeekGame,
} from '@/engine/contracts'
import { buildStoryPrompt, renderStory, useTeamPlaceholders } from '@/engine/story'
import { buildRetryMessage, verifyDraft } from '@/engine/verify'
import { MAX_OUTPUT_TOKENS, STORY_MODEL, reserveCall } from '@/lib/server/budget'

const TIMEOUT_MS = 25_000
// Both attempts together. The route may run 60 seconds and also reads the week and the forecast.
const DEADLINE_MS = 42_000
const WORTH_TRYING_MS = 5_000
const ATTEMPTS = 2
const CACHE_SECONDS = 24 * 3600

// Thrown, not returned, so a failure is never cached as an answer.
export class NoStory extends Error {
  constructor(readonly reason: NoStoryReason, readonly problems?: string[]) {
    super(reason)
  }
}

type StoryInput = { game: WeekGame; findings: Finding[]; outcomeIds: OutcomeId[] }

async function writeStory(input: StoryInput): Promise<Story> {
  const { system, user } = buildStoryPrompt(input)
  // Retries are ours to count: every call must first reserve budget.
  const client = new Anthropic({ maxRetries: 0 })
  const deadline = Date.now() + DEADLINE_MS
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: user }]

  const problems: string[] = []
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const left = deadline - Date.now()
    if (left < WORTH_TRYING_MS) break
    if (!await reserveCall(Date.now())) throw new NoStory('budget_spent')
    const response = await client.messages.parse({
      model: STORY_MODEL,
      max_tokens: MAX_OUTPUT_TOKENS,
      system,
      messages,
      output_config: { effort: 'low', format: zodOutputFormat(StoryDraftSchema) },
    }, { timeout: Math.min(TIMEOUT_MS, left) }).catch((error: unknown) => {
      // Name only: provider messages can echo the request.
      console.error('Story model call failed:', error instanceof Error ? error.name : 'unknown')
      throw new NoStory('model_unavailable')
    })
    if (response.stop_reason !== 'end_turn' || !response.parsed_output) {
      console.error('Story model stopped early:', response.stop_reason)
      throw new NoStory('model_unavailable')
    }
    const draft = useTeamPlaceholders(response.parsed_output, input.game)
    const verdict = verifyDraft(draft, input)
    if (verdict.ok) return renderStory(draft, input)
    problems.push(...verdict.problems.map(problem => `Draft ${attempt}: ${problem}`))
    console.warn(`Story draft ${attempt} rejected:`, verdict.problems.join(' | '))
    messages.push(
      { role: 'assistant', content: response.content },
      { role: 'user', content: buildRetryMessage(verdict.problems) },
    )
  }
  throw new NoStory('failed_checks', problems)
}

const promptKey = (input: StoryInput): string => {
  const { system, user } = buildStoryPrompt(input)
  return createHash('sha256').update(`${STORY_MODEL}\n${system}\n${user}`).digest('hex')
}

const MISS = new Error('no cached story')

// The same request is written once, then served from cache. The writing happens
// outside the cache callback, because reserveCall uses the cache itself.
export async function getStory(input: StoryInput): Promise<Story> {
  if (!process.env.ANTHROPIC_API_KEY) throw new NoStory('not_configured')
  let written: Story | null = null
  const cached = unstable_cache(async () => {
    if (!written) throw MISS // a throw is never stored
    return written
  }, ['story', promptKey(input)], { revalidate: CACHE_SECONDS })
  try {
    return await cached()
  } catch (error) {
    if (error !== MISS) console.error('Story cache is unavailable:', error instanceof Error ? error.name : 'unknown')
  }
  written = await writeStory(input)
  return cached().catch(() => written!)
}
