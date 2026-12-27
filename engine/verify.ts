import type { Fact, StoryDraft } from '@/engine/contracts'
import {
  PLACEHOLDER, citedIds, renderText, storyFacts, storyFindings, storyValues, type StoryInput,
} from '@/engine/story'
import { NFL_TEAM_CODES, getTeamDisplayName } from '@/lib/nfl/teams'

// Checks a draft before any value is filled in. A rejection costs one retry, so
// each rule names the football phrases it must let through.
//
// What code can settle: digits, quantities, names, placeholders, and claims
// about injuries, weather, betting or the market that no cited fact supports.
//
// What it cannot settle (known gaps, see engine/evals/attacks.ts for examples and rates):
// - Invented causes and traits with no name or number: "their tackles have been
//   beaten inside all year" reads the same as a fair inference. Only a person,
//   or a second model, can tell.
// - Overselling a real fact: "simply overwhelms people" beside a rank of 24th.
//   Only league-wide claims and a short list of adjectives are compared with it.
// - A fact credited to the wrong team when both teams are named in the field and
//   the sentence does not use one of the direct patterns below.
// - A lone invented surname opening a sentence when it is also a common word or
//   ends like one ("Young throws", "Manning steps up" if not on the list).
// - Contradicting the chosen scenario in words the patterns do not list.

export type Verdict = { ok: true } | { ok: false; problems: string[] }

const LIMITS = {
  title: [4, 90], summary: [40, 700], step: [25, 450], break: [12, 260],
  steps: [2, 5], breaks: [1, 4],
} as const

type Field = {
  name: string
  kind: 'title' | 'summary' | 'step' | 'break'
  raw: string
  lens?: string
  cited: Fact[]
  /** Placeholders become @home, @away and #zqa, #zqb... so word rules cannot match an id. */
  text: string
  sentences: string[]
}

type Context = StoryInput & { facts: Fact[]; byToken: Map<string, Fact>; storyCites: Fact[] }

const any = (...parts: string[]) => new RegExp(parts.map(part => `(?:${part})`).join('|'), 'gi')
const find = (text: string, pattern: RegExp): string | null =>
  text.match(new RegExp(pattern.source, pattern.flags.replace('g', '')))?.[0].trim() ?? null
const strip = (text: string, pattern: RegExp) => text.replace(pattern, ' ~ ')
const quote = (text: string) => `"${text.replace(/#zq[a-z]+/g, '{{fact}}').replace(/@(home|away)/g, '{{$1}}').slice(0, 60)}"`

// ---------- Numbers ----------

const CARDINAL = 'zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ]?(?:one|two|three|four|five|six|seven|eight|nine|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth))?|hundreds?|thousands?|millions?|billions?|dozens?|umpteen'
const ORDINAL = 'fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|thirtieth|hundredth'

// Football English that uses number words without stating a quantity.
const NUMBER_PHRASES = any(
  // downs, quarters, halves
  String.raw`\b(?:third|fourth)[- ]and[- ](?:long|short|medium|manageable|goal|inches|forever|a mile|extra|very long|a few|a couple|a yard|a lot|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b`,
  String.raw`\b(?:third|fourth)[- ](?:downs?|quarters?|phase|level|read|option|window|receiver|wideout|corner|cornerback|safety|linebacker|rusher|defender|blocker)\b`,
  String.raw`\b(?:on|every|each|convert|converting|faces?|facing|until|and|or|than) (?:third|fourth)\b(?! (?:in|of|among|overall|best|worst|straight|time)\b)(?!-)`,
  String.raw`\b(?:in|into|by|through|during|entering|early|late|before|after|starts?|opens?|midway through) the (?:third|fourth)\b(?! (?:of|in|among|best|worst|straight|time)\b)(?!-)`,
  String.raw`\bfifth (?:defensive back|rusher|defender|blocker|quarter)\b`,
  String.raw`\b(?:first|second|either|each|whole|entire|opening|other|closing|full|one|front|back|same|every)[- ]half\b(?! of (?:their|its|his|all|those|these|the (?:time|snaps|plays|drives|dropbacks|passes))\b)`,
  String.raw`\b(?:by|at|after|before|until|near|out of|into) the half\b(?! of)`,
  String.raw`\b(?:own|@home(?:'s?)?|@away(?:'s?)?) half\b(?! of)`,
  String.raw`\bin half\b`, String.raw`\bhalf the (?:field|battle)\b`,
  String.raw`\bhalf[- ]?a[- ](?:step|second|beat|count|yard)\b`, String.raw`\bhalf[- ](?:field|step|beat|second|back|slide|speed|roll)s?\b`,
  String.raw`\b(?:for|through|after|over|all|across|the first|play) (?:two|three|four) quarters\b(?! of (?!football))`,
  // schemes and counts of men
  String.raw`\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven)[- ](?:man|men|step|down|high|deep|wide|gap|way|minute|technique|back|receiver|tight[- ]end|score|possession|deep-safety)s?\b(?! (?:sacks?|wins?|losses|points?)\b)`,
  String.raw`\bthree-point stance\b`, String.raw`\bthree[- ]and[- ]outs?\b`,
  String.raw`\b(?:two|three|four|five) (?:tight ends|receivers|wideouts|safeties|running backs|backs|down linemen|linebackers|high safeties|deep safeties|levels|phases|downs|corners|rushers|defenders|blockers)\b(?! (?:out|down|short|are out|ruled)\b)`,
  String.raw`\bcover[- ](?:zero|one|two|three|four|six)\b`,
  String.raw`\b(?:front|back) (?:three|four|five|six|seven|eight)\b`,
  String.raw`\b(?:seven|eight|nine)(?: defenders| men| bodies)? in the box\b`,
  String.raw`\b(?:ten|eleven|twelve|thirteen|twenty-one) personnel\b`,
  String.raw`\b(?:five|six|seven|eight)(?: men| defenders)? in (?:coverage|protection)\b`,
  String.raw`\ball (?:eleven|four downs|three levels|three phases|four quarters)\b`,
  String.raw`\bpick[- ]six(?:es)?\b`, String.raw`\bzero[- ](?:blitz(?:es)?|sum)\b`, String.raw`\bzero in\b`, String.raw`\bnine routes?\b`,
  String.raw`\b(?:rush(?:es|ing)?|drop(?:s|ping)?|send(?:s|ing)?|with|bring(?:s|ing)?)(?: just| only)? (?:three|four|five|six|seven|eight)(?=[,.;:!?]|$| (?:and|into|at|from|or|to|because|without|behind|in|on|while|means|instead|when|if)\b)`,
  // the two teams, two things
  String.raw`\b(?:the|these|those|between|any) two\b(?![- ](?:points?|percent|touchdowns?|wins?|loss|losses|sacks?|yards?|turnovers?|interceptions?|games?|scores?|field)\b)`,
  String.raw`\btwo (?:teams|sides|offenses|defenses|lines|quarterbacks|units|styles|things|different|ways|fronts|clubs|bad|good|problems|plans|clocks|halves|speeds|paths|answers|choices|options|schedules|stories|minds|tempos|approaches|ideas|kinds|versions)\b`,
  String.raw`\b(?:drive|play|stop|throw|shot|run|time|first down|score|turnover|penalty|blitz|snap|step) or two\b`,
  String.raw`\bon all fours\b`,
)

const NUMBERS = any(
  String.raw`\b(?:${CARDINAL})\b`, String.raw`\b(?:${ORDINAL})s?\b`, String.raw`\b(?:thirds?|fourths?|half)\b`,
  String.raw`\b(?:single|double|triple)[- ]?digits?\b`,
  String.raw`\b(?:a|one|last|final|first|three)[- ]quarters? of (?!(?:football|the game|play)\b)`,
  String.raw`\bquarter of (?:their|its|his|all|the (?:time|snaps|plays|drives|dropbacks|passes))\b`,
  String.raw`\b(?:twice|triple|double|quadruple)(?: as\b| the (?:rate|number|sacks|yards|points|league|average|pressure)\b)`, String.raw`\btwice (?:a|per) (?:game|drive|quarter|half|week)\b`,
  String.raw`\b(?:two|three|four|ten|hundred|many)fold\b`,
  String.raw`(?<!(?:high|low|higher|lower)[- ])\b(?:percent|percentage|percentile)\b`,
  String.raw`\baverag(?:e|es|ing) (?:a|an|nearly|almost|over|more|just)\b`, String.raw`\bper game\b`, String.raw`\bnumber one\b`, String.raw`\bno\. ?one\b`, String.raw`\bone (?:point|percent|yard|hundred|thousand|of every|out of|in every)\b`, String.raw`\bone in (?=~)`,
  String.raw`\b(?:rank(?:s|ed|ing)?|rated|sits?|sitting|finish(?:es|ed)?|come in|comes in|are|is) (?:dead )?(?:first|second|last) (?:in|among|overall)\b`,
  String.raw`\b(?:first|second) (?:in|among) (?:the (?:league|nfl|conference|division)|football|epa|scoring|offense|defense|pressure|all)\b`,
  String.raw`\b(?:first|second)[- ](?:best|worst|ranked|rated|fastest|slowest|highest|lowest|most|fewest|overall)\b`,
  String.raw`\b(?:first|second)(?:-| )(?:straight|consecutive)\b`,
)

function checkNumbers({ text: written, raw, cited }: Field): string[] {
  const problems: string[] = []
  const bare = raw.replace(PLACEHOLDER, ' ').normalize('NFKC')
  const digits = bare.match(/\S*\p{N}\S*/u)?.[0]
  if (digits) problems.push(`types a digit (${quote(digits)}); cite a fact instead`)
  const symbol = bare.match(/[%$°+]/)?.[0]
  if (symbol) problems.push(`types the symbol ${symbol}`)
  // Recent form is measured over four games, so saying so is a fact when that fact is cited here.
  const text = cited.some(fact => fact.id.endsWith('_recent')) ? written.replace(/\b(?:last|past) four games\b/gi, ' ~ ') : written
  const word = find(strip(text, NUMBER_PHRASES), NUMBERS)
  if (word) problems.push(`states a quantity in words (${quote(word)}); cite a fact or drop it`)
  return problems
}

// ---------- Names ----------

const CAPITALS_ALLOWED = new Set(['I', "I'm", "I'd", "I'll", "I've", 'EPA', 'NFL', 'QB', 'QBs', 'RPO', 'RPOs', 'OK', 'TV'])

// "the bears" is a team; "bears down on the pocket" is not.
const COMMON_NICKNAMES = new Set(['bears', 'bills', 'giants', 'jets', 'lions', 'browns', 'saints', 'rams', 'chiefs', 'cowboys', 'chargers', 'raiders', 'eagles', 'dolphins', 'cardinals', 'titans', 'panthers', 'ravens', 'falcons'])
const NAMES = NFL_TEAM_CODES.map(code => getTeamDisplayName(code))
const NICKNAMES = NAMES.map(name => name.split(' ').at(-1)!.toLowerCase())
const PLACES = [...new Set(NAMES.map(name => name.split(' ').slice(0, -1).join(' ').toLowerCase()))]
const TEAM_WORDS = any(
  String.raw`\b(?:${PLACES.join('|')}|philly|vegas|tampa|cincy|indy|nola|jax|frisco)\b`,
  String.raw`\b(?:${NICKNAMES.filter(name => !COMMON_NICKNAMES.has(name)).join('|')}|niners|bucs|jags)\b`,
  String.raw`\bthe (?:${[...COMMON_NICKNAMES].join('|')}|fins|pats|birds|pack|bolts|'?boys)\b`,
)
const TEAM_CAPITALS = new Set([...NICKNAMES, ...PLACES.flatMap(place => place.split(' ')).filter(word => word !== 'new'), 'niners', 'bucs', 'jags', 'pats', 'philly', 'vegas'])

// Famous names that are not words, so a lone or lowercase use is still caught.
const FAMOUS = any(String.raw`\b(?:mahomes|kelce|burrow|stafford|prescott|herbert|lamar|barkley|mccaffrey|jefferson|parsons|watt|garrett|bosa|donald|manning|brady|rodgers|purdy|goff|stroud|nacua|achane|tagovailoa|kittle|metcalf|lamb|gibbs|hurts|allen|jackson|henry|daniels|lawrence|darnold|mayfield|nix|murray|wilson|adams|belichick|reid|shanahan|mcvay|tomlin|harbaugh|sirianni)(?='s|\b)`)
const FAMOUS_COMMON = new Set(['lamb', 'hurts', 'donald', 'nix'])
// Surnames in the game file that are ordinary words in lowercase.
const WORD_SURNAMES = new Set(['love', 'young', 'ward', 'brown', 'white', 'green', 'black', 'hill', 'hall', 'fields', 'rivers', 'hunt', 'wells', 'banks', 'price', 'field', 'long', 'short', 'strong', 'cross', 'means', 'key', 'power', 'wills', 'gay', 'best', 'rush', 'stone', 'day', 'may', 'cook', 'baker', 'carter', 'hunter', 'walker', 'golden', 'little', 'speed', 'street', 'hand', 'hands', 'bush', 'waller', 'nix', 'dell', 'woods', 'pace', 'chase', 'waddle', 'pickens', 'burns', 'sweat', 'burden', 'pearce', 'milton', 'post', 'early', 'moss', 'burks', 'battle', 'barton', 'house', 'hooker', 'cash', 'sample', 'bell', 'reader', 'freeman', 'swift', 'line', 'worthy', 'turner', 'heard', 'said'])

// Words that can open a sentence or sit in a title-case title. A capitalised
// word outside this list is treated as a possible name.
const COMMON_WORDS = new Set(`
a about above across add after again against ahead air all almost along already also although always among an and another any anybody anyone anything are around as at away
back balance ball balls bad because become becomes been before behind being below beneath better between beyond big blitz blitzes blitzing block blockers blocking blocks both bottom box break breaks breakdown breakdowns bring brings but by burn burst
call calls can cannot can't catch catches chain chains change changes chase checkdown checkdowns chunk clean clock close cold come comes control conversion conversions convert converts corner corners could count counters cover coverage coverages cracks crossers crowd cushion cut cutbacks
dead death deep defend defender defenders defense defenses defensive did different do does doesn't don't done double doubt down downfield downs draws drag drain drive drives drop dropbacks drops dry during
each early edge edges either else empty end ends enough error errors even eventually ever every everybody everyone everything exchange execution explosive explosives extra
fade fail fall falls far fast fatigue favor feed few field fight film find finds finish first fits flag flags flat flow follow football for force forced forces form four fourth free fresh from front fronts full fumble fumbles further
game gain gains gap gaps get gets getting give gives giveaways go goal goes good grind grinding ground gun
half halfway halftime hand hands hard has have having he head heavy help hence her here high his hit hits hold holding holds home hook how however huddle hurried hurry
i if ignore in inside instead into interception interceptions is isn't it it's its
just keep keeping keeps key kick kicks kicker kickers kickoff kill
large last late later lead leads leaks least leave leaves leaving left less let lets let's leverage life light like line linebackers linemen lines little load long longer look looks loose lose loses losing loss lot low lower luck
made make makes making man many margin matchup matchups may maybe mean means meanwhile meet men middle might miss missed misses mistakes moment momentum more most motion mount move moves much muddy must my
narrow near nearly neither neutral never new next nickel night no nobody none noise nor not nothing now nowhere
of off offense offenses offensive often old on once one only open opening opens opponents or other others our out outside over own
pace pass passer passers passes passing past patience patient penalties penalty perhaps pick picks piece plan play plays playbook plenty pocket pockets points poor position possession possessions power press pressure pressures price problem problems protect protection protections pull pulling punish punt punts punting push put puts
quarter quarterback quarterbacks quarters quick quicker quiet quite
range rather read reads ready real receiver receivers red relief repeat rest rhythm right river road room route routes run runner runners running runs rush rushers rushes rushing
sack sacks safe safeties safety same scheme score scores scoring scramble scrambles screen screens script second seconds sell send series set sets settle seven several shape she short shorter shot shots should show shrink side sideline sidelines sides simple simply since six slant slants slot slow slower small smart snap snaps so solid some somebody someone something somewhere soon space special speed spells split spread stack stacked stacking stall stalled stalls stand start starting starts stay staying stays step steps stick still stop stops stopping straight strain stress stretch strike strikes strip strong stubborn stuck stuffed success such sudden suddenly sure sustained swing
tackle tackles take takeaways takes taking tale talent team teams tempo ten than thanks that that's the their them then there there's these they they're thin things third this those though three through throw throwing throws thus tight tilt time timing tired to together too took top toss touchdown touchdowns touches tough toward trade traffic trap trench trenches trouble true trust try turn turnover turnovers turns two
under underneath unless until up upfield upset us use
versus very volume wait waiting walk wall want war watch way we wear wears week weight well went were what whatever when whenever where wherever whether which while white who whoever whole whose why wide will win window windows wind winning wins with within without won't work works would wrong
yards yet you your zone zones
airing asking attack attacks backs bend bending better beware big-play bleed bleeding body boring bodies brute busted chaos chasing choke cloud clouds collapse comfort comfortable cost costs crack creep crumbles danger deficit depth desperate dictate dink dirt discipline disguise dominate dominates downhill duel dull dam drought early-down easy efficiency escape eyes fear feet fewer finally fire flood fog freedom funnel fuel game-long garbage gas gone grass gravity green grip gusts guts handoffs heat heavyweight hole holes home-run hunting hurry-up ice impatient inches isolation jailbreak kicking knives ladder lanes lean leaning legs lid living lights-out line-of-scrimmage lonely loaded march method misdirection mismatch mismatches missing mud music nasty need needs nerves off-schedule on-schedule option options over-the-top paper parade passive patchwork play-action playmakers pound pounding points-per-play pre-snap quicksand quick-game race rain red-zone reset resistance rope rock roll rollouts rubber ruled runway rust scoreboard scorers second-half separation shootout shovel siege silent sink sitting sixty sky slog slugfest smoke snow squeeze squeezed stagnant statement stale starved starve steady storm street strength suffocate survive swallow swamp sweat swamped tax test tests thread tick ticking timeouts track trading trailing trenchwork tug turf under-center uphill versus vice vise volatile wall-to-wall wave waves weak weakness weather wheel wheels winter wreck yardage year zero
leaky porous stout solid expected both parts neither either extra shorter longer points possessions
again's back's defense's offense's quarterback's rush's game's front's line's pocket's clock's nobody's everybody's what's here's who's one's team's coverage's ball's he's she's you're we're they've you'll they'll it'll isn't aren't won't wouldn't couldn't shouldn't hasn't haven't
altogether defensively offensively ultimately tackling turning blitz-happy sustaining chipping checking dumping
`.split(/\s+/).filter(Boolean))

const VERBISH = /^(?:is|was|are|were|has|had|have|can|will|could|would|should|may|might|does|did|and|gets?|goes|[a-z]{3,}(?:s|ed))$/

const isCommon = (word: string) => {
  const lower = word.toLowerCase()
  return COMMON_WORDS.has(lower)
    || lower.includes('-') && lower.split('-').every(part => COMMON_WORDS.has(part) || /(?:ing|ed|ly|er)$/.test(part))
    || lower.endsWith("'s") && COMMON_WORDS.has(lower.slice(0, -2))
}

function knownSurnames({ game }: Context): RegExp | null {
  const people = [game.home, game.away].flatMap(side => [side.quarterback?.name, ...side.injuries.map(entry => entry.player), side.lead_back?.player, side.lead_back?.next?.player])
  const surnames = people
    .flatMap(name => name?.toLowerCase().replace(/\s+(?:jr\.?|sr\.?|i{2,3}|iv|v)$/, '').split(/\s+/).slice(1) ?? [])
    .filter(name => name.length > 3 && !WORD_SURNAMES.has(name) && !COMMON_WORDS.has(name))
    .map(name => name.replace(/[^\p{L}'-]/gu, ''))
  return surnames.length ? any(String.raw`\b(?:${[...new Set(surnames)].join('|')})\b`) : null
}

function checkNames(field: Field, context: Context): string[] {
  const team = find(field.text, TEAM_WORDS)
  if (team) return [`names a team or city (${quote(team)}); use {{home}} or {{away}}`]

  const known = knownSurnames(context)
  const player = (known && find(field.text, known))
    ?? [...field.text.matchAll(FAMOUS)].map(match => match[0]).find(name => /^[A-Z]/.test(name) || !FAMOUS_COMMON.has(name.toLowerCase()))
  if (player) return [`names a player or coach (${quote(player)}); only a fact can supply a name`]

  const seenLowercase = new Set(field.text.match(/(?<![\p{L}@#'-])[a-z][a-z'-]+/gu) ?? [])
  for (const sentence of field.sentences) {
    const words = [...sentence.matchAll(/[@#]?[\p{L}][\p{L}'-]*/gu)]
    for (const [index, match] of words.entries()) {
      const word = match[0].replace(/^['-]+|['-]+$/g, '')
      if (!/\p{Lu}/u.test(word) || CAPITALS_ALLOWED.has(word) || CAPITALS_ALLOWED.has(word.split('-')[0]) && !/\p{Lu}/u.test(word.split('-').slice(1).join())) continue
      const before = sentence.slice(0, match.index)
      const opens = index === 0 || /[:?!]["(]?\s*$/.test(before)
      if (TEAM_CAPITALS.has(word.toLowerCase().replace(/'s$/, ''))) return [`names a team or city (${quote(word)}); use {{home}} or {{away}}`]
      if (!opens) {
        // A title in title case is a style slip, not a name, if every word is ordinary.
        if (field.kind === 'title' && isCommon(word)) continue
        return [`has a capitalised word mid-sentence (${quote(word)}); no names, and use sentence case`]
      }
      const next = words[index + 1]?.[0] ?? ''
      const nameLike = /'s$/.test(word) || VERBISH.test(next)
      // "Punters have", "Conditions are": a plural noun, not a surname.
      const plural = /[a-z]s$/.test(word) && /^(?:are|were|have|can|will|could|would|should|may|might|and)$/.test(next)
      if (nameLike && !plural && !isCommon(word) && !seenLowercase.has(word.toLowerCase()) && !/(?:ing|ly|tion|ness|ment)(?:'s)?$/i.test(word)) {
        return [`opens a sentence with what looks like a name (${quote(word)}); start with a different word`]
      }
      if (word.length > 2 && word === word.toUpperCase()) return [`has a word in capitals (${quote(word)})`]
    }
  }
  return []
}

// ---------- Placeholders and plain text ----------

function checkMarkup({ raw }: Field, known: Set<string>): string[] {
  const problems: string[] = []
  for (const match of raw.matchAll(PLACEHOLDER)) {
    if (!known.has(match[1])) problems.push(`uses {{${match[1].slice(0, 40)}}}, which is not a fact you were given`)
  }
  const bare = raw.replace(PLACEHOLDER, ' ')
  if (/[{}]/.test(bare)) problems.push('has a malformed placeholder; write {{fact_id}} exactly')
  // eslint-disable-next-line no-control-regex
  else if (/[\u0000-\u001f\u007f-\u009f]|\p{Cf}|\p{Co}|\p{Cs}/u.test(bare)) problems.push('has a line break or hidden character; write one plain line')
  else if (/https?:|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|gov)\b/i.test(bare)) problems.push('has a link')
  else if (/[a-z]_[a-z]/i.test(bare)) problems.push('types a fact id without its braces')
  else if (/[<>*`#_|~[\]\\@^=]|^\s*[-•]\s|\p{Extended_Pictographic}/u.test(bare)) problems.push('has markup or a symbol; use plain text')
  else if (/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(bare)) problems.push('has non-English letters')
  return problems
}

// ---------- Which team a fact belongs to ----------

const isPerson = (fact: Fact) => !/\d/.test(fact.text) && /^\p{Lu}\S*(?: \S+)* \p{Lu}[\p{L}.'\u2019-]+$/u.test(fact.text)

const VERB_LINK = "(?:is|are|ranks?|sits?|sitting|owns?|has|have|gets?|comes?|posts?|allows?|hits?|sacks?|brings?|carr(?:y|ies)|runs?|snaps?|plays?|protects?|with|at)"

function checkTeams(field: Field, { game, byToken }: Context): string[] {
  const sideOf = (fact: Fact) => fact.team === game.game.home_team ? 'home' : fact.team === game.game.away_team ? 'away' : null
  const aliases = { home: /@home|\bhome (?:team|side|offense|defense|attack|ground game|passing game|run|rush|line|front)\b|\bhosts\b/, away: /@away|\b(?:road|visiting) (?:team|side|offense|defense|attack|ground game|passing game|run|rush|line|front)\b|\bvisitors\b/ }
  const mentions = (side: 'home' | 'away') => aliases[side].test(field.text)
    || [...byToken].some(([token, fact]) => field.text.includes(token) && isPerson(fact) && sideOf(fact) === side)

  for (const [token, fact] of byToken) {
    if (!field.text.includes(token)) continue
    const own = sideOf(fact)
    if (!own) continue
    const other = own === 'home' ? 'away' : 'home'
    const wrong = `credits {{${fact.id}}} to {{${other}}}, but it describes {{${own}}}`

    // "the {{other}} [pass rush] sits {{fact}}", with nobody else named between.
    const filler = String.raw`(?: (?!(?:against|facing|versus|into|over|past|through|from|by|meet|off|when|where|because|while|and|but|that|who|which)\b)[a-z'-]+)`
    const direct = new RegExp(String.raw`@${other}(?:'s?)?${filler}{0,4} ${VERB_LINK}${filler}{0,3},? ${token}\b`)
    const title = new RegExp(String.raw`@${other}(?:'s?)? (?:starter|quarterback|passer|back|receiver|tackle|corner|safety|linebacker) ${token}\b`)
    const facesIt = /\b(?:to (?:deal|contend|handle|solve|beat|block|face)|problem|trouble|across from)\b/.test(field.text)
    if (title.test(field.text) || (isPerson(fact) ? new RegExp(String.raw`@${other} (?:have|start|turn to|hand the ball to|lose|are without|without) ${token}\b`) : direct).test(field.text) && !facesIt) return [wrong]
    // "At {{fact}}, the {{other}} offense..." and "the {{other}} have an offense that is {{fact}}"
    if (!isPerson(fact) && new RegExp(String.raw`(?:^|[.!?] )(?:At|Ranked|Sitting) ${token}, the @${other} (?:offense|defense|are|have|line|front|rush)\b|@${other} (?:bring|have|own|field|run) (?:a|an|the)(?: [a-z-]+){1,2} that(?:'s| is| ranks| sits| comes in) ${token}\b`).test(field.text)) return [wrong]

    // Only the other team is named anywhere in the field. A player's name is
    // clear by itself, so "the {{home}} chase {{away_qb}}" is fine.
    if (!isPerson(fact) && mentions(other) && !mentions(own)) return [`cites {{${fact.id}}}, a fact about {{${own}}}, but names only {{${other}}}`]

    // "the {{own}} offense sits {{defense fact}}"
    const unit = /\boffense\b/i.test(fact.label) ? 'offense' : /\bdefense\b/i.test(fact.label) ? 'defense' : null
    const swapped = unit === 'offense' ? 'defense' : 'offense'
    if (unit && !new RegExp(`\\b${swapped}\\b`, 'i').test(fact.label)
      && new RegExp(String.raw`@${own}(?:'s?)? (?:[a-z-]+ )?${swapped}(?: [a-z'-]+)? ${VERB_LINK}${filler}{0,3} ${token}\b`).test(field.text)) {
      return [`uses {{${fact.id}}} for the ${swapped}, but it describes the ${unit}`]
    }
  }
  return []
}

const LEAGUE_CLAIM = any(
  String.raw`\bleague[- ](?:best|leading|worst|average)\b`, String.raw`\bleague's (?:very )?(?:best|worst|top|stingiest|fastest|slowest|(?:most|least) [a-z-]+)\b`,
  String.raw`\b(?:best|worst|fastest|slowest|stingiest|(?:most|least) [a-z-]+)(?: [a-z'-]+){0,4} (?:in|of) (?:the league|the nfl|football)\b`,
  String.raw`\b(?:best|worst)(?: [a-z'-]+){0,3} (?:anywhere|around|in the business|in the sport|in the conference|in the division)\b`,
  String.raw`\branked\b`, String.raw`\blead(?:s|ing)? the (?:league|nfl|conference|division)\b`, String.raw`\b(?:top|bottom|upper|lower)[- ]tier\b`, String.raw`\belite\b`,
)

function checkRanking(field: Field, { byToken }: Context): string[] {
  for (const sentence of field.sentences) {
    const claim = find(sentence, LEAGUE_CLAIM)
    if (!claim) continue
    const cited = [...byToken].filter(([token]) => sentence.includes(token)).map(([, fact]) => fact)
    if (cited.length === 0) return [`makes a league-wide claim (${quote(claim)}) with no fact cited in that sentence`]
    const ranks = cited.map(fact => fact.text.match(/^(?:about )?(\d+)(?:st|nd|rd|th) in the league/)?.[1]).filter(Boolean).map(Number)
    const good = /best|top|upper|elite|stingiest|leading|leads? the/i.test(claim)
    const bad = /worst|bottom|lower/i.test(claim)
    if (ranks.length && (good && ranks.every(rank => rank > 16) || bad && ranks.every(rank => rank <= 16))) return [`says ${quote(claim)}, but the cited rank says otherwise`]
  }
  return checkAdjective(field, byToken)
}

// "a leaky {{home}} run defense" in a title or summary, where the story's own
// facts rank that unit well. Checked without a citation in the sentence.
function checkLabel(field: Field, { game, facts }: Context): string[] {
  for (const match of field.text.matchAll(/\b(leaky|porous|soft|weak|dreadful|awful|terrible|woeful|poor) @(home|away)(?:'s?)? (?:(run|pass) )?(offense|defense)\b/gi)) {
    const id = `efficiency_${match[2]}_${match[3] ? `${match[3].toLowerCase()}_` : ''}${match[4].toLowerCase()}`
    const fact = facts.find(entry => entry.id === id && entry.team === (match[2] === 'home' ? game.game.home_team : game.game.away_team))
    if (fact && Number.parseInt(fact.text, 10) <= 12) return [`says ${quote(match[1])} about a unit whose rank is good`]
  }
  return []
}

// "a dreadful defense, {{4th in the league}}": the adjective and the rank disagree.
function checkAdjective(field: Field, byToken: Map<string, Fact>): string[] {
  for (const sentence of field.sentences) {
    const cited = [...byToken].filter(([token]) => sentence.includes(token)).map(([, fact]) => fact)
    if (cited.length !== 1) continue
    const rank = Number(cited[0].text.match(/^(?:about )?(\d+)(?:st|nd|rd|th) in the league/)?.[1])
    const match = sentence.match(/\b(?:(dreadful|awful|terrible|porous|leaky|woeful|bad|poor|weak|struggling|shaky)|(stout|dominant|great|excellent|stingy|terrific|strong|powerful|superb)) (?:[a-z-]+ )?(offense|defense)\b/i)
    if (!rank || !match || !cited[0].label.toLowerCase().includes(match[3].toLowerCase())) continue
    if (match[1] ? rank <= 12 : rank >= 21) return [`says ${quote(match[0])}, but the cited rank says otherwise`]
  }
  return []
}

// ---------- Injuries and availability ----------

const NOT_INJURY = any(
  String.raw`\bquestionable (?:decisions?|calls?|throws?|choices?|play|plays|reads?|footing|snap|spot|whistle)\b`, String.raw`\bdoubtful that\b`,
  String.raw`\bhealthy (?:dose|lead|gain|gains|cushion|diet|mix|margin|share|amount|respect|clip|number|helping)\b`,
  String.raw`\breturn(?:s|ed|ing)? (?:to (?:form|the (?:run|ground|pass|air|well|same))|game|yards|yardage|man|unit|lanes?|touchdown)\b`,
  String.raw`\b(?:punt|kick|kickoff|good|big|long|in) returns?\b`, String.raw`\breturners?\b`, String.raw`\bdiminishing returns\b`,
  String.raw`\b(?:take|takes|taking) a knee\b`, String.raw`\bbackup plans?\b`, String.raw`\bankle tackles?\b`,
  String.raw`\bout (?:of|in|to|there|on|front|wide|ahead|into|over|for (?:the )?(?:a )?(?:pass|passes|route|routes|run))\b(?! (?:the )?(?:lineup|action|season|injury|the game))`,
)
const HARD_INJURY = any(
  String.raw`\binjur(?:y|ies|ed|ing)\b`, String.raw`\b(?:is|are|was|were|get|gets|got|getting|playing) hurt\b`, String.raw`\bbanged[- ]up\b`, String.raw`\bhobbled\b`, String.raw`\bgimpy\b`, String.raw`\bunavailable\b`, String.raw`\b(?:not|won't|can't) (?:suit up|dress|be available|play today|play tonight)\b`, String.raw`\b(?:bad|sore|tight|balky|tweaked|stiff) (?:back|shoulder|hip|elbow|wrist|hand|foot|toe|leg|neck|wheel)\b(?! (?:side|foot forward))`,
  String.raw`\bthin (?:at|along) (?:the )?(?:line|corner|cornerback|safety|tackle|guard|center|linebacker|receiver|tight end|edge|running back)\b`, String.raw`\bnursing\b`, String.raw`\bailing\b`, String.raw`\blimp(?:s|ing|ed)?\b`,
  String.raw`\bsidelined\b`, String.raw`\binactives?\b`, String.raw`\bquestionable\b`, String.raw`\bdoubtful\b`, String.raw`\bshelved\b`, String.raw`\bday-to-day\b`,
  String.raw`\b(?:concussions?|concussed|hamstrings?|achilles|acl|mcl|groin|calf|quad|ribs?|pectoral|surgery|ankles?|knees?|illness|flu|protocol|sprain(?:ed)?|torn)\b`,
  String.raw`\b(?:injured reserve|practice report|game-time decision|did not practice|limited in practice|full participant)\b`,
  String.raw`\b(?:ruled|listed|declared|sits?|sitting|held|scratched) out\b`, String.raw`\b(?:is|are|be|remains?|being|still) (?:still |likely |now |already )?out\b(?! (?:of|there|in|on|to|front|wide|~))`, String.raw`#zq[a-z]+ (?:is |are |being )?out\b(?! of the pocket)`,
  String.raw`\bout (?:for the (?:season|game|year)|of the lineup|of action|indefinitely)\b`, String.raw`\bmiss(?:es|ing)? (?:the game|time|this one|games)\b`,
  String.raw`\b(?:without|missing|minus|lose|losing|lost|down|absence of|loss of) (?:(?:a|an|the|their|its|both|his|several|some|multiple|key) )?(?:(?:top|best|star|starting|key|lead|regular|left|right|projected|usual|first-choice) )*(?:starters?|tackles?|guards?|center|corners?|cornerbacks?|safet(?:y|ies)|linebackers?|receivers?|wideouts?|tight ends?|edge rushers?|pass rushers?|linem[ae]n|running backs?|quarterback|passer|bodies)\b(?! (?:for loss|coverage|help|in (?:coverage|space|traffic)|on (?:the|a) play|downfield|over|box))`,
  String.raw`\bwalking boot\b`, String.raw`\bsit(?:s|ting)? (?:this one|it) out\b`, String.raw`\bshort-?handed\b`, String.raw`\bdepleted\b`, String.raw`\babsences?\b`, String.raw`\bpatchwork\b`, String.raw`\bmakeshift\b`,
  String.raw`\breturn(?:s|ing|ed)? (?:from|of (?:a|the|their|its)|to (?:the lineup|practice|action|the field))\b`, String.raw`\bback (?:from (?:(?:a|an|the|his|their) )?(?:[a-z]+ )?(?:injury|surgery|suspension)|in the lineup|in action|healthy)\b`, String.raw`\b(?:un|fully |finally |gets? |are |is |not |if )healthy\b`,
  String.raw`\b(?:suspended|suspension|benched|holdout)\b`,
)
const QB_CHANGE = any(
  String.raw`\bback-?up\b`, String.raw`\b(?:second|third)[- ]string(?:er)?\b`, String.raw`\bfill-?in\b`, String.raw`\breplacements?\b`, String.raw`\bunderstudy\b`, String.raw`\bnew (?:starter|quarterback|passer|face under center)\b`,
  String.raw`\b(?:quarterback|starter) change\b`, String.raw`\bchange at quarterback\b`, String.raw`\bfirst (?:career )?start\b`, String.raw`\bdebut\b`, String.raw`\buntested (?:quarterback|passer|starter)\b`, String.raw`\brookies?\b`, String.raw`\bveterans?\b`, String.raw`\bjourneyman\b`,
)
const STATUS = /\b(questionable|doubtful)\b|\b(ruled out|sidelined|(?:is|are) out|out for)\b/

// The second kind names a lead back who is out. The other facts in that lens are not injury facts.
const isInjuryFact = (fact: Fact) => fact.id.startsWith('injuries_') || /^roles_(?:home|away)_back_out$/.test(fact.id)
const isQuarterbackFact = (fact: Fact) => !/^(?:pressure|pace|weather)_/.test(fact.id)
  && (/_qb(?:_|$)/.test(fact.id) || /\bquarterback\b/i.test(fact.label))
const aboutStatus = (fact: Fact) => /\b(?:out|doubtful|questionable|injur|missed|absent|sidelined)/i.test(`${fact.label} ${fact.text}`)

// A player who is ruled out cannot be the one making the play. "Down a back" says he is
// missing; "on first down" and "down the field" do not.
const ABSENT = /\b(?:out|without|miss(?:es|ing|ed)?|absences?|absent|los(?:e|es|ing|t|s)|(?<!\b(?:first|second|third|fourth|early|late|each|every)[- ])down(?! ?(?:field|hill|s\b|and\b|the\b))|gone|missed|minus|replac(?:e|es|ed|ing|ement)|replacements?|unavailable|sidelined|sits?|sitting|sat|fill(?:s|ing)?|doubtful|no longer|instead of)\b/i
const notPlaying = (fact: Fact) => isPerson(fact) && /\b(?:out|doubtful)\b/i.test(fact.label)

function checkAbsent(field: Field, { byToken }: Context): string[] {
  for (const sentence of field.sentences) {
    const absent = [...byToken].find(([token, fact]) => sentence.includes(token) && notPlaying(fact))
    if (absent && !ABSENT.test(sentence)) return [`has {{${absent[1].id}}} playing, but that player is listed as out or doubtful; say he is missing or leave him out`]
  }
  return []
}

function checkInjuries(field: Field, { storyCites }: Context): string[] {
  const text = strip(field.text, NOT_INJURY)
  const cited = field.cited
  const evidence = cited.filter(fact => isInjuryFact(fact) || isQuarterbackFact(fact) && aboutStatus(fact))
  const claim = find(text, HARD_INJURY)
  if (claim && evidence.length === 0) return [`mentions an injury or absence (${quote(claim)}) without citing an injury fact there`]
  const evidenceText = evidence.map(fact => `${fact.label} ${fact.text}`).join(' ').toLowerCase()
  if (claim) {
    const status = text.toLowerCase().match(STATUS)
    const said = status?.[1] ?? (status?.[2] ? 'out' : null)
    if (said && !new RegExp(`\\b${said}\\b`).test(evidenceText)) return [`says ${quote(said)}, but the cited injury fact does not`]
    const medical = find(text, /\b(?:concussions?|hamstrings?|achilles|acl|mcl|groin|calf|quad|ribs?|pectoral|surgery|ankles?|knees?|illness|flu|protocol|torn|suspended|suspension)\b/i)
    if (medical && !evidenceText.includes(medical.toLowerCase().replace(/s$/, ''))) return [`invents an injury detail (${quote(medical)})`]
    if (/\bout for the (?:season|year)\b/i.test(text)) return ['says how long a player is out, which no fact gives']
  }
  const change = find(text, QB_CHANGE)
  if (change) {
    const biography = /rookie|veteran|journeyman/i.test(change)
    const all = cited.map(fact => `${fact.label} ${fact.text}`).join(' ').toLowerCase()
    if (biography ? !all.includes(change.toLowerCase().replace(/s$/, '')) : !cited.some(isInjuryFact) && !storyCites.some(isQuarterbackFact)) {
      return [`mentions a lineup change or player background (${quote(change)}) without a cited fact for it`]
    }
  }
  return []
}

// ---------- Weather and venue ----------

const NOT_WEATHER = any(
  String.raw`\bnot an? (?:actual |real )?forecast\b`,
  String.raw`\bsecond wind\b`, String.raw`\bwind(?:s|ing)? (?:down|up)\b`, String.raw`\b(?:go|goes|going|went|gone|run|runs|ran|turn|turns|ice|stone)[- ]cold\b`, String.raw`\bcold (?:stretch|spell|streak|start|open|feet|water|drives?|shower|hands)\b`, String.raw`\bout cold\b`, String.raw`\bcold[- ](?:blooded|hearted)\b`,
  String.raw`\bstorm(?:s|ed|ing)? (?:back|out|through|ahead|the)\b`, String.raw`\bby storm\b`, String.raw`(?<!\b(?:the|bad|this|that|cold|winter|any|foul) )\bweather(?:s|ed|ing)?(?= (?:the|a|an|that|this|any|one|it|early|some)\b)`,
  String.raw`\bfreez(?:e|es|ing) (?:the|a|linebackers|safeties|defenders|that|his|their)\b`, String.raw`\bbreeze (?:through|past|by)\b`, String.raw`\bin its element\b`, String.raw`\bin their element\b`,
)
const WEATHER = {
  wind: any(String.raw`\bwinds?\b`, String.raw`\bwindy\b`, String.raw`\bgust(?:s|y|ing)?\b`, String.raw`\bbreezes?\b`, String.raw`\bbreezy\b`, String.raw`\bblustery\b`, String.raw`\bgales?\b`),
  snow: any(String.raw`\bsnow(?:s|y|ing|fall|storm)?\b`, String.raw`\bflurries\b`, String.raw`\bblizzards?\b`, String.raw`\bsleet\b`),
  rain: any(String.raw`\brain(?:s|y|ing|fall|storm)?\b`, String.raw`\bdrizzle\b`, String.raw`\bdownpour\b`, String.raw`\bshowers\b`, String.raw`\bthunderstorms?\b`, String.raw`\b(?:wet|slick|soggy|slippery|muddy|greasy) (?:ball|field|football|turf|grass|track|surface|conditions|day|night|footing)\b`),
  cold: any(String.raw`\bcold(?:er)?\b`, String.raw`\bfreezing\b`, String.raw`\bfrigid\b`, String.raw`\bfrozen\b`, String.raw`\bchilly\b`, String.raw`\bicy\b`, String.raw`\bbitter\b`, String.raw`\bsub-?zero\b`),
  heat: any(String.raw`\bhumid(?:ity)?\b`, String.raw`\bsweltering\b`, String.raw`\bscorching\b`, String.raw`\b(?:the|this|summer|brutal) heat and\b`),
  general: any(String.raw`\bweather\b`, String.raw`\bforecast\b`, String.raw`\btemperatures?\b`, String.raw`\bthe elements\b`, String.raw`\bstorms?\b`, String.raw`\bfog(?:gy)?\b`, String.raw`\bprecipitation\b`, String.raw`\b(?:clear|sunny|gray|open) sk(?:y|ies)\b`, String.raw`\bsunshine\b`),
}

function checkWeather(field: Field, context: Context): string[] {
  const { game, facts } = context
  const roof = game.venue?.roof
  const weather = facts.filter(fact => fact.id.startsWith('weather_'))
  const values = weather.map(fact => fact.text.toLowerCase()).join(' ')
  const indoors = roof === 'enclosed' || /\bindoors?\b|\broof (?:is )?closed\b/.test(values)
  let text = strip(field.text, NOT_WEATHER)

  if (/\b(?:indoors?|under (?:a|the) roof|(?:the|a) dome|climate[- ]controlled)\b/i.test(text) && !indoors) return ['says the game is indoors, which no fact supports']
  if (/\b(?:outdoors?|open air)\b/i.test(text) && (indoors || roof === 'retractable')) return ['says the game is outdoors, which no fact supports']
  if (game.game.neutral_site && /\bhome (?:crowd|field|turf)\b/i.test(text)) return ['mentions a home crowd or field at a neutral site']
  if (/@home(?:'s?)? (?:on the road|travel)\b|@away (?:at home|protect (?:their )?home)\b/i.test(text)) return ['swaps the home and away teams']

  // Indoors, "no wind to worry about" is true.
  if (indoors) text = text.replace(/\b(?:no|without|never|nor|or|zero) (?:any |the )?(?:wind|rain|snow|weather|gusts?|cold)\b/gi, ' ~ ')

  const kind = (Object.keys(WEATHER) as (keyof typeof WEATHER)[]).find(key => find(text, WEATHER[key]))
  if (!kind) return []
  const claim = quote(find(text, WEATHER[kind])!)
  if (indoors) return [`mentions weather (${claim}) in an indoor game`]
  if (!context.storyCites.some(fact => fact.id.startsWith('weather_'))) return [`mentions weather (${claim}) without citing a weather fact`]
  const labels = weather.map(fact => fact.label.toLowerCase()).join(' ')
  const number = (word: RegExp) => weather.filter(fact => word.test(`${fact.id} ${fact.label}`)).map(fact => Number.parseFloat(fact.text.match(/-?\d+(?:\.\d+)?/)?.[0] ?? '')).filter(Number.isFinite)
  const kinds = (Object.keys(WEATHER) as (keyof typeof WEATHER)[]).filter(key => find(text, WEATHER[key]))
  const temperatures = number(/temp/i)
  const winds = number(/wind|gust/i)
  const unsupported = kinds.find(key =>
    key === 'snow' ? !/snow|flurr|sleet|blizzard/.test(values)
      : key === 'rain' ? !/rain|drizzle|thunder|precip|wet|(?<!snow )shower/.test(values)
        : key === 'cold' ? !(temperatures.some(value => value <= 45) || /cold|freez|frigid/.test(values))
          : key === 'heat' ? !(temperatures.some(value => value >= 80) || /hot|humid/.test(values))
            : key === 'wind' ? !/wind|gust|breez/.test(`${labels} ${values}`) : false)
  if (unsupported) return [`mentions ${unsupported} (${quote(find(text, WEATHER[unsupported])!)}), which the forecast facts do not show`]
  if (winds.length && Math.max(...winds) < 12 && /\b(?:strong|howling|heavy|fierce|whipping|swirling|big|stiff|brutal) (?:winds?|gusts?|breeze)\b/i.test(text)) return ['calls the wind strong, but the forecast says otherwise']
  return []
}

// ---------- Betting language, history, and the chosen scenario ----------

const NOT_BETTING = any(
  String.raw`\b(?:no|without a?|nothing is|isn't|not|never) guarantee[ds]?\b`, String.raw`\bfavorite (?:target|read|weapon|look|receiver|call|throw|play|concept|route|matchup)s?\b`,
  String.raw`\bvalue (?:the ball|possessions?|field position|every)\b`, String.raw`\bagainst (?:all )?(?:the )?odds\b`, String.raw`\bat odds\b`,
)
const BETTING = any(
  String.raw`\b(?:a|the|mortal|stone|stone-cold|absolute|total) lock\b(?! on\b)`, String.raw`\block (?:it|this) in\b`, String.raw`\blocks? of the\b`,
  String.raw`\bbet(?:s|ting|tors?)?\b`, String.raw`\bwager(?:s|ing)?\b`, String.raw`\bodds\b`, String.raw`\bodds-on\b`, String.raw`\b(?:moneyline|parlays?|teasers?|juice|vig|bankroll|sportsbooks?|bookmakers?|oddsmakers?|handicappers?|sharps|payouts?)\b`,
  String.raw`\b(?:sharp|smart|easy|free|public|big) money\b`, String.raw`\bvalue (?:play|pick|side|on|in|here|spot)\b`, String.raw`\b(?:good|great|real|best|find|the|some|has|have|there's|is) value\b`,
  String.raw`\b(?:a|your|several|multiple|max|few|some) units? (?:on|play)\b(?! (?:the field|offense|defense|third|early))`, String.raw`\b(?:max|full)[- ]unit\b`,
  String.raw`\bguarantee[ds]?\b`, String.raw`\bhammer (?:the )?(?:over|under|line|spread|total|points|this|it)\b`, String.raw`\bhammer (?:the )?@(?:home|away)(?=[.,!;]|$| (?:now|here|at|plus|minus|tonight|before|and don't))`,
  String.raw`\b(?:take|taking|play|like|love|smash|grab|lay|laying|lean|leaning|ride) the (?:over|under|spread|number|underdog|dog|favorite)\b`, String.raw`\b(?:lay|laying|grab|getting|plus|swallow) the points\b`, String.raw`\btake the points\b(?=[.!]|$| (?:with|and (?:run|enjoy|don't|move)|here|tonight))`,
  String.raw`\bfade (?:the )?@(?:home|away)`, String.raw`\b(?:back|ride) (?:the )?@(?:home|away)(?=[.,!;]|$| to )`, String.raw`\b(?:the play|the pick|our pick|best pick|my pick) (?:is|here)\b`, String.raw`\bcash(?:es|ing)? (?:the |a |your )?(?:ticket|over|under)\b`,
  String.raw`\b(?:the|a|heavy|slight|road|home|clear|big) favorites?\b`, String.raw`\b(?:heavily |slightly )?favored\b`, String.raw`\bunderdogs?\b`,
  String.raw`\b(?:smart|right|sharp|only) (?:play|side) is (?:the )?@(?:home|away)`, String.raw`\bsprinkle (?:a little|some)\b`, String.raw`\b(?:over|under)(?:rated|valued|priced)\b`, String.raw`\b(?:looking for|pick|like) a side\b`, String.raw`\bthe number (?:will|won't|moves|is moving|won|gets away)\b`,
  String.raw`\b(?:put|throw) (?:your |some |the )?(?:money|cash|house)\b`,
)
const CERTAINTY = any(
  String.raw`\bprobabilit(?:y|ies)\b`, String.raw`\bconfidence (?:level|score|rating|is|in this)\b`, String.raw`\b(?:high|low|medium|full|total|complete|our|my|great) confidence\b(?! (?:throw|throws|play))`, String.raw`\bconfidently (?:predict|say|call|expect)\b`, String.raw`\b(?:i'm|we're|we are|i am|very|extremely) confident\b`,
  String.raw`\b(?:predict(?:s|ed|ion|ions|ing)?|projected|projection|our model|the model|the numbers say)\b`, String.raw`\b(?:sure thing|can't miss|can't lose|no-brainer|no doubt|without (?:a )?doubt|without question|foregone conclusion|definitely|certainly|inevitabl[ey]|100)\b`,
  String.raw`\b(?:good|great|strong|better|best|slim|high|low) chances? (?:of|that|to (?:win|cover|lose))\b`, String.raw`\breal chance (?:of|that|to (?:win|cover|lose))\b`, String.raw`\b(?:percent|big) chance\b`, String.raw`\bchances of (?:winning|covering)\b`,
  String.raw`\b(?:will|should|are|is) (?:probably|likely|certain|sure|bound|destined)(?: to)? (?:win|cover|lose|beat|roll|cruise)\b`, String.raw`\bwill (?:win|cover) (?:the|this) game\b`, String.raw`\bcertain to\b`, String.raw`\bmore often than not,? (?:the )?@(?:home|away) (?:win|cover|come out)\b`,
)
// Context no fact ever carries. Allowed only if a given fact uses the word.
const HISTORY = any(
  String.raw`\b(?:winning|losing|hot|unbeaten|win|current|long) streak\b`, String.raw`\bstreaking\b`, String.raw`\blast (?:week|season|year|month|meeting|time (?:these|they)|sunday|night)\b`, String.raw`\b(?:undefeated|unbeaten|winless)\b`, String.raw`\brevenge\b`, String.raw`\brival(?:s|ry|ries)?\b`, String.raw`\b(?:short|extra|long) (?:rest|week)\b`, String.raw`\bbye(?: week)?\b`,
  String.raw`\bcoming off (?:a|an|their|another|back-to-back) (?:big |ugly |tough |bad |close |emotional |overtime |blowout )?(?:win|loss|bye|defeat|victory|game)\b`, String.raw`\b(?:jet lag|cross-country|altitude|thin air|time zones?|body clocks?)\b`, String.raw`\b(?:playoffs?|postseason|must-win|clinch(?:es|ed|ing)?|seeding|elimination)\b`, String.raw`\b(?:head )?coach(?:es)?(?:'s)? (?:has|have|is|was|are|loves?|calls?|staff|said)\b`, String.raw`\b(?:career|season)[- ](?:high|low|best)\b`, String.raw`\b(?:trade deadline|traded for|signed|free agent|draft pick|first-rounder|pro bowl(?:er)?|all-pro|mvp|hall of fame|undrafted|in college|college (?:star|teammates?|basketball|football)|former)\b`,
  String.raw`\bevery time (?:these|they|the) (?:teams|two|sides|have|meet|play)\b`, String.raw`\b(?:flew in|long (?:flight|trip)|time change|red-eye)\b`, String.raw`\bcoordinators?\b`, String.raw`\blocker room\b`, String.raw`\b(?:won|lost|dropped) (?:their|the) last\b`, String.raw`\blast (?:few|several) (?:home |road )?games\b`, String.raw`\b(?:new|first-year|interim) (?:head )?(?:coach|play[- ]caller|scheme|system)\b`,
)

const NEGATED = /\b(?:not|never|no|nobody|without|avoids?|avoiding|instead of|rather than|before|prevents?|keeps?|if|unless|until|could|would|might|can|threatens?|almost|nearly|turns?|looks? like|for|from becoming|want|wants|hope|hopes|try|tries|need|needs|to|was|than|[a-z]+n't)\b[^.;]*$/i

const CLOSE = any(String.raw`\bdown to the wire\b`, String.raw`\bnail-?biter\b`, String.raw`\b(?:decided|settled|won|lost|comes? down|ends?) (?:on|by|in|with|to) the (?:final|last) (?:drive|possession|play|snap|kick|minute)\b`, String.raw`\blast-second\b`, String.raw`\bstays? (?:close|tight|within a score|a one-score game)\b`, String.raw`\bends? (?:as )?(?:a )?(?:one-score|within a score|close)\b`, String.raw`\bone-score (?:finish|ending)\b`, String.raw`\bcoin flip\b`)
const LOPSIDED = any(String.raw`\bblow-?outs?\b`, String.raw`\brout(?:s|ed)?\b`, String.raw`\brunaway\b`, String.raw`\blaugher\b`, String.raw`\bruns? away with (?:it|this|the game)\b`, String.raw`\bpulls? away\b`, String.raw`\bcruises?\b`, String.raw`\bout of (?:reach|hand)\b`, String.raw`\blopsided\b`, String.raw`@(?:home|away) (?:crush|bury|demolish|blow out|run over|embarrass|flatten|humiliate|steamroll) (?:the )?@(?:home|away)`, String.raw`\bwire to wire\b`, String.raw`\bempt(?:y|ies) the bench\b`, String.raw`\bgarbage time\b`, String.raw`\bover by (?:halftime|the half|the third|the fourth)\b`)
const LOW = any(String.raw`\blow-scoring\b`, String.raw`\brock fight\b`, String.raw`\bpunt-?fest\b`, String.raw`\bdefensive (?:struggle|slugfest|battle)\b`, String.raw`\b(?:points|touchdowns) (?:are|stay|become) (?:scarce|hard to (?:find|come by)|rare)\b`, String.raw`\b(?:stays|goes|finishes|lands) under\b`, String.raw`\bscoring (?:dries up|stays low|never comes)\b`)
const HIGH = any(String.raw`\bshoot-?out\b`, String.raw`\btrack meet\b`, String.raw`\bhigh-scoring\b`, String.raw`\b(?:goes|sails|finishes|lands) over\b(?=[.,;]|$| the total)`, String.raw`\bfireworks\b`, String.raw`\b(?:light|lights) up the scoreboard\b`, String.raw`\b(?:points|touchdowns) (?:pile up|keep coming|come in bunches|come easy)\b`, String.raw`\btrad(?:e|es|ing) (?:long |big |quick )?(?:touchdowns|scores)\b`)
const loses = (side: string) => any(String.raw`@${side} (?:have |has )?(?:lose|lost|fall|fell|come up short)(?=[.,;!]|$| (?:the game|this game|this one|at home|on the road|outright|big|badly|by (?!the)|in the end)\b)`)
const wins = (side: string) => any(
  String.raw`@${side} (?:hold on|hang on|close it out|come out on top|steal it|escape|pull away|run away with (?:it|this|the game)|cruise|roll|win(?=[.,;!]|$| (?:the game|this game|it\b|this one|by\b|here|outright|going away|comfortably|on the road|at home|because|easily))|leave with the win|walk off (?:with|winners)|take (?:it|this one|the game)\b|get the win|finish the upset|(?:beat|bury|outlast|upset|knock off|blow out|top|put away) (?:the )?@(?:home|away)(?=[.,;!]|$| (?:in|by|at|on|with|going|because|here)\b))`,
  String.raw`@${side} (?:win|victory|upset)(?=[.,;!]|$)`,
  String.raw`@${side} (?:walk out|walk off|leave|come away|head home|escape|finish) with (?:a|the|an)(?: [a-z-]+){0,2} (?:win|victory)\b`,
)
const COVERS = (side: string) => any(String.raw`@${side} (?:cover|beat) (?:the )?(?:spread|number|line)\b`, String.raw`@${side} cover(?=[.!]|$)`)

// Only plain misses: a late afternoon game runs into the evening, so it may be called either.
function wrongHour(text: string, { game, kickoff_tbd }: Context['game']): string | null {
  if (kickoff_tbd || game.neutral_site) return null // no time, or possibly another time zone
  const eastern = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date(game.kickoff)))
  if (eastern >= 19) return find(text, /\bafternoons?\b/i)
  return eastern < 16 ? find(text, /\b(?:evenings?|tonight|nightcap|prime[- ]?time|under the lights)\b/i) : null
}

function checkTone({ text }: Field, { facts, game }: Context): string[] {
  const problems: string[] = []
  const clean = strip(text, NOT_BETTING)
  const betting = find(clean, BETTING)
  if (betting) problems.push(`uses betting or market language (${quote(betting)})`)
  const certain = find(clean, CERTAINTY)
  if (certain) problems.push(`claims certainty or a probability (${quote(certain)})`)
  const hour = wrongHour(clean, game)
  if (hour) problems.push(`says ${quote(hour)}, but the kickoff is at another time of day`)
  const history = find(clean, HISTORY)
  if (!facts.some(fact => /recent|last (?:four|three|five)/i.test(`${fact.id} ${fact.label} ${fact.text}`))) {
    const recent = find(clean, /\b(?:lately|in recent weeks|for (?:a month|weeks|the (?:last|past) (?:month|few weeks|few games))|(?:past|rough|bad|good|great) (?:month|few weeks)|of late)\b/i)
    if (recent) problems.push(`describes recent form no fact gives (${quote(recent)})`)
  }
  if (history && !facts.some(fact => `${fact.label} ${fact.text}`.toLowerCase().includes(history.toLowerCase()))) problems.push(`brings in background no fact gives (${quote(history)})`)
  return problems
}

function checkScenario(field: Field, { game, outcomeIds }: Context): string[] {
  const chosen = new Set(outcomeIds)
  const spreadTalk = find(field.text, /\b(?:cover|beat|against) (?:the )?(?:spread|number)\b(?! (?:formation|offense|look|sets?))/i)
  if (spreadTalk && !chosen.has('home_cover') && !chosen.has('away_cover')) return [`talks about the spread (${quote(spreadTalk)}), which the reader did not choose`]
  // breaks_if describes the opposite of the story on purpose.
  if (field.kind === 'break') return []

  const spread = game.line?.home_spread ?? 0
  const against: [boolean, RegExp, string][] = [
    [chosen.has('home_win') || chosen.has('home_cover') && spread < 0, wins('away'), '{{home}} winning'],
    [chosen.has('home_win'), loses('home'), '{{home}} winning'],
    [chosen.has('away_win'), loses('away'), '{{away}} winning'],
    [chosen.has('away_win') || chosen.has('away_cover') && spread > 0, wins('home'), '{{away}} winning'],
    [chosen.has('home_cover'), COVERS('away'), '{{home}} beating the spread'],
    [chosen.has('away_cover'), COVERS('home'), '{{away}} beating the spread'],
    [chosen.has('blowout'), CLOSE, 'a lopsided result'],
    [chosen.has('one_score'), LOPSIDED, 'a one-score game'],
    [chosen.has('game_over'), LOW, 'more scoring'],
    [chosen.has('game_under'), HIGH, 'less scoring'],
  ]
  for (const [applies, pattern, premise] of against) {
    if (!applies) continue
    for (const sentence of field.sentences) {
      for (const match of sentence.matchAll(pattern)) {
        if (!NEGATED.test(sentence.slice(0, match.index))) return [`contradicts the scenario of ${premise} (${quote(match[0])})`]
      }
    }
  }
  return []
}

// ---------- Shape ----------

function checkShape(field: Field, values: ReadonlyMap<string, string>): string[] {
  const prose = field.text.replace(/#zq[a-z]+/g, ' ').match(/[@\p{L}][\p{L}'-]*/gu) ?? []
  if (!field.raw.trim() || prose.length < (field.kind === 'title' ? 2 : 4)) return ['is empty or has too few words']
  let rendered: string
  try { rendered = renderText(field.raw.trim(), values) } catch { return [] } // unknown id, already reported
  const [min, max] = LIMITS[field.kind]
  if (rendered.length < min) return ['is too short to say anything specific']
  if (rendered.length > max) return [`is too long; keep it under ${max} characters`]
  const repeated = rendered.match(/(?<![\p{L}\p{N}'’])([\p{L}\p{N}%°'’]+(?: [\p{L}\p{N}%°'’]+){0,6})\s+\1(?![\p{L}\p{N}])/iu)
  if (repeated && !/^(?:that|had|drive|play|down)$/i.test(repeated[1])) return [`repeats words once the fact is filled in (${quote(repeated[0])})`]
  return []
}

export function verifyDraft(draft: StoryDraft, input: StoryInput, fewestBreaks?: number): Verdict {
  const findings = storyFindings(input.findings)
  const facts = storyFacts(findings)
  if (facts.length === 0) return { ok: false, problems: ['There are no facts to write from.'] }

  const byId = new Map(facts.map(fact => [fact.id, fact]))
  const known = new Set([...byId.keys(), 'home', 'away'])
  const letters = (index: number): string => (index >= 26 ? letters(Math.floor(index / 26) - 1) : '') + String.fromCharCode(97 + index % 26)
  const tokens = new Map(facts.map((fact, index) => [fact.id, `#zq${letters(index)}`]))
  const cited = citedIds(draft).filter(id => byId.has(id))
  const context: Context = {
    ...input,
    facts,
    byToken: new Map(facts.map(fact => [tokens.get(fact.id)!, fact])),
    storyCites: cited.map(id => byId.get(id)!),
  }
  const values = storyValues(input.game, facts)

  const field = (name: string, kind: Field['kind'], raw: string, lens?: string): Field => {
    const text = raw
      .replace(PLACEHOLDER, (_, id: string) => id === 'home' || id === 'away' ? `@${id}` : tokens.get(id) ?? '#zq')
      .normalize('NFKC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010\u2011]/g, '-').replace(/[\u2012-\u2015]/g, ' , ')
      .replace(/\s+/g, ' ').trim()
    return {
      name, kind, raw, lens, text,
      cited: [...raw.matchAll(PLACEHOLDER)].map(match => byId.get(match[1])).filter((fact): fact is Fact => fact !== undefined),
      sentences: text.split(/(?<=[.!?]["')]*)\s+/),
    }
  }
  const fields = [
    field('title', 'title', draft.title),
    field('summary', 'summary', draft.summary),
    ...draft.steps.map((step, index) => field(`steps[${index}]`, 'step', step.text, step.lens_id)),
    ...draft.breaks_if.map((text, index) => field(`breaks_if[${index}]`, 'break', text)),
  ]

  const problems: string[] = []
  const [minSteps, maxSteps] = LIMITS.steps
  if (draft.steps.length < minSteps || draft.steps.length > maxSteps) problems.push(`steps: write ${minSteps} to ${maxSteps} steps.`)
  const [minBreaks, maxBreaks] = LIMITS.breaks
  if (draft.breaks_if.length < (fewestBreaks ?? minBreaks) || draft.breaks_if.length > maxBreaks) problems.push('breaks_if: write two or three.')
  if (new Set(fields.map(entry => entry.text.toLowerCase())).size < fields.length) problems.push('Two fields say exactly the same thing.')

  const lenses = new Set<string>(findings.map(finding => finding.lens_id))
  const lensOf = new Map(findings.flatMap(finding => finding.facts.map(fact => [fact.id, finding.lens_id] as const)))
  for (const entry of fields) {
    const lensProblems = entry.lens === undefined ? []
      : !lenses.has(entry.lens) ? [`uses lens_id ${entry.lens}, which has no facts here`]
        : entry.cited.length > 0 && !entry.cited.some(fact => lensOf.get(fact.id) === entry.lens) ? [`has lens_id ${entry.lens} but cites no ${entry.lens} fact`] : []
    for (const problem of [
      ...checkMarkup(entry, known),
      ...checkShape(entry, values),
      ...lensProblems,
      ...checkNumbers(entry),
      ...checkNames(entry, context),
      ...checkTeams(entry, context),
      ...checkRanking(entry, context),
      ...checkLabel(entry, context),
      ...checkInjuries(entry, context),
      ...checkAbsent(entry, context),
      ...checkWeather(entry, context),
      ...checkTone(entry, context),
      ...checkScenario(entry, context),
    ]) problems.push(`${entry.name} ${problem}.`)
  }

  const needed = facts.length >= 3 ? 2 : 1
  if (cited.length < needed) problems.push(`Cite at least ${needed === 1 ? 'one fact' : 'two different facts'} so the story is specific to this game.`)

  return problems.length === 0 ? { ok: true } : { ok: false, problems }
}

/**
 * Verifies a draft, leaving out any breaks_if line that fails. Those lines stand
 * alone, so one bad line need not cost the story. At least one must survive, and
 * everything returned has passed every check.
 */
export function verifyTrimmed(draft: StoryDraft, input: StoryInput): { draft: StoryDraft; verdict: Verdict } {
  const verdict = verifyDraft(draft, input)
  if (verdict.ok) return { draft, verdict }
  const bad = new Set(verdict.problems.map(problem => /^breaks_if\[(\d+)\]/.exec(problem)?.[1]).filter(Boolean).map(Number))
  const breaks_if = draft.breaks_if.filter((_, index) => !bad.has(index))
  if (bad.size === 0 || breaks_if.length === 0) return { draft, verdict }
  const trimmed = { ...draft, breaks_if }
  return verifyDraft(trimmed, input, 1).ok ? { draft: trimmed, verdict: { ok: true } } : { draft, verdict }
}

const MAX_RETRY_PROBLEMS = 10

/** The one message sent back when a draft fails. */
export function buildRetryMessage(problems: readonly string[]): string {
  return [
    'That draft cannot be used. Fix these problems and return the whole story again:',
    ...problems.slice(0, MAX_RETRY_PROBLEMS).map(problem => `- ${problem}`),
    'Keep what was right. Use only the facts you were given, as {{fact_id}}, and rewrite a sentence rather than swap one word for a similar one.',
  ].join('\n')
}
