import { emptyUi } from './acceptance-view.js'
import { connectedActions } from './connected-actions.js'
import { attachCamera, captureStill, dropPhoto, heldPhoto, startCamera, stopCamera, useFile } from './id-photo.js'
import { emptyPhotoUi } from './id-photo-view.js'

/** The ID card photo actions on the connected Home (step 8.27.58). Nothing is sent until the student presses Send. */
export const PHOTO_PATH = '/v1/platform/id-photo'
const setPhoto = (store, photo, extra = {}) => store.setViewState({ acceptanceUi: { ...emptyUi(), ...store.getState().viewState?.acceptanceUi, ...extra, photo: { ...emptyPhotoUi(), ...photo } } })
const SEND_ERRORS = { ID_PHOTO_LOCKED: 'photo.error.locked', ID_PHOTO_TOO_LARGE: 'photo.error.size', ID_PHOTO_TYPE: 'photo.error.type' }

export const photoActions = {
  async take(store) {
    const opened = await startCamera()
    if (!opened.ok) { setPhoto(store, { stage: 'refused', reason: opened.reason }); return { ok: false, code: opened.reason } }
    setPhoto(store, { stage: 'live' })
    attachCamera()
    return { ok: true }
  },
  capture(store) {
    if (!captureStill()) { stopCamera(); setPhoto(store, { stage: 'refused', reason: 'photo.reason.unavailable' }); return { ok: false } }
    setPhoto(store, { stage: 'preview' })
    return { ok: true }
  },
  cancel(store) { stopCamera(); dropPhoto(); setPhoto(store, { stage: 'start' }); return { ok: true } },
  choose() { globalThis.document?.getElementById('id-photo-file')?.click(); return { ok: true } },
  async file(store, input) {
    const picked = input?.files?.[0]
    if (!picked) return { ok: false }
    const used = await useFile(picked)
    if (input) input.value = ''
    if (!used.ok) { setPhoto(store, { stage: 'start', error: used.reason }); return { ok: false, code: used.reason } }
    setPhoto(store, { stage: 'preview' })
    return { ok: true }
  },
  async send(store) {
    const still = heldPhoto()
    if (!still) { setPhoto(store, { stage: 'start' }); return { ok: false } }
    const stored = await store.change(PHOTO_PATH, { contentType: still.contentType, data: still.data }, 'PUT')
    const ref = stored?.body?.photoRef
    if (stored?.status !== 201 || !ref) { setPhoto(store, { stage: 'preview', error: SEND_ERRORS[stored?.body?.error?.code] ?? 'photo.error.send' }); return { ok: false } }
    const result = await connectedActions.requestId(store, ref)
    if (!result.ok) { setPhoto(store, { stage: 'preview', error: 'photo.error.send' }, { notice: store.getState().viewState?.acceptanceUi?.notice }); return result }
    dropPhoto()
    setPhoto(store, { stage: 'sent' }, { notice: store.getState().viewState?.acceptanceUi?.notice })
    return { ok: true }
  },
  async remove(store) {
    const gone = await store.change(PHOTO_PATH, {}, 'DELETE')
    if (gone?.status !== 200) { setPhoto(store, { stage: 'sent', error: SEND_ERRORS[gone?.body?.error?.code] ?? 'photo.error.send' }); return { ok: false } }
    dropPhoto()
    setPhoto(store, { stage: 'start' })
    return { ok: true }
  },
}

export const photoBindings = {
  click: {
    'id-photo-take': (store) => photoActions.take(store),
    'id-photo-capture': (store) => photoActions.capture(store),
    'id-photo-cancel': (store) => photoActions.cancel(store),
    'id-photo-retake': (store) => { dropPhoto(); return photoActions.take(store) },
    'id-photo-choose': () => photoActions.choose(),
    'id-photo-send': (store) => photoActions.send(store),
    'id-photo-remove': (store) => photoActions.remove(store),
  },
  change: { 'id-photo-file': (store, el) => photoActions.file(store, el) },
}
