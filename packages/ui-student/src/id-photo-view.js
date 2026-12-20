import { button, html, statusPill } from '@highered/shared-ui'
import { acceptanceView } from './acceptance-copy.js'
import { cameraOn, heldPhoto } from './id-photo.js'

/** The ID card photo task (step 8.27.58): start, live camera, preview, camera unavailable, and sent. Stage lives in the host's view state; the image does not. */
export const PHOTO_STAGES = Object.freeze(['start', 'live', 'preview', 'refused', 'sent'])
export const emptyPhotoUi = () => ({ stage: 'start', reason: null, error: null })

const frame = (inner) => html`<div class="id-photo-frame" data-id-photo-frame style="position:relative;background:var(--surface-3);border-radius:var(--radius-md,12px);min-height:200px;display:grid;place-items:center;overflow:hidden">${inner}<div class="id-photo-oval" aria-hidden="true" style="position:absolute;inset:50% auto auto 50%;width:40%;aspect-ratio:3/4;transform:translate(-50%,-50%);border:3px dashed var(--accent);border-radius:50%;pointer-events:none"></div></div>`

export const renderIdPhoto = (state, photo = emptyPhotoUi()) => {
  const m = (id, values) => acceptanceView(state, id, values)
  const held = heldPhoto()
  const stage = (photo.stage === 'preview' && !held) || (photo.stage === 'live' && !cameraOn()) ? 'start' : photo.stage
  const problem = photo.error ? html`<p role="alert" class="notice" data-id-photo-error>${m(photo.error)}</p>` : ''
  const file = html`<input type="file" id="id-photo-file" class="sr-only" accept="image/jpeg,image/png" data-change="id-photo-file" tabindex="-1" aria-label="${m('photo.choose')}">`
  const choose = (kind) => button({ label: m('photo.choose'), kind, data: { action: 'id-photo-choose' } })
  let body
  if (stage === 'live') {
    body = html`${frame(html`<video id="id-photo-video" autoplay playsinline muted aria-label="${m('photo.guide')}" style="width:100%;display:block"></video>`)}
      <p class="muted">${m('photo.live')}</p>
      <div class="row">${button({ label: m('photo.capture'), kind: 'primary', data: { action: 'id-photo-capture' } })}${button({ label: m('photo.cancel'), data: { action: 'id-photo-cancel' } })}</div>`
  } else if (stage === 'preview') {
    body = html`${frame(html`<img src="${held.dataUrl}" alt="${m('photo.alt')}" data-private style="width:100%;display:block">`)}
      <p>${m('photo.check')}</p>
      <div class="row">${button({ label: m('photo.send'), kind: 'primary', data: { action: 'id-photo-send' } })}${button({ label: m('photo.retake'), data: { action: 'id-photo-retake' } })}</div>`
  } else if (stage === 'refused') {
    body = html`<p role="alert" class="notice" data-id-photo-reason>${m(photo.reason ?? 'photo.reason.unavailable')}</p>
      <div class="row">${choose('primary')}${button({ label: m('photo.take'), data: { action: 'id-photo-take' } })}</div>`
  } else if (stage === 'sent') {
    body = html`<p role="status">${m('photo.sent')}</p><p>${statusPill({ label: m('photo.waiting'), tone: 'info' })}</p>
      ${button({ label: m('photo.remove'), data: { action: 'id-photo-remove' } })}`
  } else {
    body = html`<p>${m('photo.tips')}</p><p class="muted">${m('photo.limits')}</p>
      <div class="row">${button({ label: m('photo.take'), kind: 'primary', data: { action: 'id-photo-take' } })}${choose('secondary')}</div>`
  }
  return html`<div class="stack" data-id-photo="${stage}" aria-labelledby="id-photo-title"><h4 id="id-photo-title">${m('photo.title')}</h4>${problem}${body}${file}</div>`
}
