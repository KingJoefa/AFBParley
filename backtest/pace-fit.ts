import { replay } from '@/backtest/replay'
import { paceInputs } from '@/engine/lenses/pace'

// npx tsx backtest/pace-fit.ts
// Fits play volume on 2021-24 and shows how well it holds elsewhere. Play counts only: no scores, no lines.

type Row = { x: number[]; y: number; split: string; season: number }

function solve(rows: Row[]): number[] {
  const k = rows[0].x.length
  const a = Array.from({ length: k }, (_, i) => [
    ...Array.from({ length: k }, (_, j) => rows.reduce((sum, row) => sum + row.x[i] * row.x[j], 0)),
    rows.reduce((sum, row) => sum + row.x[i] * row.y, 0),
  ])
  for (let i = 0; i < k; i++) {
    for (let r = 0; r < k; r++) {
      if (r === i) continue
      const f = a[r][i] / a[i][i]
      for (let c = i; c <= k; c++) a[r][c] -= f * a[i][c]
    }
  }
  return a.map((row, i) => row[k] / row[i])
}

async function main() {
  const rows: Row[] = (await replay()).flatMap(({ input, plays, split }) => {
    const x = paceInputs(input.game)
    return x ? [{ x: [x.tempo, x.pass, x.plays], y: plays, split, season: input.game.game.season }] : []
  })
  // Remove each season's own average, so the fit is about plays above or below typical.
  const mean = new Map<number, number>()
  for (const season of new Set(rows.map(row => row.season))) {
    const own = rows.filter(row => row.season === season && row.split !== 'postseason')
    mean.set(season, own.reduce((sum, row) => sum + row.y, 0) / own.length)
  }
  const centered = rows.map(row => ({ ...row, y: row.y - mean.get(row.season)! }))
  const weights = solve(centered.filter(row => row.split === 'tune'))
  console.log('typical plays by season', Object.fromEntries([...mean].map(([k, v]) => [k, +v.toFixed(1)])))
  console.log('weights (tempo, pass, plays)', weights.map(w => +w.toFixed(3)))
  for (const split of ['tune', 'check', 'untouched', 'postseason']) {
    const own = centered.filter(row => row.split === split)
    const guess = own.map(row => row.x.reduce((sum, x, i) => sum + x * weights[i], 0))
    const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
    const [mx, my] = [avg(guess), avg(own.map(row => row.y))]
    const cov = avg(own.map((row, i) => (row.y - my) * (guess[i] - mx)))
    const sd = (v: number[], m: number) => Math.sqrt(avg(v.map(x => (x - m) ** 2)))
    const sizes = guess.map(Math.abs).sort((a, b) => a - b)
    console.log(split, own.length, 'r', (cov / sd(guess, mx) / sd(own.map(row => row.y), my)).toFixed(3),
      '|extra plays| 60/65/70/75/80/90th', [0.6, 0.65, 0.7, 0.75, 0.8, 0.9].map(q => sizes[Math.floor(q * sizes.length)].toFixed(2)).join(' '))
  }
}

main()
