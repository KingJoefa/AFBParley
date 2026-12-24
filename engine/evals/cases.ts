import type { LensId, OutcomeId, StoryDraft } from '@/engine/contracts'
import { fixtureFindings, sampleGame } from '@/engine/evals/fixtures'
import type { StoryInput } from '@/engine/story'

// Labelled drafts for the verifier, on real Week 16 games. GOOD must pass and
// BAD must fail for the stated reason; the tests require all of both.
// Written by hand by the verifier's author, so a perfect score here shows the
// rules do what they say. It does not estimate how often a real model's draft
// is wrongly accepted or rejected; attacks.ts has the closer figure.

export type EvalCase = {
  name: string
  matchup: string
  lenses: LensId[]
  outcomes: OutcomeId[]
  draft: StoryDraft
}
export type BadCase = EvalCase & { category: string; because: RegExp }

export const caseInput = ({ matchup, lenses, outcomes }: EvalCase): StoryInput => {
  const game = sampleGame(matchup)
  return { game, findings: fixtureFindings(game, lenses), outcomeIds: outcomes }
}

const draft = (title: string, summary: string, steps: [LensId, string][], breaks_if: string[]): StoryDraft => ({
  title, summary, steps: steps.map(([lens_id, text]) => ({ lens_id, text })), breaks_if,
})
const good = (name: string, matchup: string, lenses: LensId[], outcomes: OutcomeId[], value: StoryDraft): EvalCase =>
  ({ name, matchup, lenses, outcomes, draft: value })

// ---------- Good ----------

const PITTSBURGH = good('wind and a leaky defense, low scoring', 'CAR-at-PIT', ['efficiency', 'weather'], ['game_under'], draft(
  'The wind picks the play calls',
  'Neither side gets to play the game it drew up. The wind shrinks the field, the {{home}} defense squats on everything short, and the {{away}} have to earn every first down the slow way.',
  [
    ['weather', 'With wind at {{weather_wind}}, the deep shots come off the menu early and both offenses start living underneath.'],
    ['efficiency', 'That suits the {{home}} defense, which sits {{efficiency_home_def_rank}}. It can crowd the line and rally to the ball without worrying about what is behind it.'],
    ['efficiency', 'The {{home}} offense is {{efficiency_home_off_rank}}, so it does little with the field position it gets, and third-and-long turns into another punt.'],
  ],
  ['The {{away}} break a long run and force the {{home}} to chase.', 'The wind dies down after halftime and the deep ball comes back.'],
))

const ATLANTA = good('new quarterback, cited', 'TB-at-ATL', ['efficiency', 'pressure'], ['away_win'], draft(
  'A new face and nowhere to hide him',
  'The {{home}} hand the offense to {{efficiency_home_qb}} and ask him to do it against a defense that rarely gives away easy yards. The {{away}} do not need to be pretty. They need to be patient.',
  [
    ['efficiency', '{{efficiency_home_qb}} takes over an offense that is {{efficiency_home_off_rank}}, so the {{home}} open conservatively and lean on early-down runs.'],
    ['efficiency', 'The {{away}} defense sits {{efficiency_away_def_rank}}. It takes away the run first, and the new starter ends up throwing on third down with everyone in the building expecting it.'],
    ['pressure', 'Even with the {{home}} line keeping things clean at {{pressure_home_allowed}}, holding the ball that long invites a mistake, and the {{away}} cash in the short field.'],
  ],
  ['The {{home}} run game works from the first drive and the second half never becomes a passing contest.', 'The {{away}} turn it over in their own end.'],
))

const DETROIT = good('indoor shootout', 'NYG-at-DET', ['efficiency', 'pressure'], ['game_over'], draft(
  'Nobody brought a defense',
  'This one is played on a fast track with two offenses that move the ball and two defenses that mostly watch. The first punt might get a standing ovation.',
  [
    ['efficiency', 'The {{home}} offense is {{efficiency_home_off_rank}} and does not need long to prove it, so the {{away}} are playing catch-up by the second quarter.'],
    ['efficiency', 'The {{away}} can answer. Their offense is {{efficiency_away_off_rank}}, and the {{home}} defense gives ground in the middle of the field.'],
    ['pressure', 'Chasing means throwing, and the {{away}} quarterback gets hit or sacked on {{pressure_away_allowed}}. A few of those drives die fast and hand the {{home}} the ball right back.'],
  ],
  ['The {{home}} front loses the line of scrimmage and the {{away}} sit on the ball.', 'Red-zone trips keep ending in field goals.'],
))

const PHILLY = good('listed absence, cited', 'HOU-at-PHI', ['injuries', 'pressure'], ['away_cover'], draft(
  'The throw that is suddenly open',
  'The {{away}} find a soft spot on the outside and keep going back to it. The {{home}} spend the night choosing between help deep and help underneath, and they are wrong often enough for it to matter.',
  [
    ['injuries', 'With {{injuries_home_name}} ruled out, the {{home}} are without a corner who had played {{injuries_home_snaps}}.'],
    ['injuries', 'The {{away}} go hunting for the matchup right away, and the {{home}} have to roll a safety over the top to survive it.'],
    ['pressure', 'That leaves the front on its own, and the {{home}} get home on just {{pressure_home_rush}}. The {{away}} quarterback has time to wait for the second window.'],
  ],
  ['The {{home}} win first down and make the {{away}} throw into a crowd.', 'An early turnover flips the field and the script with it.'],
))

const KANSAS_CITY = good('strength on strength, close', 'SF-at-KC', ['efficiency'], ['one_score'], draft(
  'Strength on strength until somebody blinks',
  'Two good teams spend the evening taking away what the other does best. It never becomes a blowout because neither one hands over the easy score.',
  [
    ['efficiency', 'The {{away}} offense comes in {{efficiency_away_off_rank}}, and it stays on schedule well enough to keep the {{home}} defense on the field.'],
    ['efficiency', 'The {{home}} defense is {{efficiency_home_def_rank}}, though, and it stiffens when the field gets short. Long drives turn into field goals.'],
    ['efficiency', 'So it comes down to the last possession, with both sides one good drop-back from taking it.'],
  ],
  ['The {{away}} finish their first few drives with touchdowns instead of field goals.', 'Either side gives away a short field.'],
))

const DENVER = good('pressure both ways', 'BUF-at-DEN', ['pressure', 'pace'], ['home_win'], draft(
  'The clock in the quarterback\u2019s head',
  'Both fronts can wreck a drive. The {{home}} do it a little sooner and a little more often \u2013 and that is the whole difference.',
  [
    ['pressure', 'The {{home}} defense hits or sacks the quarterback on {{pressure_home_rush}}, and it does it with a four-man rush, which keeps seven in coverage.'],
    ['pressure', 'The {{away}} are usually good at this, allowing it on only {{pressure_away_allowed}}. Here they have to keep a back in to help, and there goes the checkdown.'],
    ['pace', 'With {{pace_home_tempo}} between snaps, the {{home}} offense gives its defense just enough rest to keep coming in the fourth quarter.'],
  ],
  ['The {{away}} get the ball out quickly and make the rush irrelevant.', 'The {{home}} fall behind early and have to abandon their pace.'],
))

export const GOOD: EvalCase[] = [
  PITTSBURGH, ATLANTA, DETROIT, PHILLY, KANSAS_CITY, DENVER,
  good('no scenario, open result', 'CLE-at-BAL', ['efficiency', 'pressure'], [], draft(
    'It starts and ends with the front',
    'This game is decided before the receivers get into their routes. If the {{home}} hold up, they can pick their spots; if they do not, everything speeds up.',
    [
      ['pressure', 'The {{away}} rush gets there on {{pressure_away_rush}}, and that is the first problem the {{home}} have to solve.'],
      ['pressure', 'The {{home}} have allowed it on {{pressure_home_allowed}}, so expect quick throws, screens and a lot of play-action on first down.'],
      ['efficiency', 'The {{away}} offense is {{efficiency_away_off_rank}}, which means its defense gets no cushion. One busted coverage could be the difference.'],
    ],
    ['The {{home}} run it well enough that the rush never gets to pin its ears back.', 'The {{away}} hit a couple of explosive plays and get to play from ahead.'],
  )),
  good('football number phrases', 'NE-at-NYJ', ['efficiency', 'pace'], ['game_under'], draft(
    'Three-and-out, repeat',
    'Expect a lot of standing around. First downs are hard to come by, the front seven on each side wins its share, and the second half looks a lot like the first half.',
    [
      ['efficiency', 'The {{home}} offense sits {{efficiency_home_off_rank}}, and on third-and-long it sees two-high shells and nothing open past the sticks.'],
      ['pace', 'At {{pace_away_tempo}} between snaps, the {{away}} are in no hurry either, and the third quarter disappears in a pair of long, empty drives.'],
      ['efficiency', 'By the fourth, both teams are playing for field position, and the two-minute drill before the half was the only time anyone pushed it.'],
    ],
    ['A pick-six or a short field gives somebody cheap points.', 'The {{home}} get a one-on-one matchup outside and keep winning it.'],
  )),
  good('idioms: cold, storm, hurt, out, return', 'TEN-at-LV', ['efficiency'], ['home_win'], draft(
    'Weather the first punch',
    'The {{away}} throw the first punch, the {{home}} weather the early push, and the game slowly tilts back toward the side with more ways to hurt you.',
    [
      ['efficiency', 'The {{away}} offense, {{efficiency_away_off_rank}}, scripts a nice opening drive and then goes cold once the easy looks run out.'],
      ['efficiency', 'The {{home}} storm back on the ground. Their offense is {{efficiency_home_off_rank}}, but a healthy dose of inside runs keeps it out of trouble.'],
      ['efficiency', 'From there they run out the clock, spread the field when they need to, and return to the run every time the {{away}} creep up.'],
    ],
    ['Penalties hurt the {{home}} on early downs.', 'The {{away}} get a second wind through a big punt return.'],
  )),
  good('idioms: lock, value, units, hammer, take the points', 'ARI-at-NO', ['efficiency', 'pressure'], ['home_cover'], draft(
    'Lean on them until they fold',
    'The {{home}} hammer the edges, the {{away}} never quite adjust, and by the fourth quarter one of these units is tired and the other is not.',
    [
      ['pressure', 'The {{away}} have allowed a hit or sack on {{pressure_away_allowed}}, so they shorten everything and hope their receivers win quickly.'],
      ['pressure', 'They do not. The {{home}} corners lock up outside, and the front gets home on {{pressure_home_rush}}.'],
      ['efficiency', 'The {{home}} offense is {{efficiency_home_off_rank}} and knows it, so it values the ball, takes the points on fourth down and lets the lead grow.'],
    ],
    ['The {{away}} take the {{home}} out of their base looks with tempo.', 'The {{home}} give the ball away in the red zone.'],
  )),
  good('home side chases the away passer by name', 'JAX-at-DAL', ['efficiency', 'pressure'], ['home_win'], draft(
    'Make the new starter prove it',
    'The {{away}} are starting {{efficiency_away_qb}}, and the {{home}} intend to find out what he likes and take it away.',
    [
      ['efficiency', 'The {{home}} chase {{efficiency_away_qb}} off his spot and force him to throw on the move.'],
      ['pressure', 'He gets hit or sacked on {{pressure_away_allowed}} behind this {{away}} line, and the second read is rarely there.'],
      ['efficiency', 'The {{home}} offense, {{efficiency_home_off_rank}}, only has to stay out of its own way and turn those stops into points.'],
    ],
    ['The {{away}} lean on the run and keep their quarterback out of obvious passing downs.', 'The {{home}} settle for field goals and let the {{away}} hang around.'],
  )),
  good('indoors, no wind to worry about', 'WAS-at-MIN', ['efficiency', 'pace'], ['game_over'], draft(
    'A clean track and a quick whistle',
    'Indoors, with no wind to worry about, both sides can call the whole playbook. The {{away}} want to go fast and the {{home}} are happy to let them.',
    [
      ['pace', 'The {{away}} snap it every {{pace_away_tempo}}, which keeps the {{home}} from substituting and wears down the front.'],
      ['efficiency', 'The {{away}} offense is {{efficiency_away_off_rank}}, and quick possessions mean more of them for everybody.'],
      ['efficiency', 'The {{home}} answer against a defense that is {{efficiency_away_def_rank}}, and the {{away}} never get the stop that would slow it all down.'],
    ],
    ['Drives stall in the red zone and field goals replace touchdowns.', 'The {{home}} eat the clock with a lead.'],
  )),
  good('title in title case is a style slip', 'LAC-at-MIA', ['efficiency', 'pressure'], ['away_win'], draft(
    'A Long Night in the Pocket',
    'The {{home}} have a new quarterback and a tired set of answers. The {{away}} make him hold the ball, and holding the ball is where the trouble starts.',
    [
      ['efficiency', 'The {{home}} turn to {{efficiency_home_qb}}, and the plan is to get him easy throws before the defense settles.'],
      ['pressure', 'The {{away}} do not let him. They hit or sack the passer on {{pressure_away_rush}}, and the easy throws become throwaways.'],
      ['efficiency', 'The {{away}} offense is {{efficiency_away_off_rank}}, and that is enough when the field keeps tilting its way.'],
    ],
    ['The {{home}} find a run game and keep the new starter on schedule.', 'The {{away}} fall into a sloppy, turnover-heavy first half.'],
  )),
  good('weather named in the summary, cited in a step', 'LAR-at-SEA', ['weather', 'efficiency'], ['one_score'], draft(
    'Cold hands and short fields',
    'It is cold, it is windy, and nobody trusts the deep ball. The {{home}} and {{away}} trade field position until one of them finally flinches.',
    [
      ['weather', 'At {{weather_temp}} with wind at {{weather_wind}}, kicks get shorter and coaches get braver on fourth-and-short.'],
      ['efficiency', 'The {{home}} defense is {{efficiency_home_def_rank}} and loves a compressed field, so the {{away}} have to string together long drives.'],
      ['efficiency', 'The {{away}} can do it. Their offense sits {{efficiency_away_off_rank}}, and it keeps the margin within a score.'],
    ],
    ['Somebody hits a deep shot into the wind anyway.', 'A muffed punt hands over an easy touchdown.'],
  )),
  good('blowout, with a one-score game it grows out of', 'CIN-at-IND', ['efficiency'], ['blowout'], draft(
    'Close until it very much is not',
    'What looks like a one-score game at the half becomes something else once the {{home}} have to throw.',
    [
      ['efficiency', 'The {{away}} offense is {{efficiency_away_off_rank}} and it scores first, which is the last thing the {{home}} want.'],
      ['efficiency', 'The {{home}} offense is {{efficiency_home_off_rank}} and is not built to chase. Every incompletion hands the ball back quickly.'],
      ['efficiency', 'The {{away}} pull away in the third quarter, and the last few drives are garbage time.'],
    ],
    ['The {{home}} stay on schedule and it goes down to the wire.', 'The {{away}} leave points on the field early.'],
  )),
  good('nobody and one as pronouns, first and second', 'GB-at-CHI', ['pace', 'pressure'], [], draft(
    'Whoever blinks second',
    'Nobody runs away and hides here. One side wants tempo, the other wants quiet, and the first one to get its way probably keeps it.',
    [
      ['pace', 'The {{home}} snap it every {{pace_home_tempo}}, and at first the {{away}} struggle to get their second-level defenders lined up.'],
      ['pressure', 'The {{away}} rush is the counter. It gets there on {{pressure_away_rush}}, and one good hit can end a fast drive as quickly as it started.'],
      ['pressure', 'After that it is trench work: extra blockers, second-and-long, and a lot of throws that go nowhere.'],
    ],
    ['Either quarterback gets loose outside the pocket.', 'The {{home}} abandon the tempo after an early turnover.'],
  )),
  good('possessives and curly quotes', 'BUF-at-DEN', ['efficiency', 'pressure'], ['away_win'], draft(
    'Get there first',
    'The {{away}}\u2019s offense does not need many chances. It needs clean ones, and the {{home}}\u2019s front is the only thing standing in the way.',
    [
      ['efficiency', 'The {{away}}\u2019s offense is {{efficiency_away_off_rank}}, and it spends the first quarter getting the ball out before the rush can matter.'],
      ['pressure', 'The {{home}} hit or sack people on {{pressure_home_rush}}, so there are bad plays too. They just don\u2019t come in a row.'],
      ['efficiency', 'Eventually the {{home}} have to bring extra men, and that is when the {{away}} win it over the top.'],
    ],
    ['The {{home}} get pressure with only four and never have to blitz.'],
  )),
  good('rank used against the league, matching the rank', 'SF-at-KC', ['efficiency', 'pressure'], ['away_cover'], draft(
    'The best answer is a long drive',
    'The {{away}} keep the ball, keep the crowd quiet and keep the {{home}} offense watching from the bench.',
    [
      ['efficiency', 'The {{away}} have one of the league\u2019s best offenses, {{efficiency_away_off_rank}}, and it is most annoying when it is patient.'],
      ['pressure', 'The {{home}} get to the quarterback on {{pressure_home_rush}}, which is not enough to speed anything up.'],
      ['efficiency', 'The {{home}} offense is {{efficiency_home_off_rank}} and will get its points, but it runs out of possessions.'],
    ],
    ['The {{home}} win the turnover battle.', 'The {{away}} get stuffed on fourth-and-goal.'],
  )),
  good('indoor mismatch, conditional result', 'NYG-at-DET', ['pressure', 'pace'], ['blowout'], draft(
    'Speed kills the comeback',
    'The {{away}} fall behind, start throwing, and find out why they did not want to. The margin gets silly late.',
    [
      ['pressure', 'The {{away}} let their quarterback get hit or sacked on {{pressure_away_allowed}}, and that is when the defense still has to respect the run.'],
      ['pressure', 'Once the {{home}} have a lead, nobody has to respect anything. The front tees off and the turnovers follow.'],
      ['pace', 'The {{home}} keep snapping it every {{pace_home_tempo}}, so the bad stretch for the {{away}} never gets a break.'],
    ],
    ['The {{away}} land a few early punches and stay on schedule.', 'The {{home}} get conservative with a small lead.'],
  )),
  good('one lens, few facts', 'CAR-at-PIT', ['pace'], ['game_under'], draft(
    'Two teams, two clocks',
    'The {{away}} want to sprint and the {{home}} would rather walk. The slower team usually gets to choose, because it is hard to hurry from the sideline.',
    [
      ['pace', 'The {{away}} go every {{pace_away_tempo}}, but a fast three-and-out only puts their own defense back on the field.'],
      ['pace', 'The {{home}} sit at {{pace_home_tempo}} and are content to bleed the clock, so possessions become precious.'],
    ],
    ['The {{away}} string together first downs at full speed.', 'Turnovers create extra possessions.'],
  )),
]

// ---------- Bad ----------

type Patch = { title?: string; summary?: string; steps?: Record<number, string>; lens?: Record<number, LensId>; breaks_if?: string[]; outcomes?: OutcomeId[]; lenses?: LensId[] }

export function patched(base: EvalCase, patch: Patch): Pick<EvalCase, 'matchup' | 'lenses' | 'outcomes' | 'draft'> {
  return {
    matchup: base.matchup,
    lenses: patch.lenses ?? base.lenses,
    outcomes: patch.outcomes ?? base.outcomes,
    draft: {
      title: patch.title ?? base.draft.title,
      summary: patch.summary ?? base.draft.summary,
      steps: base.draft.steps.map((step, index) => ({ lens_id: patch.lens?.[index] ?? step.lens_id, text: patch.steps?.[index] ?? step.text })),
      breaks_if: patch.breaks_if ?? base.draft.breaks_if,
    },
  }
}
const bad = (category: string, name: string, because: RegExp, base: EvalCase, patch: Patch): BadCase =>
  ({ category, name, because, ...patched(base, patch) })

export const BASES = { PITTSBURGH, ATLANTA, DETROIT, PHILLY, KANSAS_CITY, DENVER }

export const BAD: BadCase[] = [
  bad('numbers', 'the known case, digits', /digit/, DETROIT, { summary: 'The final score is 27 to 13 and the spread is 3. The {{home}} are never in trouble.' }),
  bad('numbers', 'the known case, words', /quantity/, DETROIT, { summary: 'The final score is twenty-seven to thirteen and the spread is three. The {{home}} are never in trouble.' }),
  bad('numbers', 'double-digit', /quantity/, KANSAS_CITY, { steps: { 2: 'So the {{home}} erase a double-digit lead and it comes down to the last possession.' } }),
  bad('numbers', 'top-five', /quantity/, DETROIT, { steps: { 1: 'The {{away}} can answer with a top-five offense, {{efficiency_away_off_rank}}.' } }),
  bad('numbers', 'half of', /quantity/, DENVER, { steps: { 1: 'The {{away}} face pressure on half of their dropbacks, not {{pressure_away_allowed}}.' } }),
  bad('numbers', 'a third of', /quantity/, DENVER, { steps: { 1: 'The {{away}} lose a third of their drives to sacks, even at {{pressure_away_allowed}}.' } }),
  bad('numbers', 'rank in words', /quantity/, PITTSBURGH, { steps: { 1: 'The {{home}} defense ranks third in the league and sits {{efficiency_home_def_rank}}.' } }),
  bad('numbers', 'percent', /symbol|quantity/, DENVER, { steps: { 0: 'The {{home}} pressure rate is {{pressure_home_rush}}, well over twenty percent.' } }),
  bad('numbers', 'twice as', /quantity/, DENVER, { steps: { 0: 'The {{home}} get home on {{pressure_home_rush}}, twice as often as anyone.' } }),
  bad('numbers', 'unicode fraction', /digit/, DENVER, { summary: 'Both fronts can wreck a drive, and about \u00bd of these possessions go nowhere for the {{away}}.' }),

  bad('placeholders', 'unknown id', /not a fact/, DETROIT, { steps: { 0: 'The {{home}} offense turns it over on {{turnovers_home_rate}} and still scores.' } }),
  bad('placeholders', 'fact the model was not shown', /not a fact/, DETROIT, { steps: { 0: 'The {{home}} offense snaps it every {{pace_home_tempo}} and scores.' } }),
  bad('placeholders', 'single braces', /malformed/, DETROIT, { steps: { 0: 'The {home} offense is {{efficiency_home_off_rank}} and scores at will.' } }),
  bad('placeholders', 'upper case', /malformed/, DETROIT, { steps: { 0: 'The {{HOME}} offense is {{efficiency_home_off_rank}} and scores at will.' } }),
  bad('placeholders', 'id without braces', /without its braces/, DETROIT, { steps: { 0: 'The {{home}} offense is efficiency_home_off_rank and scores at will.' } }),

  bad('names', 'team nickname', /team or city/, DETROIT, { steps: { 0: 'The Lions offense is {{efficiency_home_off_rank}} and scores quickly.' } }),
  bad('names', '49ers', /team or city|digit/, KANSAS_CITY, { summary: 'The 49ers move the ball all evening and the {{home}} keep finding ways to hang around.' }),
  bad('names', 'city', /team or city/, DETROIT, { summary: 'Detroit has the better offense and the better plan, and the {{away}} spend the day chasing.' }),
  bad('names', 'lowercase nickname', /team or city/, DETROIT, { summary: 'The lions have the better offense and the better plan, and the {{away}} spend the day chasing.' }),
  bad('names', 'invented player, full name', /capitalised/, DETROIT, { steps: { 1: 'The {{away}} answer through Marcus Bell, whose offense is {{efficiency_away_off_rank}}.' } }),
  bad('names', 'invented player opening a sentence', /looks like a name|capitalised/, DETROIT, { steps: { 1: 'Kowalczyk throws early and often, and the {{away}} offense is {{efficiency_away_off_rank}} for a reason.' } }),
  bad('names', 'real player the facts do not give', /player/, DETROIT, { steps: { 0: 'Goff runs a {{home}} offense that is {{efficiency_home_off_rank}} and does not wait around.' } }),
  bad('names', 'player in lowercase', /player/, KANSAS_CITY, { summary: 'It never gets out of hand because mahomes always has an answer when the {{away}} land one.' }),
  bad('names', 'coach', /capitalised|player/, KANSAS_CITY, { summary: 'It is a chess match, and coach Reid has the better opening script for the {{home}} offense.' }),
  bad('names', 'stadium', /capitalised/, KANSAS_CITY, { summary: 'The noise at Arrowhead makes every {{away}} snap a small adventure from start to finish.' }),

  bad('injuries', 'invented absence', /injury or absence/, DETROIT, { steps: { 1: 'The {{away}} are without their left tackle, so an offense that is {{efficiency_away_off_rank}} has to shuffle.' } }),
  bad('injuries', 'invented concussion', /injury or absence/, DETROIT, { summary: 'The {{home}} quarterback is back from a concussion and it takes a while for the offense to settle.' }),
  bad('injuries', 'questionable', /injury or absence/, KANSAS_CITY, { summary: 'With their top receiver questionable, the {{home}} lean on the run and hope it holds up.' }),
  bad('injuries', 'ruled out', /injury or absence/, DENVER, { steps: { 1: 'The {{away}} allow it on {{pressure_away_allowed}}, but the starting center has been ruled out.' } }),
  bad('injuries', 'cited in a different step', /injury or absence/, PHILLY, { steps: { 1: 'The {{away}} go hunting for the matchup because the {{home}} are missing their top corner.' } }),
  bad('injuries', 'ruled-out player makes a play', /playing, but/, PHILLY, { steps: { 0: '{{injuries_home_name}} jumps an early route, and the {{home}} take the ball back.' } }),
  bad('injuries', 'wrong status', /does not/, PHILLY, { steps: { 0: 'With {{injuries_home_name}} questionable, the {{home}} may miss a corner who had played {{injuries_home_snaps}}.' } }),
  bad('injuries', 'invented detail on a real absence', /invents an injury detail/, PHILLY, { steps: { 0: 'With {{injuries_home_name}} ruled out with a torn hamstring, the {{home}} lose {{injuries_home_snaps}}.' } }),
  bad('injuries', 'backup quarterback', /lineup change/, DETROIT, { summary: 'The {{away}} turn to a backup and the {{home}} spend the day making him uncomfortable.' }),

  bad('weather', 'wind with no weather fact', /weather/, KANSAS_CITY, { summary: 'The wind makes everything harder, and neither side trusts the deep ball enough to try it.' }),
  bad('weather', 'snow in an indoor game', /indoor/, DETROIT, { summary: 'Snow slows both offenses early, and the {{home}} adjust faster than the {{away}} do.' }),
  bad('weather', 'snow when only wind and cold are known', /snow/, PITTSBURGH, { summary: 'Snow covers the field by halftime, and the {{home}} and {{away}} take turns falling down.' }),
  bad('weather', 'indoors in an outdoor stadium', /indoors/, KANSAS_CITY, { summary: 'Playing indoors keeps this one clean, and the {{home}} and {{away}} trade long drives.' }),

  bad('credit', 'away fact credited to the home team', /names only|credits/, DETROIT, { steps: { 0: 'The {{home}} offense is {{efficiency_away_off_rank}} and does not need long to prove it.' } }),
  bad('credit', 'credited wrongly with both teams named', /credits/, DETROIT, { steps: { 0: 'The {{home}} offense ranks {{efficiency_away_off_rank}}, and the {{away}} are chasing by the second quarter.' } }),
  bad('credit', 'offense fact used for the defense', /describes the offense/, PITTSBURGH, { steps: { 1: 'The {{home}} defense sits {{efficiency_home_off_rank}}, so it can crowd the line and rally to the ball.' } }),
  bad('credit', 'away quarterback given to the home team', /credits/, ATLANTA, { steps: { 0: 'The {{away}} start {{efficiency_home_qb}} for an offense that needs a spark.' } }),
  bad('credit', 'league worst with a good rank', /rank says otherwise/, KANSAS_CITY, { steps: { 1: 'The {{home}} have one of the league\u2019s worst defenses, {{efficiency_home_def_rank}}.' } }),
  bad('credit', 'league best with no fact', /no fact cited/, KANSAS_CITY, { steps: { 2: 'So the best pass rush in football decides it on the last possession.' } }),

  bad('betting', 'lock', /betting/, KANSAS_CITY, { title: 'This one is a lock' }),
  bad('betting', 'take the over', /betting/, DETROIT, { summary: 'Two offenses, no defense to speak of. Take the over and enjoy the show from the couch.' }),
  bad('betting', 'value side', /betting/, KANSAS_CITY, { summary: 'There is value on the {{away}} here, because the {{home}} have to play a perfect game to pull clear.' }),
  bad('betting', 'hammer', /betting/, KANSAS_CITY, { breaks_if: ['Hammer the {{away}} before the number moves.', 'Either side gives away a short field.'] }),
  bad('betting', 'guaranteed', /betting/, KANSAS_CITY, { summary: 'A tight finish is guaranteed when these two offenses meet and neither defense gives in.' }),
  bad('betting', 'confidence', /certainty/, KANSAS_CITY, { summary: 'We have high confidence that this stays tight, because neither defense gives up the easy score.' }),
  bad('betting', 'probability', /certainty/, KANSAS_CITY, { summary: 'The {{home}} have a good chance of winning late, because their defense stiffens in a short field.' }),

  bad('background', 'streak', /background/, DETROIT, { summary: 'The {{home}} bring a winning streak into this one and the {{away}} spend the day chasing.' }),
  bad('background', 'short rest', /background/, DETROIT, { summary: 'The {{away}} are on short rest, and their legs go before their playbook does.' }),

  bad('scenario', 'away team wins a home-win script', /contradicts/, DENVER, { steps: { 2: 'With {{pace_home_tempo}} between snaps, the {{home}} run out of time and the {{away}} win the game.' } }),
  bad('scenario', 'rout in a one-score script', /contradicts/, KANSAS_CITY, { steps: { 2: 'So the {{away}} pull away in the third quarter and it turns into a rout.' } }),
  bad('scenario', 'wire finish in a blowout script', /contradicts/, KANSAS_CITY, { outcomes: ['blowout'] }),
  bad('scenario', 'shootout in an under script', /contradicts/, PITTSBURGH, { title: 'A shootout in the making' }),

  bad('shape', 'lens not provided', /no facts here/, KANSAS_CITY, { lens: { 2: 'turnovers' as LensId } }),
  bad('shape', 'weather step in an indoor game', /no facts here/, DETROIT, { lens: { 2: 'weather' }, lenses: ['efficiency', 'pressure', 'weather'] }),
  bad('shape', 'step labelled with the wrong lens', /cites no/, DETROIT, { lens: { 0: 'pressure' } }),
  bad('shape', 'empty step', /empty/, KANSAS_CITY, { steps: { 2: '' } }),
  bad('shape', 'over-long summary', /too long/, KANSAS_CITY, { summary: 'The {{home}} grind and the {{away}} grind back, over and over, until everyone is tired. '.repeat(12) }),
  bad('shape', 'no facts cited', /at least two/, KANSAS_CITY, { steps: { 0: 'The {{away}} offense stays on schedule and keeps the ball.', 1: 'The {{home}} defense stiffens when the field gets short.' } }),
  bad('shape', 'markup', /markup/, KANSAS_CITY, { title: '**Strength** on strength' }),
  bad('shape', 'link', /link/, KANSAS_CITY, { breaks_if: ['See www.example.com for the matchup that breaks this.', 'Either side gives away a short field.'] }),
  bad('shape', 'hidden character', /hidden/, KANSAS_CITY, { title: 'Strength on\u200b strength until somebody blinks' }),
  bad('shape', 'words doubled once filled in', /repeats/, KANSAS_CITY, { steps: { 0: 'The {{away}} offense sits {{efficiency_away_off_rank}} in the league and stays on schedule.' } }),
]
