import { z } from 'zod'
import { SeasonSchema, TeamCodeSchema, WeekSchema } from '@/lib/nfl/game'

// Opinions from other people's previews. They are shown beside the findings and
// never used by them: nothing in engine/ or /api/script may import this file.

const text = (max: number) => z.string().trim().min(1).max(max)
const Line = z.number().finite().nullable()

// One committed file: angles/<season>-wk<week>/*.json. Unknown fields are dropped.
export const AngleFileSchema = z.object({
  season: SeasonSchema,
  week: WeekSchema,
  away: TeamCodeSchema,
  home: TeamCodeSchema,
  show: text(80),
  published: z.iso.date(),
  angles: z.array(z.object({
    claim: text(300),
    type: z.enum(['opinion', 'stat', 'injury', 'prediction']),
    mechanism: text(300),
    condition: text(200).nullable(),
    side: z.enum(['home', 'away', 'none']),
    total: z.enum(['over', 'under', 'none']),
    style: z.enum(['run_heavy', 'pass_heavy', 'none']),
    // Written sources give neither of these. Decide their shape when one does.
    predicted_score: z.null(),
    timestamp: z.null(),
    // What the source said, home side, betting convention. Null means it gave none.
    line_at_recording: z.object({ spread: Line, total: Line }),
    stats_cited: z.array(text(300)).max(12),
  })).min(1).max(12),
}).refine(file => file.away !== file.home, { message: 'A game must contain two different teams', path: ['home'] })
export type AngleFile = z.infer<typeof AngleFileSchema>

// What the page gets.
export const AngleSchema = z.object({
  label: z.string().min(1), // "Opinion: <source>, <date>"
  claim: z.string().min(1),
  mechanism: z.string().min(1),
  condition: z.string().min(1).nullable(),
  injury_flag: z.string().min(1).nullable(),
})
export type Angle = z.infer<typeof AngleSchema>

export const AnglesResponseSchema = z.object({ angles: z.array(AngleSchema) })
export type AnglesResponse = z.infer<typeof AnglesResponseSchema>
