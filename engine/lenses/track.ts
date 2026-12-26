import type { LensInput } from '@/engine/contracts'
import table from '@/engine/track-record.json'

// What a finding says will happen on the field, so backtest/run.ts can check it.
// `offense` is the team with the ball. "More" always means more than the typical
// team in a typical game that season.
export const CLAIM_IDS = ['pressure', 'pass_lean', 'big_pass', 'blitz'] as const
export type ClaimId = (typeof CLAIM_IDS)[number]
export type Claim = { id: ClaimId; offense: 'home' | 'away' }
export type Claims = (input: LensInput) => Claim[]

export type Track = { hits: number; games: number; since: number }
const tracks = table as Partial<Record<ClaimId, Track>>

const HAPPENED: Record<ClaimId, string> = {
  pressure: 'the quarterback was hit or sacked more than usual for the league',
  pass_lean: 'the offense passed more than usual for the league',
  big_pass: 'the offense hit more long passes than usual for the league',
  blitz: 'the defense blitzed more than usual for the league',
}

// One sentence per kind of claim. Written by hand nowhere: the counts come from the backtest.
export function trackRecord(claims: readonly Claim[]): string | undefined {
  const lines = [...new Set(claims.map(claim => claim.id))].flatMap(id => {
    const track = tracks[id]
    return track ? [`In ${track.games.toLocaleString('en-US')} past matchups like this since ${track.since}, ${HAPPENED[id]} ${Math.round((track.hits / track.games) * 100)}% of the time.`] : []
  })
  return lines.length ? `${lines.join(' ')} About half would be chance.` : undefined
}
