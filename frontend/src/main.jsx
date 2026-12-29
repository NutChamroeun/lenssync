import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowRight,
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
import { Link, direct } from './link.js'
import { iceServers } from './config.js'
import { clock, Library, Photo, useCaptures } from './captures.jsx'
import CameraPage from './phone.jsx'
import './style.css'

function preferredTheme() {
  try {
    const saved = localStorage.getItem('lenssync-theme')
    if (saved) return saved === 'dark'
  } catch {
    /* Cookies and storage can be blocked. */
  }
  return matchMedia('(prefers-color-scheme: dark)').matches
}

import { Mobile, Scanner } from './mobile'
import { DeviceSettings, preferences, phoneInvite } from './direct'
if (
  !direct &&
  !location.hostname.endsWith('.trycloudflare.com') &&
  import.meta.env.PROD &&
  'serviceWorker' in navigator
)
  navigator.serviceWorker.register('/sw.js').catch(() => {})
const phone =
  (location.pathname === '/' &&
    !new URLSearchParams(location.search).has('studio') &&
    (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ||
      matchMedia('(pointer: coarse) and (max-width: 900px)').matches)) ||
  location.pathname.replace(/\/$/, '') === '/camera'
// Link secrets never go into request URLs, web storage, logs or routing state.
const initial = phone && location.pathname.startsWith('/camera') ? location.hash.slice(1) : ''
if (phone) {
  history.replaceState(null, '', '/camera')
  document.title = 'Phone camera — LensSync'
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
      <p>
        LensSync tries a direct connection first. For restricted networks, enter an authenticated TURN relay
        you trust on each device. Relays can incur bandwidth charges.
      </p>
      <label>
        TURN server <input name="urls" placeholder="turns:relay.example.org:5349" defaultValue={turn?.urls} />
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
  if (direct)
    return (
      <div className="stack">
        <b>Use your phone as a webcam</b>
        <p>
          Connect both devices to the same Wi-Fi. Scan the code with your phone’s normal Camera app. Open the
          link in Safari or Chrome, tap Start camera and allow access.
        </p>
        <p>
          LensSync starts its webcam output when video arrives. Choose LensSync Virtual Camera in your meeting
          app.
        </p>
        <p>
          The temporary HTTPS page and connection messages use Cloudflare. Media goes directly between
          devices. Choose offline mode to pair with an installed LensSync phone app instead.
        </p>
      </div>
    )
  return (
    <div className="stack help">
      <b>1. Open the studio on your computer</b>
      <p>
        Use the deployed HTTPS site or a Quick Tunnel. A localhost link only works on the device that opened
        it.
      </p>
      <b>2. Scan with your phone</b>
      <p>
        Tap Scan QR Code on this site or send the private link to yourself. Only open links from your own
        studio. Choose your camera, then tap Start camera and allow access.
      </p>
      <p>Install from Chrome’s menu on Android or Share → Add to Home Screen in Safari on iPhone.</p>
      <b>3. Keep the phone page open</b>
      <p>
        View the stream here. Use the snapshot or record button to save to this browser. Download important
        files before clearing site data.
      </p>
      <b>Using a meeting app?</b>
      <p>
        Share the preview window or tab. A browser cannot install a system-wide virtual camera or microphone.
      </p>
    </div>
  )
}

function Pairing({ connection, state, reset, disconnect, notify, stream }) {
  const [now, setNow] = useState(Date.now())
  const [scanning, setScanning] = useState(false)
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  const { phase, ticket, until, error, attempt } = state
  const webPair = direct && ticket?.includes('/camera#')
  const link = direct ? ticket : ticket && location.origin + '/camera#' + ticket
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  useEffect(() => {
    setCopied(false)
    setManual(false)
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
  if (phase === 'invited')
    return (
      <aside className="card pairing center">
        <h2>Confirm on your phone</h2>
        <p>Check the computer address, then tap Start Camera on your phone.</p>
        <button className="secondary" onClick={reset}>
          Cancel
        </button>
      </aside>
    )
  if (phase === 'live') {
    const track = stream?.getVideoTracks()[0]
    const { width, height } = track?.getSettings() || {}
    return (
      <aside className="card pairing">
        <div className="connected">
          <div className="bubble">
            <Smartphone size={38} />
          </div>
          <h2>Phone connected</h2>
          <p>
            {direct
              ? 'Choose LensSync Virtual Camera in your meeting app.'
              : 'Your phone is sharing its camera.'}
          </p>
        </div>
        <div className="details">
          <div>
            Video <b>{width ? width + ' × ' + height : 'Live'}</b>
          </div>
          <div>
            Microphone <b>{stream?.getAudioTracks().length ? 'Enabled' : 'Off'}</b>
          </div>
          {state.fps != null && (
            <div>
              Frame rate <b>{state.fps} fps</b>
            </div>
          )}
          {state.rtt != null && (
            <div>
              Network RTT <b>{state.rtt} ms</b>
            </div>
          )}
          {state.audio != null && (
            <div>
              Audio level <meter min="0" max="1" value={state.audio} />
            </div>
          )}
          {state.battery != null && (
            <div>
              Phone battery <b>{state.battery}%</b>
            </div>
          )}
          <div>
            Connection <b>WebRTC</b>
          </div>
        </div>
        {state.controls?.length > 0 && (
          <div className="remote">
            {state.controls.map((command) => (
              <button
                key={command}
                className="secondary"
                onClick={() => {
                  const channel = connection.current?.channel
                  if (channel?.readyState === 'open') channel.send('control:' + command)
                }}
              >
                {
                  {
                    flip: 'Switch lens',
                    rotate: 'Rotate',
                    light: 'Flashlight',
                    focus: 'Autofocus',
                    closer: 'Zoom +',
                    wider: 'Zoom −',
                  }[command]
                }
              </button>
            ))}
          </div>
        )}
        <button className="secondary danger" onClick={disconnect}>
          <Unplug />
          Disconnect
        </button>
      </aside>
    )
  }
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
            (direct && state.browser && phase === 'starting'
              ? 'Creating a temporary HTTPS link via Cloudflare…'
              : null) ||
            (busy
              ? attempt
                ? 'Waking the free server. This may take a minute. Retry ' + attempt + ' of 7.'
                : 'Setting up a secure connection…'
              : 'Create a new code to connect a phone.')}
        </p>
        {direct && phase !== 'connecting' && (
          <button className="secondary" onClick={() => reset(state.browser ? 'offline' : 'browser')}>
            {state.browser ? 'Use offline phone app' : 'Use phone Camera instead'}
          </button>
        )}
        <button className={busy ? 'secondary' : 'primary'} onClick={busy ? disconnect : reset}>
          {busy ? (
            'Cancel'
          ) : (
            <>
              <RefreshCw />
              New pairing code
            </>
          )}
        </button>
      </aside>
    )
  }
  return (
    <aside className="card pairing">
      {scanning && (
        <Modal title="Scan phone QR" close={() => setScanning(false)}>
          <section className="stack">
            <p>On your phone tap Show my QR code, then face the screen toward your PC camera.</p>
            <Scanner
              validate={phoneInvite}
              device={preferences().scanner}
              cancel={() => setScanning(false)}
              accept={(invite) => {
                setScanning(false)
                reset(invite)
              }}
            />
          </section>
        </Modal>
      )}
      <h2>Connect your phone</h2>
      <p>
        {webPair
          ? 'Scan with your phone’s Camera. Open the link, tap Start camera and allow access.'
          : 'Open LensSync on your phone and tap Scan QR Code.'}
      </p>
      {!direct && (
        <input
          maxLength={36}
          aria-label="Computer name"
          placeholder="Computer name (optional)"
          onChange={(e) => {
            if (connection.current) connection.current.displayName = e.target.value.trim()
          }}
        />
      )}
      <div className={webPair ? 'qr phone-link' : 'qr'}>
        <div className="corners" />
        <QRCodeSVG
          title="Single-use pairing QR code"
          value={link}
          size={webPair ? 222 : 184}
          level={webPair ? 'M' : 'H'}
          boostLevel={!webPair}
          marginSize={webPair ? 4 : 2}
          fgColor="#101728"
          imageSettings={
            webPair ? undefined : { src: '/icons/lenssync.svg', width: 32, height: 32, excavate: true }
          }
        />
      </div>
      {direct && !webPair && (
        <button className="primary" onClick={() => setScanning(true)}>
          <ScanLine />
          Scan phone QR
        </button>
      )}
      <div className="expires">
        <Clock3 size={15} />
        Expires in <b>{clock(seconds)}</b>
        <Button title="Refresh pairing code" icon={RefreshCw} onClick={reset} />
      </div>
      {state.code && (
        <p>
          Manual code <strong>{state.code}</strong>
        </p>
      )}
      {state.challenge && (
        <button className="primary" onClick={state.approve}>
          Approve only if phone shows {state.challenge}
        </button>
      )}
      {direct ? (
        <>
          <small>
            {webPair ? 'Temporary Cloudflare link · Direct video' : 'Direct Wi-Fi · No internet required'}
          </small>
          <button className="secondary" onClick={() => reset(webPair ? 'offline' : 'browser')}>
            {webPair ? 'Use offline phone app' : 'Use phone Camera instead'}
          </button>
        </>
      ) : (
        <>
          <div className="or">or</div>
          <button className="primary" onClick={copy}>
            {copied ? <Check /> : <Link2 />}
            {copied ? 'Link copied' : 'Copy pairing link'}
          </button>
        </>
      )}
      {manual && (
        <input aria-label="Pairing link" value={link} readOnly onFocus={(e) => e.target.select()} autoFocus />
      )}
    </aside>
  )
}

function Studio({
  output,
  connection,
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
  const [mirror, setMirror] = useState(false)
  const [muted, setMuted] = useState(true)
  const [hidden, hide] = useState(false)
  const [wide, setWide] = useState(false)
  const screen = useRef()
  const live = state.phase === 'live' && stream
  const recording = caps.recording
  useEffect(() => {
    video.current.srcObject = stream
    if (!stream) {
      hide(false)
      setMuted(true)
      setWide(false)
    }
  }, [stream])
  useEffect(() => {
    function escape(e) {
      if (e.key === 'Escape') setWide(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])
  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen()
    else if (wide || !screen.current.requestFullscreen) setWide(!wide)
    else screen.current.requestFullscreen().catch(() => setWide(true))
  }
  return (
    <main>
      <div hidden={library}>
        <div className="row page-title">
          <h1>Camera studio</h1>
          {live && (
            <button className="secondary" onClick={() => hide(!hidden)}>
              {hidden ? 'Show' : 'Hide'} preview
            </button>
          )}
          {
            <button className="secondary" onClick={settings}>
              <Settings2 />
              Settings
            </button>
          }
        </div>
        <div className="workspace">
          <section className={'card deck' + (wide ? ' wide' : '')} ref={screen}>
            <div className="monitor">
              <video
                autoPlay
                muted={muted}
                ref={video}
                onPlaying={() => {
                  if (direct) connection.current?.send({ type: 'playing' })
                }}
                playsInline
                hidden={!stream || hidden}
                data-zoom={output.zoom}
                data-fit={output.fit}
                data-fps={output.fps}
                style={{
                  rotate: (direct ? output.angle : state.angle || 0) + 'deg',
                  transform: (mirror ? 'scaleX(-1) ' : '') + (direct ? 'scale(' + output.zoom + ')' : ''),
                  objectFit: direct ? output.fit : undefined,
                  filter: direct
                    ? 'brightness(' + output.brightness + '%) contrast(' + output.contrast + '%)'
                    : undefined,
                }}
              />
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
                  onClick={() => caps.snapshot(video.current, mirror)}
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
          <Pairing {...{ connection, state, reset, disconnect, notify, stream }} />
        </div>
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
          <button className="text-button" onClick={() => navigate(library ? '/' : '/library')}>
            {library ? 'Back to studio' : 'View library'}
            <ArrowRight size={16} />
          </button>
        </div>
        <Library items={library ? caps.items : caps.items.slice(0, 3)} remove={caps.remove} open={open} />
      </section>
    </main>
  )
}

function App() {
  const [output, setOutput] = useState(preferences)
  const [ticket, setTicket] = useState(initial)
  const [scan, setScan] = useState(false)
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
  const browser = useRef(true)
  function reset(invite) {
    if (invite === 'offline' || invite === 'browser') {
      browser.current = invite === 'browser'
      invite = undefined
    }
    link.current?.close()
    stopMedia()
    setState({ phase: 'starting', browser: browser.current })
    link.current = new Link({
      browser: browser.current,
      invite: typeof invite === 'string' ? invite : undefined,
      turn,
      update,
      onStream: setStream,
      onStop: stopMedia,
    })
  }
  function disconnect() {
    link.current?.finish('Create a fresh code to start again.', 'ended')
  }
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
  const settings = () => setModal(direct ? 'Camera settings' : 'Connection settings')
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
              <button onClick={() => navigate('/')} aria-current={!library ? 'page' : undefined}>
                <Video />
                Studio
              </button>
              <button onClick={() => navigate('/library')} aria-current={library ? 'page' : undefined}>
                <FolderClosed />
                Library
              </button>
            </nav>
          )}
          <div className="tools">
            {!direct && !phone && (
              <Button title="Phone mode" icon={Smartphone} onClick={() => location.assign('/camera')} />
            )}
            {phone && !ticket && (
              <Button title="Scan QR Code" icon={ScanLine} onClick={() => setScan(true)} />
            )}
            <Button title="How it works" icon={CircleHelp} onClick={() => setModal('How it works')} />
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
        ticket ? (
          <CameraPage {...{ ticket, turn, notify, settings }} />
        ) : (
          <Mobile scan={scan} setScan={setScan} accept={setTicket} />
        )
      ) : (
        <Studio
          {...{
            output,
            connection: link,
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
          {modal === 'Camera settings' ? (
            <DeviceSettings save={setOutput} close={close} />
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

createRoot(document.getElementById('root')).render(<App />)
