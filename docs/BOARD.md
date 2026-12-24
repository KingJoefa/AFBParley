# Swantail board

The record for the project owner's agent. Resume from this file, not from memory.

**Authority:** from 2026-12-23 the owner agent has full control to deliver: sequence, review, accept, merge, and release, with no job limit. Granted by the project owner; see `docs/ARCHITECTURE_HANDOFF.md`, Section 9.

## Design changes after review (2026-12-24)

A separate agent challenged the handoff before any stream started. These lines override it.

| Change | Why |
| --- | --- |
| ESPN, fetched by the scheduled job, is the primary source for kickoff, venue, status and postseason games. nflverse `games.csv` supplies lines, starters, rest and scores, and is the second source for kickoffs. | `games.csv` still has four Week 17 kickoffs wrong, two of them on the wrong day. A placeholder time never replaces a real one. |
| The app reads the published file fresh (short timeout, brief in-memory copy) and uses the newer of published and bundled. | Next's background revalidation would hand a quiet site's first visitor an old file. |
| 2025-26 is not a clean test set: the handoff already looked at it. Rules are tuned on 2021-24, checked on 2025-26, and must also hold on 2013-2020, which nobody has looked at. | With about 110 firings, one season pair cannot separate a real effect from luck. |
| Pressure means "quarterback hit or sacked", from play-by-play. | One fewer source, and it reaches back to 2013 for testing. |
| Model: Claude Haiku 5.5. | $10 buys roughly 2,000 worst-case requests. A larger model would allow under 10 a day. |
| The app-side spending guard is approximate by nature (no database). The Claude Console limit is the hard cap. | Next's shared cache has no atomic claim, so simultaneous requests can slip past. |
| Week 18 is left out of recent form in the playoffs. | Many teams rest starters. |

## Rules for every stream

- `engine/contracts.ts`, `pipeline/store.ts`, `pipeline/features.ts` and `pipeline/assemble.ts` are frozen. Ask the owner agent for changes.
- `engine/` is pure: no network, clock, environment, or Next imports.
- Write only in your own paths. Do not commit; the owner agent commits.
- `engine/sample-week.json` is a real Week 16 file for building and testing against.

| Stream | Owns |
| --- | --- |
| A. Pipeline | `pipeline/` (new files), `.github/workflows/data.yml`, `lib/nfl/venues.ts` |
| B1. Backtest, efficiency, pace | `backtest/`, `engine/lenses/{index,efficiency,pace,shared}.ts` |
| B2. Weather, pressure, injuries | `engine/lenses/{weather,pressure,injuries}.ts`, `lib/server/weather.ts` |
| C. Story and verifier | `engine/{story,verify}.ts`, `engine/evals/` |
| D. Operations | `.github/workflows/{test,smoke}.yml`, `scripts/smoke.mjs`, `lib/server/{limits,budget}.ts` |
| Owner agent | `app/`, `components/`, `lib/server/{week,model}.ts`, integration, removal |
