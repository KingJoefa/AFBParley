import { beforeEach, describe, expect, it, vi } from 'vitest'
import angleFile from '@/angles/2026-wk16/2026-wk16_SF-at-KC_koalatystats.json'
import sample from '@/engine/sample-week.json'
import { ScriptResponseSchema, WeekFileSchema, type Finding } from '@/engine/contracts'
import { runLenses } from '@/engine/lenses'
import { stubDraft } from '@/engine/evals/matchups'

const parse = vi.hoisted(() => vi.fn())
const reserveCall = vi.hoisted(() => vi.fn())
const checkRateLimit = vi.hoisted(() => vi.fn())

vi.mock('@anthropic-ai/sdk', () => ({ default: class { messages = { parse } } }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('@/lib/server/budget', () => ({ reserveCall, STORY_MODEL: 'test-model', MAX_OUTPUT_TOKENS: 100 }))
vi.mock('@/lib/server/limits', () => ({ checkRateLimit }))
vi.mock('@/lib/server/weather', () => ({ getWeather: async () => ({ weather: null, note: 'No forecast in tests.' }) }))
vi.mock('@/lib/server/week', () => ({
  findGame: async (id: string) => WeekFileSchema.parse(sample).games.find(item => item.game.game_id === id) ?? null,
}))

const { POST } = await import('@/app/api/script/route')

const game = WeekFileSchema.parse(sample).games.find(item => item.game.home_team === 'KC')!
const request = (body: unknown) => new Request('http://localhost/api/script', {
  method: 'POST',
  body: typeof body === 'string' ? body : JSON.stringify(body),
})
const valid = { game_id: game.game.game_id, lens_ids: ['efficiency', 'pace'], outcome_ids: [] }
const reply = (parsed_output: unknown, stop_reason = 'end_turn') => ({ parsed_output, stop_reason, content: [] })

let findings: Finding[]
beforeEach(() => {
  vi.stubEnv('ANTHROPIC_API_KEY', 'test')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  parse.mockReset()
  reserveCall.mockReset().mockResolvedValue(true)
  checkRateLimit.mockReset().mockReturnValue({ ok: true })
  findings = runLenses({ game, weather: null, weatherNote: null }, ['efficiency', 'pace'])
})

const send = async (body: unknown = valid) => {
  const response = await POST(request(body))
  return { status: response.status, body: await response.json() }
}

describe('POST /api/script', () => {
  it('returns a checked story with every placeholder filled', async () => {
    parse.mockResolvedValue(reply(stubDraft(findings, game)))
    const { status, body } = await send()
    expect(status).toBe(200)
    const result = ScriptResponseSchema.parse(body)
    expect(result.no_story).toBeNull()
    expect(JSON.stringify(result.story)).not.toContain('{{')
    expect(result.findings.map(finding => finding.lens_id)).toEqual(['efficiency', 'pace'])
  })

  it('never gives the writer an outside angle for the game', async () => {
    parse.mockResolvedValue(reply(stubDraft(findings, game)))
    const { body } = await send({ ...valid, lens_ids: ['efficiency', 'weather', 'pressure', 'pace', 'injuries'] })
    expect(parse).toHaveBeenCalled()
    const text = JSON.stringify([parse.mock.calls, body])
    expect(text).not.toContain('Koalaty')
    for (const angle of angleFile.angles) {
      expect(text).not.toContain(angle.claim)
      expect(text).not.toContain(angle.mechanism)
    }
  })

  it('retries once after a rejected draft, then accepts a good one', async () => {
    const good = stubDraft(findings, game)
    parse.mockResolvedValueOnce(reply({ ...good, summary: 'The final score is 27 to 13.' })).mockResolvedValueOnce(reply(good))
    expect((await send()).body.story).not.toBeNull()
    expect(parse).toHaveBeenCalledTimes(2)
    expect(reserveCall).toHaveBeenCalledTimes(2)
  })

  it('shows findings only when both drafts fail the fact check', async () => {
    parse.mockResolvedValue(reply({ ...stubDraft(findings, game), summary: 'The final score is 27 to 13.' }))
    const { status, body } = await send()
    expect(status).toBe(200)
    expect(body.story).toBeNull()
    expect(body.no_story.reason).toBe('failed_checks')
    expect(body.findings).toHaveLength(2)
    expect(parse).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['a model outage', () => parse.mockRejectedValue(new Error('down')), 'model_unavailable'],
    ['a truncated reply', () => parse.mockResolvedValue(reply(null, 'max_tokens')), 'model_unavailable'],
    ['a refusal', () => parse.mockResolvedValue(reply(null, 'refusal')), 'model_unavailable'],
    ['a spent budget', () => reserveCall.mockResolvedValue(false), 'budget_spent'],
    ['a rate limit', () => checkRateLimit.mockReturnValue({ ok: false, retryAfterSeconds: 60 }), 'rate_limited'],
    ['no key', () => vi.stubEnv('ANTHROPIC_API_KEY', ''), 'not_configured'],
  ])('still returns findings and a message after %s', async (_name, arrange, reason) => {
    arrange()
    const { status, body } = await send()
    expect(status).toBe(200)
    expect(body.no_story.reason).toBe(reason)
    expect(body.no_story.message.length).toBeGreaterThan(20)
    expect(body.findings).toHaveLength(2)
  })

  it('never calls the model without a reserved budget', async () => {
    reserveCall.mockResolvedValue(false)
    await send()
    expect(parse).not.toHaveBeenCalled()
  })

  it.each([
    ['malformed JSON', '{', 400],
    ['an unknown lens', { ...valid, lens_ids: ['astrology'] }, 400],
    ['extra fields', { ...valid, findings: [] }, 400],
    ['contradicting outcomes', { ...valid, outcome_ids: ['home_win', 'away_win'] }, 400],
    ['an unknown game', { ...valid, game_id: '2026-wk16-KC-at-SF' }, 404],
    ['an oversized body', 'x'.repeat(3000), 413],
  ])('rejects %s', async (_name, body, status) => {
    expect((await send(body)).status).toBe(status)
    expect(parse).not.toHaveBeenCalled()
  })
})
