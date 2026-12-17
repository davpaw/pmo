import { renderAppHtml } from '@highered/ui-kernel'

/**
 * Test helpers for the recruiting wizards (step 8.2.29): press the real click bindings the page uses and read the wizard's own markup.
 * `type` stands for text typed on the page; like the page, it is read when the next button is pressed.
 */
export const wizardDriver = (store, key) => {
  let typed = null
  const press = (action, data = {}) => {
    const field = typed
    typed = null
    const root = { dataset: { formWizard: key }, querySelector: () => (field ? { dataset: { wizardInput: field.id }, value: field.value } : null) }
    return store.meta.bindings.click[action](store, { dataset: { action, ...data }, closest: () => root }, { focusAfter() {}, focusMain() {} })
  }
  const route = key.startsWith('target:') ? 'targets' : 'campaigns'
  const html = () => {
    if (store.getState().route !== route && store.getState().role === 'recruiter') store.navigate(route)
    const out = renderAppHtml(store.getState(), store.meta)
    const from = out.indexOf(`data-form-wizard="${key}"`)
    return from < 0 ? '' : out.slice(from, out.indexOf('</section>', from) + '</section>'.length)
  }
  return {
    press, html,
    type: (id, value) => { typed = { id, value } },
    pick: (value) => press('recruiting-wz-pick', { value }),
    next: () => press('recruiting-wz-next'), back: () => press('recruiting-wz-back'), skip: () => press('recruiting-wz-skip'), later: () => press('recruiting-wz-later'),
    edit: (id) => press('recruiting-wz-edit', { id }), help: () => press('recruiting-wz-help'), helpClose: () => press('recruiting-wz-help-close'),
    submit: () => press('recruiting-wz-submit'), preview: () => press('recruiting-wz-preview'),
    step: () => /data-wizard-step="([^"]+)"/.exec(html())?.[1],
    /** Next until Review (stops at the first step that will not pass). */
    toReview() { for (let n = 0; n < 40 && this.step() !== 'review'; n++) { const before = this.step(); this.next(); if (this.step() === before) break } return this.step() },
    /** Types into the current text step and goes on. */
    write(id, value) { this.type(id, value); return this.next() },
  }
}
