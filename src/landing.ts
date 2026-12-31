// Imported before the router, which remembers the address as it finds it.
// COROS sends people back with a one-time code there. It's taken out at once, so it isn't kept in the history or shared.
const q = new URLSearchParams(location.search)
const [code, state, error] = [q.get('code'), q.get('state'), q.get('error')]
export const answer = state && (code || error) ? { code, state } : null
if (answer) history.replaceState(null, '', `${location.pathname}#/settings`)
