// End-to-end check of a running app: node scripts/smoke.mjs <baseUrl> [--require-published]
// Sends one valid script request, so it costs at most one written story.
const args = process.argv.slice(2)
const requirePublished = args.includes('--require-published')
const base = args.find(arg => !arg.startsWith('--'))?.replace(/\/+$/, '')
if (!base) {
  console.error('Usage: node scripts/smoke.mjs <baseUrl> [--require-published]')
  process.exit(2)
}

const LENSES = ['efficiency', 'weather']
const MAX_AGE_HOURS = 36
let failures = 0

async function check(name, run) {
  try {
    const note = await run()
    console.log(`PASS  ${name}${note ? ` (${note})` : ''}`)
  } catch (error) {
    failures += 1
    const cause = error.cause?.code ?? error.cause?.message
    console.log(`FAIL  ${name}: ${error.message}${cause ? ` (${cause})` : ''}`)
  }
}

function expect(condition, message) {
  if (!condition) throw new Error(message)
}

const request = (path, init) => fetch(base + path, { ...init, signal: AbortSignal.timeout(70_000) })
const postScript = body => request('/api/script', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
})

async function readJson(response, status = 200) {
  const text = await response.text()
  expect(response.status === status, `expected ${status}, got ${response.status}: ${text.slice(0, 200)}`)
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`not JSON: ${text.slice(0, 200)}`)
  }
}

async function expectStatus(response, ...allowed) {
  await response.arrayBuffer()
  expect(allowed.includes(response.status), `expected ${allowed.join(' or ')}, got ${response.status}`)
  return String(response.status)
}

let games = []
let scripts = null

await check('Home page', async () => {
  const response = await request('/')
  const html = await response.text()
  expect(response.status === 200, `expected 200, got ${response.status}`)
  expect(html.includes('Swantail'), 'the page does not contain "Swantail"')
})

await check('Current week', async () => {
  const body = await readJson(await request('/api/week'))
  expect(['published', 'bundled'].includes(body.origin), `unexpected origin ${body.origin}`)
  expect(typeof body.age_hours === 'number' && body.age_hours >= 0, `bad age_hours ${body.age_hours}`)
  expect(typeof body.stale === 'boolean', `bad stale ${body.stale}`)
  expect(Array.isArray(body.week?.games) && body.week.games.length > 0, 'no games')
  for (const { game } of body.week.games) {
    expect(game?.game_id && game.home_team && game.away_team && game.home_team !== game.away_team,
      `a game does not have two teams: ${JSON.stringify(game)}`)
  }
  expect(typeof body.scripts === 'boolean', `bad scripts ${body.scripts}`)
  games = body.week.games
  scripts = body.scripts
  if (requirePublished) {
    expect(body.origin === 'published', `week file is ${body.origin}, not published`)
    // After the Super Bowl the job stops publishing until the next season.
    const over = body.week.round === 'Super Bowl' && games.every(({ game }) => Date.parse(game.kickoff) < Date.now())
    expect(over || body.age_hours < MAX_AGE_HOURS, `week file is ${body.age_hours.toFixed(1)} hours old`)
  }
  return `${body.week.round}, ${games.length} games, ${body.origin}, ${body.age_hours.toFixed(1)}h old`
})

await check('Script', async () => {
  expect(games.length > 0, 'skipped, no game to ask about')
  const gameId = games[0].game.game_id
  const body = await readJson(await postScript({ game_id: gameId, lens_ids: LENSES, outcome_ids: [] }))
  expect(body.game_id === gameId, `answered for ${body.game_id}`)
  const lenses = (body.findings ?? []).map(finding => finding.lens_id).sort().join(', ')
  expect(lenses === LENSES.join(', '), `expected findings for ${LENSES.join(', ')}, got ${lenses || 'none'}`)
  for (const finding of body.findings) expect(finding.state && finding.headline, `empty finding for ${finding.lens_id}`)
  if (body.story) {
    expect(body.no_story === null, 'both a story and a reason for no story')
    expect(body.story.title && body.story.summary && body.story.steps?.length > 0, 'the story is incomplete')
    return `${gameId}, story written`
  }
  expect(body.no_story?.reason && body.no_story.message, 'no story and no message saying why')
  expect(scripts !== (body.no_story.reason === 'not_configured'), `the page says scripts are ${scripts ? 'on' : 'off'}, the writer says ${body.no_story.reason}`)
  return `${gameId}, no story: ${body.no_story.reason}`
})

const valid = { game_id: '2000-wk01-NYG-at-DAL', lens_ids: LENSES, outcome_ids: [] }
await check('Unknown game is refused', async () => expectStatus(await postScript(valid), 404, 409))
await check('Malformed body is refused', async () => expectStatus(await postScript('{not json'), 400))
await check('Oversized body is refused', async () => (
  expectStatus(await postScript({ ...valid, padding: 'x'.repeat(64 * 1024) }), 413)
))

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check${failures === 1 ? '' : 's'} failed.`)
process.exitCode = failures === 0 ? 0 : 1
