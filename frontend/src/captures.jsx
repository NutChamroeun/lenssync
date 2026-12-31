import { useEffect, useRef, useState } from 'react'
import { createStore, del, set, values } from 'idb-keyval'
import { Camera, Download, Film, Pencil, FolderOpen, Trash2 } from 'lucide-react'

const storage = createStore('lenssync-local', 'captures')
const stamp = (n) => String(n).padStart(2, '0')
export function clock(seconds, hours = false) {
  return [...(hours ? [Math.floor(seconds / 3600)] : []), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(stamp)
    .join(':')
}

function download({ blob, name, label }) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = label || name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export function useCaptures(notify) {
  const [items, setItems] = useState([])
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const timer = useRef(),
    pending = useRef(false)
  const [paused, setPaused] = useState(false)
  const recorder = useRef(null)
  useEffect(() => {
    values(storage)
      .then((list) => setItems(list.sort((a, b) => b.time - a.time)))
      .catch(() => notify('Local storage unavailable. Captures will download instead.'))
    return () => stop()
  }, [])
  useEffect(() => {
    if (!recording) return
    const id = setInterval(() => {
      const { elapsed, start } = timer.current
      setSeconds(Math.floor((elapsed + (start == null ? 0 : performance.now() - start)) / 1000))
    }, 250)
    const warn = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      clearInterval(id)
      window.removeEventListener('beforeunload', warn)
    }
  }, [recording])

  async function save(blob, kind) {
    if (!blob?.size) return notify('Capture failed. Try another browser or check your connection.')
    const format = kind === 'Snapshot' ? 'png' : blob.type.includes('mp4') ? 'mp4' : 'webm'
    const time = Date.now()
    const file = { name: 'LensSync-' + time + '.' + format, time, kind, blob }
    try {
      await set(file.name, file, storage)
      setItems((list) => [file, ...list])
      notify(kind + ' saved to your library')
    } catch {
      download(file)
      notify('Browser storage unavailable. Check your downloads.')
    }
  }

  function snapshot(video, mirror, rotation = 0, filter = 'none') {
    if (!video?.videoWidth) return notify('Wait for the first camera frame.')
    const canvas = document.createElement('canvas')
    canvas.width = rotation % 180 ? video.videoHeight : video.videoWidth
    canvas.height = rotation % 180 ? video.videoWidth : video.videoHeight
    const ctx = canvas.getContext('2d')
    if ('filter' in ctx) ctx.filter = filter
    if (mirror) ctx.setTransform(-1, 0, 0, 1, canvas.width, 0)
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.rotate((rotation * Math.PI) / 180)
    ctx.drawImage(video, -video.videoWidth / 2, -video.videoHeight / 2)
    canvas.toBlob((blob) => save(blob, 'Snapshot'), 'image/png')
  }

  function stop() {
    const writer = recorder.current
    if (writer && writer.state !== 'inactive') writer.stop()
    recorder.current = null
    setRecording(false)
    setPaused(false)
  }

  function pause() {
    const writer = recorder.current
    if (writer?.state === 'recording') {
      writer.pause()
      timer.current.elapsed += performance.now() - timer.current.start
      timer.current.start = null
      setPaused(true)
    } else if (writer?.state === 'paused') {
      writer.resume()
      timer.current.start = performance.now()
      setPaused(false)
    }
  }

  async function record(stream, disk = false, audioOnly = false) {
    if (recorder.current) return stop()
    if (!window.MediaRecorder) return notify('Recording is unavailable in this browser.')
    if (pending.current) return
    pending.current = true
    let sink
    try {
      const types = audioOnly
        ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
        : ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
      const mimeType = types.find((type) => MediaRecorder.isTypeSupported(type))
      if (!mimeType) return notify('No compatible recording format found.')
      const input = audioOnly ? new MediaStream(stream.getAudioTracks()) : stream
      const writer = new MediaRecorder(input, { mimeType })
      if (disk) {
        const ext = mimeType.includes('mp4') ? '.mp4' : '.webm'
        const file = await window.showSaveFilePicker({
          suggestedName: 'LensSync-' + Date.now() + ext,
          types: [{ description: 'Video', accept: { [mimeType.split(';')[0]]: [ext] } }],
        })
        if (!stream.active || !stream.getVideoTracks().some((t) => t.readyState === 'live')) return
        sink = await file.createWritable()
        if (!stream.active) return await sink.abort()
      }
      const chunks = []
      let writes = Promise.resolve(),
        failed = false,
        bytes = 0,
        backlog = 0
      writer.ondataavailable = ({ data }) => {
        if (!data.size || failed) return
        bytes += data.size
        if (!sink) {
          chunks.push(data)
          return
        }
        backlog += data.size
        writes = writes
          .then(async () => {
            if (failed) return
            await sink.write(data)
            backlog -= data.size
          })
          .catch(() => {
            failed = true
            if (recorder.current === writer) stop()
          })
        if (backlog > 32 * 1024 * 1024 && recorder.current === writer) {
          stop()
          notify('Recording stopped because the drive is too slow.')
        }
      }
      writer.onerror = () => {
        if (recorder.current === writer) stop()
        notify('Recording interrupted. Check your storage.')
      }
      writer.onstop = async () => {
        if (recorder.current === writer) stop()
        if (!sink)
          return save(
            new Blob(chunks, { type: writer.mimeType || chunks[0]?.type || mimeType }),
            audioOnly ? 'Audio' : 'Recording',
          )
        await writes
        try {
          if (failed || !bytes) {
            await sink.abort()
            notify('No recording saved. Check free disk space.')
          } else {
            await sink.close()
            notify('Recording saved directly to disk')
          }
        } catch {
          notify('Could not finish saving. Check disk space.')
        }
      }
      writer.start(1000)
      recorder.current = writer
      timer.current = { start: performance.now(), elapsed: 0 }
      setSeconds(0)
      setRecording(true)
    } catch (error) {
      await sink?.abort().catch(() => {})
      if (error.name !== 'AbortError')
        notify('Could not start recording. Check browser and storage permissions.')
    } finally {
      pending.current = false
    }
  }

  async function rename(file) {
    const base = window.prompt('Capture name', (file.label || file.name).replace(/\.[^.]+$/, ''))
    if (!base?.trim()) return
    const label =
      base
        .trim()
        .replace(/[\\/:*?"<>|\x00-\x1f]/g, '-')
        .slice(0, 90) + file.name.slice(file.name.lastIndexOf('.'))
    const updated = { ...file, label }
    try {
      await set(file.name, updated, storage)
      setItems((list) => list.map((item) => (item.name === file.name ? updated : item)))
    } catch {
      notify('Unable to rename this capture.')
    }
  }

  async function remove(file) {
    if (!confirm('Delete this capture from this browser?')) return
    try {
      await del(file.name, storage)
      setItems((list) => list.filter((item) => item !== file))
    } catch {
      notify('Unable to remove this capture.')
    }
  }
  return { items, recording, seconds, paused, pause, rename, save, snapshot, record, stop, remove }
}

function Capture({ file, remove, rename, open }) {
  const [url, setUrl] = useState()
  useEffect(() => {
    const u = URL.createObjectURL(file.blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  const photo = file.kind === 'Snapshot'
  const Icon = photo ? Camera : Film
  return (
    <article className="capture card">
      {photo ? (
        <button className="thumb" onClick={() => open(file)}>
          <img src={url} alt="Open snapshot" />
        </button>
      ) : (
        <video controls aria-label={file.kind} src={url} playsInline preload="metadata" />
      )}
      <div className="capture-info">
        <Icon size={18} />
        <div>
          <b>{file.label || file.kind}</b>
          <small>{(file.blob.size / 1048576).toFixed(2)} MB</small>
          <small>
            {new Date(file.time).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}
          </small>
        </div>
        <button className="icon" title="Rename" onClick={() => rename(file)}>
          <Pencil />
        </button>
        <button className="icon" title="Download" onClick={() => download(file)}>
          <Download />
        </button>
        <button className="icon" title="Delete" onClick={() => remove(file)}>
          <Trash2 />
        </button>
      </div>
    </article>
  )
}

export function Library({ items, remove, rename, open }) {
  if (!items.length)
    return (
      <div className="empty card">
        <div className="folder">
          <FolderOpen size={24} />
        </div>
        <div>
          <b>No captures yet</b>
          <p>Snapshots and recordings will appear here on this device.</p>
        </div>
      </div>
    )
  return (
    <div className="gallery">
      {items.map((file) => (
        <Capture key={file.name} file={file} open={open} remove={remove} rename={rename} />
      ))}
    </div>
  )
}

export function Photo({ file }) {
  const image = useRef()
  useEffect(() => {
    const url = URL.createObjectURL(file.blob)
    image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return (
    <>
      <img className="photo" ref={image} alt="Snapshot" />
      <button className="primary" onClick={() => download(file)}>
        <Download />
        Download PNG
      </button>
    </>
  )
}
