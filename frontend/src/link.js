import { delayFor, endpoints, iceServers } from './config.js'

export const direct = location.hostname === 'studio.lenssync.invalid' && !!window.chrome?.webview
const expired = 'This link expired or has already been used. Scan a fresh code from the studio.'
const messages = {
  tunnel:
    'Could not open the temporary phone link. Check internet access and retry, or use the offline LensSync app.',
  lan: 'Connect to a private Wi-Fi network and click Refresh Wi-Fi. Close other LensSync instances using port 47329.',
  expired,
  invalid: 'Signaling was interrupted. Create a new link.',
  busy: 'The server is at capacity. Wait a minute and try again.',
  offline: 'The studio went offline. Reopen it and scan a new code.',
  replaced: 'This device was reconnected in another window.',
}

// The phone alone makes offers. Each side owns a different in-memory resume
// token, so an ICE restart never reuses the one-time link or prompts for media.
export class Link {
  constructor({ browser, invite, stream, ticket, turn, update, onStream, onStop }) {
    Object.assign(this, { stream, ticket, turn, update, onStream, onStop })
    this.browser = browser
    this.invite = invite
    this.camera = Boolean(stream)
    this.attempt = this.restarts = 0
    this.queue = Promise.resolve()
    this.candidates = []
    this.connect()
  }

  async connect() {
    if (this.done || this.connecting) return
    this.connecting = true
    this.update({ phase: this.token ? 'reconnecting' : 'starting', attempt: this.attempt })
    if (direct) {
      const bridge = window.chrome.webview
      const id = crypto.randomUUID()
      const receive = ({ data }) => {
        if (this.done || data?.direct !== id) return
        this.queue = this.queue
          .then(() => {
            if (!this.done) return this.receive(data.packet)
          })
          .catch(() => this.finish('Could not negotiate the local stream. Scan again.'))
      }
      bridge.addEventListener('message', receive)
      this.socket = {
        readyState: WebSocket.OPEN,
        send: (raw) => bridge.postMessage({ direct: id, packet: JSON.parse(raw) }),
        close: () => bridge.removeEventListener('message', receive),
      }
      this.send({ type: 'create', browser: this.browser, invite: this.invite })
      return
    }
    let urls
    try {
      urls = endpoints(location.origin, import.meta.env.VITE_API_URL, import.meta.env.VITE_WS_URL)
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
        else if (this.camera && this.ticket.length === 8) this.send({ type: 'manual', code: this.ticket })
        else if (this.camera) this.send({ type: 'join', ticket: this.ticket })
        else this.send({ type: 'create' })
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
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message))
  }

  async receive(data) {
    switch (data.type) {
      case 'invited':
        this.update({ phase: 'invited', ticket: null })
        this.handshake = setTimeout(() => this.finish('Phone did not connect. Scan a fresh code.'), 120000)
        return
      case 'confirm':
        if (this.camera) {
          clearTimeout(this.handshake)
          this.handshake = setTimeout(() => this.finish(expired), 31000)
          this.update({ challenge: data.challenge })
        } else
          this.update({
            challenge: data.challenge,
            approve: () => this.send({ type: 'approve', id: data.id }),
          })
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
            ticket: data.ticket,
            until: Date.now() + data.ttl,
          })
        } else {
          this.update({ phase: 'connecting', challenge: null, ticket: null })
          this.watch(30000)
        }
        return
      case 'ready':
        clearTimeout(this.handshake)
        this.ready = true
        this.update({ phase: this.pc ? 'reconnecting' : 'connecting', ticket: null })
        if (!this.pc) this.openPeer()
        this.watch(direct && !this.pc.remoteDescription ? 45000 : 18000)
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

  openPeer() {
    const pc = (this.pc = new RTCPeerConnection({ iceServers: iceServers(this.stun, this.turn) }))
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.send({ type: 'candidate', candidate })
    }
    pc.ontrack = (event) => this.onStream?.(event.streams[0])
    pc.onconnectionstatechange = () => {
      if (this.done) return
      if (pc.connectionState === 'connected') {
        clearTimeout(this.watchdog)
        clearTimeout(this.retryTimer)
        this.retryTimer = null
        this.restarts = 0
        this.update({ phase: 'live' })
        if (!this.camera && !this.sample) {
          this.sample = setInterval(async () => {
            try {
              const stats = await pc.getStats()
              if (this.done) return
              const patch = {}
              stats.forEach((r) => {
                if (r.type === 'candidate-pair' && r.nominated && r.currentRoundTripTime != null)
                  patch.rtt = Math.round(r.currentRoundTripTime * 1000)
                if (r.type !== 'inbound-rtp') return
                if (r.kind === 'video') patch.fps = r.framesPerSecond
                if (r.kind === 'audio') patch.audio = r.audioLevel
              })
              this.update(patch)
            } catch {
              /* Stats are optional during ICE recovery. */
            }
          }, 1000)
        }
      } else if (['failed', 'disconnected'].includes(pc.connectionState)) {
        this.update({ phase: 'reconnecting' })
        this.watch(pc.connectionState === 'failed' ? 500 : 4000)
      }
    }
    const useChannel = (channel) => {
      this.channel = channel
      const announce = () => {
        if (this.done || channel.readyState !== 'open') return
        if (this.camera) this.announceControls?.()
        else channel.send('studio:' + (this.displayName || 'LensSync Studio'))
      }
      channel.onopen = announce
      announce()
      channel.onmessage = ({ data }) => {
        if (typeof data !== 'string' || data.length > 256) return
        if (!this.camera && /^battery:(100|[0-9]{1,2})$/.test(data))
          this.update({ battery: Number(data.slice(8)) })
        if (this.camera && /^studio:[^\r\n]{1,36}$/.test(data)) this.update({ studio: data.slice(7) })
        if (this.camera && data.startsWith('control:')) this.control?.(data.slice(8))
        if (!this.camera && /^controls:[a-z,]*$/.test(data))
          this.update({ controls: data.slice(9).split(',').filter(Boolean) })
        if (!this.camera && /^rotate:(0|90|180|270)$/.test(data))
          this.update({ angle: Number(data.slice(7)) })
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
    if (!this.socket) return this.retry()
    if (!this.ready) {
      if (++this.restarts > 4) return this.finish('Your peer went offline. Reopen the studio and pair again.')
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
    if (direct)
      return this.finish(
        'Check both devices are on the same private Wi-Fi and allow LensSync on private networks.',
      )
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
    clearInterval(this.sample)
    clearTimeout(this.handshake)
    clearTimeout(this.watchdog)
    clearTimeout(this.retryTimer)
    this.request?.abort()
    if (this.channel?.readyState === 'open') this.channel.send('end')
    this.send({ type: 'leave' })
    this.socket?.close()
    this.pc?.close()
    this.stream?.getTracks().forEach((track) => track.stop())
  }
}
