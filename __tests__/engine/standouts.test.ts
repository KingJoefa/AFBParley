import { LENS_IDS, type Finding, type LensId } from '@/engine/contracts'
import { SAMPLE_WEEK } from '@/engine/evals/fixtures'
import { runLenses } from '@/engine/lenses'
import { chosenLenses, sheetOrder, standouts, weekFindings } from '@/engine/standouts'

describe('standouts', () => {
  it('names exactly what the game sheet highlights, apart from weather', () => {
    for (const game of SAMPLE_WEEK.games) {
      const sheet = runLenses({ game, weather: null, weatherNote: null }, [...LENS_IDS])
        .filter(finding => finding.state === 'material' && finding.lens_id !== 'weather')
        .map(finding => finding.lens_id)
      expect([...standouts(game)].sort()).toEqual(sheet.sort())
      expect(standouts(game)).not.toContain('injuries')
    }
    expect(SAMPLE_WEEK.games.some(game => standouts(game).length > 0)).toBe(true)
  })

  it('claims nothing for a game without data', () => {
    const [game] = SAMPLE_WEEK.games
    const empty = { features: null, quarterback: null, injuries: [], injury_report: false, rest_days: null }
    expect(standouts({ ...game, home: empty, away: empty })).toEqual([])
  })
})

const finding = (lens_id: LensId, state: Finding['state']): Finding =>
  ({ lens_id, state, headline: 'x', detail: 'x', facts: [], caveats: [] })

describe('weekFindings', () => {
  it('matches what the server sends for every lens but weather, whatever the forecast', () => {
    const weather = {
      temperature_f: 12, wind_mph: 35, gust_mph: 50, precipitation_probability: 100, summary: 'Snow',
      forecast_at: '2026-12-26T00:00:00Z', source_url: 'https://api.weather.gov/x',
    }
    for (const game of SAMPLE_WEEK.games) {
      const server = runLenses({ game, weather, weatherNote: null }, [...LENS_IDS])
      expect(weekFindings(game)).toEqual(server.filter(one => one.lens_id !== 'weather'))
    }
  })
})

describe('sheetOrder', () => {
  const others = [finding('efficiency', 'quiet'), finding('pressure', 'material'), finding('pace', 'quiet'), finding('blitz', 'material')]
  const rows = (findings: Finding[]) => {
    const { material, quiet } = sheetOrder(findings)
    return [...material, ...quiet].map(one => one.lens_id)
  }

  it('leads with who is out, next man up and pace', () => {
    expect(rows(LENS_IDS.map(id => finding(id, id === 'injuries' ? 'quiet' : 'material')))).toEqual(
      ['roles', 'pace', 'pressure', 'blitz', 'efficiency', 'playcalling', 'bigplays', 'weather', 'injuries'])
    expect(rows(LENS_IDS.map(id => finding(id, 'quiet'))).slice(0, 4)).toEqual(['weather', 'injuries', 'roles', 'pace'])
  })

  it('puts weather in the same place whether or not it stands out', () => {
    const expected = ['pressure', 'blitz', 'weather', 'pace', 'efficiency']
    expect(rows([finding('weather', 'quiet'), ...others])).toEqual(expected)
    expect(rows([finding('weather', 'material'), ...others])).toEqual(expected)
  })
})

describe('chosenLenses', () => {
  const findings = [finding('efficiency', 'quiet'), finding('weather', 'material'), finding('pace', 'quiet'), finding('injuries', 'no_data')]

  it('starts from what stands out plus efficiency', () => {
    expect(chosenLenses(findings, {})).toEqual(['efficiency', 'weather'])
  })

  it('tells the writer who is out, unless the reader says no', () => {
    const filed = [finding('efficiency', 'quiet'), finding('injuries', 'quiet')]
    expect(chosenLenses(filed, {})).toEqual(['efficiency', 'injuries'])
    expect(chosenLenses(filed, { injuries: false })).toEqual(['efficiency'])
  })

  it('lets the reader override either way, but never uses a lens without data', () => {
    expect(chosenLenses(findings, { weather: false, pace: true, injuries: true })).toEqual(['efficiency', 'pace'])
  })

  it('does not add a late forecast once every tick is settled', () => {
    const settled = Object.fromEntries(LENS_IDS.map(id => [id, id === 'efficiency']))
    expect(chosenLenses(findings, settled)).toEqual(['efficiency'])
  })
})
