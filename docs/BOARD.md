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
| Model: Claude Sonnet 5.6, medium effort (2026-12-27; was Haiku 5.5). | Haiku got the reasoning wrong too often. $8 a month allows 6 model calls a day at worst-case cost, about 3 to 6 new scripts. Raise the limit when people use the site. |
| The app-side spending guard is approximate by nature (no database). The Claude Console limit is the hard cap. | Next's shared cache has no atomic claim, so simultaneous requests can slip past. |
| Week 18 is left out of recent form in the playoffs. | Many teams rest starters. |

| No lens suggests an outcome. | One of 11 rules passed as written (Efficiency, blowouts), but games with a similar spread do the same. It would have told readers what the line already says. See `backtest/RESULTS.md`. |
| A story uses every lens the reader ticks. By default that is what stands out, plus Efficiency. | Dropping a ticked lens without saying so was misleading. |

## What was removed and why (2026-12-24)

| Removed | Why it was not the best path |
| --- | --- |
| Postgres: `db/`, `lib/data`, the daily cron, migration scripts | It stored team records and one-game odds that no longer feed anything. A file published by a free scheduled job holds everything the app reads, keeps a dated history, and has nothing to configure or pay for. The production database itself was not touched. |
| Bet Station: `lib/bet-station` | A typed contract with no caller. The app does not price or recommend bets. The guardrails document stays in case that changes. |
| `lib/terminal`, `/api/terminal/*`, `/api/nfl/*`, `/api/cron/*` and the old screen | Template stories that did not depend on the matchup. Replaced by `engine/` and three routes. |
| Tests for the above | They tested removed code. The tests for game IDs, kickoffs and request limits were kept or rewritten. |

## Rules used while building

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

## Status

Update this section at every step.

**Done:** contracts, data job, five lenses, backtest, story writer and fact check, spending guard, rate limit, screen, CI and smoke test.

**Independent review (2026-12-24):** 11 defects found, all fixed. The reviewer matched every team's numbers with their own queries and found no leakage in the backtest. Injuries is material in 30.2% of 2025-26 games, right at the limit; the threshold was not moved after seeing it.

**Story drafts from a real model:** 6 of 16 passed the fact check on the first try, then 9 of 16 after the prompt was fixed. Correcting three false rejections those drafts exposed makes it 12 of 16, but that last figure is not an independent measure. The app retries once.

**Released (2026-12-24):** merged in [pull request 18](https://github.com/KingJoefa/AFBParley/pull/18). The first data job ran in Actions, read ESPN live and published the `data` branch. The smoke test passes on production. ESPN confirmed all four Week 17 kickoffs where nflverse differs.

**Blind story review:** all 12 stories matched to the right game with teams and values hidden. The reviewer also found faulty reasoning in most of them (good ranks called weaknesses, a fact pointing the other way). The code check cannot catch that.

**Third round of drafts:** the prompt now says in a word what each rank means and tells the writer to check each "so". 12 of 16 passed on the first try with the checker unchanged, and the owner agent read all 16: far fewer facts pointing the wrong way. This round was not reviewed blind.

**Outside usability review (2026-12-24):** a reviewer the project owner chose used the live site as a fan would and scored it 6 out of 10. Fixed: an intro line; script controls appear only when scripts are switched on; picks and the script are kept when moving between games; the quarterback note is said once; plainer wording without "EPA"; the number behind each season rank; empty findings share one line; larger checkboxes and a sticky bar on phones; one clock time for freshness. The reviewer has not seen the fixes, and did not compare with the old screen.

**Game list shows what stands out (released 2026-12-26 in [pull request 35](https://github.com/KingJoefa/AFBParley/pull/35)):** each game names its highlighted lenses, so a reader can choose a game without opening all of them. `engine/standouts.ts` runs the same lenses as the game sheet, in the browser, on the week file already loaded. Weather is left out because its forecast is only fetched when a game is opened, and the page says so. Finished games move to the end.

**Findings show at once (released 2026-12-26 in [pull request 41](https://github.com/KingJoefa/AFBParley/pull/41)):** opening a game shows every finding except Weather straight away, worked out in the browser from the week file already loaded. The Weather row sits between what stands out and the rest, and fills in when `/api/game` answers. If that fails, only the Weather row says so. A forecast that arrives after a script is requested does not change the script's choices.

**Scripts are on (2026-12-24):** the key is in Vercel and real scripts are written in production. At first 3 of 9 requests were withheld; in the two with a recorded reason, the last draft failed only on a "what would break this script" line. The app now drops such a line and keeps the story, and the next 8 of 8 came through. The owner agent read them: values match the findings and each fits its game, but some sentences are clumsy or reason loosely, which the code check cannot catch.

**Quiet findings are one line (released 2026-12-26 in [pull request 36](https://github.com/KingJoefa/AFBParley/pull/36)):** a finding that does not stand out shows its headline and opens for the detail and numbers. Its caveats stay in view. When nothing stands out, the page says so.

**Two gaps closed (2026-12-24):** backs who share the work (30-50% of snaps) are named when out or doubtful, without counting toward the Injuries threshold. When the listed quarterback is out or doubtful, the page names the last other quarterback to play in the past four weeks as unconfirmed. In 2025 and 2026 through Week 15 that guess was right 14 of 17 times and gave no name 4 times. The writer is never told the name.

**Script choices beside the button (released 2026-12-27 in [pull request 43](https://github.com/KingJoefa/AFBParley/pull/43)):** the "Use in script" boxes moved from the finding rows to one group above "Write the script", highlighted where the finding stands out. The defaults are unchanged. The rows are now only for reading.

**Script wait (released 2026-12-27 in [pull request 46](https://github.com/KingJoefa/AFBParley/pull/46)):** while a script is written, the page says what is happening, that it can take up to a minute, and how many seconds have passed, with a Cancel button. It shows no stages, because the server cannot report them. Cancelling does not refund a model call already made. After 70 seconds without an answer the page gives up, so a dropped connection no longer leaves it writing forever.

**Last audit items (built 2026-12-27, not merged):** each game has its own tab title; the Efficiency headline is one short claim, with the four ranks moved to the start of its detail; and the borders of the ending and idea buttons went from 1.3:1 to 3.3:1 contrast against the page. The Efficiency rule is unchanged. Link previews are still the same for every game: the game sits after `#` in the address, which preview bots never see, so that needs a real address per game.

**Starters set by hand (2026-12-24):** `pipeline/starters.ts` corrects a starter when nflverse is behind, for one team in one week. The page says it was set by hand. First use: Tanner McKee for the Eagles in Week 16, confirmed by the project owner.

**Ending picker (released 2026-12-26 in [pull request 37](https://github.com/KingJoefa/AFBParley/pull/37)):** it now comes before the outside angles, so our own material is together and opinions come last. The eight endings are grouped into four questions, because only one answer to each can be picked.

**What the writer is given (2026-12-24):** a new starting quarterback led to rejected drafts and one muddled script. The writer now gets one offense rank per team, no share-of-plays number, no quarterback names outside a fact, and a list of the lenses it may use. The page still shows every fact, and the checker is unchanged.

**Outside angles (built and released 2026-12-25):** the game sheet can show other people's opinions below the findings, each labeled with its source and date. Files live in `angles/<season>-wk<week>/`; `lib/server/angles.ts` validates them and `/api/angles` serves them, apart from `/api/game` and `/api/script`, so they cannot reach a finding or the writer. They disappear at kickoff. Once the game's injury report exists, every angle for it says it may be outdated, because the week file does not record when a report was filed. First set: 41 angles for 15 Week 16 games.

**Ending results in words (released 2026-12-26 in [pull request 38](https://github.com/KingJoefa/AFBParley/pull/38)):** a picked ending first lists, for each team, what players did more or less often than usual, using the same 10-point limit as the highlights. The full table opens below it. The page no longer scrolls sideways at 320px; the table scrolls in its own box.

**Sunday refresh for Week 16 (released 2026-12-26):** 23 angles for 8 Sunday games from Establish The Show, collected by Grok Bot through the Drive folder `swantail-angles`; the project owner says the episode is public on YouTube, which was not checked. Two Koalaty Stats injury angles were removed because the players have since been ruled out (London and Robinson, Tate). `pipeline/starters.ts` now also sets Carson Beck (Cardinals) and Malik Willis (Dolphins), both named by their coaches while nflverse listed someone else.

**Ripples (released 2026-12-26 in [pull request 31](https://github.com/KingJoefa/AFBParley/pull/31)):** picking an ending now shows how often each role (quarterback, lead back, receivers, tight end) beat their own season average in past games that ended that way. `backtest/ripples.ts` writes the counts to `engine/ripples.json`; `engine/ripples.ts` reads them. Rows at least 10 points from usual are highlighted, and endings with under 100 past games are hidden; both limits were fixed first. It names roles, not this week's players, and is kept out of the findings and the writer. The ending picker now shows even when scripts are off.

**Matchup angles (released 2026-12-26 in [pull request 32](https://github.com/KingJoefa/AFBParley/pull/32)):** three new lenses, Play calling, Big plays (long passes) and Blitz. Each says how often findings like it came true on the field, and Pressure now does too: 71%, 73%, 62% and 78% for pressure, play calling, long passes and blitz, where about half is chance. `backtest/run.ts` writes those counts to `engine/track-record.json`; a claim that fails gets none, and the writer never sees them. Long runs failed on 2013-20 and were dropped. The new numbers are optional in the week file, so the lenses say "no numbers yet" until the data job runs after the merge. Blitz counts come from FTN through nflverse; if that file is missing, only the Blitz finding goes.

**Next man up (released 2026-12-26 in [pull request 40](https://github.com/KingJoefa/AFBParley/pull/40)):** a ninth lens. When the lead back is out, doubtful or on the reserve list, it names the next back and what usually happens to his share of the carries: 90% of 351 past games beat his usual, against 50% when the lead back plays. It fires in 18% of 2021-24 games. After three missed games it treats someone else as the lead back. A version for top targets failed on first missed games and was dropped. The data job now also reads nflverse player stats and weekly rosters; if either is missing, only this finding goes. ESPN's injury feed adds a date and never decides who is out.

**Fact checker (2026-12-26):** "on first down" used to count as saying a player is missing, so a story could hand the ball to a man who is out. Closed. The checker also accepts the new "lead back is out" fact as evidence of an absence.

**Smoke test after a merge:** it can fail once with "week file is bundled, not published" if the merge includes a newer `data/week.json` than the published one. The app picks up the published file within five minutes.

**Fit check (released 2026-12-26 in [pull request 42](https://github.com/KingJoefa/AFBParley/pull/42)):** a reader picks up to four player ideas, plus any ending already picked, and each pair reads "belong together", "work against each other" or "little or no link", with the counts. `backtest/ripples.ts` writes them to `engine/fit.json`; `engine/fit.ts` reads them. It compares roles across the league, not this week's players, looks at two ideas at a time, and only covers beating an average, not falling short of one. It says on screen that a good fit is not an edge. It stays out of the findings and the writer.

**Writer inputs fixed (released 2026-12-27 in [pull request 47](https://github.com/KingJoefa/AFBParley/pull/47)):** three real scripts using the newer findings had correct values but weak reasoning. Fact text now carries what the writer was missing: the league rank for blitz and passing habits, "20 or more yards" for long passes, and when a backup had his share of carries. The prompt says a blitz is not pressure, pace belongs to both teams, a past share is not a role, and the steps must match the summary. The checker now rejects a time of day that does not fit the kickoff, after a script said "all afternoon" about a night game. Three scripts written after the release no longer had those faults but had new ones, including two false claims, so four writers were compared.

**Writer changed to Sonnet 5.6 (released 2026-12-27, PR 49):** `scripts/compare-writers.ts` ran the same 8 games through each writer, with the app's prompt and checker, and one agent scored them without seeing the names (`scripts/blind-writers.mjs`). Problem-free scripts: Haiku low 0 of 8, Haiku high 0, Sonnet medium 7, Opus low 6. False claims or bad logic: 13, 8, 0 and 0. Average cost: $0.0015, $0.004, $0.03 and $0.04. With one judge and 8 games this separates Haiku from the others, not Sonnet from Opus. The post-merge smoke test writes a script too, so it uses some of the 6 daily calls.

**Season report card (built 2026-12-27, not yet released):** `backtest/report-card.ts` replays the season and grades every angle on the football it describes. Seven kinds came true 160 of 211 times (76%, against about 52% without them). Injuries showed no effect on play in 2026 or in 13 earlier seasons, Efficiency does no better than the betting favorite, and Play calling is mostly the offense's own habit. Results and limits are in `backtest/RESULTS.md`. What changed on the site as a result is below. Play calling and Big plays are left alone until the season ends.

**Site follows the report card (built 2026-12-29, not yet released):** Injuries never stands out. Its row stays in view with every name, says that short-handed teams played about as well as usual, and comes first among the quiet findings. Next man up and Pace lead what stands out, on the game sheet and in the game list. Scripts still get who is out by default, as context the writer may not call an edge. What counts as short-handed did not change.

**Next (proposed 2026-12-26):** `docs/ANGLE_ENGINE.md` plans the remaining angles from free data only. Angles are graded on whether the football claim happens, not on the betting line. It also lists popular angles that did not hold up, such as quarterback splits by coverage. `research/angle_signals.py` reproduces the numbers.

**Jaguars at Cowboys angles (released 2026-12-26 in [pull request 44](https://github.com/KingJoefa/AFBParley/pull/44)):** nine angles from Covers, Prediction News Network and DallasCowboys.com, collected by Grok Bot. Betting picks in those files were left out. The Koalaty Stats angle that had Trevor Lawrence in the concussion protocol was removed; he is off the injury report.

**More Establish The Run angles (built 2026-12-27, not yet released):** 48 angles for the other 8 Sunday games from Establish The Million and Silva's Matchups. Grok Bot labeled them paid; the project owner says both are public, which was not checked. Two angles that only repeated the betting line were left out, and claims were brought in line with the final injury report.

**Not proven yet:** the alert when a data job fails (needs a real failure) and the shared daily cap on Vercel.
