import { afterEach, describe, expect, it, vi } from 'vitest'
import { challenge, discover, exchange, listTools, readReply, renew, SignedOut, signInUrl, type Pending } from '../src/lib/coros'

const at = 'https://mcpus.coros.com'
const server = { mcp: `${at}/mcp`, authorize: `${at}/oauth2/authorize`, token: `${at}/oauth2/token`, register: `${at}/connect/register`, revoke: `${at}/oauth2/revoke` }
const pending: Pending = { server, client: 'c', verifier: 'v', state: 's', back: 'https://example.com/run/' }
const reply = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))
afterEach(() => vi.unstubAllGlobals())

describe('signing in to COROS', () => {
  it('matches the published PKCE example', async () =>
    expect(await challenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'))
  it('never puts the secret in the address', async () => {
    const q = new URL(await signInUrl({ ...pending, verifier: 'keep-me-secret' })).searchParams
    expect(q.toString()).not.toContain('keep-me-secret')
    expect([q.get('state'), q.get('redirect_uri'), q.get('code_challenge_method')]).toEqual(['s', pending.back, 'S256'])
  })
  it('refuses a sign-in address outside COROS', async () => {
    const pages = (host: string) => vi.fn((u: string) => reply(u.includes('protected-resource') ? { authorization_servers: [at] } : {
      authorization_endpoint: `${host}/a`, token_endpoint: server.token, registration_endpoint: server.register, revocation_endpoint: server.revoke,
    }))
    vi.stubGlobal('fetch', pages('https://coros.com.evil.example'))
    await expect(discover()).rejects.toThrow('Unexpected')
    vi.stubGlobal('fetch', pages(at))
    expect((await discover()).mcp).toBe(server.mcp)
  })
  it('keeps the new renewal token, and says when the sign-in has ended', async () => {
    vi.stubGlobal('fetch', vi.fn(() => reply({ access_token: 'a2', refresh_token: 'r2', expires_in: 60 })))
    const a = await exchange(pending, 'code')
    expect((await renew({ ...a, refresh: 'r1' })).refresh).toBe('r2')
    vi.stubGlobal('fetch', vi.fn(() => reply({ error: 'invalid_grant' }, 400)))
    await expect(renew(a)).rejects.toBeInstanceOf(SignedOut)
  })
})
describe('reading COROS replies', () => {
  it('reads plain and streamed ones', () => {
    expect(readReply('application/json', '{"result":1}').result).toBe(1)
    expect(readReply('text/event-stream', 'event: message\ndata: {"id":1}\n\ndata: {"result":2}\n\n').result).toBe(2)
  })
  it('collects every page of tools', async () => {
    vi.stubGlobal('fetch', vi.fn((_: string, o: { body: string }) => {
      const m = JSON.parse(o.body) as { method: string; params: { cursor?: string } }
      return reply({ result: m.method === 'initialize' ? {} : m.params.cursor ? { tools: [{ name: 'b' }] } : { tools: [{ name: 'a' }], nextCursor: 'n' } })
    }))
    expect((await listTools({ server, client: 'c', token: 't', refresh: 'r', until: 0 })).map((t) => t.name)).toEqual(['a', 'b'])
  })
})
