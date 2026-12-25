import { NextResponse } from 'next/server'
import type { AnglesResponse } from '@/lib/angles'
import { loadAngles } from '@/lib/server/angles'
import { findGame } from '@/lib/server/week'

export const dynamic = 'force-dynamic'

// Apart from /api/game on purpose: opinions never travel with findings.
export async function GET(request: Request) {
  const game = await findGame(new URL(request.url).searchParams.get('id') ?? '')
  if (!game) return NextResponse.json({ error: 'That game is not in the current week.' }, { status: 404 })
  const body: AnglesResponse = { angles: await loadAngles(game, Date.now()) }
  return NextResponse.json(body)
}
