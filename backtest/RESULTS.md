# Backtest results

**One of 11 rules passed.** When Efficiency is material, the game ends 14 or more points apart 43.5% of the time in 2013-20, against 35.8% of all games. It is still less likely than not, and games with a similar spread do almost the same (41.5%), so the lens is describing a mismatch the line already shows. It was therefore held to the same bar as the winner rule, beating the market, and **the app suggests no outcomes at all**.

**No lens beats the spread, the total, or the market favorite.** Efficiency's team wins as often as the favorite does in the same games, because it is the same team in 642 of 657 games (98%). Every lens ships as description only.

**Four matchup findings do come true on the field** more often than chance: pressure, play calling, long passes and blitz. Long runs did not and were dropped. That says what tends to happen in the game, not who wins or covers.

Run it: `npx tsx backtest/run.ts`. It rewrites only the section between the markers.

## Rules written down before any result was computed

Written 2026-12-24, after the material thresholds were fixed and before any score or line was compared with a finding.

| Rule | When it fires | It points to | Baseline it must beat |
| --- | --- | --- | --- |
| E1 | Efficiency is material | The team with the edge wins | The market favorite's win rate in the same games |
| E2 | Efficiency is material | The team with the edge covers | 50% (52.4% to break even at standard odds) |
| E3 | Efficiency is material | Blowout, 14 or more | Blowout rate in all games of that split |
| P1 | Pace is material, more plays | Over | 50% |
| P2 | Pace is material, fewer plays | Under | 50% |
| weather_wind | Wind of 15+ mph outdoors | Under | 50% |
| weather_cold | 20°F or colder outdoors | Under | 50% |
| pressure_cover | Exactly one offense protects badly (ranked 23rd or worse) against a top-ten pass rush | The other team covers | 50% |
| pressure_under | Either offense is in that spot | Under | 50% |
| injuries_cover | One team is missing 1.5 or more full-time players' worth of snaps than the other | The healthier team covers | 50% |
| injuries_under | Either team is missing two or more starting offensive linemen | Under | 50% |

The last six were written by the author of those lenses, in the header of each lens file. In the results, E1 to E3 are `efficiency_winner`, `efficiency_cover` and `efficiency_blowout`; P1 and P2 are `pace_over` and `pace_under`.

**To pass**, a rule must beat its baseline in all three regular-season splits (2021-24, 2025-26 and 2013-20), and the 95% interval for 2013-20 must sit wholly above the baseline. Pushes and tied games are left out. Postseason is reported and never decides anything.

A lens whose rule fails suggests no outcome. No threshold is changed after seeing a result.

For blowout and one-score rules we also show the rate in games with a similar spread. That does not decide the pass, but it shows whether the lens knows anything the line does not.

**Not a blind test everywhere:** the architecture handoff had already seen that an older efficiency rule led to more blowouts in 2021-26, and that windy games in 2021-24 stayed under. A reviewer had also looked at wind in 2011-20 (124 of 228 under), so the wind rule was not blind in any split. For the rest, only 2013-20 is untouched.

## Matchup findings (added 2026-12-26)

These are graded on the football they describe: did the offense pass more, hit more long passes, get its quarterback hit more, or did the defense blitz more, than the middle team-game that season? The same pass rule applies, with the interval taken on 2013-20. Blitzes are charted only from 2022, so that one is judged on 2022-24 and checked on 2025-26.

| Finding | Cutoff | How it was set |
| --- | --- | --- |
| Pressure | Unchanged: worst ten protecting against best ten rushing | Before this test |
| Play calling | Top ten in passing more than the situation calls for, against the ten defenses teams pass on most | Fires in 17% of 2021-24 games |
| Big plays | Best eight at 20+ yard passes against the worst eight at preventing them | Set at eight so that long passes and long runs together stayed under 30% of games |
| Blitz | Four heaviest blitzing defenses | 25% of the 2022-24 games with counts; top five was 30% |

**Long runs failed and are not in the app.** Runs of 15+ yards, best eight against worst eight: 61.9% (65 of 105) in 2021-24 and 62.8% (27 of 43) in 2025-26, but 52.4% (100 of 191) in 2013-20 against 48.5% for all teams, with an interval of 45.3% to 59.3%. The long-pass cutoff was not chosen again after runs were removed.

**This was not a blind test.** `research/angle_signals.py` had already looked at top-ten versions of these pairings across the same seasons, which is why they were picked. The clean test is the games from here on. In the playoffs long passes came true only 8 of 20 times: too few to judge, but no support either.

## Next man up (added 2026-12-26)

When the lead back (40% or more of the team's carries) is out, doubtful or on the reserve list, does the next back get a bigger share than he averaged with him in? It must beat how often that happens when the lead back plays, in all three periods, with the 2017-20 interval above it. The results are below.

- **Only first missed games decide it.** One long absence repeats for weeks, so counting every game would overstate the evidence. This was added after a first run looked too good (58 of 58 in 2025-26). That count is real: a separate Python script gives the same 58 of 58, and 27 of 27 first games.
- **It starts in 2017.** In the 2013-15 roster files, hundreds of players marked as on reserve were playing that week.
- **Top targets failed and are not in the app.** For a missing top target (25% of targets), the next two receivers beat their usual share in 76.0% of 50 first-game cases in 2021-24 and 61.8% of 34 in 2025-26, but 50.0% of 26 in 2017-20, against 53.2% when he played. The sample is small, so this is "not shown", not "shown false". The cutoff was raised from 20% to 25% before that, because the lens fired in 31% of 2021-24 games.
- **Not blind.** A rougher version of both had been measured on the same seasons first.

<!-- results:start -->
## How often each lens is material

| Lens | 2021-24 (831) | 2025-26 (372) | 2013-20 (1546) | Postseason (155) |
| --- | --- | --- | --- | --- |
| Efficiency | 25.0% | 25.5% | 22.9% | 9.0% |
| Weather | 7.7% (no data 21.1%) | 5.9% (no data 45.2%) | 10.3% (no data 14.0%) | 18.1% (no data 14.2%) |
| Pressure | 18.2% | 16.7% | 18.4% | 14.2% |
| Pace | 20.5% | 19.9% | 23.1% | 24.5% |
| Injuries | 24.2% (no data 0.2%) | 30.4% | 23.4% | 3.2% (no data 7.7%) |
| Play calling | 17.3% | 19.4% | 17.3% | 27.7% |
| Big plays | 12.2% | 10.8% | 11.4% | 12.3% |
| Blitz | 18.4% (no data 25.0%) | 24.5% | 0.0% (no data 100.0%) | 9.0% (no data 66.5%) |
| Next man up | 18.1% (no data 0.1%) | 15.1% | 8.2% (no data 50.1%) | 5.8% (no data 34.8%) |

Highest single season, regular season only: Efficiency 30.1% (2015), Weather 11.9% (2017), Pressure 23.3% (2017), Pace 27.5% (2018), Injuries 35.8% (2016), Play calling 20.7% (2025), Big plays 16.3% (2024), Blitz 25.0% (2024), Next man up 25.5% (2021).

## Rules against results

Each cell: hit rate, (hits of games), then the baseline. The interval is 95% on 2013-20.

| Rule | 2021-24 | 2025-26 | 2013-20 | 2013-20 interval | Postseason | Passes |
| --- | --- | --- | --- | --- | --- | --- |
| efficiency_winner | 69.1% (143 of 207) vs 69.6% | 77.9% (74 of 95) vs 77.9% | 77.1% (272 of 353) vs 76.5% | 72.4% to 81.1% | 78.6% (11 of 14) vs 78.6% | No |
| efficiency_cover | 44.1% (89 of 202) vs 50.0% | 51.1% (48 of 94) vs 50.0% | 50.0% (173 of 346) vs 50.0% | 44.8% to 55.2% | 35.7% (5 of 14) vs 50.0% | No |
| efficiency_blowout | 41.3% (86 of 208) vs 34.2% | 44.2% (42 of 95) vs 35.8% | 43.5% (154 of 354) vs 35.8% | 38.4% to 48.7% | 50.0% (7 of 14) vs 34.8% | Yes |
| pace_over | 51.2% (44 of 86) vs 50.0% | 62.5% (25 of 40) vs 50.0% | 51.2% (88 of 172) vs 50.0% | 43.7% to 58.5% | 46.2% (12 of 26) vs 50.0% | No |
| pace_under | 45.8% (38 of 83) vs 50.0% | 52.9% (18 of 34) vs 50.0% | 50.8% (92 of 181) vs 50.0% | 43.6% to 58.0% | 70.0% (7 of 10) vs 50.0% | No |
| weather_wind | 69.1% (38 of 55) vs 50.0% | 55.6% (10 of 18) vs 50.0% | 53.2% (75 of 141) vs 50.0% | 45.0% to 61.2% | 73.3% (11 of 15) vs 50.0% | No |
| weather_cold | 66.7% (8 of 12) vs 50.0% | 50.0% (2 of 4) vs 50.0% | 52.4% (11 of 21) vs 50.0% | 32.4% to 71.7% | 46.2% (6 of 13) vs 50.0% | No |
| pressure_cover | 47.8% (66 of 138) vs 50.0% | 44.8% (26 of 58) vs 50.0% | 52.0% (129 of 248) vs 50.0% | 45.8% to 58.2% | 57.9% (11 of 19) vs 50.0% | No |
| pressure_under | 50.0% (74 of 148) vs 50.0% | 38.7% (24 of 62) vs 50.0% | 51.8% (145 of 280) vs 50.0% | 45.9% to 57.6% | 45.5% (10 of 22) vs 50.0% | No |
| injuries_cover | 57.4% (70 of 122) vs 50.0% | 47.7% (31 of 65) vs 50.0% | 52.3% (101 of 193) vs 50.0% | 45.3% to 59.3% | 50.0% (1 of 2) vs 50.0% | No |
| injuries_under | 65.2% (30 of 46) vs 50.0% | 60.6% (20 of 33) vs 50.0% | 48.9% (45 of 92) vs 50.0% | 38.9% to 59.0% | 66.7% (2 of 3) vs 50.0% | No |

efficiency_blowout, against games with a spread within a point: 2021-24 41.3% vs 42.2%, 2025-26 44.2% vs 42.5%, 2013-20 43.5% vs 41.5%.

## Do matchup findings come true

Graded on what happened on the field, not on the score or the line. Each cell: how often the offense (or the defense, for blitz) was above the middle team-game of its season, then how often any team was. The interval is on 2013-20.

| Finding | 2021-24 | 2025-26 | 2013-20 | 95% interval | Postseason | Passes |
| --- | --- | --- | --- | --- | --- | --- |
| Pressure: quarterback hit or sacked more | 69.6% (112 of 161) vs 49.3% | 71.2% (47 of 66) vs 48.6% | 71.9% (223 of 310) vs 49.5% | 66.7% to 76.6% | 76.0% (19 of 25) vs 49.7% | Yes |
| Play calling: offense passes more | 73.3% (110 of 150) vs 50.0% | 69.7% (53 of 76) vs 50.0% | 73.6% (203 of 276) vs 50.0% | 68.0% to 78.4% | 64.4% (29 of 45) vs 50.0% | Yes |
| Big plays: more passes of 20+ yards | 61.8% (63 of 102) vs 49.3% | 63.4% (26 of 41) vs 49.5% | 61.5% (112 of 182) vs 49.7% | 54.3% to 68.3% | 40.0% (8 of 20) vs 49.4% | Yes |
| Blitz: defense blitzes more | 77.2% (122 of 158) vs 49.9% | 79.3% (73 of 92) vs 48.9% | not charted | 70.1% to 83.1% (2022-24) | 81.3% (13 of 16) vs 50.0% | Yes |

## Next man up

How often the next running back had a bigger share of the carries than he averaged with the lead back in. Usable rosters start in 2017. The verdict uses only the first game a lead back missed, because one long absence repeats for weeks.

| Seasons | Next back beats his usual share | First missed game only | When the lead back plays | Average share |
| --- | --- | --- | --- | --- |
| 2021-24 | 88.3% of 162 | 87.5% of 72 | 49.5% of 1108 | 15.5% to 50.1% |
| 2025-26 | 100.0% of 58 | 100.0% of 27 | 53.2% of 551 | 17.2% to 49.6% |
| 2017-20 | 87.0% of 131 | 83.9% of 62 | 49.8% of 1064 | 16.1% to 46.0% |
| Postseason | 77.8% of 9 | 100.0% of 1 | 39.9% of 143 | 19.9% to 36.9% |

95% interval for first missed games in 2017-20: 72.8% to 91.0%. Passes: Yes.
<!-- results:end -->

## What comes with an ending

Built by `npx tsx backtest/ripples.ts`, which also writes `engine/ripples.json` for the game page. Each cell is the share of players who beat their own season average so far, with the number of team-games: 2015-24 first, then 2025-26 through Week 15. It describes past games and is not a rule, so nothing here passes or fails.

<!-- ripples:start -->
| Ending | Quarterback, pass attempts | Quarterback, passing yards | Lead back, carries | Lead back, rushing yards | Top receiver, yards | Second receiver, yards | Top tight end, yards |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Every game | 50% (3377), 49% (615) | 49% (3377), 54% (615) | 52% (3822), 50% (731) | 49% (3822), 47% (731) | 41% (3866), 41% (735) | 44% (3781), 47% (709) | 45% (3693), 45% (713) |
| Win | 40% (1765), 38% (327) | 50% (1765), 55% (327) | 64% (1923), 63% (364) | 59% (1923), 61% (364) | 42% (1939), 45% (365) | 44% (1894), 45% (357) | 45% (1854), 43% (358) |
| Loss | 60% (1605), 61% (286) | 48% (1605), 52% (286) | 40% (1891), 38% (363) | 38% (1891), 34% (363) | 39% (1919), 38% (366) | 44% (1879), 49% (348) | 45% (1831), 46% (352) |
| Win by 14+ | 29% (634), 26% (120) | 47% (634), 56% (120) | 64% (676), 62% (132) | 65% (676), 62% (132) | 42% (681), 41% (133) | 40% (666), 47% (131) | 43% (651), 43% (129) |
| Loss by 14+ | 55% (522), 59% (92) | 36% (522), 43% (92) | 31% (659), 28% (133) | 32% (659), 23% (133) | 30% (663), 35% (133) | 38% (649), 48% (126) | 40% (629), 40% (130) |
| Win, over | 43% (850), 42% (182) | 61% (850), 66% (182) | 63% (921), 60% (199) | 60% (921), 63% (199) | 48% (927), 50% (198) | 48% (905), 48% (195) | 50% (883), 48% (195) |
| Win, under | 37% (896), 33% (145) | 39% (896), 42% (145) | 65% (982), 67% (165) | 57% (982), 58% (165) | 38% (991), 39% (167) | 40% (968), 41% (162) | 39% (951), 37% (163) |
| Loss, over | 65% (775), 65% (153) | 60% (775), 63% (153) | 41% (917), 42% (197) | 41% (917), 42% (197) | 46% (930), 43% (199) | 50% (914), 55% (185) | 48% (891), 51% (191) |
| Loss, under | 56% (815), 57% (133) | 36% (815), 40% (133) | 38% (955), 34% (166) | 35% (955), 25% (166) | 32% (970), 32% (167) | 39% (947), 41% (163) | 42% (921), 40% (161) |
<!-- ripples:end -->

Players count only if they took part and had at least four earlier games. A row stands out on the page at 10 points from usual, and an ending is hidden under 100 games. Both were fixed before looking at which rows they mark. The page uses both periods together.

## Which ideas fit together

The fit check compares two things in the same game: a player beating his own season average, with an ending, a teammate or an opponent. A pair counts as linked when the first moves the second by at least 10 points and both periods (2015-24 and 2025-26) point the same way. The 10 points were already the limit for the endings table. This is not a blind test: the endings half repeats counts already seen there, and `docs/ANGLE_ENGINE.md` had listed several of the player pairs. There is no untouched period, because all seasons since 2015 are in the counts.

`same` means teammates and `opponent` means the other team. No link between opponents reaches the limit, so pairing both quarterbacks for a shootout has little behind it.

<!-- fit:start -->
18 of 105 pairs are linked:

| Pair | With the first | Usually | Cases |
| --- | --- | --- | --- |
| same.rb_carries.rb_yards | 76% | 48% | 2356 |
| same.qb_attempts.qb_yards | 73% | 49% | 1977 |
| same.qb_yards.wr1_yards | 55% | 41% | 1975 |
| win.rb_carries | 64% | 52% | 2287 |
| cover.rb_carries | 64% | 52% | 2225 |
| over.qb_yards | 61% | 49% | 1962 |
| same.qb_yards.wr2_yards | 57% | 45% | 1926 |
| win.rb_yards | 59% | 48% | 2287 |
| cover.rb_yards | 59% | 48% | 2225 |
| loss.qb_attempts | 60% | 50% | 1891 |
| win.qb_attempts | 40% | 50% | 2092 |
| cover.qb_attempts | 40% | 50% | 1967 |
| miss.rb_yards | 38% | 48% | 2210 |
| blowout.qb_attempts | 40% | 50% | 1368 |
| loss.rb_yards | 37% | 48% | 2254 |
| under.qb_yards | 38% | 49% | 1994 |
| miss.rb_carries | 40% | 52% | 2210 |
| loss.rb_carries | 39% | 52% | 2254 |
<!-- fit:end -->

## Report card, 2026 through six games of Week 16

`npx tsx backtest/report-card.ts <out folder> [season ...]` grades every angle that stood out in a season, on the football it describes. Its rules are at the top of the file and were written before its first run; the "shortcut" checks were added after it. "Without" is how often the same thing happens where the angle does not stand out. Earlier seasons are 2013-25 (blitz from 2022, lead backs from 2017).

| Angle | 2026 | Without | Earlier | Without | Shortcut, earlier | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| Next man up | 28 of 28 | 54% | 89% of 323 | 50% | | Keep |
| Pace | 23 of 31 | 54% | 68% of 570 | 55% | | Keep |
| Pressure | 16 of 24 | 48% | 71% of 513 | 47% | Poor protection alone: 62% | Keep |
| Blitz | 32 of 40, from 6 teams | 46% | 78% of 210 | 45% | | Keep, as a habit |
| Efficiency | 32 of 40 | 63% | 73% of 617 | 60% | Betting favorite, same games: 73% | Context only |
| Play calling | 20 of 31 | 49% | 74% of 472 | 48% | Pass-heavy offense alone: 70% | Simplify |
| Long passes | 9 of 17 | 49% | 62% of 308 | 49% | Big-pass offense alone: 56% | Watch |
| Injuries | 21 of 50 | 50% | 50% of 675 | 49% | | Rework: being short-handed made no difference we could find |
| Weather | no recorded weather | | 64% of 245 | 49% | | Cannot be graded this season |

Separate Python code recounted all 261 results for 2026 from the raw files and agreed on every one. This is not a blind test: several angles were chosen after seeing most of 2026. No threshold was changed. Since 2026-12-29 Injuries no longer stands out on the site; its row in "How often each lens is material" is how often a team is short-handed.

## Thresholds and how they were set

| Setting | Value | How |
| --- | --- | --- |
| Efficiency edge | 2.5 | 75th percentile of 2021-24 games (2.52). First guess 2.2 (written before seeing the distribution) would have fired in about 32%. |
| Pace weights | 0.31 tempo, 0.61 pass tendency, 0.97 plays per game | Least-squares fit of actual play counts, 2021-24 (`backtest/pace-fit.ts`). Correlation with actual plays: 0.21 in 2021-24, 0.22 in 2025-26, 0.28 in 2013-20. |
| Pace, extra plays | 2.5 | About the 80th percentile of 2021-24 (2.52). First guess 1.5 would have fired in over 40%. |
| Recent form mention | 1 standard deviation | Judgment. Wording only; never decides "material". |
| Quarterback caveat | Under half the team's pass plays, or under 150 | Judgment. Wording only. |

Weather, pressure and injury thresholds are explained in each lens file. None was changed after results were computed.

## How many comparisons

- 11 rules, each against 3 regular-season splits: 33 comparisons, plus 11 postseason rows for information.
- One results run decided every rule. It was repeated on 2026-12-24 after the injury lens began reading a game once either team files its report; injury counts moved slightly and no verdict changed. With 11 rules and one-sided luck of about 2.5% each on 2013-20, the chance that at least one clears the interval by luck alone is roughly 1 in 4 before the other two splits are required to agree.
- The blowout rule was also not a fresh idea (see above), which is why 2013-20 carries the weight.

## What this replay knows that the app will not

- The quarterback who actually started. Live, the named starter can be wrong, so live Efficiency will be somewhat worse.
- The final injury report.
- Temperature and wind recorded at the stadium, not a forecast. Many outdoor games have none recorded (all of the "no data" beyond roofed stadiums), most of all in 2022 and 2026. Rain, snow and gusts are not in the data, so those weather triggers are untested, and live Weather may be material more often than shown here.
- Closing spread and total.

Other limits:

- Weeks 1 to 4 are not tested. Lenses need three games per team before they call anything material.
- Teams that moved (Rams, Chargers, Raiders) are mapped to today's codes in injury and snap files.
- Postseason has 155 games. Efficiency is material in only 9% of them, because playoff teams are closer together.
