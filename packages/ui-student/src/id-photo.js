/**
 * The ID card photo on the student's device (step 8.27.58). The camera is asked for only when the student chooses it, the still is
 * resized on the device, and nothing leaves the device until the student confirms. The image and the camera stream are held here, in
 * memory, never in the host's view state, which holds no record data: the view state keeps only the stage. The stream stops when the
 * student leaves the screen, and a held still is dropped once it is sent, replaced or cancelled.
 */
export const PHOTO_LIMITS = Object.freeze({ maxBytes: 5 * 1024 * 1024, longSide: 1280, types: ['image/jpeg', 'image/png'] })

/** Why a file cannot be used, as a message key, or null. */
export const fileProblem = (file) => {
  if (!file || !PHOTO_LIMITS.types.includes(file.type)) return 'photo.error.type'
  if (!(file.size > 0) || file.size > PHOTO_LIMITS.maxBytes) return 'photo.error.size'
  return null
}

/** The size to draw a still at: at most 1280 pixels on the long side, never enlarged. */
export const fitSize = (width, height, longSide = PHOTO_LIMITS.longSide) => {
  if (!(width > 0) || !(height > 0)) return null
  const scale = Math.min(1, longSide / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** The message key for why the camera could not open. */
export const cameraReason = (error) => {
  const name = error?.name ?? ''
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'photo.reason.denied'
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'photo.reason.none'
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'photo.reason.busy'
  return 'photo.reason.unavailable'
}

let stream = null
let held = null
let watcher = null

export const heldPhoto = () => held
export const cameraOn = () => stream !== null
export const dropPhoto = () => { held = null }

export const stopCamera = () => {
  if (watcher) { clearInterval(watcher); watcher = null }
  if (stream) { for (const track of stream.getTracks()) track.stop(); stream = null }
}

/** Opens the camera. Returns { ok: true } or { ok: false, reason } (a message key). */
export const startCamera = async (nav = globalThis.navigator) => {
  stopCamera()
  if (!nav?.mediaDevices?.getUserMedia) return { ok: false, reason: 'photo.reason.unavailable' }
  try {
    stream = await nav.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
  } catch (error) {
    return { ok: false, reason: cameraReason(error) }
  }
  // The stream stops when the live view is no longer on the page (the student went to another screen) and when the page is hidden.
  watcher = setInterval(() => {
    const video = globalThis.document?.getElementById('id-photo-video')
    if (!video) stopCamera()
    else if (video.srcObject !== stream) attachCamera()
  }, 500)
  globalThis.addEventListener?.('pagehide', stopCamera, { once: true })
  return { ok: true }
}

/** Shows the live stream in the video element once it is on the page. */
export const attachCamera = (tries = 20) => {
  const video = globalThis.document?.getElementById('id-photo-video')
  if (video && stream) { video.srcObject = stream; video.play?.().catch(() => {}); return true }
  if (tries > 0 && stream) globalThis.requestAnimationFrame?.(() => attachCamera(tries - 1))
  return false
}

const drawn = (source, width, height) => {
  const size = fitSize(width, height)
  if (!size) return null
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = size.width; canvas.height = size.height
  canvas.getContext('2d').drawImage(source, 0, 0, size.width, size.height)
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  return { dataUrl, contentType: 'image/jpeg', data: dataUrl.slice(dataUrl.indexOf(',') + 1) }
}

/** Takes a still from the live view, resized, and stops the camera. Returns whether a photo is now held. */
export const captureStill = () => {
  const video = globalThis.document?.getElementById('id-photo-video')
  const still = video ? drawn(video, video.videoWidth, video.videoHeight) : null
  if (!still) return false
  held = still
  stopCamera()
  return true
}

/** Reads a chosen file, resized to at most 1280 pixels. Returns { ok: true } or { ok: false, reason }. */
export const useFile = async (file) => {
  const problem = fileProblem(file)
  if (problem) return { ok: false, reason: problem }
  try {
    const bitmap = await globalThis.createImageBitmap(file)
    const still = drawn(bitmap, bitmap.width, bitmap.height)
    bitmap.close?.()
    if (!still) return { ok: false, reason: 'photo.error.read' }
    held = still
    stopCamera()
    return { ok: true }
  } catch {
    return { ok: false, reason: 'photo.error.read' }
  }
}
