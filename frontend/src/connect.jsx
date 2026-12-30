import { useEffect, useState } from 'react'
import {
  ChevronRight,
  Clipboard,
  Hash,
  House,
  Monitor,
  ScanQrCode,
  ShieldCheck,
  Download,
} from 'lucide-react'
import Scanner from './scanner.jsx'
import { pairingTicket, endpoints } from './config.js'
import CameraPage from './phone.jsx'

function Manual({ mode, accept, cancel, turn }) {
  const code = mode === 'code'
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [socket, setSocket] = useState(null)
  const [match, setMatch] = useState('')
  useEffect(() => {
    if (!socket) return
    if (import.meta.env.MODE === 'standalone') {
      let cleanup,
        closed = false
      const failed = (message) => {
        if (closed) return
        setSocket(null)
        setMatch('')
        setError(message)
      }
      import('./browser-pair.js')
        .then(({ askForCode }) => {
          if (!closed) cleanup = askForCode(value, turn, setMatch, accept, failed)
        })
        .catch(() => failed('Cannot connect to the pairing service. Try again.'))
      return () => {
        closed = true
        cleanup?.()
      }
    }
    const timeout = setTimeout(() => socket.close(), 45000)
    socket.onopen = () => socket.send(JSON.stringify({ type: 'manual', code: value }))
    socket.onmessage = ({ data }) => {
      const msg = JSON.parse(data)
      if (msg.type === 'pending') setMatch(msg.match)
      else if (msg.type === 'approved' && /^[\w-]{43}$/.test(msg.ticket)) {
        socket.onclose = null
        accept(msg.ticket)
      } else
        setError(
          msg.reason === 'limited'
            ? 'Too many attempts. Wait a minute before retrying.'
            : 'Code unavailable or request declined. Check the studio for a fresh code.',
        )
    }
    socket.onclose = () => {
      setMatch('')
      setSocket(null)
      setError((old) => old || 'Connection closed. Check the code and try again.')
    }
    return () => {
      clearTimeout(timeout)
      socket.onopen = socket.onclose = socket.onmessage = null
      socket.close()
    }
  }, [socket])
  function submit(e) {
    e.preventDefault()
    setError('')
    if (!code) {
      const ticket = pairingTicket(value.trim(), location.origin)
      return ticket ? accept(ticket) : setError('Paste a complete pairing link from this LensSync site.')
    }
    if (import.meta.env.MODE === 'standalone') return setSocket(true)
    try {
      setSocket(
        new WebSocket(
          endpoints(location.origin, import.meta.env.VITE_API_URL, import.meta.env.VITE_WS_URL).socket,
        ),
      )
    } catch {
      setError('Cannot reach signaling. Check connection settings.')
    }
  }
  return (
    <main className="phone">
      <form className="stack card" onSubmit={submit} autoComplete="off">
        <h1>{code ? 'Enter pairing code' : 'Paste pairing link'}</h1>
        {socket ? (
          <>
            {match && <strong className="digits">{match}</strong>}
            <p>
              {match
                ? 'Check that these digits match, then approve on your computer.'
                : 'Requesting approval…'}
            </p>
          </>
        ) : (
          <>
            <label>
              {code ? '8-digit code on your computer' : 'Private link from the studio'}
              <input
                autoFocus
                required
                value={value}
                inputMode={code ? 'numeric' : 'url'}
                spellCheck={false}
                autoCapitalize="none"
                autoComplete="off"
                pattern={code ? '[0-9]{8}' : undefined}
                maxLength={code ? 9 : 2048}
                onChange={(e) => setValue(code ? e.target.value.replace(/\s/g, '') : e.target.value)}
              />
            </label>
            <button className="primary">{code ? 'Request approval' : 'Continue'}</button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button type="button" className="secondary" onClick={cancel}>
          Cancel
        </button>
      </form>
    </main>
  )
}

export default function Connect({ initial, ...props }) {
  const [ticket, setTicket] = useState(initial)
  const [scanned, setScanned] = useState(false)
  const [mode, setMode] = useState('home')
  const [install, setInstall] = useState(null)
  const [offline, setOffline] = useState(!navigator.onLine)
  useEffect(() => {
    const offer = (e) => {
      e.preventDefault()
      setInstall(e)
    }
    const online = () => setOffline(!navigator.onLine)
    window.addEventListener('beforeinstallprompt', offer)
    window.addEventListener('online', online)
    window.addEventListener('offline', online)
    return () => {
      window.removeEventListener('beforeinstallprompt', offer)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', online)
    }
  }, [])
  function cancel() {
    setScanned(false)
    setTicket(null)
    setMode('home')
  }
  function accept(key) {
    setTicket(key)
    setMode('home')
  }
  function scan() {
    setScanned(true)
    setMode('scan')
  }
  if (ticket) return <CameraPage {...props} ticket={ticket} scanned={scanned} cancel={cancel} />
  if (mode === 'scan')
    return (
      <Scanner
        {...{ accept, cancel }}
        manual={() => {
          setScanned(false)
          setMode('code')
        }}
      />
    )
  if (mode !== 'home') return <Manual {...{ mode, accept, cancel }} turn={props.turn} />
  return (
    <>
      <main className="connect stack">
        <section className="intro">
          <img src="/pair.svg" alt="Phone streaming to a computer" />
          <h1>
            Your phone. Your webcam.
            <br />
            <span>Anywhere.</span>
          </h1>
        </section>
        {offline && <p role="alert">You’re offline. Reconnect to pair with a computer.</p>}
        <button className="primary scan-action" onClick={scan} disabled={offline}>
          <ScanQrCode />
          Scan QR Code
        </button>
        <div className="alternatives card">
          <button onClick={() => setMode('code')}>
            <Hash />
            Enter pairing code
            <ChevronRight />
          </button>
          <button onClick={() => setMode('paste')}>
            <Clipboard />
            Paste pairing link
            <ChevronRight />
          </button>
        </div>
        <section className="instructions">
          <h2>How to connect</h2>
          <ol>
            <li>
              {import.meta.env.MODE === 'standalone'
                ? 'Open this site on your computer.'
                : 'Open LensSync on your computer.'}
            </li>
            <li>Scan the QR code in Camera Studio.</li>
            <li>
              Choose your devices and tap <b>Start camera</b>.
            </li>
          </ol>
          <small>
            <ShieldCheck />
            Only pair with your own computer.
          </small>
        </section>
        {import.meta.env.MODE === 'standalone' && (
          <small className="web-privacy">
            PeerJS helps the two browsers connect. Your video and audio stay between the devices unless
            you configure a TURN relay.
          </small>
        )}
        {install && (
          <button
            className="secondary"
            onClick={() => {
              install.prompt()
              setInstall(null)
            }}
          >
            <Download />
            Add to Home Screen
          </button>
        )}
      </main>
      <nav className="mobile-nav" aria-label="Mobile">
        <button aria-current="page" onClick={() => window.scrollTo(0, 0)}>
          <House />
          Connect
        </button>
        <button onClick={scan} disabled={offline}>
          <ScanQrCode />
          Scan QR Code
        </button>
        {!document.querySelector('meta[name="lenssync-quick"]') && (
          <button onClick={() => location.assign('/studio')}>
            <Monitor />
            Studio mode
          </button>
        )}
      </nav>
    </>
  )
}
