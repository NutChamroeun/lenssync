// Only loopback may use plaintext, and never when embedded in an HTTPS app.
export function endpoints(origin, api, ws) {
  const normalize = (raw, socket) => {
    const url = new URL(raw, origin)
    if (
      (!/^https?:$/.test(url.protocol) && !(socket && /^wss?:$/.test(url.protocol))) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new Error('Invalid server address. Check VITE_API_URL and VITE_WS_URL.')
    }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    const tls = !local || origin.startsWith('https:') || ['https:', 'wss:'].includes(url.protocol)
    url.protocol = socket ? (tls ? 'wss:' : 'ws:') : tls ? 'https:' : 'http:'
    return url
  }
  const server = normalize(api || origin, false)
  const socket = normalize(ws || server.origin, true)
  if (socket.pathname === '/') socket.pathname = '/ws'
  return { health: new URL('/api/health', server).href, socket: socket.href }
}

export const delayFor = (attempt) => Math.min(12000, 1000 * 2 ** attempt)

export function iceServers(stun, turn) {
  const servers = stun ? [{ urls: stun }] : []
  if (turn?.urls) {
    if (
      !/^turns?:[^/@\s?]+(\?transport=(udp|tcp))?$/i.test(turn.urls) ||
      !turn.username ||
      !turn.credential
    ) {
      throw new Error('Enter a turn: or turns: address, username and password.')
    }
    servers.push({ urls: turn.urls, username: turn.username, credential: turn.credential })
  }
  return servers
}

// Match the literal QR format. Never follow, resolve or fetch a scanned URL.
export function pairingTicket(raw, origin) {
  const { protocol, hostname } = new URL(origin)
  if (protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return null
  const standalone = import.meta.env?.MODE === 'standalone'
  const prefix =
    origin +
    (standalone && typeof raw === 'string' && raw.startsWith(origin + '/camera/#')
      ? '/camera/#'
      : '/camera#')
  if (typeof raw !== 'string' || !raw.startsWith(prefix)) return null
  const secret = raw.slice(prefix.length)
  if (standalone && !/^\d{8}[\w-]{35}$/.test(secret)) return null
  return /^[\w-]{43}$/.test(secret) ? secret : null
}

export function phoneHome(path, ua, coarse) {
  return (
    path === '/camera' ||
    path === '/camera/' ||
    (path === '/' && (/Android|iPhone|iPod|iPad|Mobile/i.test(ua) || coarse))
  )
}
