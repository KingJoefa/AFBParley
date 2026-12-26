import { LENS_IDS, type LensId, type WeekGame } from '@/engine/contracts'
import { runLenses } from '@/engine/lenses'

// Weather needs a forecast, which is only fetched when a game is opened.
const FROM_WEEK_FILE = LENS_IDS.filter(id => id !== 'weather')

/** The lenses that stand out in a game, judged from the week file alone. Weather is never among them. */
export const standouts = (game: WeekGame): LensId[] =>
  runLenses({ game, weather: null, weatherNote: null }, FROM_WEEK_FILE)
    .filter(finding => finding.state === 'material')
    .map(finding => finding.lens_id)
