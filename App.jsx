import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { rgbToLab, deltaE2000, rgbDistance, luminance } from './colourScience'

const DB_NAME = 'ChromaScanDatabase'
const DB_VERSION = 1
const STORE = 'analysisRecords'
const LEGACY_KEY = 'chromascan_educational_history'
const API_URL = 'http://127.0.0.1:8000'

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function dbAll() {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).getAll()
    req.onsuccess = () => resolve(req.result || [])
    req.onerror = () => reject(req.error)
  })
}
async function dbPut(record) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(record)
    tx.oncomplete = () => resolve(record)
    tx.onerror = () => reject(tx.error)
  })
}
async function dbDelete(id) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(id)
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error)
  })
}
async function migrateLegacy() {
  const legacy = localStorage.getItem(LEGACY_KEY)
  if (!legacy) return
  try {
    const rows = JSON.parse(legacy)
    if (Array.isArray(rows)) {
      const existing = await dbAll()
      const ids = new Set(existing.map(x => x.id))
      for (const row of rows) if (row?.id && !ids.has(row.id)) await dbPut(row)
    }
  } catch (e) { console.warn('Legacy history migration skipped:', e) }
}
async function sha256(value) {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('')
}
function dataUrlFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = src
  })
}
function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}
function averagePixels(imageData) {
  const d = imageData.data
  let r = 0, g = 0, b = 0, count = 0
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 10) continue
    r += d[i]; g += d[i + 1]; b += d[i + 2]; count++
  }
  if (!count) throw new Error('No readable pixels found in the selected region.')
  return { red: Math.round(r / count), green: Math.round(g / count), blue: Math.round(b / count) }
}
function rgbHex({ red, green, blue }) {
  return `#${[red, green, blue].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`
}

export default function App() {
  const [records, setRecords] = useState([])
  const [tab, setTab] = useState('Dashboard')
  const [imageSrc, setImageSrc] = useState('')
  const [imageFile, setImageFile] = useState(null)
  const [analysis, setAnalysis] = useState(null)
  const [calibration, setCalibration] = useState(null)
  const [cameraOn, setCameraOn] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [compareA, setCompareA] = useState('')
  const [compareB, setCompareB] = useState('')
  const [roi, setRoi] = useState({ x: 0, y: 0, width: 100, height: 100 })
  const [sampleName, setSampleName] = useState('')
  const [sampleType, setSampleType] = useState('Educational image')
  const [notes, setNotes] = useState('')
  const [verificationId, setVerificationId] = useState('')
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const fileInputRef = useRef(null)

  const refresh = useCallback(async () => {
    await migrateLegacy()
    setRecords(await dbAll())
  }, [])

  useEffect(() => { refresh().catch(e => setError(e.message)) }, [refresh])
  useEffect(() => {
    const onOnline = () => { setOnline(true); syncPending() }
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      stopCamera()
    }
  }, [])

  const pending = records.filter(r => r.syncStatus !== 'synced').length
  const synced = records.length - pending
  const average = useMemo(() => {
    if (!records.length) return null
    return ['red', 'green', 'blue'].map(k => records.reduce((s, r) => s + Number(r[k] || 0), 0) / records.length)
  }, [records])
  const filtered = useMemo(() => records.filter(r => {
    const q = search.toLowerCase()
    const date = (r.createdAt || r.date || '').slice(0, 10)
    return (!q || [r.id, r.sampleName, r.sampleType, r.hex, r.hex_color].join(' ').toLowerCase().includes(q)) &&
      (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo)
  }).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))), [records, search, dateFrom, dateTo])
  const selectedA = records.find(r => r.id === compareA)
  const selectedB = records.find(r => r.id === compareB)

  function stopCamera() {
    if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop())
    streamRef.current = null
    setCameraOn(false)
  }
  async function startCamera() {
    setError(''); setMessage('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is unavailable. Use image upload instead.')
      stopCamera()
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      streamRef.current = stream
      if (videoRef.current) videoRef.current.srcObject = stream
      setCameraOn(true)
    } catch (e) { setError(e.message || 'Could not start camera.') }
  }
  async function captureCamera() {
    const video = videoRef.current
    if (!video || !video.videoWidth) return setError('Camera is not ready yet.')
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth; canvas.height = video.videoHeight
    canvas.getContext('2d').drawImage(video, 0, 0)
    const src = canvas.toDataURL('image/jpeg', 0.92)
    const blob = await (await fetch(src)).blob()
    setImageSrc(src); setImageFile(new File([blob], 'camera-capture.jpg', { type: 'image/jpeg' }))
    setAnalysis(null); stopCamera(); setMessage('Image captured. You can now analyse it.')
  }
  async function handleFile(file) {
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('Please choose an image file.')
    if (file.size > 15 * 1024 * 1024) return setError('Please choose an image smaller than 15 MB.')
    try {
      setError(''); setMessage('')
      const src = await dataUrlFromFile(file)
      setImageSrc(src); setImageFile(file); setAnalysis(null)
      setRoi({ x: 0, y: 0, width: 100, height: 100 })
      setMessage('Image loaded. Adjust the analysis region if required.')
    } catch { setError('Unable to read this image.') }
  }
  async function analyseImage() {
    if (!imageSrc) return setError('Capture or upload an image first.')
    setBusy(true); setError(''); setMessage('')
    try {
      const image = await loadImage(imageSrc)
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight))
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      const x = Math.floor(canvas.width * roi.x / 100)
      const y = Math.floor(canvas.height * roi.y / 100)
      const w = Math.max(1, Math.floor(canvas.width * roi.width / 100))
      const h = Math.max(1, Math.floor(canvas.height * roi.height / 100))
      const pixels = ctx.getImageData(x, y, Math.min(w, canvas.width - x), Math.min(h, canvas.height - y))
      const rgb = averagePixels(pixels)
      const lab = rgbToLab(rgb.red, rgb.green, rgb.blue)
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      let brightness = 0, sharpness = 0, n = 0
      for (let i = 0; i < data.length; i += 16) { brightness += luminance(data[i], data[i + 1], data[i + 2]); n++ }
      brightness /= Math.max(1, n)
      // Lightweight edge-energy estimate; informational only.
      for (let yy = 1; yy < canvas.height - 1; yy += 3) {
        for (let xx = 1; xx < canvas.width - 1; xx += 3) {
          const p = (yy * canvas.width + xx) * 4
          const right = p + 4, down = p + canvas.width * 4
          sharpness += Math.abs(data[p] - data[right]) + Math.abs(data[p] - data[down])
        }
      }
      const quality = brightness < 35 ? 'Image may be too dark' : brightness > 225 ? 'Image may be overexposed' : sharpness / Math.max(1, n) < 1.2 ? 'Image may be soft or blurred' : 'Basic image checks passed'
      const hex = rgbHex(rgb)
      const delta = calibration ? deltaE2000(lab, calibration.lab) : null
      setAnalysis({ ...rgb, hex, lab, brightness: Number(brightness.toFixed(2)), sharpness: Number((sharpness / Math.max(1, n)).toFixed(2)), width: image.naturalWidth, height: image.naturalHeight, fileSize: imageFile?.size || 0, quality, deltaE: delta == null ? null : Number(delta.toFixed(2)) })
      setMessage('Colour statistics calculated for the selected image region.')
    } catch (e) { setError(e.message || 'Analysis failed.') }
    finally { setBusy(false) }
  }
  async function setAsReference() {
    if (!imageSrc) return setError('Upload a reference image first.')
    const old = analysis
    if (!old) { await analyseImage(); return setError('Run analysis, then choose Set current measurement as reference.') }
    setCalibration({ rgb: { red: old.red, green: old.green, blue: old.blue }, lab: old.lab, hex: old.hex, setAt: new Date().toISOString() })
    setMessage('Reference colour measurement saved for educational comparison.')
  }
  async function saveRecord() {
    if (!analysis) return setError('Analyse an image before saving a record.')
    setBusy(true); setError('')
    try {
      const id = crypto.randomUUID ? crypto.randomUUID() : `CHR-${Date.now()}-${Math.random().toString(16).slice(2)}`
      const createdAt = new Date().toISOString()
      const record = {
        id, sampleName: sampleName.trim() || `Image ${records.length + 1}`, sampleType, notes,
        createdAt, imageData: imageSrc, ...analysis, syncStatus: 'pending', backendId: null,
        roi: { ...roi }, calibration: calibration ? { hex: calibration.hex, lab: calibration.lab } : null
      }
      record.hash = await sha256(JSON.stringify({ ...record, hash: undefined, syncStatus: undefined, backendId: undefined }))
      await dbPut(record); await refresh()
      setMessage(`Record saved locally. Integrity hash: ${record.hash.slice(0, 16)}…`)
      if (navigator.onLine) await syncOne(record)
    } catch (e) { setError(`Could not save record: ${e.message}`) }
    finally { setBusy(false) }
  }
  async function syncOne(record) {
    try {
      const response = await fetch(`${API_URL}/analyses`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_record_id: record.id, test_id: null,
          red: record.red, green: record.green, blue: record.blue, hex_color: record.hex,
          width: record.width, height: record.height, file_size: record.fileSize || 0,
          brightness: record.brightness, sharpness: record.sharpness, quality_message: record.quality
        })
      })
      if (!response.ok) throw new Error((await response.json()).detail || `HTTP ${response.status}`)
      const payload = await response.json()
      await dbPut({ ...record, syncStatus: 'synced', backendId: payload.analysis?.id || record.backendId })
      await refresh()
      return true
    } catch (e) { setMessage(`Saved locally; sync pending (${e.message}).`); return false }
  }
  async function syncPending() {
    if (!navigator.onLine) return
    const rows = await dbAll()
    for (const row of rows) if (row.syncStatus !== 'synced') await syncOne(row)
    await refresh()
  }
  async function deleteRecord(id) {
    if (!window.confirm('Delete this local record? This cannot be undone.')) return
    await dbDelete(id); await refresh(); setMessage('Local record deleted.')
  }
  async function verifyRecord(record) {
    const payload = { ...record }
    const expected = await sha256(JSON.stringify({ ...payload, hash: undefined, syncStatus: undefined, backendId: undefined }))
    setMessage(expected === record.hash ? 'Integrity check passed: the stored record matches its SHA-256 hash.' : 'Integrity check failed: record contents do not match the saved hash.')
  }
  function exportJSON() {
    const blob = new Blob([JSON.stringify({ format: 'ChromaScanBackup', version: 1, exportedAt: new Date().toISOString(), records }, null, 2)], { type: 'application/json' })
    downloadBlob(blob, `ChromaScan_Backup_${new Date().toISOString().slice(0, 10)}.json`)
  }
  async function importJSON(file) {
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text())
      const rows = Array.isArray(parsed) ? parsed : parsed.records
      if (!Array.isArray(rows)) throw new Error('Backup does not contain a records array.')
      const existing = new Set((await dbAll()).map(r => r.id))
      let added = 0
      for (const row of rows) {
        if (!row?.id || existing.has(row.id)) continue
        await dbPut({ ...row, syncStatus: row.syncStatus || 'pending' }); added++
      }
      await refresh(); setMessage(`Restore complete: ${added} new records imported. Existing records were kept.`)
    } catch (e) { setError(`Import failed: ${e.message}`) }
  }
  function exportCSV() {
    const cols = ['id', 'sampleName', 'sampleType', 'createdAt', 'red', 'green', 'blue', 'hex', 'brightness', 'sharpness', 'syncStatus', 'hash']
    const lines = [cols.join(','), ...filtered.map(r => cols.map(k => `"${String(r[k] ?? '').replaceAll('"', '""')}"`).join(','))]
    downloadBlob(new Blob([lines.join('\n')], { type: 'text/csv' }), 'ChromaScan_Records.csv')
  }
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob); const a = document.createElement('a')
    a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url)
  }
  async function openPdf(record) {
    if (!record.backendId) return setError('This record is not synced yet. Sync it before requesting a server PDF report.')
    window.open(`${API_URL}/analyses/${record.backendId}/report`, '_blank', 'noopener,noreferrer')
  }
  async function lookupVerification() {
    if (!verificationId.trim()) return
    try {
      const res = await fetch(`${API_URL}/verify/${encodeURIComponent(verificationId.trim())}`)
      if (!res.ok) throw new Error((await res.json()).detail || 'Record not found')
      const data = await res.json()
      setMessage(`Server record found. Integrity reference: ${data.client_record_id}. Stored RGB: ${data.rgb}. This confirms record lookup only, not the validity of an experiment.`)
    } catch (e) { setError(e.message) }
  }

  const nav = ['Dashboard', 'Capture Image', 'Calibration', 'Image Analysis', 'Results', 'Records', 'Analysis History', 'Verification']
  return <div className="app-container">
    <header className="app-header"><div><h1>🎨 ChromaScan</h1><p>Educational Image Colour Analysis Platform</p></div><div className="header-status"><span className={online ? 'dot online' : 'dot offline'} /> {online ? 'Online' : 'Offline'} · {pending} pending sync</div></header>
    <nav className="main-navigation">{nav.map(n => <button key={n} className={tab === n ? 'active' : ''} onClick={() => setTab(n)}>{n}</button>)}</nav>
    <main className="main-content">
      {error && <div className="error-message">{error}<button className="dismiss" onClick={() => setError('')}>×</button></div>}
      {message && <div className="notice-message">{message}<button className="dismiss" onClick={() => setMessage('')}>×</button></div>}
      {tab === 'Dashboard' && <section>
        <h2>Dashboard</h2><p className="intro">Overview of locally stored educational image-colour records.</p>
        <div className="dashboard-grid">
          <Stat title="Total Records" value={records.length} />
          <Stat title="Pending Sync" value={pending} />
          <Stat title="Synced Records" value={synced} />
          <Stat title="Connection" value={online ? 'Online' : 'Offline'} />
          <Stat title="Storage" value="IndexedDB" />
          <Stat title="Reference" value={calibration?.hex || 'Not set'} />
        </div>
        <div className="panel"><h3>Average RGB Values</h3>{average ? <div className="rgb-bars">{['Red', 'Green', 'Blue'].map((k, i) => <div key={k}><label>{k}: {average[i].toFixed(1)}</label><div className="bar"><span style={{ width: `${average[i] / 255 * 100}%` }} /></div></div>)}</div> : <p>No records saved yet.</p>}</div>
        <div className="button-row"><button onClick={() => setTab('Capture Image')}>Start image capture</button><button className="secondary-button" onClick={syncPending}>Sync pending records</button><button className="secondary-button" onClick={exportJSON}>Export backup</button></div>
      </section>}
      {tab === 'Capture Image' && <section>
        <h2>Capture Image</h2><p className="intro">Use a camera or upload an image. No location data is collected.</p>
        <div className="panel"><div className="button-row"><button onClick={startCamera}>Start camera</button><button className="secondary-button" onClick={stopCamera}>Stop camera</button></div>
          <video ref={videoRef} className="camera-preview" autoPlay playsInline muted />
          {cameraOn && <button onClick={captureCamera}>Capture frame</button>}
          <div className="form-group"><label>Upload image</label><input ref={fileInputRef} type="file" accept="image/*" onChange={e => handleFile(e.target.files?.[0])} /></div>
          {imageSrc && <div className="image-preview-container"><img className="image-preview" src={imageSrc} alt="Selected image preview" /><p>{imageFile?.name || 'Camera image'} · {formatBytes(imageFile?.size || 0)}</p></div>}
        </div>
      </section>}
      {tab === 'Calibration' && <section>
        <h2>Reference Colour</h2><p className="intro">Set a reference from the currently loaded image measurement. This is a simple reference-image comparison, not certified colour-card calibration.</p>
        <div className="panel"><p>Current reference: <strong>{calibration?.hex || 'Not set'}</strong></p>{calibration && <div className="colour-swatch" style={{ background: calibration.hex }} />}
          <button disabled={!analysis} onClick={setAsReference}>Set current measurement as reference</button>
          <button className="secondary-button" onClick={() => { setCalibration(null); setMessage('Reference cleared.') }}>Clear reference</button>
        </div>
      </section>}
      {tab === 'Image Analysis' && <section>
        <h2>Image Analysis</h2><p className="intro">Measure average pixel colour in a configurable rectangular region.</p>
        {!imageSrc ? <div className="panel"><p>Capture or upload an image first.</p><button onClick={() => setTab('Capture Image')}>Go to capture</button></div> : <>
          <div className="panel"><img className="image-preview" src={imageSrc} alt="Image to analyse" />
            <h3>Region of interest (%)</h3><div className="roi-grid">
              {Object.entries(roi).map(([key, value]) => <label key={key}>{key.toUpperCase()} <input type="number" min={key === 'width' || key === 'height' ? 1 : 0} max={100} value={value} onChange={e => setRoi(v => ({ ...v, [key]: Math.max(0, Math.min(100, Number(e.target.value))) }))} /></label>)}
            </div>
            <div className="form-group"><label>Sample name</label><input value={sampleName} onChange={e => setSampleName(e.target.value)} placeholder="Optional sample label" /></div>
            <div className="form-group"><label>Image category</label><select value={sampleType} onChange={e => setSampleType(e.target.value)}><option>Educational image</option><option>Colour reference</option><option>Camera test</option><option>Other</option></select></div>
            <div className="form-group"><label>Notes</label><textarea value={notes} onChange={e => setNotes(e.target.value)} rows="3" /></div>
            <div className="button-row"><button disabled={busy} onClick={analyseImage}>{busy ? 'Analysing…' : 'Analyse image'}</button><button disabled={!analysis} className="secondary-button" onClick={saveRecord}>Save record</button></div>
          </div>
        </>}
      </section>}
      {tab === 'Results' && <section><h2>Analysis Results</h2>{analysis ? <ResultPanel analysis={analysis} /> : <div className="panel"><p>No current analysis. Choose Image Analysis and run an analysis.</p></div>}</section>}
      {tab === 'Records' && <section>
        <h2>Records</h2><div className="records-toolbar"><input placeholder="Search records…" value={search} onChange={e => setSearch(e.target.value)} /><button onClick={exportCSV}>Export CSV</button><button className="secondary-button" onClick={exportJSON}>JSON backup</button><label className="file-button">Restore JSON<input type="file" accept="application/json,.json" onChange={e => importJSON(e.target.files?.[0])} /></label></div>
        <div className="history-filters"><label>From<input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} /></label><label>To<input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} /></label><button className="secondary-button" onClick={() => { setSearch(''); setDateFrom(''); setDateTo('') }}>Clear filters</button></div>
        <div className="records-list">{filtered.map(r => <RecordCard key={r.id} record={r} onDelete={deleteRecord} onVerify={verifyRecord} onSync={syncOne} onPdf={openPdf} />)}{!filtered.length && <div className="panel">No matching records.</div>}</div>
      </section>}
      {tab === 'Analysis History' && <section><h2>Analysis History & Comparison</h2><p className="intro">Compare saved RGB measurements. Similarity is a simplified mathematical image-colour comparison only.</p>
        <div className="comparison-section"><div className="compare-controls"><label>Record A<select value={compareA} onChange={e => setCompareA(e.target.value)}><option value="">Choose record</option>{records.map(r => <option key={r.id} value={r.id}>{r.sampleName} · {r.hex}</option>)}</select></label><label>Record B<select value={compareB} onChange={e => setCompareB(e.target.value)}><option value="">Choose record</option>{records.map(r => <option key={r.id} value={r.id}>{r.sampleName} · {r.hex}</option>)}</select></label></div>
          {selectedA && selectedB && <Comparison a={selectedA} b={selectedB} />}
        </div>
      </section>}
      {tab === 'Verification' && <section><h2>Record Verification</h2><p className="intro">Look up a server-synchronised record by its client record ID. This checks record availability only; it does not validate an experiment or its conclusions.</p>
        <div className="panel"><label>Client Record ID<input value={verificationId} onChange={e => setVerificationId(e.target.value)} placeholder="Paste record ID" /></label><button onClick={lookupVerification}>Verify server record</button></div>
        <p className="small-note">Each saved record also includes a SHA-256 integrity hash. Use “Check integrity” in Records to compare its current contents with the saved hash.</p>
      </section>}
    </main>
    <footer className="app-footer"><p>ChromaScan · Educational Image Colour Analysis</p><p>Measurements are affected by lighting, camera settings and image conditions. Not for medical, chemical or safety decisions.</p></footer>
  </div>
}

function Stat({ title, value }) { return <div className="dashboard-card"><h3>{title}</h3><div className="dashboard-number">{value}</div></div> }
function ResultPanel({ analysis: a }) {
  return <div className="result-card"><h3>Measured Colour</h3><div className="colour-swatch large" style={{ background: a.hex }} /><div className="results-grid">
    <p><b>RGB</b><br />{a.red}, {a.green}, {a.blue}</p><p><b>HEX</b><br />{a.hex}</p>
    <p><b>CIELAB</b><br />L* {a.lab.L.toFixed(2)}, a* {a.lab.a.toFixed(2)}, b* {a.lab.b.toFixed(2)}</p>
    <p><b>Delta E 2000</b><br />{a.deltaE == null ? 'Set a reference first' : a.deltaE}</p>
    <p><b>Brightness</b><br />{a.brightness} / 255</p><p><b>Sharpness estimate</b><br />{a.sharpness}</p>
    <p><b>Dimensions</b><br />{a.width} × {a.height}px</p><p><b>File size</b><br />{formatBytes(a.fileSize)}</p>
  </div><p className="quality-note">{a.quality}</p></div>
}
function RecordCard({ record: r, onDelete, onVerify, onSync, onPdf }) {
  return <article className="record-card"><div className="record-top"><h3>{r.sampleName || 'Image record'}</h3><span className={`status ${r.syncStatus === 'synced' ? 'ok' : 'pending'}`}>{r.syncStatus || 'pending'}</span></div>
    <div className="colour-swatch" style={{ background: r.hex || r.hex_color || '#eee' }} /><p><b>HEX:</b> {r.hex || r.hex_color} · <b>RGB:</b> {r.red}, {r.green}, {r.blue}</p><p><b>Date:</b> {new Date(r.createdAt || r.date || Date.now()).toLocaleString()}</p><p><b>Quality:</b> {r.quality || r.quality_message || 'Not recorded'}</p><p className="hash-value">{r.hash || 'Legacy record: no stored SHA-256 hash'}</p>
    <div className="button-row"><button className="secondary-button" onClick={() => onVerify(r)}>Check integrity</button>{r.syncStatus !== 'synced' && <button onClick={() => onSync(r)}>Sync</button>}{r.backendId && <button className="secondary-button" onClick={() => onPdf(r)}>PDF report</button>}<button className="danger-button" onClick={() => onDelete(r.id)}>Delete</button></div>
  </article>
}
function Comparison({ a, b }) {
  const dist = rgbDistance({ red: a.red, green: a.green, blue: a.blue }, { red: b.red, green: b.green, blue: b.blue })
  const delta = deltaE2000(a.lab || rgbToLab(a.red, a.green, a.blue), b.lab || rgbToLab(b.red, b.green, b.blue))
  const similarity = Math.max(0, 100 * (1 - dist / Math.sqrt(3 * 255 ** 2)))
  return <div className="comparison-result"><div><div className="colour-swatch" style={{ background: a.hex }} /><b>{a.sampleName}</b><small>{a.hex}</small></div><div><div className="colour-swatch" style={{ background: b.hex }} /><b>{b.sampleName}</b><small>{b.hex}</small></div><div className="comparison-metrics"><p>RGB distance: <b>{dist.toFixed(2)}</b></p><p>Delta E 2000: <b>{delta.toFixed(2)}</b></p><p>Educational similarity estimate: <b>{similarity.toFixed(1)}%</b></p></div></div>
}
