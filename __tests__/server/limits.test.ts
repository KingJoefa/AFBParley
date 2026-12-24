import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clientKey, createRateLimiter } from '@/lib/server/limits'

const MINUTE = 60_000
const from = (ip: string, headers: Record<string, string> = {}) =>
  new Request('https://example.com/api/script', { headers: { 'x-vercel-forwarded-for': ip, ...headers } })

describe('rate limit', () => {
  beforeEach(() => vi.stubEnv('VERCEL', '1'))
  afterEach(() => vi.unstubAllEnvs())

  it('allows ten in ten minutes, then says how long to wait', () => {
    const check = createRateLimiter()
    for (let i = 0; i < 10; i += 1) expect(check(from('1.1.1.1'), i * MINUTE / 2)).toEqual({ ok: true })
    expect(check(from('1.1.1.1'), 5 * MINUTE)).toEqual({ ok: false, retryAfterSeconds: 300 })
    expect(check(from('2.2.2.2'), 5 * MINUTE)).toEqual({ ok: true })
    // The window slides: only the first request has expired.
    expect(check(from('1.1.1.1'), 10 * MINUTE)).toEqual({ ok: true })
    expect(check(from('1.1.1.1'), 10 * MINUTE)).toEqual({ ok: false, retryAfterSeconds: 30 })
  })

  it('ignores x-forwarded-for, and every forgeable header off Vercel', () => {
    expect(clientKey(from('1.1.1.1', { 'x-forwarded-for': '9.9.9.9' }))).toBe('1.1.1.1')
    expect(clientKey(new Request('https://example.com', { headers: { 'x-forwarded-for': '9.9.9.9' } }))).toBe('shared')
    expect(clientKey(new Request('https://example.com', { headers: { 'x-real-ip': '3.3.3.3' } }))).toBe('3.3.3.3')
    vi.stubEnv('VERCEL', '')
    expect(clientKey(from('1.1.1.1'))).toBe('shared')
  })

  it('treats an IPv6 /64 as one client', () => {
    expect(clientKey(from('2001:db8::1'))).toBe('2001:db8:0:0')
    expect(clientKey(from('2001:0db8:0:0:ffff::2'))).toBe('2001:db8:0:0')
    expect(clientKey(from('2001:db8:0:1::1'))).toBe('2001:db8:0:1')
    expect(clientKey(from('::ffff:1.2.3.4'))).toBe('1.2.3.4')
  })

  it('forgets the least recent client when full', () => {
    const check = createRateLimiter(2)
    for (let i = 0; i < 10; i += 1) check(from('1.1.1.1'), 0)
    expect(check(from('1.1.1.1'), 1).ok).toBe(false)
    check(from('2.2.2.2'), 1)
    check(from('3.3.3.3'), 1)
    expect(check(from('1.1.1.1'), 1).ok).toBe(true)
  })
})
