import { LENS_IDS } from '@/engine/contracts'
import { SAMPLE_WEEK } from '@/engine/evals/fixtures'
import { runLenses } from '@/engine/lenses'
import { standouts } from '@/engine/standouts'

describe('standouts', () => {
  it('names exactly what the game sheet highlights, apart from weather', () => {
    for (const game of SAMPLE_WEEK.games) {
      const sheet = runLenses({ game, weather: null, weatherNote: null }, [...LENS_IDS])
        .filter(finding => finding.state === 'material' && finding.lens_id !== 'weather')
        .map(finding => finding.lens_id)
      expect(standouts(game)).toEqual(sheet)
    }
    expect(SAMPLE_WEEK.games.some(game => standouts(game).length > 0)).toBe(true)
  })

  it('claims nothing for a game without data', () => {
    const [game] = SAMPLE_WEEK.games
    const empty = { features: null, quarterback: null, injuries: [], injury_report: false, rest_days: null }
    expect(standouts({ ...game, home: empty, away: empty })).toEqual([])
  })
})
