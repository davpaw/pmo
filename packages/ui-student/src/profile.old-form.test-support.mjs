// The old form's reader, kept here as the reference the wizard is compared with (step 8.2.27): what the form's controls held became these changes.
const heldValue = field => field?.state === 'provided' ? field.value : ''
export const oldFormChanges = (form, profile) => {
  const value = name => form.elements.namedItem(name)?.value?.trim() || ''
  const stateValue = text => text ? { state: 'provided', value: text } : { state: 'not-asked' }
  const kind = value('pronounChoice')
  const pronouns = ['declined', 'unknown', 'not-asked'].includes(kind) ? { state: kind } : { state: 'provided', value: kind === 'listed' ? { kind, sets: [...form.querySelectorAll('[name=pronounSet]:checked')].map(input => input.value) } : kind === 'free-text' ? { kind, text: value('pronounText') } : { kind } }
  const pronunciation = value('pronunciation')
  return { names: { chosen: stateValue(value('chosen')), pronunciation: pronunciation ? { state: 'provided', value: { text: pronunciation, ...(heldValue(profile.names.pronunciation)?.audioRef ? { audioRef: profile.names.pronunciation.value.audioRef } : {}) } } : { state: 'not-asked' } }, pronouns, visibility: { chosenName: value('chosenName'), pronouns: value('pronouns'), pronunciation: value('pronunciationVisibility'), shareWithProxy: form.elements.namedItem('proxy').checked } }
}
