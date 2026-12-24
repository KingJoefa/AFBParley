import { NextResponse } from 'next/server'
import { loadWeek } from '@/lib/server/week'

export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json(await loadWeek(), { headers: { 'Cache-Control': 'public, max-age=60' } })
}
