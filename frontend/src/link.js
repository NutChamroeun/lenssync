import { measure, adapt } from './media.js'
import { delayFor, endpoints, iceServers } from './config.js'

const expired = 'This link expired or has already been used. Scan a fresh code from the studio.'
const messages = {
  expired,
  invalid: 'Signaling was interrupted. Create a new link.',
  busy: 'The server is at capacity. Wait a minute and try again.',
  offline: 'The studio went offline. Reopen it and scan a new code.',
  replaced: 'This device was reconnected in another window.',
}

// The phone alone makes offers. Each side owns a different in-memory resume
// token, so an ICE restart never reuses the one-time link or prompts for media.
export class Link {
  constructor({ stream, ticket, turn, update, onStream, onStop }) {
    Object.assign(this, { stream, ticket, turn, update, onStream, onStop })
    this.camera = Boolean(stream)
    this.attempt = this.restarts = 0
    this.queue = Promise.resolve()
    this.candidates = []
    this.connect()
  }

  async connectBrowser() {
    try {
      const { BrowserPair } = await import('./browser-pair.js')
      if (this.done) return
      this.browserPair = new BrowserPair({
        ticket: this.ticket,
        turn: this.turn,
        receive: (data) => {
          this.queue = this.queue
            .then(() => {
              if (!this.done) return this.receive(data)
            })
            .catch(() => this.finish('Could not negotiate video. Pair again from the same network.'))
        },
        fail: (message, phase) => this.finish(message, phase),
      })
    } catch {
      this.finish('Cannot open browser pairing. Use a new code from this site in Chrome or Safari.')
    }
  }

  async connect() {
    if (this.done || this.connecting) return
    this.connecting = true
    this.update({ phase: this.token ? 'reconnecting' : 'starting', attempt: this.attempt })
    if (import.meta.env.MODE === 'standalone') return this.connectBrowser()
    let urls
    try {
      urls = endpoints(
        location.origin,
        window.lensSync?.server || import.meta.env.VITE_API_URL,
        window.lensSync ? '' : import.meta.env.VITE_WS_URL,
      )
    } catch (error) {
      return this.finish(error.message)
    }
    this.request = new AbortController()
    const timeout = setTimeout(() => this.request.abort(), 12000)
    try {
      const response = await fetch(urls.health, { cache: 'no-store', signal: this.request.signal })
      if (!response.ok || (await response.json()).status !== 'ok') throw new Error()
      if (this.done) return
      const socket = (this.socket = new WebSocket(urls.socket))
      this.handshake = setTimeout(() => socket.close(), 10000)
      socket.onopen = () => {
        if (this.token) this.send({ type: 'resume', token: this.token })
        else if (this.camera) this.send({ type: 'join', ticket: this.ticket })
        else this.send({ type: 'create', key: window.lensSync?.quickKey || undefined })
      }
      socket.onmessage = (event) => {
        this.queue = this.queue
          .then(() => {
            if (!this.done && socket === this.socket) return this.receive(JSON.parse(event.data))
          })
          .catch(() => this.finish('Could not negotiate video. Check your ICE settings and pair again.'))
      }
      socket.onclose = () => {
        if (socket !== this.socket) return
        this.socket = null
        clearTimeout(this.handshake)
        this.ready = false
        this.connecting = false
        // Active WebRTC does not depend on a running Render instance.
        if (!this.done && this.pc?.connectionState !== 'connected') this.retry()
      }
    } catch {
      this.connecting = false
      this.retry()
    } finally {
      clearTimeout(timeout)
    }
  }

  retry() {
    if (this.done || this.retryTimer) return
    if (this.attempt >= 7) {
      return this.finish(
        'The signaling server is unreachable. Check your network, server URL and allowed origin, then retry.',
      )
    }
    const wait = delayFor(this.attempt++)
    this.update({ phase: this.token ? 'reconnecting' : 'starting', attempt: this.attempt })
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      this.connect()
    }, wait)
  }

  send(message) {
    if (this.browserPair) return this.browserPair.send(message)
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message))
  }

  async receive(data) {
    switch (data.type) {
      case 'pending':
        this.update({ match: data.match })
        return
      case 'dismissed':
        this.update({ match: null })
        return
      case 'reserved':
        clearTimeout(this.handshake)
        this.connecting = false
        this.attempt = 0
        this.update({ phase: 'reserved', ticket: null, match: null })
        return
      case 'session':
      case 'bound':
        clearTimeout(this.handshake)
        this.attempt = 0
        this.connecting = false
        this.token = data.token
        this.stun = data.stun
        if (data.ticket) {
          this.update({
            phase: 'waiting',
            code: data.code,
            match: null,
            ticket: data.ticket,
            until: Date.now() + data.ttl,
          })
        } else {
          this.update({ phase: 'connecting', ticket: null })
          this.watch(30000)
        }
        return
      case 'ready':
        this.ready = true
        this.update({ phase: this.pc ? 'reconnecting' : 'connecting', ticket: null })
        if (!this.pc) this.openPeer()
        this.watch(18000)
        if (this.camera) {
          if (this.pc.signalingState === 'have-local-offer') {
            await this.pc.setLocalDescription({ type: 'rollback' })
          }
          await this.offer(this.offered)
        }
        return
      case 'offer':
        if (this.camera) return
        await this.applyRemote(data)
        await this.pc.setLocalDescription(await this.pc.createAnswer())
        this.send(this.pc.localDescription)
        return
      case 'answer':
        if (this.camera) await this.applyRemote(data)
        return
      case 'candidate':
        if (!this.pc?.remoteDescription) this.candidates.push(data.candidate)
        else await this.addCandidate(data.candidate)
        return
      case 'restart':
        if (this.camera && this.pc?.signalingState === 'stable') await this.offer(true)
        return
      case 'away':
        this.ready = false
        if (this.pc?.connectionState !== 'connected') this.watch(5000)
        return
      case 'ice-failed':
        return this.failIce()
      case 'ended':
        return this.finish('The other device ended the session.', 'ended')
      case 'expired':
      case 'error':
        if (this.pc?.connectionState === 'connected' && data.type === 'expired') return
        return this.finish(
          messages[data.reason] || expired,
          data.reason === 'expired' || data.type === 'expired' ? 'expired' : 'error',
        )
    }
  }

  signal(value) {
    if (this.channel?.readyState === 'open') this.channel.send(JSON.stringify(value))
  }

  async monitor() {
    if (this.done || this.measuring || this.pc.connectionState !== 'connected') return
    this.measuring = true
    try {
      const stats = await measure(this.pc, this.camera)
      if (this.done) return
      this.update({ stats })
      if (this.camera) await adapt(this.pc, stats.quality, this.low)
    } catch {
      /* Codec and stats support varies by browser. */
    } finally {
      this.measuring = false
    }
  }

  openPeer() {
    const pc = (this.pc = new RTCPeerConnection({ iceServers: iceServers(this.stun, this.turn) }))
    this.metrics = setInterval(() => this.monitor(), 1000)
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.send({ type: 'candidate', candidate })
    }
    pc.ontrack = (event) => {
      if ('jitterBufferTarget' in event.receiver) {
        try {
          event.receiver.jitterBufferTarget = 40
        } catch {
          /* browser controlled */
        }
      }
      this.onStream?.(event.streams[0])
    }
    pc.onconnectionstatechange = () => {
      if (this.done) return
      if (pc.connectionState === 'connected') {
        clearTimeout(this.watchdog)
        clearTimeout(this.retryTimer)
        this.retryTimer = null
        this.restarts = 0
        this.update({ phase: 'live' })
      } else if (['failed', 'disconnected'].includes(pc.connectionState)) {
        this.update({ phase: 'reconnecting' })
        this.watch(pc.connectionState === 'failed' ? 500 : 4000)
      }
    }
    const useChannel = (channel) => {
      this.channel = channel
      channel.onopen = () => this.onOpen?.()
      if (channel.readyState === 'open') this.onOpen?.()
      channel.onmessage = ({ data }) => {
        if (typeof data !== 'string' || data.length > 2048) return
        if (data !== 'end') {
          try {
            this.onData?.(JSON.parse(data))
          } catch {
            /* ignore malformed telemetry */
          }
          return
        }
        if (data === 'end') this.finish('The other device ended the session.', 'ended')
      }
    }
    if (this.camera) {
      useChannel(pc.createDataChannel('session'))
      this.stream.getTracks().forEach((track) => pc.addTrack(track, this.stream))
    } else pc.ondatachannel = ({ channel }) => useChannel(channel)
  }

  async offer(restart) {
    // A local watchdog and a remote restart request may race. Never allow two
    // outstanding offers. A resumed socket can explicitly roll back stale SDP.
    if (this.pc.signalingState !== 'stable') return
    this.offered = true
    if (restart) this.pc.restartIce()
    await this.pc.setLocalDescription(await this.pc.createOffer({ iceRestart: !!restart }))
    this.send(this.pc.localDescription)
  }

  async addCandidate(candidate) {
    try {
      await this.pc.addIceCandidate(candidate)
    } catch (error) {
      // Delayed candidates from the preceding ICE generation can arrive late.
      if (error.name !== 'OperationError') throw error
    }
  }

  async applyRemote({ type, sdp }) {
    await this.pc.setRemoteDescription({ type, sdp })
    for (const candidate of this.candidates.splice(0)) await this.addCandidate(candidate)
    if (this.pc.connectionState === 'connected') this.update({ phase: 'live' })
  }

  watch(ms) {
    clearTimeout(this.watchdog)
    this.watchdog = setTimeout(() => this.recover(), ms)
  }

  recover() {
    if (this.done || this.pc?.connectionState === 'connected') return
    if (!this.socket && !this.browserPair) return this.retry()
    if (!this.ready) {
      if (++this.restarts > 4)
        return this.finish('Your peer went offline. Reopen the studio and pair again.')
      return this.watch(8000)
    }
    if (++this.restarts > 2) return this.failIce()
    this.update({ phase: 'reconnecting' })
    this.watch(16000)
    if (this.camera) {
      this.queue = this.queue
        .then(() => this.offer(true))
        .catch(() => this.finish('ICE restart failed. Pair again.'))
    } else this.send({ type: 'restart' })
  }

  failIce() {
    this.send({ type: 'ice-failed' })
    this.finish(
      this.turn?.urls
        ? 'The connection failed. Check TURN credentials, relay access and firewall settings.'
        : 'A direct connection failed. Use the same Wi-Fi or configure authenticated TURN in Settings on both devices.',
    )
  }

  async replaceVideo(track) {
    const sender = this.pc?.getSenders().find((item) => item.track?.kind === 'video')
    if (sender) await sender.replaceTrack(track)
  }

  finish(error, phase = 'error') {
    if (this.done) return
    this.close()
    this.onStop?.()
    this.update({ phase, error, ticket: null })
  }

  close() {
    if (this.done) return
    this.done = true
    clearInterval(this.metrics)
    clearTimeout(this.handshake)
    clearTimeout(this.watchdog)
    clearTimeout(this.retryTimer)
    this.request?.abort()
    if (this.channel?.readyState === 'open') this.channel.send('end')
    this.send({ type: 'leave' })
    this.socket?.close()
    this.browserPair?.close()
    this.pc?.close()
    this.stream?.getTracks().forEach((track) => track.stop())
  }
}
