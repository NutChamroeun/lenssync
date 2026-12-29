import { useEffect, useRef, useState } from 'react'
import { createStore, del, set, values } from 'idb-keyval'
import { Camera, Download, Film, FolderOpen, Trash2 } from 'lucide-react'

const storage = createStore('lenssync-local', 'captures')
const stamp = (n) => String(n).padStart(2, '0')
export function clock(seconds, hours = false) {
  return [...(hours ? [Math.floor(seconds / 3600)] : []), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(stamp)
    .join(':')
}

function download({ blob, name }) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export function useCaptures(notify) {
  const [items, setItems] = useState([])
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const recorder = useRef(null)
  useEffect(() => {
    values(storage)
      .then((list) => setItems(list.sort((a, b) => b.time - a.time)))
      .catch(() => notify('Local storage unavailable. Captures will download instead.'))
    return () => stop()
  }, [])
  useEffect(() => {
    if (!recording) return
    const start = Date.now()
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 500)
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

  function snapshot(video, mirror, rotation = 0) {
    if (!video?.videoWidth) return notify('Wait for the first camera frame.')
    const canvas = document.createElement('canvas')
    canvas.width = rotation % 180 ? video.videoHeight : video.videoWidth
    canvas.height = rotation % 180 ? video.videoWidth : video.videoHeight
    const ctx = canvas.getContext('2d')
    if (mirror) ctx.setTransform(-1, 0, 0, 1, canvas.width, 0)
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.rotate((rotation * Math.PI) / 180)
    ctx.drawImage(video, -video.videoWidth / 2, -video.videoHeight / 2)
    canvas.toBlob((blob) => save(blob, 'Snapshot'), 'image/png')
  }

  function stop() {
    if (recorder.current?.state === 'recording') recorder.current.stop()
    recorder.current = null
    setRecording(false)
  }

  function record(stream) {
    if (recording) return stop()
    if (!window.MediaRecorder) return notify('Recording is unavailable in this browser.')
    try {
      const mimeType = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      )
      const writer = new MediaRecorder(stream, mimeType ? { mimeType } : {})
      const chunks = []
      writer.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }
      writer.onerror = () => notify('Recording interrupted. Check your device storage.')
      writer.onstop = () => {
        if (recorder.current === writer) stop()
        save(new Blob(chunks, { type: writer.mimeType || chunks[0]?.type }), 'Recording')
      }
      writer.start(1000)
      recorder.current = writer
      setSeconds(0)
      setRecording(true)
    } catch {
      notify('Could not start recording. Try a current Chrome or Safari browser.')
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
  return { items, recording, seconds, snapshot, record, stop, remove }
}

function Capture({ file, remove, open }) {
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
        <video controls src={url} playsInline preload="metadata" />
      )}
      <div className="capture-info">
        <Icon size={18} />
        <div>
          <b>{file.kind}</b>
          <small>
            {new Date(file.time).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}
          </small>
        </div>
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

export function Library({ items, remove, open }) {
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
        <Capture key={file.name} file={file} open={open} remove={remove} />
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
