// Optional static-host build. PeerJS only locates the two browsers for a
// data-only connection. Keep the QR key, media offer, and all media off the broker.
import { Peer } from 'peerjs'
import { iceServers } from './config.js'

const stun = 'stun:stun.l.google.com:19302'
const lifetime = 300000
const encoder = new TextEncoder()
const bytes = (n) => crypto.getRandomValues(new Uint8Array(n))
const b64 = (raw) =>
  btoa(String.fromCharCode(...new Uint8Array(raw)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
const secret = (code) => code + b64(bytes(27)).slice(0, 35)
const route = (code) => 'lenssync-v1-' + code
const timeoutMessage =
  'Could not reach the other device. Check the code, use the same Wi-Fi or set up TURN and try again.'
const unavailable = 'Pairing service unavailable. Check your internet connection or try again later.'

function makePeer(name, turn) {
  return new Peer(name, {
    host: '0.peerjs.com',
    port: 443,
    secure: true,
    path: '/',
    key: 'peerjs',
    config: { iceServers: iceServers(stun, turn) },
    debug: 0,
  })
}

// Authenticate the exact WebRTC DTLS transport, not a broker-supplied peer ID.
// Different proof labels on the two ends prevent reflecting a challenge.
function transcript(conn, host) {
  const pc = conn.peerConnection
  function fingerprint(desc) {
    const fp = desc?.sdp.match(/^a=fingerprint:sha-256 ([a-f0-9:]+)\s*$/im)?.[1]
    if (!fp) throw new Error('Missing transport identity')
    return fp.toUpperCase()
  }
  const local = fingerprint(pc.localDescription),
    remote = fingerprint(pc.remoteDescription)
  return 'LensSync/v1/' + (host ? local + '/' + remote : remote + '/' + local)
}

async function proof(ticket, binding, role) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(ticket),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return b64(await crypto.subtle.sign('HMAC', key, encoder.encode(binding + '/' + role)))
}

async function digits(binding) {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(binding))
  return String(new DataView(hash).getUint32(0) % 1000000).padStart(6, '0')
}

const attempts = []
export function askForCode(code, turn, pending, approved, error) {
  const now = Date.now()
  while (attempts.length && attempts[0] <= now - 60000) attempts.shift()
  if (attempts.length >= 5) {
    error('Too many attempts. Wait a minute or scan the QR code.')
    return () => {}
  }
  attempts.push(now)
  const peer = makePeer('lenssync-request-' + b64(bytes(18)), turn)
  let stopped = false
  const timer = setTimeout(() => fail('Request timed out. Check the code and try again.'), 45000)
  function close() {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    peer.destroy()
  }
  function fail(message) {
    if (stopped) return
    close()
    error(message)
  }
  peer.on('error', () => fail('Code unavailable. Check the studio for a new code.'))
  peer.on('open', () => {
    if (stopped) return
    const conn = peer.connect(route(code), { serialization: 'json', reliable: true })
    conn.on('open', async () => {
      try {
        const match = await digits(transcript(conn, false))
        if (stopped) return
        pending(match)
        conn.send({ type: 'manual' })
      } catch {
        fail(timeoutMessage)
      }
    })
    conn.on('data', (msg) => {
      if (stopped) return
      if (
        msg?.type === 'approved' &&
        /^\d{8}[\w-]{35}$/.test(msg.ticket) &&
        msg.ticket.startsWith(code)
      ) {
        close()
        approved(msg.ticket)
      } else fail('Request declined or expired. Check the studio for a new code.')
    })
    conn.on('close', () => fail('Approval ended. Check the code and try again.'))
    conn.on('error', () => fail(timeoutMessage))
  })
  return close
}

export class BrowserPair {
  constructor({ ticket, turn, receive, fail }) {
    this.host = !ticket
    this.receive = receive
    this.fail = fail
    this.waiting = new Set()
    this.prompts = 0
    this.code =
      ticket?.slice(0, 8) ||
      String(crypto.getRandomValues(new Uint32Array(1))[0] % 100000000).padStart(8, '0')
    this.ticket = ticket || secret(this.code)
    if (!/^\d{8}[\w-]{35}$/.test(this.ticket)) throw Error('Use a code from this browser studio.')
    this.peer = makePeer(this.host ? route(this.code) : 'lenssync-phone-' + b64(bytes(18)), turn)
    this.timeout = setTimeout(() => fail(this.host ? unavailable : timeoutMessage), 22000)
    this.peer.on('error', (err) => {
      if (this.done || this.channel) return
      if (err.type === 'peer-unavailable') fail('This invitation expired or was used. Scan a new code.')
      else if (err.type !== 'webrtc' || !this.host) fail(unavailable)
    })
    this.peer.on('disconnected', () => {
      if (!this.done && !this.channel) fail(unavailable)
    })
    this.peer.on('call', (call) => call.close())
    this.peer.on('connection', (conn) => {
      if (
        !this.host ||
        this.done ||
        this.channel ||
        this.waiting.size >= 5 ||
        conn.serialization !== 'json'
      ) {
        conn.close()
        return
      }
      this.listen(conn)
    })
    this.peer.once('open', () => {
      if (this.done) return
      if (this.host) {
        clearTimeout(this.timeout)
        this.deadline = Date.now() + lifetime
        this.timeout = setTimeout(() => fail('Code expired. Create a fresh code.', 'expired'), lifetime)
        receive({ type: 'session', ticket: this.ticket, code: this.code, ttl: lifetime, stun })
      } else {
        const conn = this.peer.connect(route(this.code), { serialization: 'json', reliable: true })
        this.listen(conn)
      }
    })
  }

  listen(conn) {
    this.waiting.add(conn)
    let first = true
    const timeout = setTimeout(() => {
      if (!this.channel && this.pending?.conn !== conn) conn.close()
    }, 20000)
    conn.on('open', async () => {
      if (this.host || this.done) return
      try {
        const mac = await proof(this.ticket, transcript(conn, false), 'phone')
        if (!this.done && conn.open) conn.send({ type: 'join', mac })
      } catch {
        this.fail(timeoutMessage)
      }
    })
    const lost = () => {
      clearTimeout(timeout)
      this.waiting.delete(conn)
      if (this.pending?.conn === conn) this.dismiss(false)
      if (!this.done && (this.channel === conn || !this.host))
        this.fail(
          this.channel ? 'The other device disconnected.' : 'Pairing failed. Scan a fresh QR code.',
          this.channel ? 'ended' : 'error',
        )
    }
    conn.once('close', lost)
    conn.once('error', lost)
    conn.on('data', async (msg) => {
      if (this.done) return
      if (conn === this.channel) {
        if (msg?.type === 'leave') return this.fail('The other device ended the session.', 'ended')
        if (
          ['candidate', 'ice-failed', this.host ? 'offer' : 'answer'].includes(msg?.type) ||
          (!this.host && msg?.type === 'restart')
        )
          this.receive(msg)
        return
      }
      if (this.channel || !first || !this.waiting.has(conn)) return conn.close()
      first = false
      try {
        const binding = transcript(conn, this.host)
        if (this.host && msg?.type === 'manual') {
          const match = await digits(binding)
          if (
            this.done ||
            this.channel ||
            this.pending ||
            !conn.open ||
            this.reserved ||
            this.prompts >= 3 ||
            Date.now() >= this.deadline
          )
            return conn.close()
          this.prompts++
          this.pending = {
            conn,
            match,
            until: Date.now() + 30000,
            timer: setTimeout(() => this.dismiss(false), 30000),
          }
          this.receive({ type: 'pending', match })
          return
        }
        const ticket = this.ticket
        const expected = await proof(ticket, binding, this.host ? 'phone' : 'studio')
        const response = this.host && (await proof(ticket, binding, 'studio'))
        if (
          this.done ||
          this.channel ||
          !conn.open ||
          ticket !== this.ticket ||
          (this.host && Date.now() >= this.deadline) ||
          msg?.type !== (this.host ? 'join' : 'accepted') ||
          msg.mac !== expected
        )
          return conn.close()
        this.channel = conn
        this.ticket = null
        clearTimeout(this.timeout)
        clearTimeout(timeout)
        if (this.pending) this.dismiss(false)
        this.waiting.delete(conn)
        for (const other of this.waiting) other.close()
        if (this.host) conn.send({ type: 'accepted', mac: response })
        // No broker connection or background keepalive is needed during video.
        this.peer.disconnect()
        this.receive({ type: 'bound', stun })
        this.receive({ type: 'ready' })
      } catch {
        conn.close()
      }
    })
  }

  dismiss(allow) {
    const prompt = this.pending
    if (!prompt) return
    clearTimeout(prompt.timer)
    this.pending = null
    const { conn, until } = prompt
    if (allow && conn.open && Date.now() < Math.min(until, this.deadline)) {
      this.reserved = true
      this.ticket = secret(this.code)
      conn.send({ type: 'approved', ticket: this.ticket })
      this.receive({ type: 'reserved' })
    } else {
      if (conn.open) conn.send({ type: 'declined' })
      this.receive({ type: 'dismissed' })
    }
    setTimeout(() => conn.close(), 500)
  }

  send(msg) {
    if (msg.type === 'confirm' && this.pending && msg.match === this.pending.match)
      this.dismiss(msg.allow === true)
    else if (this.channel?.open) this.channel.send(JSON.parse(JSON.stringify(msg)))
  }

  close() {
    if (this.done) return
    this.done = true
    clearTimeout(this.timeout)
    clearTimeout(this.pending?.timer)
    this.ticket = null
    this.peer.destroy()
  }
}
