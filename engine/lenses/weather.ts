// Weather lens.
//
// Thresholds come from the 2021-24 distribution of kickoff conditions, not from
// results: wind of 15+ mph was recorded in 74 of 1,139 games, 20°F or colder in
// 17. Gusts and the chance of rain or snow have no history to calibrate on, so
// those two cut-offs are judgment.
//
// Outcome rules, written down before looking at results:
//   weather_wind  wind of 15+ mph at an open-air stadium -> game_under
//   weather_cold  20°F or colder at an open-air stadium  -> game_under
// A reviewer had already looked at the wind rule (46 of 72 in 2021-24, 124 of
// 228 in 2011-20), so it was not blind.
// Neither passed, so nothing is suggested. Wins in 2021-24, 2025-26, 2013-20
// (regular season, Week 5 on, games with recorded weather):
//   weather_wind  38 of 55, 10 of 18, 75 of 141
//   weather_cold  8 of 12, 2 of 4, 11 of 21
import type { Fact, Lens, LensInput, OutcomeId, Weather } from '@/engine/contracts'
import { factsFor, noData } from '@/engine/lenses/shared'

const WINDY_MPH = 15
const GUSTY_MPH = 35
const VERY_COLD_F = 20
const COLD_RAIN_F = 40
const LIKELY_PERCENT = 60

const NO_FORECAST = 'There is no forecast for this game.'
const ROOF_CAVEAT = 'This is the forecast outside. The roof can close in bad weather.'

type Reason = 'wind' | 'gusts' | 'snow' | 'ice' | 'cold_rain' | 'cold'

function reasonsFor(weather: Weather, roof: 'outdoor' | 'canopy'): Reason[] {
  const reasons: Reason[] = []
  if (weather.wind_mph >= WINDY_MPH) reasons.push('wind')
  else if (weather.gust_mph !== null && weather.gust_mph >= GUSTY_MPH) reasons.push('gusts')
  // A canopy is a fixed roof over the field with open sides: no rain or snow on it.
  if (roof === 'outdoor' && (weather.precipitation_probability ?? 0) >= LIKELY_PERCENT) {
    if (/snow|blizzard/i.test(weather.summary)) reasons.push('snow')
    else if (/sleet|freezing|\bice\b/i.test(weather.summary)) reasons.push('ice')
    else if (weather.temperature_f <= COLD_RAIN_F) reasons.push('cold_rain')
  }
  if (weather.temperature_f <= VERY_COLD_F) reasons.push('cold')
  return reasons
}

const EFFECT: Record<Reason, string> = {
  wind: 'Wind like that makes deep passes and long field goals harder.',
  gusts: 'Gusts like that make deep passes and long field goals harder.',
  snow: 'Snow makes footing and long kicks less certain.',
  ice: 'Ice makes footing and ball handling less certain.',
  cold_rain: 'A cold, wet ball is harder to throw, catch and hold on to.',
  cold: 'Cold like that makes the ball harder to throw, catch and kick.',
}

const openAir = ({ game, weather }: LensInput): Weather | null =>
  game.venue?.roof === 'outdoor' || game.venue?.roof === 'canopy' ? weather : null

// Candidates for the backtest. None passed, so the lens suggests nothing.
export const WEATHER_RULES: Record<string, (input: LensInput) => OutcomeId | null> = {
  weather_wind: input => ((openAir(input)?.wind_mph ?? 0) >= WINDY_MPH ? 'game_under' : null),
  weather_cold: input => ((openAir(input)?.temperature_f ?? Infinity) <= VERY_COLD_F ? 'game_under' : null),
}

export const weather: Lens = ({ game, weather: forecast, weatherNote }) => {
  const { venue } = game
  const fact = factsFor('weather')
  if (venue?.roof === 'enclosed') {
    return {
      lens_id: 'weather',
      state: 'quiet',
      headline: `Indoors at ${venue.name}, so weather is not a factor.`,
      detail: 'The stadium has a fixed roof.',
      facts: [fact('roof', { subject: venue.name, measure: 'playing conditions', text: 'indoors', team: null, source: 'schedule' })],
      caveats: [],
    }
  }
  if (!venue || !forecast) return noData('weather', weatherNote ?? NO_FORECAST)

  const place = venue.name
  const temperature = `${Math.round(forecast.temperature_f)}°F`
  const wind = `${Math.round(forecast.wind_mph)} mph`
  const gust = forecast.gust_mph === null ? null : `${Math.round(forecast.gust_mph)} mph`
  const chance = forecast.precipitation_probability === null ? null : `${Math.round(forecast.precipitation_probability)}%`
  const summary = forecast.summary.toLowerCase()
  const nws = (key: string, measure: string, text: string): Fact =>
    fact(key, { subject: `Forecast at ${place}`, measure, text, team: null, source: 'nws' })
  const facts = [
    nws('temperature', 'average temperature during the game', temperature),
    nws('wind', 'strongest steady wind during the game', wind),
    ...(gust ? [nws('gusts', 'strongest gust during the game', gust)] : []),
    ...(chance ? [nws('precipitation', 'highest chance of rain or snow during the game', chance)] : []),
    nws('summary', 'sky and conditions', summary),
  ]
  // Light air can round to a "gust" no stronger than the wind; skip it then.
  const gustText = gust && forecast.gust_mph! > forecast.wind_mph ? `, gusts to ${gust}` : ''
  const conditions = `Forecast: ${summary}, ${temperature}, wind up to ${wind}${gustText}${chance ? `, ${chance} chance of rain or snow` : ''}.`

  if (venue.roof === 'retractable') {
    return {
      lens_id: 'weather',
      state: 'quiet',
      headline: `${place} can close its roof, so weather should not matter much.`,
      detail: conditions,
      facts,
      caveats: [weatherNote ?? ROOF_CAVEAT],
    }
  }

  const reasons = reasonsFor(forecast, venue.roof)
  const wet = venue.roof === 'outdoor' && (forecast.precipitation_probability ?? 0) >= LIKELY_PERCENT
  const ordinary = wet
    ? `${/thunder/i.test(forecast.summary) ? 'Storms are' : 'Rain is'} likely at ${place}, without strong wind or cold.`
    : `Nothing in the forecast at ${place} stands out.`
  const headline: Record<Reason, string> = {
    wind: `Wind up to ${wind} is expected at ${place}.`,
    gusts: `Gusts up to ${gust} are expected at ${place}.`,
    snow: `Snow is likely at ${place}.`,
    ice: `Ice or sleet is likely at ${place}.`,
    cold_rain: `Cold rain is likely at ${place}.`,
    cold: `It should be about ${temperature} at ${place}.`,
  }
  return {
    lens_id: 'weather',
    state: reasons.length ? 'material' : 'quiet',
    headline: reasons.length
      ? reasons.map(reason => headline[reason]).join(' ')
      : ordinary,
    detail: [conditions, ...reasons.map(reason => EFFECT[reason])].join(' '),
    facts,
    caveats: [
      ...(venue.roof === 'canopy' ? ['The field has a roof but open sides, so it may be calmer than the forecast.'] : []),
      ...(reasons.length ? ['Forecasts can change before kickoff.'] : []),
      ...(weatherNote ? [weatherNote] : []),
    ],
  }
}
