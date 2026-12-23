# Swantail board

The record for the area owner. Resume from this file, not from memory.

**Authority (Z5 A4):** write briefs, sequence work, send weak work back. Never approve, launch or accept. At most two jobs in flight.

**Evidence marks:** `[V]` verified by the owner (run, or code read), `[R]` reported by a review worker and not re-checked, `[I]` inferred.

## Checkpoint: 2026-12-23

PR #17 (Job 1) was accepted and merged as `1558e1b`. Production was checked after deploy: Week 16 kickoffs correct, old script request shape rejected (400), new shape returns a `deterministic` script, no database. `[V]` Jobs in flight: **none**. A check of the Drive folder `swantail-angles` is scheduled for 2026-12-24 17:00 ET (HOU at PHI).

The 2026-12-22 notes below describe `main` before the merge.

## Checkpoint: 2026-12-22

- `main` = `ad7da6d`, last pushed to 2026-08-16. `[V]`
- Build and type check pass. Tests: 36 of 37; the failure is a wall-clock test (`__tests__/api/nfl/schedule.test.ts`, "upcoming Week 1 slate"), so CI is red on any new run. `[V]`
- The app has moved to Week 16. Week 18 ends 2027-01-10. No postseason schedule exists. `[V]`
- Production (`afb-parley.vercel.app`) serves Week 16 with no database, and a script request came back `deterministic-v1`: there is no OpenAI key, or the model call is failing silently. Live users get only Rest/Travel findings and template text. `[V]`

## Job 1: accepted and merged 2026-12-23

Branch `claude/job1-stop-the-bleeding`, merged through PR #17.

- Tests 48/48, type check and build pass, production dependency audit is 0. `[V]`
- Script route takes ids only; forged scenario, unknown game and oversized bodies are rejected on a local production server. `[V]`
- 17 kickoffs updated. Weeks 1-16 match nflverse; the five changed Week 17 times match the league's finalized schedule as reported by CBS Sports and NFL.com. `[V]`
- Week 18 shows "Time TBD". `[V code]`

Still open: no rate limit or auth on the script route; no real model or database call tested; dev-only audit findings (2 critical); CI does not run `build`; React 18 is deprecated by Next 16.5; stale `broadcast` fields; the script route now re-resolves from the latest snapshot rather than a stored revision.

## Top three risks

Risk 2's production audit is now clean, and risk 3 is narrowed to spend: the client can no longer supply facts, but there is still no rate limit or auth.

1. **The product says nothing, live, today.** Only Rest/Travel returns a matchup finding; four of ten lenses have no data source at all. The script repeats lens definitions. `[V]`
2. **Vulnerable dependencies.** `next@16.3.0` carries critical advisories; `npm audit --omit=dev` reports 7 (1 critical, 4 high). `[V]` Which apply on Vercel is not assessed.
3. **Latent open prompt proxy.** Once a working OpenAI key is set without a database, `/api/terminal/script` sends whatever scenario the client posts to the model, with no auth, rate limit or size cap. A forged, self-contradicting request returned 200 and passed evaluation locally. `[V]` Do not add the key before Job 1.

## Verdict

Keep the stack (Next.js on Vercel, TypeScript, Zod). Replace the architecture. The product idea is unproven.

- **Not worth keeping:** database and cron built before any user, hashes and revision lineage, ten lenses where six have adapters, a Bet Station contract nothing calls.
- **Worth keeping:** sourced observations with freshness, the deterministic finding rules, team and venue data.
- **Challenge to the product contract:** a story built from assumptions you picked is something any chat assistant writes. The defensible part is sourced matchup findings set against the market line. The contract excludes lines from the script, yet offers "covers" and "over" with no number.

## Target design

```text
scheduled job -> data/week.json (schedule, lines, team features, injuries)
                        + weather fetched on request (1h cache)
browser: {game_id, lens_ids, angle} -> POST /api/script
server: rebuild findings -> one schema-constrained model call -> blocking checks
                                                       else findings-only card
```

| Today | Target |
| --- | --- |
| Postgres, migration, cron, repository | none; add one table when sharing exists |
| 2 terminal routes, client returns the scenario | 1 route, server owns all facts |
| Hand-imported schedule | nflverse `games.csv` (kickoffs, lines, rest) |
| 10 lenses, 4 empty | only lenses with data for that game |
| Console with tooltips and jargon | one screen: game, findings, story |
| About 4,300 lines in app, components, lib | about 1,500 `[I]` |

Open items: nflverse licensing for public use; playoff schedule; model choice by a side-by-side run on about 20 fixed matchups (default today is `gpt-4o-mini`).

## Findings backlog

| # | Finding | Where | Mark |
| --- | --- | --- | --- |
| 1 | 8 games in Weeks 16-17 have wrong kickoff times; Week 18 is all placeholders | `data/schedules/2026.json` (imported 08-09) | V |
| 2 | Client-supplied scenario trusted | `app/api/terminal/script/route.ts` | V |
| 3 | Feeds filtered by game only, so team stats are stored three times | `lib/data/ingest.ts:44` | V code, R counts |
| 4 | Weather expires after 6h; cron runs daily | `lib/data/providers/nws.ts:15`, `vercel.json` | V |
| 5 | Script evaluation never blocks and the UI ignores it | `lib/terminal/evaluate.ts`, `components/` | V |
| 6 | Revision id ignores evidence state, so stored evidence can freeze | `lib/terminal/scenario.ts` | V code |
| 7 | `.env.example` pins `NFL_WEEK=1` | `.env.example` | V |
| 8 | No fetch timeouts; about 1,000 sequential queries per ingest | providers, `repository.ts` | R |
| 9 | Adding Rest changes other lenses' evidence state | `app/api/terminal/scenario/route.ts` | R |
| 10 | "Material" fires in about half of games; any "Questionable" counts | `lib/terminal/scenario.ts` | R |
| 11 | Tooltips block clicks; result renders off screen | `components/SwantailTerminalPanel.tsx` | R |
| 12 | CI never runs `next build`; Node 20 | `.github/workflows/test.yml` | R |

## Repository hygiene (owner approval needed; nothing done)

- **Delete, no unique commits (10):** `codex/football-agent-blueprint`, `codex/observation-foundation`, `codex/season-foundation`, `codex/terminal-contract`, `feature/new-agents`, `feature/swantail-terminal`, `sb-scan-context-fix`, `sb-scan-context-fix2`, `team-total-guard`, `ui-script-card-tighten`.
- **Archive as tags, then delete (old app, unique commits):** `master`, both `cursor/*`, `wrapper-auth`.
- **PRs:** close #2 and #4 (conflicting, old app). Hold #16 (clean, but polishes a UI due for replacement).
- The repo is **public**. A scan of all 169 commits for common key formats found nothing. `my-parlaygpt/.env.local.backup` is in history; its values look like placeholders.

## Local folder versus repository

**Not compared.** No project folder was reachable from the cloud session. Signs of drift:

- PR #16 says unrelated data, docs and test changes were left uncommitted, and local builds hung. `[V]` text
- `.gitignore` and `tsconfig.json` exclude `* 2.*` files, the usual sign of a synced folder making conflict copies. `[I]`

Run in the local project folder; it only reads:

```bash
git status -sb && git stash list && git log --branches --not --remotes --oneline && find . -name '* 2.*' -not -path './node_modules/*'
```

Rule once reconciled: GitHub is the only source of truth, the checkout lives outside synced folders, and nothing stays uncommitted overnight.

## Briefs (proposed, not launched)

### Job 1: stop the bleeding (run 2026-12-22)

- **Outcome:** green CI, correct kickoffs, no client-trusted prompt, patched dependencies.
- **Ground:** findings 1, 2, 7; risks 2 and 3. Preserve PR #16.
- **Authority:** edit and commit on one new branch. No merge, no deploy, no env changes.
- **Do:** fix the clock test with a fixed date; refresh the schedule; send only `game_id`, lens ids and anchor ids and rebuild on the server; add size cap, timeout and `max_tokens`; upgrade `next` and `zod`; remove the week pin.
- **Limits:** one worker, 60 minutes; stop if a dependency upgrade needs code redesign.
- **Return:** diff, test and build output, anything still open.

### Job 2: slim prototype (after Job 1 is accepted)

- **Outcome:** the target design running on its own branch, one screen, no database.
- **Ground:** this board, `lib/terminal/scenario.ts` finding rules, `docs/PRODUCT_CONTRACT.md`.
- **Authority:** isolated branch only. No merge, no deploy.
- **Limits:** one worker, 90 minutes; stop if it needs a paid data source.
- **Return:** screenshots at phone and desktop, line count before and after, 5 sample scripts with their sources.

## Decision needed

Approve the slim rebuild, and say whether the market line may appear in the script.
