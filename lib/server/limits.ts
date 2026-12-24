import { isIP } from 'node:net'

const WINDOW_MS = 10 * 60_000
const MAX_REQUESTS = 10
const MAX_CLIENTS = 5_000

export type RateLimit = { ok: true } | { ok: false; retryAfterSeconds: number }

// One IPv6 customer usually holds a whole /64, so count that as one client.
function networkOf(ip: string): string {
  if (isIP(ip) !== 6) return ip
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)
  if (mapped) return mapped[1]
  const [head, tail] = ip.split('::')
  const start = head ? head.split(':') : []
  const end = tail ? tail.split(':') : []
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length)
  return [...start, ...Array<string>(zeros).fill('0'), ...end]
    .slice(0, 4)
    .map(part => parseInt(part, 16).toString(16))
    .join(':')
}

// Vercel sets these headers itself, replacing whatever the client sent. Anywhere
// else they can be forged, so all callers share one allowance.
export function clientKey(request: Request): string {
  if (!process.env.VERCEL) return 'shared'
  const ip = (request.headers.get('x-vercel-forwarded-for') ?? request.headers.get('x-real-ip') ?? '')
    .split(',')[0].trim()
  return isIP(ip) ? networkOf(ip) : 'shared'
}

// In memory, so each server instance counts separately and a restart forgets.
export function createRateLimiter(maxClients = MAX_CLIENTS) {
  const clients = new Map<string, number[]>() // allowed request times, least recent client first

  return function check(request: Request, now: number): RateLimit {
    const key = clientKey(request)
    const recent = (clients.get(key) ?? []).filter(time => now - time < WINDOW_MS)
    if (recent.length >= MAX_REQUESTS) {
      return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((recent[0] + WINDOW_MS - now) / 1000)) }
    }
    recent.push(now)
    clients.delete(key)
    clients.set(key, recent)
    if (clients.size > maxClients) clients.delete(clients.keys().next().value!)
    return { ok: true }
  }
}

export const checkRateLimit = createRateLimiter()
