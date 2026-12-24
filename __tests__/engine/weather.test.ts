import { describe, expect, it } from 'vitest'
import sample from '@/engine/sample-week.json'
import { FindingSchema, WeekFileSchema, type Weather, type WeekGame } from '@/engine/contracts'
import { weather } from '@/engine/lenses/weather'

const base = WeekFileSchema.parse(sample).games[0]
const at = (roof: 'outdoor' | 'canopy' | 'retractable' | 'enclosed'): WeekGame =>
  ({ ...base, venue: { ...base.venue!, name: 'Test Field', roof } })
const forecast = (change: Partial<Weather> = {}): Weather => ({
  temperature_f: 55, wind_mph: 6, gust_mph: 10, precipitation_probability: 5, summary: 'Mostly Sunny',
  forecast_at: '2026-12-24T06:00:00Z', source_url: 'https://api.weather.gov/x', ...change,
})
const run = (roof: Parameters<typeof at>[0], change: Partial<Weather> = {}, weatherNote: string | null = null) =>
  FindingSchema.parse(weather({ game: at(roof), weather: forecast(change), weatherNote }))

describe('weather lens', () => {
  it.each([
    ['mild', {}, 'quiet'],
    ['wind just under the line', { wind_mph: 14 }, 'quiet'],
    ['wind', { wind_mph: 15 }, 'material'],
    ['gusts', { gust_mph: 35 }, 'material'],
    ['warm rain', { precipitation_probability: 100, summary: 'Rain' }, 'quiet'],
    ['cold rain', { precipitation_probability: 60, summary: 'Rain', temperature_f: 40 }, 'material'],
    ['likely snow', { precipitation_probability: 60, summary: 'Snow Likely', temperature_f: 31 }, 'material'],
    ['unlikely snow', { precipitation_probability: 30, summary: 'Chance Snow Showers', temperature_f: 31 }, 'quiet'],
    ['extreme cold', { temperature_f: 20 }, 'material'],
    ['unknown gusts and rain chance', { gust_mph: null, precipitation_probability: null }, 'quiet'],
  ] as const)('outdoors: %s', (_, change, state) => {
    expect(run('outdoor', change).state).toBe(state)
  })

  it('states every reason, with numbers that are all in the facts', () => {
    const finding = run('outdoor', { wind_mph: 22, gust_mph: 36, temperature_f: 12, precipitation_probability: 80, summary: 'Snow' })
    expect(finding.headline).toBe('Wind up to 22 mph is expected at Test Field. Snow is likely at Test Field. It should be about 12°F at Test Field.')
    const texts = finding.facts.map(fact => fact.text).join(' ')
    for (const number of `${finding.headline} ${finding.detail}`.match(/\d+/g)!) expect(texts).toContain(number)
    expect(finding.facts.every(fact => fact.label.includes('Test Field') && fact.source_id === 'nws')).toBe(true)
    expect(finding.suggested_outcome).toBeNull()
  })

  it('counts wind but not rain under a canopy', () => {
    expect(run('canopy', { precipitation_probability: 100, summary: 'Rain', temperature_f: 39 }).state).toBe('quiet')
    expect(run('canopy', { wind_mph: 20 }).state).toBe('material')
  })

  it('never calls a retractable roof material', () => {
    const finding = run('retractable', { wind_mph: 40, temperature_f: 5, precipitation_probability: 100, summary: 'Blizzard' }, 'The roof may close.')
    expect(finding.state).toBe('quiet')
    expect(finding.caveats).toEqual(['The roof may close.'])
  })

  it('is quiet indoors, forecast or not', () => {
    const finding = weather({ game: at('enclosed'), weather: null, weatherNote: 'Indoors, weather is not a factor.' })
    expect(finding.state).toBe('quiet')
    expect(finding.headline).toContain('Indoors')
  })

  it('passes on the reason when there is no forecast', () => {
    const finding = weather({ game: at('outdoor'), weather: null, weatherNote: 'Too far out.' })
    expect(finding).toMatchObject({ state: 'no_data', detail: 'Too far out.', facts: [] })
    expect(weather({ game: { ...base, venue: null }, weather: null, weatherNote: null }).state).toBe('no_data')
  })
})
