import { NextResponse } from 'next/server'
import { LENS_IDS, type GameResponse } from '@/engine/contracts'
import { runLenses } from '@/engine/lenses'
import { getWeather } from '@/lib/server/weather'
import { findGame } from '@/lib/server/week'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const gameId = new URL(request.url).searchParams.get('id') ?? ''
  const game = await findGame(gameId)
  if (!game) return NextResponse.json({ error: 'That game is not in the current week.' }, { status: 404 })

  const { weather, note } = await getWeather(game, new Date())
  const body: GameResponse = {
    game_id: gameId,
    findings: runLenses({ game, weather, weatherNote: note }, [...LENS_IDS]),
    weather,
    weather_note: note,
  }
  return NextResponse.json(body)
}
