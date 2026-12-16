import { toHtml } from '@highered/shared-ui'

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
/** A message as plain text, for the places that take a string (the assistant's answer); it is escaped again when drawn. */
export const plainOf = (marker) => toHtml(marker).replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ENTITIES[name])
