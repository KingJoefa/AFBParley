# Swantail

What stands out in every NFL matchup this week, and a story of how the game could go. A free, non-commercial project for friends and family: https://afb-parley.vercel.app

Pick a game, see the findings, choose how it ends to see what usually came with that ending in past games, check whether your own ideas fit together, and get a short script built only from the findings.

## How it works

```text
GitHub Actions, several times a day
  pipeline/   schedule, play-by-play, injuries, lines -> week.json on the `data` branch

App (Next.js on Vercel)
  GET  /api/week           this week's games, sources and data age
  GET  /api/game?id=       findings for one game, with the current forecast
  GET  /api/angles?id=     outside opinions about one game, never used by the two around it
  POST /api/script         a story written by Claude and checked against the findings

engine/     pure functions: lenses, story prompt, fact check, and what usually comes with an ending
backtest/   replays the same lenses over 2013-2026; results in backtest/RESULTS.md
```

Rules that keep it honest:

- The model never types a number or a name. It writes `{{fact_id}}`, the server fills in the value, and a checker rejects anything else. After one failed retry you get the findings without a story.
- A finding is highlighted only past a fixed threshold set on past seasons. No data means no finding.
- Findings describe matchups. None of the rules we tested beat the betting market, so the app suggests no outcomes.

## Run it

```bash
npm install
npm run dev
```

It works without any settings. `.env.example` lists the optional ones.

| Command | Does |
| --- | --- |
| `npm run test:run` | Tests |
| `npm run type-check` | Types |
| `npm run data:build -- --out <dir>` | Build this week's file from live sources |
| `npm run backtest` | Replay past seasons and rewrite the track records (needs the files in `.cache/nflverse`, with `ftn_` from 2022 and `player_` and `roster_` from 2017) |
| `npm run ripples` | Rebuild the counts behind "What usually comes with that ending" |
| `npm run smoke -- <url>` | Check a running copy of the app |

## Scripts and cost

Set `ANTHROPIC_API_KEY` to turn on written scripts. The app limits requests per visitor and model calls per day, but it has no database, so its daily count is approximate. Set a monthly spend limit in the Claude Console as the hard cap. `SWANTAIL_MONTHLY_BUDGET_USD=0` turns scripts off.

## Credits

[nflverse](https://github.com/nflverse) for play-by-play, player stats, rosters, injuries, snap counts, lines and starters (CC BY 4.0), FTN Data via nflverse for blitz counts (CC BY-SA 4.0), ESPN for the schedule and injury dates, and the US National Weather Service for forecasts. Opinions under "Outside angles" are short paraphrases credited to the source on each one; Week 16 is from Koalaty Stats (Substack), Establish The Show, Establish The Million and Silva's Matchups (all Establish The Run), Covers, Prediction News Network and DallasCowboys.com.
