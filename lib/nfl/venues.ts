// roof describes the field, not the seats:
//   outdoor      open sky over the field, even if a canopy covers the stands
//   canopy       fixed roof over the field with open sides: no rain or snow, some wind
//   retractable  may be open or closed on the day
//   enclosed     always indoors
export type VenueWeatherProfile = {
  latitude: number
  longitude: number
  roof: 'outdoor' | 'canopy' | 'retractable' | 'enclosed'
}

const VENUE_WEATHER: Record<string, VenueWeatherProfile> = {
  'AT&T Stadium': { latitude: 32.7473, longitude: -97.0945, roof: 'retractable' },
  'Acrisure Stadium': { latitude: 40.4468, longitude: -80.0158, roof: 'outdoor' },
  'Allegiant Stadium': { latitude: 36.0908, longitude: -115.1830, roof: 'enclosed' },
  'Bank of America Stadium': { latitude: 35.2258, longitude: -80.8528, roof: 'outdoor' },
  'Caesars Superdome': { latitude: 29.9511, longitude: -90.0812, roof: 'enclosed' },
  'Empower Field at Mile High': { latitude: 39.7439, longitude: -105.0201, roof: 'outdoor' },
  'EverBank Stadium': { latitude: 30.3239, longitude: -81.6373, roof: 'outdoor' },
  'Ford Field': { latitude: 42.34, longitude: -83.0456, roof: 'enclosed' },
  'GEHA Field at Arrowhead Stadium': { latitude: 39.0489, longitude: -94.4839, roof: 'outdoor' },
  'Gillette Stadium': { latitude: 42.0909, longitude: -71.2643, roof: 'outdoor' },
  'Hard Rock Stadium': { latitude: 25.958, longitude: -80.2389, roof: 'outdoor' },
  // The stadium that opened in 2026, across Abbott Road from the old one.
  'Highmark Stadium': { latitude: 42.7735, longitude: -78.7925, roof: 'outdoor' },
  'Huntington Bank Field': { latitude: 41.5061, longitude: -81.6995, roof: 'outdoor' },
  'Lambeau Field': { latitude: 44.5013, longitude: -88.0622, roof: 'outdoor' },
  "Levi's Stadium": { latitude: 37.403, longitude: -121.9698, roof: 'outdoor' },
  'Lincoln Financial Field': { latitude: 39.9008, longitude: -75.1675, roof: 'outdoor' },
  'Lucas Oil Stadium': { latitude: 39.7601, longitude: -86.1639, roof: 'retractable' },
  'Lumen Field': { latitude: 47.5952, longitude: -122.3316, roof: 'outdoor' },
  'M&T Bank Stadium': { latitude: 39.2779, longitude: -76.6227, roof: 'outdoor' },
  'Mercedes-Benz Stadium': { latitude: 33.7553, longitude: -84.4006, roof: 'retractable' },
  'MetLife Stadium': { latitude: 40.8135, longitude: -74.0745, roof: 'outdoor' },
  'Nissan Stadium': { latitude: 36.1665, longitude: -86.7713, roof: 'outdoor' },
  'Northwest Stadium': { latitude: 38.9076, longitude: -76.8645, roof: 'outdoor' },
  'Paycor Stadium': { latitude: 39.0954, longitude: -84.516, roof: 'outdoor' },
  'Raymond James Stadium': { latitude: 27.9759, longitude: -82.5033, roof: 'outdoor' },
  'Reliant Stadium': { latitude: 29.6847, longitude: -95.4107, roof: 'retractable' },
  'SoFi Stadium': { latitude: 33.9535, longitude: -118.3392, roof: 'canopy' },
  'Soldier Field': { latitude: 41.8623, longitude: -87.6167, roof: 'outdoor' },
  'State Farm Stadium': { latitude: 33.5276, longitude: -112.2626, roof: 'retractable' },
  'U.S. Bank Stadium': { latitude: 44.9738, longitude: -93.2577, roof: 'enclosed' },
  // International sites
  'Estadio Banorte': { latitude: 19.3029, longitude: -99.1505, roof: 'outdoor' },
  'FC Bayern Munich Stadium': { latitude: 48.2188, longitude: 11.6247, roof: 'outdoor' },
  'Maracanã Stadium': { latitude: -22.9122, longitude: -43.2302, roof: 'outdoor' },
  'Melbourne Cricket Ground': { latitude: -37.82, longitude: 144.9834, roof: 'outdoor' },
  'Santiago Bernabéu': { latitude: 40.4531, longitude: -3.6883, roof: 'retractable' },
  'Stade de France': { latitude: 48.9245, longitude: 2.3602, roof: 'outdoor' },
  'Tottenham Hotspur Stadium': { latitude: 51.6043, longitude: -0.0662, roof: 'outdoor' },
  'Wembley Stadium': { latitude: 51.556, longitude: -0.2796, roof: 'outdoor' },
}

// Older and sponsor names that ESPN, nflverse or our saved schedule may still use.
const ALIASES: Record<string, string> = {
  'NRG Stadium': 'Reliant Stadium',
  'TIAA Bank Stadium': 'EverBank Stadium',
  'FirstEnergy Stadium': 'Huntington Bank Field',
  'Cleveland Browns Stadium': 'Huntington Bank Field',
  'FedExField': 'Northwest Stadium',
  'Mercedes-Benz Superdome': 'Caesars Superdome',
  'Arrowhead Stadium': 'GEHA Field at Arrowhead Stadium',
  'Heinz Field': 'Acrisure Stadium',
  'Paul Brown Stadium': 'Paycor Stadium',
  'Allianz Arena': 'FC Bayern Munich Stadium',
  'Bernabeu': 'Santiago Bernabéu',
  'Santiago Bernabéu Stadium': 'Santiago Bernabéu',
  'Estadio Santiago Bernabéu': 'Santiago Bernabéu',
  'Estadio Azteca': 'Estadio Banorte',
  'Maracana': 'Maracanã Stadium',
}

// Accents, case and punctuation differ between sources.
const key = (name: string) =>
  name.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase()

const CANONICAL = new Map([
  ...Object.keys(VENUE_WEATHER).map(name => [key(name), name] as const),
  ...Object.entries(ALIASES).map(([alias, name]) => [key(alias), name] as const),
])

export function getVenue(venue?: string | null): (VenueWeatherProfile & { name: string }) | null {
  const name = venue ? CANONICAL.get(key(venue)) : undefined
  return name ? { name, ...VENUE_WEATHER[name] } : null
}

export function getVenueWeatherProfile(venue?: string): VenueWeatherProfile | null {
  const found = getVenue(venue)
  return found && { latitude: found.latitude, longitude: found.longitude, roof: found.roof }
}
