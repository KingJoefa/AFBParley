import type { Finding, Lens, LensId, LensInput } from '@/engine/contracts'
import { efficiency } from '@/engine/lenses/efficiency'
import { injuries } from '@/engine/lenses/injuries'
import { pace } from '@/engine/lenses/pace'
import { pressure } from '@/engine/lenses/pressure'
import { weather } from '@/engine/lenses/weather'

export const LENSES: Record<LensId, Lens> = { efficiency, weather, pressure, pace, injuries }

export const runLenses = (input: LensInput, ids: readonly LensId[]): Finding[] =>
  ids.map(id => LENSES[id](input))
