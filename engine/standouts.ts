import { LENS_IDS, type Finding, type LensId, type WeekGame } from '@/engine/contracts'
import { runLenses } from '@/engine/lenses'

// Weather needs a forecast, which is only fetched when a game is opened.
const FROM_WEEK_FILE = LENS_IDS.filter(id => id !== 'weather')

// Who is out comes first, because it is what readers look for. The rest follow how well
// they have held up on the field (backtest/RESULTS.md, "Report card").
const ORDER: readonly LensId[] = ['injuries', 'roles', 'pace', 'pressure', 'blitz', 'efficiency', 'playcalling', 'bigplays', 'weather']
const byOrder = (a: Finding, b: Finding) => ORDER.indexOf(a.lens_id) - ORDER.indexOf(b.lens_id)

/** Every finding that needs nothing but the week file, so the page can show it at once. */
export const weekFindings = (game: WeekGame): Finding[] =>
  runLenses({ game, weather: null, weatherNote: null }, FROM_WEEK_FILE)

/** The lenses that stand out in a game, judged from the week file alone. Weather is never among them. */
export const standouts = (game: WeekGame): LensId[] =>
  weekFindings(game).filter(finding => finding.state === 'material').sort(byOrder).map(finding => finding.lens_id)

/**
 * The game sheet's order: what stands out, then the rest. Weather sits on the line
 * between them either way, because it arrives last and must not move the others.
 */
export function sheetOrder(findings: readonly Finding[]) {
  const last = (finding: Finding) => Number(finding.lens_id === 'weather')
  const having = (state: Finding['state']) => findings.filter(finding => finding.state === state)
  return {
    material: having('material').sort((a, b) => last(a) - last(b) || byOrder(a, b)),
    quiet: having('quiet').sort((a, b) => last(b) - last(a) || byOrder(a, b)),
    missing: having('no_data'),
  }
}

/** The reader's own ticks. A lens they have not touched follows the default. */
export type LensChoices = Partial<Record<LensId, boolean>>

/** By default a script uses what stands out, plus how good the teams are and who is out. */
export const chosenLenses = (findings: readonly Finding[], choices: LensChoices): LensId[] =>
  LENS_IDS.filter(id => {
    const finding = findings.find(one => one.lens_id === id)
    if (!finding || finding.state === 'no_data') return false
    return choices[id] ?? (finding.state === 'material' || id === 'efficiency' || id === 'injuries')
  })
