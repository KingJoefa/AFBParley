# Swantail architecture handoff

**For:** the owner agent taking this repository to a serviceable state.
**Checked:** 2026-12-23, `main` at `1558e1b`, Week 16.
**Marks:** `[V]` run or measured for this document, `[C]` read in the code, `[I]` judgment. Anything unmarked is a recommendation.

## 1. Verdict

**Refactor the middle and keep the edges.** Keep the stack (Next.js, TypeScript, Zod, Vercel), the domain data, and the idea of sourced findings feeding one story. Replace data delivery, the finding rules, and script checking.

The code is not what is holding this project back. It builds, type-checks, and passes 48 of 48 tests `[V]`. Three things stop it from being useful, and a cleaner layout alone fixes none of them:

1. **No data reaches users.** Production has no database, so nine of ten lenses return nothing.
2. **The findings don't discriminate.** With data connected, "material" fires on most games and adds nothing measurable beyond the betting line.
3. **Nothing verifies the prose.** Invented numbers pass the evaluator, and a failed evaluation blocks nothing.

Work on them in that order, but **do not connect the data to the current rules and call it done**. That would replace an obviously empty product with a confidently wrong one.

## 2. What the engine needs to do

One request: *given a game and the angles a user cares about, return a short causal story in which every fact is sourced and current.*

| Need | Size of the problem | What it does not need |
| --- | --- | --- |
| Current facts for at most 16 games | Refreshed a few times a day; a compact file | A relational database |
| Rules that separate this game from a typical game | Pure functions plus a backtest | Ten "agents"; they are ten functions |
| One constrained model call | One call per script | Agent orchestration |
| A check that blocks bad output | Deterministic code | A score nobody reads |
| Replay of what was known at the time | Dated copies of the file | Hash lineage across nine tables |

There are no accounts, saved scripts, or sharing today, so nothing currently needs a transactional store.

## 3. Limiting factors, ranked

### 3.1 Data is disconnected in production

- The cron endpoint answers `200 {"status":"skipped","reason":"CRON_SECRET is not configured"}` `[V]`. An outage looks like success.
- A live script request returned `deterministic-v1` with persistence `not_configured` `[V]`. Either no model key is set or the call is failing silently.
- That request was NYG at DET, played indoors at Ford Field. The script listed "Weather: the selected assumption remains material throughout the matchup" as a key condition `[V]`. The roof type is already in `lib/nfl/venues.ts`.

The ingestion code itself works. Run twice against a local Postgres 16 with live nflverse and National Weather Service feeds, it took 4 to 8 seconds per run and wrote 16 snapshots each time `[V]`. All 12 games in non-enclosed stadiums got a forecast.

### 3.2 Findings don't discriminate

The repository's own providers and `resolveScenario` were run over 1,199 completed games (Weeks 5-18, 2021 to 2026) and compared with closing lines `[V]`:

| Lens | Fires "material" | Named team wins | Named team covers | Names the market favorite |
| --- | --- | --- | --- | --- |
| Efficiency | 62% | 67.7% | 51.6% ± 3.6 | 84% |
| Trenches | 70% | 61.7% | 49.4% ± 3.4 | 73% |
| Turnovers | 57% | 61.3% | 52.7% ± 3.8 | 70% |
| Injuries | 99.8% | no direction | no direction | no direction |
| *Market favorite* | *n/a* | *68.0%* | *n/a* | *n/a* |

- No lens beats a coin flip against the spread, or the favorite at picking winners. Break-even at standard -110 odds is 52.4%.
- When all three directional lenses agree, the team covers 104 of 191 (54.5% ± 7). That is not distinguishable from chance.
- At least two of these four lenses are material in 94% of games.
- Injuries suggest "game under", but unders hit 49.5% with that finding and 49.5% overall.
- Efficiency does carry one real signal: its material games end in a 14+ point margin 38.7% of the time, against 28.4% otherwise. The same check shows nothing for Trenches or Turnovers.
- One hypothesis to test: with actual wind of 15+ mph, unders hit 48 of 73 (65.8% ± 10.9). The sample is small and uses observed wind, not a forecast.

Failing to beat the spread does not sink the product, which does not promise an edge. It does mean the wording and the "material" label currently claim more than the data supports.

### 3.3 Empty lenses still suggest outcomes

A lens with no data falls back to fixed outcomes in `AGENT_ANCHORS` (`lib/terminal/scenario.ts:22`) `[C]`. Results across all 16 games this week `[V]`:

| Selection | Suggested outcome |
| --- | --- |
| The UI's default pair, no database | under, grind, run-heavy: **identical for 16 of 16** |
| Efficiency alone, no database | blowout: **16 of 16** |
| All ten lenses, all live feeds connected | over and blowout: **12 of 16**; under and grind: the 4 with a weather finding |

Connecting the data only partly fixes this. Pace, Quarterback, and Momentum have no data, yet their fixed votes still set the default to over and blowout; one weather finding is enough to flip it. Delete the fallback.

### 3.4 Season averages miss who is playing

**12 of 32 teams list a Week 16 quarterback who threw under half of the team's passes this season** `[V]`. Two, Atlanta and Pittsburgh, list one who has thrown none for that team. Efficiency, Trenches, and Turnovers all use full-season team totals. Quarterback adjustment should come before any new lens. The listed starter comes from nflverse and needs confirming near kickoff.

### 3.5 The evaluator can be fooled and is ignored

- "The final score is 27 to 13 and the spread is 3" **passed** as sourced `[V]`. The check looks for digits anywhere in the evidence JSON, including timestamps and hash IDs (`lib/terminal/evaluate.ts`).
- It also cannot see invented players, injuries, or causes.
- The route returns a failed evaluation with status 200, and the UI never reads it `[C]`.

### 3.6 Freshness does not match the sport

- Weather expires after 6 hours, but the cron runs every 24 `[C]`. Weather would be stale most of each day.
- All 126 Week 16 injury rows had a blank game status on Wednesday `[V]`. Final designations arrive close to kickoff, so a once-daily pull can miss them.
- Retractable-roof and canopy stadiums host 65 of 272 games, and `weatherEvidence` ignores the roof field. This week it called rain at Atlanta's retractable-roof stadium material and suggested under, grind, and run-heavy `[V]`.
- Nine international games have no venue profile, so they get no weather or travel `[V]`.

### 3.7 The season ends in code before it ends on the field

The schedule accepts only `regular` and Weeks 1-18 (`lib/nfl/schedule.ts:21`, `:30`) `[C]`. After January 10, 2027, the app stays on Week 18 through the playoffs.

### 3.8 Rights and scope are undecided

- GitHub lists `nflverse-data` as CC-BY-4.0, and FTN charting as published there is CC-BY-SA 4.0, credited "FTN Data via nflverse". The nflreadr terms also say the data belongs to its respective owners `[V]`. A commercial launch needs a real licensing review.
- The product contract bars odds from the script while offering "covers" and "over" with no number.

## 4. Free data already covers the "empty" lenses

`docs/agents/README.md` marks Pace, Quarterback, Pressure, and Momentum as assumption-only and points to licensed data. Usable 2026 data is already public `[V]`:

| Source | Contents | Supports |
| --- | --- | --- |
| nflverse play-by-play (18 MB parquet, through Week 15) | EPA, success, no-huddle, win probability, pass rate over expected, CPOE | Pace, quarterback, recent form, **defensive** efficiency |
| PFR advanced passing (nflverse) | Times pressured, hurried, blitzed | Pressure |
| FTN charting (nflverse) | Play action, motion, blitzers, box count | Pressure, scheme |
| `games.csv` (nfldata) | Spread, total, rest days, listed QBs, roof | Line context, rest, quarterback changes |
| Depth charts, snap counts (nflverse) | Role and participation | Injury importance |

A DuckDB query computed neutral pace, pass rate over expected, defensive EPA, and recent form for all 32 teams in under a second `[V]`.

**Two traps:**

1. **Don't swap the schedule for `games.csv` outright.** It is missing four Week 17 flex moves that the repository already has: DEN-NE, KC-LAC, WAS-JAX, and PHI-SF `[V]`. It also shows a 1:00 PM placeholder for every Week 18 game. Reconcile sources and alert on differences.
2. **Don't fetch `games.csv` from a route and rely on Next.js caching.** It is 2.2 MB, and the Next.js cache rejects items over 2 MB. Process large files in the scheduled job.

## 5. Target architecture

```text
SCHEDULED JOB (GitHub Actions)
  fetch schedule, play-by-play, injuries, depth charts, lines
    -> validate and reconcile -> compute features (DuckDB)
    -> publish week.json + a dated copy
    -> on failure: keep the last good file and alert

APP (Next.js on Vercel)
  GET  /api/week     active games, findings, data age
  POST /api/script   {game_id, lens_ids, anchor_ids}
        load week.json, add weather (cached 1 hour)
        -> findings(game)            pure functions, no I/O
        -> model writes a story citing fact IDs
        -> verify: block, retry once, or return findings only
```

### Module layout

```text
pipeline/        fetch, reconcile, features, publish    (scheduled job only)
engine/          facts, findings, story, verify         (pure; no Next, no env)
engine/lenses/   one file per lens: inputs, rule, wording, outcome support
backtest/        replays engine/ over past seasons
app/             two routes and one screen
```

Two rules keep this honest: `engine/` never performs I/O, and **the backtest imports the same functions production uses**.

### Decisions and reasons

| Decision | Why |
| --- | --- |
| Publish a file, not Postgres | About 16 games, read-mostly, one writer. Dated copies provide replay. Add a database when saved scripts or accounts exist. |
| Publish outside the deployment | Data refreshes should not need a redeploy, and a bad deploy should not lose data. |
| Default store: a `data` branch | Needs no extra secret, and Git history gives dated copies. Use Vercel Blob if the project turns commercial. |
| GitHub Actions for the job | Handles large files and flexible schedules. Scheduled runs can be late, so the app must display data age. |
| Weather on request | It is the only fact that goes stale within hours. |
| Fact IDs, not free numbers | See below. |

### How the story step stays truthful

1. Each finding exposes facts such as `{id: "home_epa_rank", text: "4th in offensive EPA"}`.
2. The model writes sentences with placeholders (`{{home_epa_rank}}`) and never types a digit.
3. The server fills in the values. Reject any digit, team, or player that did not come from a fact.
4. On failure, retry once, then return the findings without a story. Never return template text labeled as a script.

This makes invented numbers structurally impossible. Invented *causes* still need the evaluation set in Section 7.

## 6. What to do with each part

| Path | Action |
| --- | --- |
| `lib/nfl/teams.ts`, `venues.ts`, `game.ts` | **Keep.** Add the eight international venues and roof handling. |
| `lib/nfl/schedule.ts` | **Keep and extend** for the postseason; read from the published file. |
| `lib/data/providers/*` | **Reuse the parsing**, move to `pipeline/`. Add timeouts. Drop the import and hash wrappers. |
| `lib/data/repository.ts`, `database.ts`, `hash.ts`, `ingest.ts`, `db/`, `scripts/migrate.mjs` | **Delete** once the file pipeline is live. |
| `lib/terminal/scenario.ts` | **Split** into one file per lens. Keep the comparison math, re-derive thresholds, delete `AGENT_ANCHORS`. |
| `lib/terminal/script.ts`, `evaluate.ts` | **Replace** with the fact-ID flow. |
| `lib/terminal/contracts.ts` | **Shrink** to game, fact, finding, and story. |
| `lib/bet-station/*` and its locked button | **Delete.** Nothing in the app calls it. |
| `lib/terminal/body.ts`, server-owned scenario resolution | **Keep.** This is the good part of the recent security fix. |
| `components/*` | **Rebuild** as one screen, after the engine passes its gates. |
| `docs/agents/*` | **Keep as research.** Treat failure modes as test cases. |
| `__tests__/` | **Keep** schedule, team, kickoff, and route tests. Replace those asserting fixed anchors. |

If the database stays for any reason, fix these first: `ingest.ts:38` filters by game but not by lens, so it stores team stats three times per snapshot (458 stored, 266 unique) `[V]`; an unknown `parent_script_id` causes a database error and a 503 `[V]`; and regenerating a script with the same inputs overwrites the earlier one `[C]`.

## 7. Definition of serviceable

Every line needs evidence from a run, not a code reading.

**Data**
- [ ] Every active game has current facts or a stated reason why not.
- [ ] Data age is visible to the user, and a failed or late refresh sends an alert.
- [ ] Kickoffs match a second source, with differences reported.
- [ ] Postseason games load.

**Findings**
- [ ] No lens is "material" in more than about 30% of games over the backtest.
- [ ] No data means no finding and no suggested outcome.
- [ ] A lens suggests an outcome only if that outcome is more common when it fires, on seasons not used to set the threshold. Tune on 2021-2024, test on 2025-2026.
- [ ] Listed quarterback changes are reflected or flagged.
- [ ] The most common suggested outcome set covers less than half of a week's games.

**Stories**
- [ ] The "27 to 13" case above is rejected. So are an invented player and an invented injury.
- [ ] A fixed set of about 20 matchups passes a blind review for specificity: with team names hidden, a reader can match each story to its game.
- [ ] A model outage returns findings and a clear message.

**Operations**
- [ ] The script route has a rate limit and a spending cap **before** any model key is set.
- [ ] CI runs tests, type check, build, and an end-to-end request.
- [ ] A smoke test runs against production after each deploy.

If no lens passes the outcome test, that is a valid result. Ship the findings as description, remove the suggested outcomes, and tell the project owner.

## 8. Work plan for parallel agents

Freeze the contracts first. After that, streams A to D own separate folders and can run at the same time.

| Step | Stream | Owns | Depends on | Done when |
| --- | --- | --- | --- | --- |
| 0 | **Contracts**, one agent | `engine/contracts.ts`, one real sample `week.json` | Nothing | Sample validates and covers all lenses |
| 1 | **A. Pipeline** | `pipeline/`, its workflow | 0 | Data gates pass for the live week |
| 1 | **B. Findings and backtest** | `engine/lenses/`, `backtest/` | 0 | Findings gates pass on held-out seasons |
| 1 | **C. Story and verifier** | `engine/story`, `engine/verify`, eval set | 0 | Story gates pass on the sample file |
| 1 | **D. Operations** | CI, rate limit, alerts, smoke test | 0 | Operations gates pass |
| 2 | **Integration**, one agent | `app/api/` | A, B, C, D | One real game works end to end on a preview |
| 3 | **Interface** | `components/`, `app/page.tsx` | 2 | Phone and desktop checks pass |
| 4 | **Removal** | Old paths in Section 6 | 3 accepted | No unused modules remain |

**Where extra compute pays off**

- **Stream B most of all.** Test lenses independently, one agent each. Record every threshold tried: testing many rules on about 1,200 games will produce false winners.
- **Adversarial checking in C.** Have separate agents try to get false claims past the verifier.
- **Independent verification.** The agent that builds a stream should not be the one that signs off its gate.

**Where it does not:** more lenses, more documents, or several agents editing the contracts or `app/`.

**Order of lens work:** quarterback-adjusted efficiency on offense *and* defense, then weather, pressure, pace, injuries weighted by snap share. Fold Momentum into efficiency as a recent-form split. Keep Rest as supporting context only.

**If time is short,** ship schedule, quarterback-adjusted efficiency, and weather end to end before widening. That is a complete product slice.

## 9. Decisions from the project owner

Answered 2026-12-23. These replace any conflicting line in this document, `docs/PRODUCT_CONTRACT.md`, or `docs/BOARD.md`.

| # | Decision | Answer |
| --- | --- | --- |
| 1 | Show the spread and total to users? | **Yes**, with source and time. |
| 2 | Audience | **A public project for friends and family.** Non-commercial; credit data sources. |
| 3 | Model provider | **Claude API, $10 per month to start.** |
| 4 | Target | **This season, and the playoffs especially.** Ship the short slice in Section 8 first, then widen. |
| 5 | Agents in parallel | **Yes**, no job limit. |
| 6 | Delete the database layer and Bet Station code | **Yes, if** a full review finds them unneeded and not the best path. Record the reasoning. |
| 7 | Authority | **The owner agent has full control to deliver**, including review, acceptance, merge, and release. |

Because the project is public and non-commercial, the data file may be published to a dedicated `data` branch instead of Vercel Blob. That needs no extra secret.

## 10. Corrections to existing documents

- `docs/BOARD.md` says Job 1 is unmerged and production runs the old code. It merged as [KingJoefa/AFBParley#17](https://github.com/KingJoefa/AFBParley/pull/17) and `1558e1b` is deployed `[V]`.
- This document agrees with the board on dropping the database and moving to one server-owned route. It differs on three points:
  - Unused lenses should be **fed from play-by-play**, not simply cut.
  - `games.csv` cannot replace the schedule by itself.
  - The backtest is a release gate. The board calls the current finding rules worth keeping; the measurements in 3.2 say to keep their math and re-derive their thresholds.
- [KingJoefa/AFBParley#16](https://github.com/KingJoefa/AFBParley/pull/16) restyles screens this plan replaces. Leave it unmerged.

## 11. How the measurements were made

**Backtest.** The real `nflverseTeamStatsProvider`, `nflverseInjuryProvider`, and `resolveScenario` were called for every regular-season game in Weeks 5-18 from 2021 to 2026, with `fetch` returning downloaded nflverse files. Team stats used only earlier weeks. Results and closing lines came from `games.csv`. Ranges are 95% intervals; pushes are excluded.

**Limits.** Injury files hold final reports, so that lens had more information than it would live. Weather and Rest were not run through the engine. The 2026 season includes games through Week 15.

**Not tested.** Any real model call, production under load, the interface in a browser, and paid data providers.

**Baseline to reproduce first:**

```bash
npm ci && npm run test:run && npm run type-check && npm run build
```
