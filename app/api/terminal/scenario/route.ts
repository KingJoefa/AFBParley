import { NextResponse } from 'next/server'
import { ScheduleNotFoundError } from '@/lib/nfl/schedule'
import { ScenarioRequestSchema } from '@/lib/terminal/contracts'
import { resolveCurrentScenario } from '@/lib/terminal/resolve'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 })
  }

  const parsed = ScenarioRequestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Select one current-week matchup and at least one Game Agent' },
      { status: 400 },
    )
  }

  try {
    const resolved = await resolveCurrentScenario({
      gameId: parsed.data.game_id,
      agentIds: parsed.data.agent_ids,
    })
    if (!resolved) {
      return NextResponse.json(
        { error: 'That matchup is not part of the active week' },
        { status: 409 },
      )
    }

    return NextResponse.json(resolved)
  } catch (error) {
    const message = error instanceof ScheduleNotFoundError
      ? error.message
      : error instanceof Error
        ? error.message
        : 'The active schedule is unavailable'
    return NextResponse.json({ error: message }, { status: 503 })
  }
}
