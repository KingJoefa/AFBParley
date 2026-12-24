import { NextResponse } from 'next/server'
import {
  LENS_IDS,
  OUTCOME_GROUP,
  OUTCOME_IDS,
  ScriptRequestSchema,
  type NoStoryReason,
  type ScriptResponse,
} from '@/engine/contracts'
import { runLenses } from '@/engine/lenses'
import { readLimitedBody } from '@/lib/server/body'
import { checkRateLimit } from '@/lib/server/limits'
import { getStory, NoStory } from '@/lib/server/model'
import { getWeather } from '@/lib/server/weather'
import { findGame } from '@/lib/server/week'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MAX_BODY_BYTES = 2 * 1024

const MESSAGES: Record<NoStoryReason, string> = {
  not_configured: 'Written scripts are not switched on yet. The findings are complete.',
  rate_limited: 'That is a lot of scripts in a short time. Try again in a few minutes.',
  budget_spent: 'Today’s script allowance is used up. The findings still work, and scripts return tomorrow.',
  model_unavailable: 'The writer is not responding. The findings are complete, so try the script again shortly.',
  failed_checks: 'The draft did not pass our fact check, so we are not showing it. Press the button again for a new one.',
  nothing_material: 'None of these findings has data for this game yet, so there is nothing to build a script from.',
}

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function POST(request: Request) {
  const text = await readLimitedBody(request, MAX_BODY_BYTES)
  if (text === null) return fail('Request body is too large.', 413)
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return fail('Request body must be valid JSON.', 400)
  }
  const parsed = ScriptRequestSchema.safeParse(json)
  if (!parsed.success) return fail('Unknown game, lens or outcome.', 400)

  // Fixed order, so the same choices always give the same request.
  const lensIds = LENS_IDS.filter(id => parsed.data.lens_ids.includes(id))
  const outcomeIds = OUTCOME_IDS.filter(id => parsed.data.outcome_ids.includes(id))
  if (new Set(outcomeIds.map(id => OUTCOME_GROUP[id])).size !== outcomeIds.length) {
    return fail('Those outcomes contradict each other.', 400)
  }

  const game = await findGame(parsed.data.game_id)
  if (!game) return fail('That game is not in the current week.', 404)

  const { weather, note } = await getWeather(game, new Date())
  const findings = runLenses({ game, weather, weatherNote: note }, lensIds)
  const respond = (story: ScriptResponse['story'], reason?: NoStoryReason, headers?: HeadersInit, problems?: string[]) => (
    NextResponse.json({
      game_id: game.game.game_id,
      findings,
      story,
      no_story: reason ? { reason, message: MESSAGES[reason], ...(problems && { problems }) } : null,
    } satisfies ScriptResponse, { headers })
  )

  if (findings.every(finding => finding.state === 'no_data')) return respond(null, 'nothing_material')
  const limit = checkRateLimit(request, Date.now())
  if (!limit.ok) return respond(null, 'rate_limited', { 'Retry-After': String(limit.retryAfterSeconds) })
  try {
    return respond(await getStory({ game, findings, outcomeIds }))
  } catch (error) {
    if (error instanceof NoStory) return respond(null, error.reason, undefined, error.problems)
    console.error('Script failed:', error instanceof Error ? error.name : 'unknown')
    return respond(null, 'model_unavailable')
  }
}
