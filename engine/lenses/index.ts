import type { Finding, Lens, LensId, LensInput } from '@/engine/contracts'
import { bigplays } from '@/engine/lenses/bigplays'
import { blitz } from '@/engine/lenses/blitz'
import { efficiency } from '@/engine/lenses/efficiency'
import { injuries } from '@/engine/lenses/injuries'
import { pace } from '@/engine/lenses/pace'
import { playcalling } from '@/engine/lenses/playcalling'
import { pressure } from '@/engine/lenses/pressure'
import { roles } from '@/engine/lenses/roles'
import { weather } from '@/engine/lenses/weather'

export const LENSES: Record<LensId, Lens> = { efficiency, weather, pressure, pace, injuries, playcalling, bigplays, blitz, roles }

export const runLenses = (input: LensInput, ids: readonly LensId[]): Finding[] =>
  ids.map(id => LENSES[id](input))
