# Swantail

NFL matchup findings and fact-checked game scripts. Live at https://afb-parley.vercel.app. `README.md` explains how it works; `docs/BOARD.md` holds decisions and current status. Read both before changing anything.

This repo is public. Never commit keys, `.env` files or private notes.

## Working from local or cloud

- GitHub is the shared copy. Fetch before starting and push before switching machines.
- Merging to `main` deploys to production. Work on a branch and merge through a pull request.
- Name branches `claude/<topic>`: pushes to them run the tests, and Vercel builds a preview.
- `data` is published by the scheduled job in `.github/workflows/data.yml`. Do not edit it or merge it.

## Rules

- `engine/` is pure: no network, clock, environment or Next imports.
- The model never types a number or a name. It writes `{{fact_id}}` and `engine/verify.ts` rejects anything else. Do not loosen the checker to make a story pass.
- Thresholds are fixed from past seasons. Do not tune them on 2025-26 results.
- No data means no finding. The app does not suggest outcomes or bets.
- Tests never call the network or the model.

## Before calling work done

Run the `verify` skill in `.claude/skills/verify`. Update the status in `docs/BOARD.md` when behavior or a decision changes.
