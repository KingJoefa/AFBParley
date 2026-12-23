import { loadLatestGameSnapshot, persistScenario } from '@/lib/data/repository'
import { attachScheduleRestSnapshot } from '@/lib/data/providers/rest'
import { loadOperationalSchedule } from '@/lib/nfl/schedule'
import type { GameAgentId, ScenarioGame, ScenarioResolution } from '@/lib/terminal/contracts'
import { resolveScenario } from '@/lib/terminal/scenario'

// The only way a route obtains a scenario: every fact comes from server data.
// Returns null when the game is not part of the active week.
export async function resolveCurrentScenario(params: {
  gameId: string
  agentIds: GameAgentId[]
}): Promise<{ scenario: ScenarioResolution; persistence: 'stored' | 'not_configured' } | null> {
  const schedule = loadOperationalSchedule()
  const scheduledGame = schedule.games.find(game => game.game_id === params.gameId)
  if (!scheduledGame) return null

  const game: ScenarioGame = {
    game_id: scheduledGame.game_id,
    season: scheduledGame.season,
    week: scheduledGame.week,
    away_team: scheduledGame.away_team,
    home_team: scheduledGame.home_team,
    kickoff: scheduledGame.kickoff,
    display: scheduledGame.display,
    time: scheduledGame.time,
  }
  const agentIds = [...new Set(params.agentIds)]
  let snapshot = await loadLatestGameSnapshot(game.game_id)
  if (agentIds.includes('rest') && !snapshot?.observations.some(observation => observation.agent_id === 'rest')) {
    snapshot = await attachScheduleRestSnapshot({ game: scheduledGame, snapshot })
  }
  const scenario = resolveScenario({ game, agentIds, snapshot })
  const persistence = await persistScenario(scenario)

  return { scenario, persistence }
}
