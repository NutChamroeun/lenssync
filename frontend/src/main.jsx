import { Adjustments, imageFilter } from './Adjustments.jsx'
import Mixer from './Mixer.jsx'
import Performance from './Performance.jsx'
import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowRight,
  Eye,
  EyeOff,
  RotateCw,
  Camera,
  Check,
  CircleHelp,
  Clock3,
  FlipHorizontal2,
  FolderClosed,
  Fullscreen,
  Link2,
  LoaderCircle,
  Moon,
  RefreshCw,
  ScanLine,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sun,
  Unplug,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter'
import { Link } from './link.js'
import { iceServers } from './config.js'
import { clock, Library, Photo, useCaptures } from './captures.jsx'
import Connect from './connect.jsx'
import { pairingTicket, phoneHome } from './config.js'
import './style.css'
import './mobile.css'
import { cameraInfo, desktop, Outputs, post, RemoteControls } from './desktop.jsx'

function preferredTheme() {
  try {
    const saved = localStorage.getItem('lenssync-theme')
    if (saved) return saved === 'dark'
  } catch {
    /* Cookies and storage can be blocked. */
  }
  return matchMedia('(prefers-color-scheme: dark)').matches
}

const phone =
  !desktop &&
  phoneHome(
    location.pathname,
    navigator.userAgent,
    matchMedia('(pointer: coarse) and (max-width: 1024px)').matches,
  )
const ticket = phone ? pairingTicket(location.href, location.origin) : null
if (phone) {
  if (location.hash || location.search) history.replaceState(null, '', '/camera')
  document.title = 'Phone camera — LensSync'
}
const temporary = document.querySelector('meta[name="lenssync-quick"]')
if (import.meta.env.PROD && 'serviceWorker' in navigator && !window.chrome?.webview && !temporary) {
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {})
}

function Button({ icon: Icon, title, ...props }) {
  return (
    <button type="button" className="icon" title={title} aria-label={title} {...props}>
      <Icon size={19} />
    </button>
  )
}

function Modal({ title, close, children }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-body">
        <div className="row">
          <h2>{title}</h2>
          <Button title="Close" icon={X} onClick={close} />
        </div>
        {children}
      </div>
    </dialog>
  )
}

function Settings({ turn, setTurn, close, active }) {
  const [error, setError] = useState('')
  function save(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    try {
      if (!data.urls && (data.username || data.credential))
        throw Error('Enter a server address or clear all three fields.')
      iceServers('', data)
      setTurn(data.urls ? data : null)
      close()
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <form className="stack" onSubmit={save} autoComplete="off">
      {desktop && (
        <>
          <button type="button" className="secondary" onClick={() => post('configure')}>
            Server and startup settings
          </button>
          <small>Changing servers ends the current session.</small>
        </>
      )}
      <p>
        LensSync tries a direct connection first. For restricted networks, enter an authenticated TURN
        relay you trust on each device. Relays can incur bandwidth charges.
      </p>
      <label>
        TURN server{' '}
        <input name="urls" placeholder="turns:relay.example.org:5349" defaultValue={turn?.urls} />
      </label>
      <label>
        Username <input name="username" defaultValue={turn?.username} />
      </label>
      <label>
        Password{' '}
        <input
          name="credential"
          type="password"
          autoComplete="new-password"
          defaultValue={turn?.credential}
        />
      </label>
      <small>
        Only held in memory on this device. Clear all fields to disable TURN.
        {active && ' Changes apply to the next session.'}
      </small>
      {error && <p role="alert">{error}</p>}
      <button className="primary">Save settings</button>
    </form>
  )
}

function Help() {
  return (
    <div className="stack help">
      <b>1. Open the studio on your computer</b>
      <p>
        In LensSync Desktop choose Show phone QR code. You can also use your hosted LensSync site. A
        localhost link only works on the device that opened it.
      </p>
      <b>2. Scan with your phone</b>
      <p>
        Scan with the built-in Camera app, or open the same site and tap Scan QR Code. You can also enter
        the temporary code and approve matching digits on the computer. Only open links from your own
        studio. Choose your camera, then tap Start camera and allow access.
      </p>
      <b>3. Keep the phone page open</b>
      <p>
        Keep the screen unlocked. Switching apps or locking your phone may stop streaming. Use the
        snapshot or record button to save to this browser. Download important files before clearing site
        data.
      </p>
      <b>Install on your phone</b>
      <p>
        In Android Chrome, open the menu and choose Install app or Add to Home screen. In iPhone Safari,
        tap Share, then Add to Home Screen.
      </p>
      <b>Using a meeting app?</b>
      <p>
        In LensSync Desktop, start the virtual camera and select LensSync Virtual Camera in your meeting.
        A supported virtual audio cable is required for microphone output. In the browser, share the
        preview window or tab.
      </p>
    </div>
  )
}

function Pairing({ send, confirmCode, state, reset, disconnect, notify, stream }) {
  const [now, setNow] = useState(Date.now())
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  const { phase, ticket, until, error, attempt } = state
  const [large, setLarge] = useState(false)
  const origin = desktop?.quickKey ? desktop.server : location.origin
  const link = ticket && origin + '/camera#' + ticket
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => {
    setCopied(false)
    setManual(false)
    setLarge(false)
    setNow(Date.now())
    if (!link) return
    const interval = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(interval)
  }, [link])
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2500)
    return () => clearTimeout(timer)
  }, [copied])
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      if (['localhost', '127.0.0.1'].includes(location.hostname))
        notify('Local link copied. Use an HTTPS tunnel to connect a different device.')
    } catch {
      setManual(true)
    }
  }
  if (phase === 'live') {
    const track = stream?.getVideoTracks()[0]
    const { width, height, fps, rtt, quality, audio } = state.stats || track?.getSettings() || {}
    const phone = state.phone
    return (
      <aside className="card pairing live-panel">
        <div className="connected">
          <div className="bubble">
            <Smartphone size={29} />
          </div>
          <h2>Phone connected</h2>
          <p>{phone?.paused ? 'Video paused' : 'Your phone is sharing its camera.'}</p>
        </div>
        <div className="details">
          <div>
            Video{' '}
            <b>
              {width ? width + ' × ' + height : 'Live'} {fps != null && ' · ' + Math.round(fps) + ' FPS'}
            </b>
          </div>
          <div>
            Network{' '}
            <b>
              {quality || 'WebRTC'} {rtt != null && ' · ' + rtt + ' ms RTT'}
            </b>
          </div>
          {phone?.quality && (
            <div>
              Requested{' '}
              <b>
                {phone.quality}p · {phone.fps} FPS
              </b>
            </div>
          )}
          {phone?.battery != null && (
            <div>
              Phone battery <b>{phone.battery}%</b>
            </div>
          )}
          <div>
            Microphone{' '}
            <b>{!stream?.getAudioTracks().length ? 'Off' : phone?.muted ? 'Muted' : 'Enabled'}</b>
          </div>
          {!!stream?.getAudioTracks().length && (
            <meter min="0" max="1" value={Math.min(1, Math.sqrt(audio || 0))} aria-label="Audio level" />
          )}
        </div>
        <RemoteControls {...{ phone, send }} />
        <button className="secondary danger" onClick={disconnect}>
          <Unplug />
          Disconnect
        </button>
      </aside>
    )
  }
  if (phase === 'reserved')
    return (
      <aside className="card pairing center">
        <ShieldCheck size={40} />
        <h2>Phone approved</h2>
        <p>Tap Start camera on your phone.</p>
        <button className="secondary" onClick={reset}>
          Cancel pairing
        </button>
      </aside>
    )
  if (phase === 'waiting' && state.match && seconds)
    return (
      <aside className="card pairing center stack">
        <h2>Allow this phone?</h2>
        <strong className="digits">{state.match}</strong>
        <p>Only approve if your phone shows the same digits.</p>
        <button className="primary" onClick={() => confirmCode(true)}>
          Approve phone
        </button>
        <button className="secondary" onClick={() => confirmCode(false)}>
          Decline
        </button>
      </aside>
    )
  if (phase !== 'waiting' || !seconds) {
    const busy = ['starting', 'reconnecting', 'connecting'].includes(phase)
    const title = {
      starting: 'Starting studio',
      connecting: 'Connecting phone',
      reconnecting: 'Reconnecting',
      expired: 'Code expired',
      waiting: 'Code expired',
      error: 'Connection issue',
      ended: 'Session ended',
    }[phase]
    return (
      <aside className="card pairing center" aria-live="polite">
        {busy ? <LoaderCircle className="spin" size={34} /> : <ScanLine size={38} />}
        <h2>{title}</h2>
        <p>
          {error ||
            (busy
              ? attempt
                ? (desktop?.quickKey ? 'Opening the temporary link. ' : 'Waking the free server. ') +
                  'This may take a minute. Retry ' +
                  attempt +
                  ' of 7.'
                : 'Setting up a secure connection…'
              : 'Create a new code to connect a phone.')}
        </p>
        <button
          className={busy ? 'secondary' : 'primary'}
          onClick={busy ? disconnect : desktop?.quickKey ? () => post('configure') : reset}
        >
          {busy ? (
            'Cancel'
          ) : (
            <>
              <RefreshCw />
              {desktop?.quickKey ? 'Back to setup' : 'New pairing code'}
            </>
          )}
        </button>
      </aside>
    )
  }
  return (
    <aside className="card pairing">
      <h2>Connect your phone</h2>
      <p>
        Scan with your phone’s Camera app
        {desktop?.quickKey ? ' and open the temporary link.' : ' or tap Scan QR Code in LensSync.'}
      </p>
      <button
        className="qr"
        title="Enlarge QR code"
        aria-label="Enlarge QR code"
        onClick={() => setLarge(true)}
      >
        <span className="corners" />
        <QRCodeSVG
          title="Single-use pairing QR code"
          value={link}
          size={240}
          level="M"
          marginSize={4}
          fgColor="#101728"
        />
      </button>
      {large && (
        <Modal title="Scan with your phone" close={() => setLarge(false)}>
          <QRCodeSVG className="large-code" value={link} size={460} level="M" marginSize={4} />
          <p>Open the link, then tap Start camera. Only share this code with your own phone.</p>
        </Modal>
      )}
      <div className="expires">
        <Clock3 size={15} />
        Expires in <b>{clock(seconds)}</b>
        <Button title="Refresh pairing code" icon={RefreshCw} onClick={reset} />
      </div>
      {state.code && (
        <div className="manual-code">
          Pairing code <b className="digits">{state.code}</b>
          {desktop?.quickKey && <small className="temporary-address">{origin}/camera</small>}
        </div>
      )}
      <button className="primary" onClick={copy}>
        {copied ? <Check /> : <Link2 />}
        {copied ? 'Link copied' : 'Copy pairing link'}
      </button>
      {manual && (
        <input
          aria-label="Pairing link"
          value={link}
          readOnly
          onFocus={(e) => e.target.select()}
          autoFocus
        />
      )}
    </aside>
  )
}

function Studio({
  turn,
  send,
  confirmCode,
  settings,
  library,
  navigate,
  notify,
  open,
  state,
  stream,
  video,
  reset,
  disconnect,
  caps,
}) {
  const [values, change] = useState([100, 100, 100])
  const filter = imageFilter(values)
  const [mirror, setMirror] = useState(false)
  const [muted, setMuted] = useState(true)
  const [clean, setClean] = useState(false)
  const [wide, setWide] = useState(false)
  const [hidden, hide] = useState(false)
  const [angle, rotate] = useState(0)
  const rotation = (angle + (state.phone?.rotation || 0)) % 360
  const screen = useRef()
  const live = state.phase === 'live' && stream
  const recording = caps.recording
  useEffect(() => {
    video.current.srcObject = stream
    if (!stream) {
      setClean(false)
      hide(false)
      rotate(0)
      setMuted(true)
      setWide(false)
    }
  }, [stream])
  useEffect(() => {
    function escape(e) {
      if (e.key === 'Escape') {
        setWide(false)
        setClean(false)
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])
  useEffect(() => {
    const player = video.current
    const resize = () => {
      if (rotation % 180) {
        const { clientWidth: w, clientHeight: h } = player.parentElement
        Object.assign(player.style, {
          width: h + 'px',
          height: w + 'px',
          left: (w - h) / 2 + 'px',
          top: (h - w) / 2 + 'px',
        })
      } else Object.assign(player.style, { width: '', height: '', left: '', top: '' })
    }
    const observer = new ResizeObserver(resize)
    observer.observe(player.parentElement)
    resize()
    return () => observer.disconnect()
  }, [rotation])
  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen()
    else if (wide || !screen.current.requestFullscreen) setWide(!wide)
    else screen.current.requestFullscreen().catch(() => setWide(true))
  }
  const extraControls = stream && (
          <>
            <div className="utilities">
              {recording ? (
                <button className="secondary" onClick={caps.pause}>
                  {caps.paused ? 'Resume recording' : 'Pause recording'}
                </button>
              ) : (
                <>
                  {window.showSaveFilePicker && (
                    <button
                      className="secondary"
                      disabled={!live}
                      onClick={() => caps.record(stream, true)}
                    >
                      Record to disk
                    </button>
                  )}
                  {!!stream.getAudioTracks().length && (
                    <button
                      className="secondary"
                      disabled={!live}
                      onClick={() => caps.record(stream, false, true)}
                    >
                      Record audio
                    </button>
                  )}
                </>
              )}
              <button
                className="secondary"
                onClick={() => {
                  hide(false)
                  setClean(true)
                }}
                title="Press Escape or double-click to exit"
              >
                Clean output
              </button>
              {document.pictureInPictureEnabled && (
                <button
                  className="secondary"
                  onClick={async () => {
                    try {
                      if (document.pictureInPictureElement) await document.exitPictureInPicture()
                      else await video.current.requestPictureInPicture()
                    } catch {
                      notify('Picture-in-picture is unavailable.')
                    }
                  }}
                >
                  Picture in picture
                </button>
              )}
              <small>Press Esc to exit clean output</small>
            </div>
            <Adjustments {...{ values, change }} expanded={!!desktop} />
            <Performance stats={state.stats} />
          </>
  )
  return (
    <main>
      <div hidden={library}>
        <div className="row page-title">
          <h1>Camera studio</h1>
          <div className="group">
            {desktop?.quickKey && !['error', 'expired', 'ended'].includes(state.phase) && (
              <button className="text-button danger" onClick={disconnect}>
                <Unplug />
                Close temporary link
              </button>
            )}
            {!desktop && (
              <button className="text-button" onClick={() => location.assign('/camera')}>
                <Smartphone />
                Phone mode
              </button>
            )}
            {live && !desktop && (
              <>
                <Button
                  icon={RotateCw}
                  title="Rotate video"
                  onClick={() => rotate((angle + 90) % 360)}
                />
                <Button
                  icon={hidden ? Eye : EyeOff}
                  title={hidden ? 'Show preview' : 'Hide preview'}
                  onClick={() => hide(!hidden)}
                />
              </>
            )}
            <button className="secondary" onClick={settings}>
              <Settings2 />
              Settings
            </button>
          </div>
        </div>
        <div className={'workspace' + (desktop && stream ? ' desktop-workspace' : '')}>
          <div className="preview-column">
          <section className={'card deck' + (clean ? ' wide clean' : wide ? ' wide' : '')} ref={screen}>
            <div className="monitor" onDoubleClick={() => setClean(false)}>
              <video
                autoPlay
                muted={muted}
                ref={video}
                playsInline
                hidden={!stream || hidden}
                style={{
                  filter,
                  transform: (mirror ? 'scaleX(-1) ' : '') + 'rotate(' + rotation + 'deg)',
                }}
              />
              {stream && hidden && <p>Preview hidden</p>}
              {!stream && (
                <div className="placeholder">
                  <img src="/pair.svg" alt="" />
                  <h2>Waiting for camera</h2>
                  <p>Your live preview will appear here</p>
                </div>
              )}
              <span className={'badge ' + (live ? 'live' : '')}>
                <i />
                {live ? 'Live' : stream ? 'Reconnecting' : 'Standby'}
              </span>
              <Button title="Full screen" icon={Fullscreen} onClick={fullscreen} />
            </div>
            {desktop && stream && <div className="preview-tools">
              <button className="secondary" onClick={() => setMirror(!mirror)} aria-pressed={mirror}><FlipHorizontal2 /> Mirror</button>
              <button className="secondary" onClick={() => rotate((angle + 90) % 360)}><RotateCw /> Rotate</button>
              <button className="secondary" onClick={() => hide(!hidden)}><Eye /> {hidden ? 'Show preview' : 'Hide preview'}</button>
            </div>}
            <div className="controls">
              <div className="counter">
                <i className={recording ? 'rec' : ''} />
                {clock(caps.seconds, true)}
              </div>
              <div className="group">
                <Button
                  icon={Camera}
                  title="Take snapshot"
                  disabled={!live}
                  onClick={() => caps.snapshot(video.current, mirror, rotation, filter)}
                />
                <button
                  title={recording ? 'Stop recording' : 'Start recording'}
                  aria-label={recording ? 'Stop recording' : 'Start recording'}
                  className={'record ' + (recording ? 'active' : '')}
                  disabled={!live && !recording}
                  onClick={() => caps.record(stream)}
                >
                  <i />
                </button>
                <Button
                  icon={muted ? VolumeX : Volume2}
                  title={muted ? 'Hear microphone' : 'Mute playback'}
                  disabled={!stream?.getAudioTracks().length}
                  aria-pressed={!muted}
                  onClick={() => setMuted(!muted)}
                />
              </div>
              <Button
                icon={FlipHorizontal2}
                title="Mirror preview and snapshots"
                aria-pressed={mirror}
                onClick={() => setMirror(!mirror)}
              />
            </div>
          </section>
          {desktop && extraControls}
          </div>
          {desktop && stream ? (
            <aside className="desktop-panel" aria-label="Desktop control panel">
              <div className="panel-label">Control panel</div>
              <Outputs {...{ stream, mirror, rotation, filter, notify }} />
              <Pairing {...{ send, confirmCode, state, reset, disconnect, notify, stream }} />
            </aside>
          ) : <Pairing {...{ send, confirmCode, state, reset, disconnect, notify, stream }} />}
        </div>
        {!desktop && extraControls}
        {stream && !desktop?.quickKey && <Mixer {...{ turn, notify, Pairing, video, caps }} />}
        <div className="privacy">
          <ShieldCheck size={17} />
          Encrypted connection
          <span />
          Captures stay on this device
        </div>
      </div>
      <section className="recent">
        <div className="row">
          {library ? <h1>Library</h1> : <h2>Recent captures</h2>}
          <button className="text-button" onClick={() => navigate(library ? '/studio' : '/library')}>
            {library ? 'Back to studio' : 'View library'}
            <ArrowRight size={16} />
          </button>
        </div>
        <Library
          items={library ? caps.items : caps.items.slice(0, 3)}
          remove={caps.remove}
          rename={caps.rename}
          open={open}
        />
      </section>
    </main>
  )
}

function App() {
  const [dark, setDark] = useState(preferredTheme)
  const [modal, setModal] = useState(null)
  const [turn, setTurn] = useState(null)
  const [toast, notify] = useState('')
  const [route, setRoute] = useState(location.pathname)
  const [state, setState] = useState({ phase: 'starting' })
  const [stream, setStream] = useState(null)
  const link = useRef()
  const video = useRef()
  const caps = useCaptures(notify)
  const library = route === '/library' || route === '/library/'
  function navigate(path) {
    history.pushState(null, '', path)
    setRoute(path)
    window.scrollTo(0, 0)
  }
  function stopMedia() {
    caps.stop()
    setStream(null)
  }
  function update(patch) {
    setState((old) => ({ ...old, ...patch }))
  }
  function reset() {
    link.current?.close()
    stopMedia()
    setState({ phase: 'starting' })
    const receiver = (link.current = new Link({ turn, update, onStream: setStream, onStop: stopMedia }))
    receiver.onData = (data) => {
      if (data?.type === 'phone' && !receiver.done) update({ phone: cameraInfo(data) })
    }
    receiver.onOpen = () =>
      receiver.signal({ type: 'studio', name: desktop?.name || 'Studio · ' + location.hostname })
  }
  useEffect(() => {
    // Settings saved while a QR is on screen apply to that upcoming call.
    if (link.current && !link.current.pc) link.current.turn = turn
  }, [turn])
  function disconnect() {
    link.current?.finish('Create a fresh code to start again.', 'ended')
  }
  useEffect(() => {
    if (desktop?.quickKey && ['error', 'expired', 'ended'].includes(state.phase)) post('endQuick')
  }, [state.phase])
  useEffect(() => {
    if (desktop) post('live', Boolean(stream))
  }, [stream])
  useEffect(() => {
    if (phone) return
    if (!library) reset()
    const onPop = () => setRoute(location.pathname)
    const leave = () => {
      link.current?.close()
      stopMedia()
    }
    const show = (event) => {
      if (event.persisted) reset()
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', show)
    return () => {
      leave()
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', show)
    }
  }, [])
  useEffect(() => {
    if (!phone && !library && !link.current) reset()
  }, [library])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('lenssync-theme', dark ? 'dark' : 'light')
    } catch {
      /* Theme still works in memory. */
    }
  }, [dark])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => notify(''), 3700)
    return () => clearTimeout(timer)
  }, [toast])
  const close = () => setModal(null)
  const settings = () => setModal('Connection settings')
  const open = (file) => setModal(file)
  return (
    <>
      <header>
        <div className="bar">
          <div className="brand">
            <img src="/icons/lenssync.svg" alt="" width="35" />
            <img src="/icons/wordmark.svg" width="114" alt="LensSync" />
          </div>
          {!phone && (
            <nav>
              <button onClick={() => navigate('/studio')} aria-current={!library ? 'page' : undefined}>
                <Video />
                {desktop ? 'Camera Studio' : 'Studio'}
              </button>
              <button onClick={() => navigate('/library')} aria-current={library ? 'page' : undefined}>
                <FolderClosed />
                {desktop ? 'Recordings' : 'Library'}
              </button>
              {desktop && (
                <button onClick={() => setModal('Connected Devices')}>
                  <Smartphone />
                  Connected Devices
                </button>
              )}
            </nav>
          )}
          <div className="tools">
            {desktop && <button onClick={settings}>Settings</button>}
            {desktop ? (
              <button onClick={() => setModal('How it works')}>Help</button>
            ) : (
              <Button title="How it works" icon={CircleHelp} onClick={() => setModal('How it works')} />
            )}
            <Button
              title={dark ? 'Light mode' : 'Dark mode'}
              icon={dark ? Sun : Moon}
              onClick={() => setDark(!dark)}
            />
            {phone && <Button title="Connection settings" icon={Settings2} onClick={settings} />}
          </div>
        </div>
      </header>
      {phone ? (
        <Connect initial={ticket} {...{ turn, notify }} />
      ) : (
        <Studio
          turn={turn}
          send={(key, value) => link.current?.signal({ type: 'control', key, value })}
          confirmCode={(allow) => link.current?.send({ type: 'confirm', allow, match: state.match })}
          {...{
            settings,
            library,
            navigate,
            notify,
            open,
            state,
            stream,
            video,
            reset,
            disconnect,
            caps,
          }}
        />
      )}
      {modal && (
        <Modal title={typeof modal === 'string' ? modal : 'Snapshot'} close={close}>
          {modal === 'Connected Devices' ? (
            <div className="stack">
              <p>
                {desktop.name} · {stream ? 'Phone connected via WebRTC' : 'No phone connected'}
              </p>
              {stream && (
                <button
                  className="secondary danger"
                  onClick={() => {
                    disconnect()
                    close()
                  }}
                >
                  Disconnect phone
                </button>
              )}
              <small>
                Manage virtual outputs in Camera Studio. To change the phone, disconnect and create a new
                pairing code.
              </small>
            </div>
          ) : modal === 'Connection settings' ? (
            <Settings {...{ turn, setTurn, close }} active={phone || !!stream} />
          ) : modal === 'How it works' ? (
            <Help />
          ) : (
            <Photo file={modal} />
          )}
        </Modal>
      )}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </>
  )
}

if (desktop) document.documentElement.classList.add('desktop')
createRoot(document.getElementById('root')).render(<App />)
