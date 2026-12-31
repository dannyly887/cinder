// Talks to COROS's official service, following its developer guide. Nothing here keeps anything: src/coros.ts does.
export interface Server { mcp: string; authorize: string; token: string; register: string; revoke: string }
export interface Pending { server: Server; client: string; verifier: string; state: string; back: string }
export interface Access { server: Server; client: string; token: string; refresh: string; until: number }
export interface Tool { name: string; description?: string; inputSchema: unknown }

/** COROS refused the sign-in, so asking again needs the person. */
export class SignedOut extends Error {}
export const HOME = (import.meta.env.VITE_COROS as string | undefined) ?? 'https://mcp.coros.com'
const SCOPE = 'openid offline_access mcp.tools'

const base64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
export const secret = () => base64url(crypto.getRandomValues(new Uint8Array(32)))
export const challenge = async (verifier: string) =>
  base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))

const get = async <T>(url: string): Promise<T> => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`COROS answered ${r.status}`)
  return await r.json() as T
}
/** Finds the sign-in pages for the right region. */
export async function discover(): Promise<Server> {
  const about = await get<{ authorization_servers: string[] }>(`${HOME}/.well-known/oauth-protected-resource/mcp`)
  const at = about.authorization_servers[0].replace(/\/$/, '')
  const o = await get<Record<string, string>>(`${at}/.well-known/oauth-authorization-server`)
  const server = {
    mcp: `${at}/mcp`, authorize: o.authorization_endpoint, token: o.token_endpoint,
    register: o.registration_endpoint, revoke: o.revocation_endpoint,
  }
  // The sign-in must stay with COROS, whatever the reply says.
  const home = new URL(HOME)
  const ours = (u: string) => {
    const x = new URL(u)
    return x.origin === home.origin || (x.protocol === 'https:' && x.hostname.endsWith('.coros.com'))
  }
  if (!Object.values(server).every(ours)) throw new Error('Unexpected sign-in address')
  return server
}
export async function register(server: Server, back: string): Promise<string> {
  const r = await fetch(server.register, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Cinder', redirect_uris: [back], grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'], scope: SCOPE, token_endpoint_auth_method: 'none',
    }),
  })
  const got = await r.json().catch(() => ({})) as { client_id?: string }
  if (!r.ok || !got.client_id) throw new Error(`COROS answered ${r.status}`)
  return got.client_id
}
export async function signInUrl(p: Pending): Promise<string> {
  const url = new URL(p.server.authorize)
  url.search = new URLSearchParams({
    response_type: 'code', client_id: p.client, redirect_uri: p.back, scope: SCOPE,
    code_challenge: await challenge(p.verifier), code_challenge_method: 'S256', resource: p.server.mcp, state: p.state,
  }).toString()
  return url.toString()
}

async function tokens(server: Server, client: string, form: Record<string, string>): Promise<Access> {
  const r = await fetch(server.token, { method: 'POST', body: new URLSearchParams({ ...form, client_id: client }) })
  const got = await r.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; expires_in?: number }
  if (r.status === 400 || r.status === 401) throw new SignedOut('COROS ended the sign-in')
  if (!r.ok || !got.access_token) throw new Error(`COROS answered ${r.status}`)
  return {
    server, client, token: got.access_token, refresh: got.refresh_token ?? form.refresh_token ?? '',
    until: Date.now() + (got.expires_in ?? 3600) * 1000,
  }
}
export const exchange = (p: Pending, code: string) =>
  tokens(p.server, p.client, { grant_type: 'authorization_code', code, redirect_uri: p.back, code_verifier: p.verifier })
export const renew = (a: Access) => tokens(a.server, a.client, { grant_type: 'refresh_token', refresh_token: a.refresh })
export const revoke = (a: Access) => fetch(a.server.revoke, {
  method: 'POST', body: new URLSearchParams({ token: a.refresh || a.token, client_id: a.client }),
})

/** A reply is either plain JSON or a list of events, the last of which holds the answer. */
export function readReply(type: string, text: string): { result?: unknown; error?: { message?: string } } {
  if (!type.includes('text/event-stream')) return text ? JSON.parse(text) as object : {}
  const data = (event: string) => event.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n')
  const events = text.split(/\r?\n\r?\n/).map(data)
  return JSON.parse(events.filter(Boolean).at(-1) ?? '{}') as object
}
let id = 0
async function send(a: Access, method: string, params: object): Promise<unknown> {
  const r = await fetch(a.server.mcp, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${a.token}`, 'MCP-Protocol-Version': '2025-06-18',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
  })
  if (r.status === 401) throw new SignedOut('COROS ended the sign-in')
  if (!r.ok) throw new Error(`COROS answered ${r.status}`)
  const reply = readReply(r.headers.get('content-type') ?? '', await r.text())
  if (reply.error) throw new Error(reply.error.message ?? 'COROS refused that')
  return reply.result
}
const hello = (a: Access) => send(a, 'initialize', {
  protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Cinder', version: '1' },
})
/** What COROS can do right now, with the exact shape each request needs. */
export async function listTools(a: Access): Promise<Tool[]> {
  await hello(a)
  const out: Tool[] = []
  let cursor: string | undefined
  do {
    const page = await send(a, 'tools/list', cursor ? { cursor } : {}) as { tools: Tool[]; nextCursor?: string }
    out.push(...page.tools)
    cursor = page.nextCursor
  } while (cursor && out.length < 500)
  return out
}
