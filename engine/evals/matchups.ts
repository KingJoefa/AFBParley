import { LENS_IDS, type Finding, type LensId, type StoryDraft, type WeekGame } from '@/engine/contracts'
import { SAMPLE_WEEK } from '@/engine/evals/fixtures'
import { storyFindings } from '@/engine/story'

// 1. MATCHUPS: the fixed inputs for the blind specificity review. With team
//    names hidden, can a reader match each story to its game? No outcome is
//    selected and every lens is on, so only the facts can tell stories apart.
//    The handoff asks for about 20; the sample week holds 16. Add more by
//    pointing at another dated week file, not by repeating a game.
//
// 2. stubDraft: a stand-in for the model in end-to-end tests ONLY. It strings
//    facts into fixed sentences. IT MUST NEVER BE SHOWN TO USERS AS A SCRIPT:
//    when the model is down or its drafts fail, return the findings alone.

export type MatchupInput = { game: WeekGame; lens_ids: LensId[]; outcome_ids: [] }

export const MATCHUPS: MatchupInput[] = SAMPLE_WEEK.games.slice(0, 20)
  .map(game => ({ game, lens_ids: [...LENS_IDS], outcome_ids: [] }))

const MAX_STUB_STEPS = 5

/** Test double. Same input, same draft. Never user-facing. */
export function stubDraft(findings: readonly Finding[], game: WeekGame): StoryDraft {
  const used = storyFindings(findings)
  if (used.length === 0) throw new Error('stubDraft needs at least one finding with facts')

  const sentences = used.flatMap(finding => finding.facts.filter(fact => !/_missing_|_back_|_status/.test(fact.id)).slice(0, 2).map(fact => ({ lens_id: finding.lens_id, fact })))
  const steps = sentences.slice(0, MAX_STUB_STEPS).map(({ lens_id, fact }) => {
    const side = fact.team === game.game.home_team ? '{{home}}' : fact.team === game.game.away_team ? '{{away}}' : null
    return {
      lens_id,
      text: side
        ? `Test text for the ${side}, stating this fact plainly: {{${fact.id}}}.`
        : `Test text about the setting, stating this fact plainly: {{${fact.id}}}.`,
    }
  })
  if (steps.length < 2) steps.push({ lens_id: used[0].lens_id, text: 'Test text that follows from the step above and adds nothing new.' })

  return {
    title: 'Test draft, not a script',
    summary: 'This is test text for the {{away}} and the {{home}}. It shows that facts reach the page.',
    steps,
    breaks_if: ['The {{home}} do something this test text does not expect.', 'The {{away}} do something this test text does not expect.'],
  }
}
