# Angle engine: free data to useful angles

**Status:** step 1 (Ripples) built 2026-12-26; the rest is a proposal. Measurements come from `research/angle_signals.py` (regular seasons 2015-26, through Week 15 or 16 of 2026).

## The decision

**Stop asking whether an angle beats the betting line. Ask whether the football thing it claims happens, then show what usually comes with it.**

The backtest already showed that no lens beats the market. Tested against football results instead of bets, free stats do carry signal. Parlays are built from things that happen together, and that can be measured for free too.

Three products follow, in order of value for effort:

1. **Ripples.** Pick how the game ends and see what usually comes with it. Needs no new live data.
2. **Matchup angles.** A team that does X against a defense that allows X.
3. **Fit check.** The reader brings their own ideas. We say which belong in the same story and which fight each other.

No paid feed is needed for any of them.

## What the data says

### 1. Pairs that belong together, and pairs that only sound like it

Each event is a player beating their own season average, or a game result. "Ratio" is how often both happened, divided by how often they would if unrelated.

| Pair | 2015-24 | 2025-26 | Read |
| --- | --- | --- | --- |
| QB yards + WR1 yards | 1.35 | 1.30 | Belongs together |
| QB yards + WR2 yards | 1.27 | 1.30 | Belongs together |
| Over + QB yards | 1.25 | 1.20 | Belongs together |
| Team wins + lead back carries | 1.23 | 1.24 | Belongs together |
| QB yards + opposing QB yards | 1.09 | 1.12 | The "shootout" link is weak |
| Over + lead back yards | 1.05 | 1.11 | Barely related |
| **Team wins + QB yards** | **1.02** | **1.03** | **Unrelated** |
| **WR1 yards + WR2 yards** | **1.01** | **1.06** | **Unrelated: they do not take from each other** |
| Team wins + QB attempts | 0.81 | 0.78 | They fight each other |

### 2. Every ending has a shape

Share of players who beat their own average, 2015-26:

| Ending | QB attempts | QB yards | Lead back carries | WR1 yards | Team-games |
| --- | --- | --- | --- | --- | --- |
| All games | 50% | 49% | 52% | 41% | 3,994 |
| Win by 14+ | 28% | 48% | 64% | 42% | 754 |
| Win, under | 36% | 39% | 66% | 38% | 1,042 |
| Win, over | 43% | 62% | 61% | 48% | 1,032 |
| Lose, over | 65% | 61% | 41% | 45% | 928 |
| Lose by 14+ | 56% | 37% | 30% | 31% | 614 |

The app already asks the reader to choose an ending. This table is what should happen next.

### 3. The opponent matters, for some things

Top-ten offense in a stat against one of the ten defenses that allow it most, Week 5 on. "Lands" means the offense finished above the league's typical game.

| Matchup | Lands, 2015-24 | Lands, 2025-26 | Coin flip would be |
| --- | --- | --- | --- |
| Blitz rate (2022 on) | 75% | 74% | 49-50% |
| Throws over the middle | 72% | 59% | 49-50% |
| Quarterback hit or sacked | 71% | 71% | 49% |
| Pass-heavy play calling | 69% | 61% | 50% |
| Play action (2022 on) | 69% | 67% | 50% |
| Drives ending in a touchdown | 65% | 68% | 48% |
| Pass plays of 20+ yards | 59% | 65% | 49-50% |
| Runs of 15+ yards | 58% | 67% | 49% |
| Red-zone touchdown rate | 53% | 58% | 47-48% |

Each 2025-26 figure rests on only 63 to 88 games, so treat a gap under about 12 points as noise. In most rows the offense's own habit does more than the defense; blitzing is the defense's choice, and long runs are split about evenly.

### 4. What not to build, or pay for

| Popular angle | What we found | Verdict |
| --- | --- | --- |
| "This quarterback struggles against man / two-high / the blitz" | A quarterback's split in odd weeks says nothing about even weeks: r = -0.01, 0.05 and -0.14 | Never ship |
| "This defense gives up big days to quarterbacks / WR1s / tight ends" | Barely carries to the next game: r = 0.09, 0.04, 0.04 | Mention only, never a finding |
| "Trending: last six weeks" | Season to date tracks the next game as well or better on nearly every stat | Use season to date |
| Referee over/under trends | r = -0.10 from one season to the next | Never ship |
| "He's due for a touchdown" | Receiving touchdowns, odd against even weeks: r = -0.08. Target share: 0.71 | Use role, not touchdowns |
| Turnover and red-zone matchups | Weakest repeatability of any team stat | Context only |

This matters for the money question. In Week 16, 25 of the 39 Koalaty Stats angles rested on coverage forecasts or "top quarterback weeks allowed". A defense's coverage habit is real (r = 0.65 to 0.73 within a season). What does not repeat is a quarterback being good or bad against it.

### 5. Free data already reproduces the outside claims

| Claim published for Week 16 | From free play-by-play |
| --- | --- |
| Tennessee has allowed 57 completions of 20+ yards, the most | 57, the most |
| Carolina and the Giants allow long runs on 7.4% and 7.0% of back carries, last six games | 7.4% and 7.0% |
| Dallas allows the most touchdown drives, Las Vegas second; Kansas City the fewest | Same order |
| Detroit's backs lead the league in long-run rate | Same |
| Denver 3rd and Tennessee 6th in pass-heavy play calling | Same ranks, **but only over the last six weeks**. Season to date: 2nd and 20th |

The last row shows why we should compute these ourselves: the source did not say its number was recent form.

## Sources

| Source | Gives us | Fresh | Use |
| --- | --- | --- | --- |
| nflverse play-by-play | Everything in section 3 except the FTN rows | Nightly | **In use**, 20 of 372 columns read |
| nflverse player stats | Targets, carries, yards, shares | Nightly | **Add first** (0.7 MB) |
| FTN charting, via nflverse | Blitz, play action, motion, screens, box count, drops | Within about 48 hours | **Add** (0.5 MB). CC BY-SA: credit "FTN Data via nflverse" |
| nflverse depth charts, weekly rosters | Who is next, who is on injured reserve | Daily | **Add** with next man up |
| Next Gen Stats, via nflverse | Separation, time to throw, rush yards over expected | Weekly | Later, for player notes |
| PFR advanced stats, via nflverse | Pressures, missed tackles, yards after contact | Weekly, 2018 on | Later. We already use hits and sacks |
| Coverage and routes (nflverse participation) | Man/zone, shell, route, personnel | **After the season only**; no 2026 file | Research only |
| ESPN scoreboard | Kickoff, status, venue; also a DraftKings spread and total | Live | **In use**, except the line |
| ESPN injuries | Status, body part and a **time for each player** | Live; newest entry was hours old when checked | **Add** with next man up. It dates injury news, which the week file cannot do today. Undocumented, so keep nflverse as the fallback |
| National Weather Service | Forecast | Hourly | **In use** |
| Sleeper | Injury status, depth order | Live; one 15 MB file, so fetch once a day | Backup. Join on `sleeper_id` from nflverse rosters; only 573 of 2,818 players carry the nflverse id |
| Open-Meteo | Past and forecast weather, gusts, snow | Not confirmed: it said the daily limit was used up, probably by others on the same shared address | Optional, for backtesting rain and gusts |
| Pro-Football-Reference, scraped directly | Same as the PFR row | n/a | **No.** Its terms bar tools built on scraped data, and it refused our request (403) |

**The one real gap** is current-season coverage shells. Given section 4, it is not worth paying for.

**Rights.** This plan assumes the project stays free and non-commercial. The FTN and Open-Meteo terms, and nflverse's note that data belongs to its owners, need a proper review before any money is involved.

## From data to angle

```text
free files -> stats (season to date) -> pairings -> gates -> angle card
                                                               |
 reader picks an ending ---------------> ripples --------------+--> fit check -> script
```

Every angle has the same five parts:

| Part | Buffalo at Denver, Week 16 (season to date) |
| --- | --- |
| **Habit** | Denver passes 4.1 points more than expected in close situations, 2nd |
| **Opening** | Teams pass 2.0 points more than expected on Buffalo, 4th |
| **So** | Expect a pass-heavy Denver plan |
| **Track record** | This pairing has landed 69% of the time in 2015-24 and 61% since |
| **What breaks it** | Denver takes a big lead: quarterbacks in 14-point wins beat their usual attempts only 28% of the time |

**Gates.** An angle is shown only if it passes all four:

1. **Repeats.** The stat holds up within a season (r of 0.25 or more for the offense or the defense).
2. **Lands.** The pairing beat the coin flip in 2015-24 and pointed the same way in 2025-26.
3. **Rare.** The lens is material in no more than 30% of games (existing rule).
4. **Current.** The quarterback or lead player behind the number is playing.

**Ranking.** Order by how far both teams sit from average, multiplied by the track record. Show three at most. A quiet game says so.

The top-ten rule produced 24 pairings across 12 of the 16 Week 16 games, plus five defenses that blitz heavily. The slate has something to say without forcing it.

## What the reader sees

1. **Game sheet:** up to three angle cards, each opening to its track record.
2. **"How does it end?"** (exists today): choosing an ending now shows its ripples, such as "In wins that stay under, the lead back tops their usual carries 66% of the time. Usual: 52%."
3. **Fit check:** tap the ideas you like. Each pair reads *belongs together*, *unrelated* or *fights*, with the counts.
4. **Script:** as today, using only passed angles.

This stays inside the rule that the app suggests no outcomes or bets: the reader picks, the app reports history. It shows no odds, no legs and no "value". Sportsbooks already price these links into same-game parlays, so **a ratio of 1.35 is not an edge**, and the page must say so.

## Where it goes in the code

| Change | Where |
| --- | --- |
| Download player stats and FTN charting | `pipeline/download.ts`, `pipeline/store.ts` |
| New team stats; lead players and shares | `pipeline/features.ts` |
| Optional fields first, so older published files still load | `engine/contracts.ts` |
| New lenses: `playcalling`, `bigplays`, `blitz`, `roles` | `engine/lenses/` |
| Ripples and fit check, reading one committed table of counts | `engine/ripples.ts` (pure; ripples built) |
| Produce that table and the track records | `backtest/` |
| Cards, ripples, fit check | `components/` |

The story checker does not change. Ripples stay out of the writer's facts until the writer has been tested with them.

## Roadmap

Each step ships alone. Regular season ends January 10; the Wild Card round follows.

| Step | Ships | Done when | Target |
| --- | --- | --- | --- |
| **1. Ripples** | Ending to player shapes, on the existing picker | Table rebuilt in `backtest/`; every row shows its count; cells under 100 games are hidden | **Built**, Week 16 |
| **2. Matchup angles** | Play calling, big plays, blitz | Each passes the four gates; blitz never claims a quarterback is bad against it | **Built**, Week 16. Long runs failed the longer test and were dropped |
| **3. Next man up** | Who gets the carries when the lead back sits | Uses dated injury news; says "usually", with the count | **Built**, Week 16, for running backs. The version for targets failed the test |
| **4. Fit check** | Pairs: together, unrelated, fights | Reader-chosen only; the "not an edge" line is on screen | **Built**, Week 16 |
| **5. Season review** | Every angle shown in 2026, graded | Published hit or miss for each lens; weak ones removed | Offseason |

**Start with step 1.** It needs no new feed, uses a choice the reader already makes, and none of the Week 16 previews we collected offers it.

**Step 3 as built is about running backs, not receivers.** When the lead back is missing, the next back goes from 16% of the carries to 49% on average, and beats his usual share 90% of the time. Weekly rosters supply the reserve list, which the game report leaves out. ESPN only adds a date.

**For targets the effect is modest,** and it did not pass on first missed games. When a team's target leader (25% of targets on average) is absent, the next receiver gains 3.7 points, the second 3.0, the tight end 2.8 and the back nothing. The honest angle is "spreads out", not "the WR2 inherits it all".

**Step 2 changes the pressure lens's grading, not its rule.** It failed as a bet, but the quarterback does get hit more (71% against 49%). Its card now says so.

**Step 2 as built** uses tighter cutoffs than the top ten where needed to stay rare: eight for long passes, four for blitzing. Track records come from `backtest/run.ts`, not from the table in section 3.

## Limits of these numbers

- 2025-26 has now been looked at for all of these. The clean test is what we log from here on, which is why step 5 exists.
- About 60 comparisons were run. The top-ten cutoff was fixed first, and the large effects are far past luck; the ones near 55% are not.
- Player rows count only players who appeared, with at least four earlier games. A player hurt on the first series counts as missing their average.
- "Beats their average" is not a sportsbook line. Books set lines near the median, so real hit rates will differ.
- Playoff games were not tested. Step 1 should label its counts "regular season".

## Reproduce

```bash
pip install duckdb pandas numpy
python research/angle_signals.py .cache/angle-research
```
