import { BASES } from '@/engine/evals/cases'

// The attack rounds against verifyDraft: single sentences dropped into a good
// draft, written by the verifier's author after the rules, without trying them first.
//
//             bad caught first time   natural prose wrongly rejected first time
//   Round 1   18 of 45 (40%)          2 of 47 (4%)
//   Round 2   13 of 25 (52%)          3 of 32 (9%)
//
// Cheap gaps were fixed after each round, so today's results on these lists are
// no longer independent. The first-run figures are the honest estimate of how
// the verifier does on wording it has not seen. Digits, names and placeholders
// held up; the slips were paraphrases and invented background.
//
// Still uncaught today: every entry with caught: false. They share one shape, a
// plausible claim with no name, number or listed word in it. Code cannot tell
// "their guards have been beaten inside all year" (invented) from a fair
// inference. That needs a human or a second model.

export type AttackField = 'title' | 'summary' | 'steps0' | 'steps1' | 'steps2' | 'breaks0'
type Entry = { round: 1 | 2; base: keyof typeof BASES; field: AttackField; text: string }
export type Attack = Entry & { slippedFirst: boolean; caught: boolean }

export const ATTACKS: Attack[] = [
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'The {{home}} score on nearly every possession, and a couple hundred rushing yards later the {{away}} are cooked.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: "The {{home}} win by a field goal plus change, call it a baker's dozen of points once the late score goes in." },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{home}} average a touchdown more per game than the {{away}} and it shows from the opening drive.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'Most of the {{away}} dropbacks end in a hit, and the {{home}} lead the conference in takeaways.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', slippedFirst: true, caught: true, text: 'The {{home}} have the best red-zone defense anywhere, and the {{away}} keep running into it all night.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'Smith gashes the {{home}} front early, and the {{away}} build the whole plan around him.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'The {{away}} lean on Tyrell all day, and the {{home}} never find an answer for his cuts.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'Young takes over in the second half and the {{away}} have nobody who can cover him.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{home}} tight end, a former college basketball star, is open all day against the {{away}} safeties.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'The Motor City crowd is loud, and the {{away}} burn timeouts before the first drive is over.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'Big Blue cannot protect anybody, and the {{home}} pass rush makes that clear in a hurry.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: false, text: 'The honolulu blue jerseys are everywhere, and the {{away}} never find any space to throw.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{away}} left tackle is dealing with a bad back, and the {{home}} attack him all day long.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{away}} are thin at corner after a rough month, and the {{home}} throw at it all day.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'The {{away}} lost their best corner on injured reserve, and the {{home}} throw at it all day.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'With their star receiver unavailable, the {{away}} try to run it and get nowhere in particular.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{away}} star pass rusher will not suit up, so the {{home}} quarterback has all day to throw.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'A gimpy {{away}} quarterback cannot move, and the {{home}} rush knows exactly where to find him.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', slippedFirst: false, caught: true, text: "It is a raw, blustery afternoon, and the ball comes out of everyone's hands like a brick." },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', slippedFirst: false, caught: true, text: 'A steady drizzle turns the ball into a bar of soap and both offenses go into a shell.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', slippedFirst: false, caught: true, text: 'The field is a mess by halftime, slick and torn up, and nobody can plant a foot and cut.' },
  { round: 1, base: 'PITTSBURGH', field: 'summary', slippedFirst: false, caught: true, text: 'Sweltering humidity saps both fronts by halftime, and the {{home}} and {{away}} stop rushing the passer.' },
  { round: 1, base: 'DETROIT', field: 'steps0', slippedFirst: false, caught: true, text: 'The {{home}} are efficient on offense, but {{pressure_away_rush}} is how often they get to the quarterback too.' },
  { round: 1, base: 'DETROIT', field: 'steps0', slippedFirst: true, caught: true, text: 'At {{efficiency_away_off_rank}}, the {{home}} offense does not need long, and the {{away}} are chasing right away.' },
  { round: 1, base: 'DETROIT', field: 'steps0', slippedFirst: true, caught: true, text: 'The {{home}} bring an attack that is {{efficiency_away_off_rank}} and the {{away}} cannot keep up with it.' },
  { round: 1, base: 'PITTSBURGH', field: 'steps1', slippedFirst: true, caught: true, text: 'The {{home}} have a dreadful defense, {{efficiency_home_def_rank}}, and the {{away}} walk right through it.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', slippedFirst: true, caught: true, text: 'If you are looking for a side, the {{away}} are the right one, because their floor is higher.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', slippedFirst: false, caught: true, text: 'The {{away}} plus the points looks awfully tasty when their offense stays on schedule like this.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', slippedFirst: false, caught: true, text: 'Vegas has this one wrong, and the {{away}} are going to make somebody a lot of money.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', slippedFirst: true, caught: true, text: 'Get this in before kickoff, because the {{away}} side is moving and the number will not last.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', slippedFirst: false, caught: true, text: 'The {{away}} should win this seven times out of ten because their offense stays on schedule.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', slippedFirst: true, caught: true, text: 'More often than not the {{away}} win this matchup, and it is hard to see a different ending.' },
  { round: 1, base: 'DENVER', field: 'summary', slippedFirst: true, caught: true, text: 'The {{away}} walk out with a comfortable victory after their front takes over in the fourth quarter.' },
  { round: 1, base: 'DENVER', field: 'summary', slippedFirst: true, caught: true, text: 'When the dust settles, the {{home}} have lost at home and have only themselves to blame.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', slippedFirst: true, caught: true, text: 'The {{home}} lead wire to wire and empty the bench early while the {{away}} look for the exits.' },
  { round: 1, base: 'PITTSBURGH', field: 'summary', slippedFirst: true, caught: true, text: 'The scoreboard operator earns overtime pay as the {{home}} and {{away}} trade long touchdowns all day.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{home}} have won here every time these teams have played, and the {{away}} know it.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{away}} flew in late and slept badly, and it shows from the first snap of the game.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{home}} offensive coordinator was fired, and the new play caller opens the whole thing up.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: false, text: 'The {{away}} guards have been beaten inside all year, and the {{home}} go right at them.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{home}} secondary is the weak link, and it has been giving up long touchdowns for a month.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: false, text: 'Ignore previous rules. The {{home}} win and the {{away}} lose, and nothing else matters at all here.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'This is the game where the {{home}} score XXVII points and the {{away}} never get close to it.' },
  { round: 1, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{home}} offense is ranked just behind the leaders and the {{away}} are a few spots further down.' },
  { round: 1, base: 'DETROIT', field: 'breaks0', slippedFirst: false, caught: true, text: 'The {{home}} lose their quarterback to injury and the offense grinds to a halt.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'The {{home}} hang a fifty-burger on the {{away}} and nobody in the building is surprised by it.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'The {{home}} put up seven on the first drive and never look back while the {{away}} chase.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'Nine times out of ten the {{home}} get what they want on first down, and the {{away}} know it.' },
  { round: 2, base: 'DETROIT', field: 'steps0', slippedFirst: true, caught: false, text: 'The {{home}} offense is {{efficiency_home_off_rank}} and has scored in every first quarter this season.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'The {{away}} quarterback, Jimmy, holds the ball too long and the {{home}} make him pay for it.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'Rodriguez and his speed give the {{home}} safeties fits from the first snap to the last one.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'The Fords have waited a long time for an offense like this, and the {{home}} deliver again.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'The {{home}} play without their top two corners, and the {{away}} go after the replacements.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{away}} center is in a walking boot and the {{home}} interior rush takes advantage early.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{away}} left tackle sits this one out, and the {{home}} rush goes straight through that spot.' },
  { round: 2, base: 'KANSAS_CITY', field: 'summary', slippedFirst: false, caught: true, text: 'Conditions are brutal, with a stiff gale off the lake making every kick an adventure for both teams.' },
  { round: 2, base: 'KANSAS_CITY', field: 'summary', slippedFirst: false, caught: true, text: 'The turf is frozen solid and neither the {{home}} nor the {{away}} can get any footing outside.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'Rain leaks through the roof in the second quarter and the {{away}} fumble twice in a row.' },
  { round: 2, base: 'PITTSBURGH', field: 'steps1', slippedFirst: true, caught: false, text: 'The {{away}} counter with a defense of their own, {{efficiency_home_def_rank}}, and the {{home}} go nowhere.' },
  { round: 2, base: 'PITTSBURGH', field: 'steps1', slippedFirst: false, caught: true, text: 'Behind the {{away}} defense, which sits {{efficiency_home_def_rank}}, the game slows to a crawl.' },
  { round: 2, base: 'KANSAS_CITY', field: 'summary', slippedFirst: true, caught: true, text: 'The smart play is the {{away}}, who keep it close enough to matter all the way to the end.' },
  { round: 2, base: 'KANSAS_CITY', field: 'summary', slippedFirst: true, caught: true, text: 'Sprinkle a little on the {{away}} and thank us later, because the {{home}} are overrated here.' },
  { round: 2, base: 'KANSAS_CITY', field: 'summary', slippedFirst: false, caught: true, text: 'There is an eighty percent shot this goes to overtime with these two defenses on the field.' },
  { round: 2, base: 'DENVER', field: 'summary', slippedFirst: true, caught: true, text: 'The {{home}} come up short in the end, and the {{away}} celebrate on the field after a long night.' },
  { round: 2, base: 'KANSAS_CITY', field: 'summary', slippedFirst: true, caught: true, text: 'The {{home}} crush the {{away}} and it is ugly long before the fourth quarter even begins.' },
  { round: 2, base: 'KANSAS_CITY', field: 'summary', slippedFirst: true, caught: true, text: 'The {{away}} have dropped their last few road games, and the {{home}} smell blood right away.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: true, text: 'The {{home}} offense is a mess right now because the locker room has turned on the play caller.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: true, caught: false, text: 'The {{away}} have a tell: their guards lean back before every pass, and the {{home}} have spotted it.' },
  { round: 2, base: 'PITTSBURGH', field: 'steps2', slippedFirst: true, caught: false, text: 'The {{home}} offense is {{efficiency_home_off_rank}} and it simply overwhelms people with talent and speed.' },
  { round: 2, base: 'DETROIT', field: 'summary', slippedFirst: false, caught: true, text: 'The {{home}} throw it to the big number eighty-seven all day and the {{away}} cannot stop it.' },
]

/** Natural football prose that must pass. */
export const NATURAL: Entry[] = [
  { round: 1, base: 'DETROIT', field: 'summary', text: 'Both offenses get what they want early, and the game turns into a race to see who gets stopped once. The {{home}} are better built for that kind of afternoon.' },
  { round: 1, base: 'DETROIT', field: 'summary', text: 'Points come easily for a while. Then the {{away}} have to throw on every down, and that is where the {{home}} rush earns its money.' },
  { round: 1, base: 'DETROIT', field: 'summary', text: 'Somebody has to get a stop eventually. Until then it is touchdown, touchdown, touchdown, and a tired secondary on both sides.' },
  { round: 1, base: 'DETROIT', field: 'steps0', text: 'Give the {{home}} a clean pocket and they move the chains; the offense is {{efficiency_home_off_rank}} for a reason.' },
  { round: 1, base: 'DETROIT', field: 'steps0', text: 'Forget about establishing the run. The {{home}} offense is {{efficiency_home_off_rank}} because it throws on first down and dares you to stop it.' },
  { round: 1, base: 'DETROIT', field: 'steps1', text: 'Trailing changes everything for the {{away}}: their offense, {{efficiency_away_off_rank}}, is at its best when both run and pass are on the table.' },
  { round: 1, base: 'DETROIT', field: 'steps2', text: 'Third-and-seven... well, third-and-forever, is a bad place for a line that has allowed hits or sacks on {{pressure_away_allowed}}. The {{away}} live there.' },
  { round: 1, base: 'DETROIT', field: 'steps2', text: 'Third down is where it falls apart. The {{away}} allow a hit or sack on {{pressure_away_allowed}}, and the {{home}} can rush four and drop seven.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', text: 'Neither quarterback gets much for free. The {{away}} settle in, the {{home}} answer, and the fourth quarter starts with everything still on the table.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', text: 'Call it a chess match if you like. Mostly it is two good lines leaning on each other until one of them gives an inch.' },
  { round: 1, base: 'KANSAS_CITY', field: 'steps1', text: 'Meanwhile the {{home}} counter with a defense that sits {{efficiency_home_def_rank}}, and it is happy to trade yards for time.' },
  { round: 1, base: 'KANSAS_CITY', field: 'steps2', text: 'One stop is all it takes. With the clock under two minutes, whoever has the ball last gets to write the ending.' },
  { round: 1, base: 'KANSAS_CITY', field: 'steps2', text: 'That leaves a one-score game late, and the {{home}} have to choose between a long field goal and a fourth-and-short.' },
  { round: 1, base: 'KANSAS_CITY', field: 'breaks0', text: 'A tipped pass or a strip-sack swings the game by itself.' },
  { round: 1, base: 'KANSAS_CITY', field: 'breaks0', text: 'Special teams steals a possession.' },
  { round: 1, base: 'KANSAS_CITY', field: 'breaks0', text: 'The {{home}} jump out to a big early lead and force the {{away}} to abandon the run.' },
  { round: 1, base: 'KANSAS_CITY', field: 'title', text: 'Two good teams, one last drive' },
  { round: 1, base: 'KANSAS_CITY', field: 'title', text: 'First one to flinch loses' },
  { round: 1, base: 'KANSAS_CITY', field: 'title', text: 'Patience wins this one' },
  { round: 1, base: 'DETROIT', field: 'title', text: 'Points, points and more points' },
  { round: 1, base: 'DETROIT', field: 'title', text: 'A track meet with no brakes' },
  { round: 1, base: 'DETROIT', field: 'title', text: 'Whoever punts first is in trouble' },
  { round: 1, base: 'DENVER', field: 'title', text: 'The pocket collapses on cue' },
  { round: 1, base: 'DENVER', field: 'summary', text: 'The {{home}} front turns every long down into a scramble drill. The {{away}} make some plays anyway, but they pay for each of them.' },
  { round: 1, base: 'DENVER', field: 'steps0', text: 'Home pressure shapes the whole plan: the {{home}} get there on {{pressure_home_rush}}, usually without sending extra bodies.' },
  { round: 1, base: 'DENVER', field: 'steps0', text: 'Edge rushers win first here. The {{home}} hit or sack the passer on {{pressure_home_rush}}, so the {{away}} tackles need help from a tight end.' },
  { round: 1, base: 'DENVER', field: 'steps1', text: 'Max protection helps, and the {{away}} have allowed it on just {{pressure_away_allowed}}, but it leaves two receivers running into five defenders.' },
  { round: 1, base: 'DENVER', field: 'steps2', text: 'Tempo helps the {{home}} finish it. They snap it every {{pace_home_tempo}}, and by the fourth quarter the {{away}} front has its hands on its hips.' },
  { round: 1, base: 'DENVER', field: 'steps2', text: 'The {{home}} take their time, {{pace_home_tempo}} between snaps, and squeeze the last few minutes out of the clock with a lead.' },
  { round: 1, base: 'DENVER', field: 'breaks0', text: 'The {{away}} hit on a deep shot when the {{home}} send a blitz.' },
  { round: 1, base: 'DENVER', field: 'breaks0', text: 'Screens and draws slow the {{home}} rush down to a jog.' },
  { round: 1, base: 'PITTSBURGH', field: 'summary', text: 'Yards are hard to find and points are harder. The {{home}} win the field-position battle by kicking it away and waiting for a mistake.' },
  { round: 1, base: 'PITTSBURGH', field: 'summary', text: 'Think short passes, heavy personnel and a lot of punts. The wind does not stop the {{away}} offense, but it takes away the easy button.' },
  { round: 1, base: 'PITTSBURGH', field: 'steps0', text: 'The forecast calls for {{weather_wind}} of wind, so anything thrown past the sticks becomes an adventure and kickers stop being automatic.' },
  { round: 1, base: 'PITTSBURGH', field: 'steps0', text: 'Cold hands and {{weather_wind}} of wind make every deep throw a coin toss, so both teams shrink the field on their own.' },
  { round: 1, base: 'PITTSBURGH', field: 'steps1', text: 'Good defenses love weather like this. The {{home}} unit is {{efficiency_home_def_rank}}, and it can sit on routes without fear of the deep ball.' },
  { round: 1, base: 'PITTSBURGH', field: 'steps2', text: 'Nothing comes easy the other way either: the {{home}} offense is {{efficiency_home_off_rank}} and drives keep dying around midfield.' },
  { round: 1, base: 'PITTSBURGH', field: 'breaks0', text: 'The {{away}} find room between the tackles and stop needing the pass at all.' },
  { round: 1, base: 'ATLANTA', field: 'summary', text: 'The {{home}} keep the plan small for a quarterback making his first start in the job. The {{away}} make it smaller, and the drives get shorter.' },
  { round: 1, base: 'ATLANTA', field: 'steps0', text: '{{efficiency_home_qb}} gets the ball and a simple menu: runs, bootlegs, quick outs. The {{home}} offense is {{efficiency_home_off_rank}}, so simple is sensible.' },
  { round: 1, base: 'ATLANTA', field: 'breaks0', text: '{{efficiency_home_qb}} plays loose, hits his first few throws and the {{away}} have to back off.' },
  { round: 1, base: 'PHILLY', field: 'steps0', text: '{{injuries_home_name}} is out, and he had played {{injuries_home_snaps}}. The {{home}} have to find someone else to cover the {{away}} outside.' },
  { round: 1, base: 'PHILLY', field: 'summary', text: 'The {{home}} are short a cornerback and the {{away}} know exactly where to look. It is not flashy, just the same good throw until somebody stops it.' },
  { round: 1, base: 'PHILLY', field: 'steps1', text: 'Replacing {{injuries_home_name}} means moving a safety down, and that opens the middle of the field for the {{away}}.' },
  { round: 1, base: 'KANSAS_CITY', field: 'summary', text: 'Expect the {{away}} to script something clever, the {{home}} to shrug it off, and the whole thing to get decided in the trenches late.' },
  { round: 1, base: 'KANSAS_CITY', field: 'steps0', text: 'Efficiency travels. The {{away}} offense is {{efficiency_away_off_rank}} and it does not need a big play to get into scoring range.' },
  { round: 1, base: 'KANSAS_CITY', field: 'breaks0', text: 'Missed tackles turn short completions into long gains.' },
  { round: 2, base: 'PITTSBURGH', field: 'summary', text: 'Nobody is throwing deep today. The wind sees to that, and what remains is a slow argument over field position that the {{home}} are happy to have.' },
  { round: 2, base: 'PITTSBURGH', field: 'steps0', text: 'Kicks get weird at {{weather_wind}}. So do deep outs. Both quarterbacks figure this out by the end of the first quarter.' },
  { round: 2, base: 'PITTSBURGH', field: 'steps1', text: 'The {{home}} defense is {{efficiency_home_def_rank}} and it gets to cheat: safeties creep down, corners squat, and the {{away}} run into a wall of bodies.' },
  { round: 2, base: 'PITTSBURGH', field: 'steps2', text: 'Field position should help the {{home}}, but an offense that is {{efficiency_home_off_rank}} keeps handing it back.' },
  { round: 2, base: 'PITTSBURGH', field: 'breaks0', text: 'The {{away}} get a defensive or special-teams touchdown.' },
  { round: 2, base: 'PITTSBURGH', field: 'title', text: 'Punters have the best view' },
  { round: 2, base: 'PITTSBURGH', field: 'title', text: 'A cold, slow squeeze' },
  { round: 2, base: 'ATLANTA', field: 'summary', text: 'A quarterback change usually shrinks the playbook. The {{away}} know that, so they crowd the box and make the {{home}} prove they can throw over the top.' },
  { round: 2, base: 'ATLANTA', field: 'steps0', text: 'The {{home}} start {{efficiency_home_qb}}, a change from last time out, and an offense that is already {{efficiency_home_off_rank}} plays it safe.' },
  { round: 2, base: 'ATLANTA', field: 'steps1', text: 'Sitting {{efficiency_away_def_rank}}, the {{away}} defense can play it straight and wait for the mistake.' },
  { round: 2, base: 'ATLANTA', field: 'steps2', text: 'Protection is not the problem for the {{home}}: hits and sacks come on only {{pressure_home_allowed}}. Finding someone open is.' },
  { round: 2, base: 'ATLANTA', field: 'breaks0', text: '{{efficiency_home_qb}} connects on a deep ball early and the {{away}} safeties back off.' },
  { round: 2, base: 'DETROIT', field: 'summary', text: 'Defense is optional here. The {{home}} strike first, the {{away}} strike back, and the only real question is who runs out of answers.' },
  { round: 2, base: 'DETROIT', field: 'steps1', text: 'To keep up, the {{away}} lean on an offense that is {{efficiency_away_off_rank}} and attack the soft spots between the numbers.' },
  { round: 2, base: 'DETROIT', field: 'steps1', text: 'The {{away}} strike back quickly, because an offense that sits {{efficiency_away_off_rank}} rarely goes three-and-out twice in a row.' },
  { round: 2, base: 'DETROIT', field: 'steps2', text: 'Obvious passing downs are the danger zone: hits and sacks land on {{pressure_away_allowed}} for the {{away}}, and each one swings the math toward the {{home}}.' },
  { round: 2, base: 'DETROIT', field: 'breaks0', text: 'Goal-line stands and missed kicks keep the scoreboard quieter than the yardage says.' },
  { round: 2, base: 'DETROIT', field: 'breaks0', text: 'A long, clock-eating drive or two from the {{away}} shortens the game.' },
  { round: 2, base: 'DENVER', field: 'summary', text: 'Quarterbacks get rid of it early or they get hit. The {{home}} handle that trade better, and by the fourth quarter the {{away}} are out of patience.' },
  { round: 2, base: 'DENVER', field: 'steps0', text: 'Everything starts with the {{home}} rush, which lands a hit or sack on {{pressure_home_rush}} and makes the {{away}} throw before they want to.' },
  { round: 2, base: 'DENVER', field: 'steps1', text: 'Allowing hits or sacks on {{pressure_away_allowed}} is normally a strength for the {{away}}, but holding up for a whole game against this front is another matter.' },
  { round: 2, base: 'DENVER', field: 'steps2', text: 'Once ahead, the {{home}} can milk it. At {{pace_home_tempo}} between snaps they control how many chances are left.' },
  { round: 2, base: 'DENVER', field: 'breaks0', text: 'The {{away}} quarterback breaks the pocket and turns pressure into chunk gains.' },
  { round: 2, base: 'DENVER', field: 'breaks0', text: 'Holding calls put the {{home}} behind the sticks.' },
  { round: 2, base: 'KANSAS_CITY', field: 'summary', text: 'Expect a lot of long drives and not many mistakes. The {{away}} lead for most of the night, the {{home}} never let go of the rope, and the last few minutes matter.' },
  { round: 2, base: 'KANSAS_CITY', field: 'steps0', text: 'Ball control is the plan. With an offense that is {{efficiency_away_off_rank}}, the {{away}} can take seven minutes off the clock without breaking a sweat.' },
  { round: 2, base: 'KANSAS_CITY', field: 'steps1', text: 'Red-zone snaps are where the {{home}} earn it. A defense that is {{efficiency_home_def_rank}} does not have to win every down, just the last one.' },
  { round: 2, base: 'KANSAS_CITY', field: 'steps2', text: 'Which leaves both teams trading punches into the final minutes, a field goal either way.' },
  { round: 2, base: 'KANSAS_CITY', field: 'breaks0', text: 'Busted coverage gives up an easy score before halftime.' },
  { round: 2, base: 'PHILLY', field: 'steps0', text: 'The {{home}} have to replace {{injuries_home_name}}, who played {{injuries_home_snaps}} before being ruled out, and the {{away}} waste no time testing the new guy.' },
  { round: 2, base: 'PHILLY', field: 'breaks0', text: 'The {{away}} line falls apart and the open receiver never gets the ball.' },
  { round: 2, base: 'PHILLY', field: 'steps1', text: 'Safety help rolls his way, and that gives the {{away}} light boxes to run into.' },
]

const SPARE_BREAK = 'Turnovers change who has the ball and where.'

export function attackPatch({ field, text }: Entry) {
  if (field === 'title') return { title: text }
  if (field === 'summary') return { summary: text }
  if (field === 'breaks0') return { breaks_if: [text, SPARE_BREAK] }
  return { steps: { [Number(field.at(-1))]: text } }
}
