import { eyebrow, html } from '@highered/shared-ui'
export const renderAidAppeals = () => html`<div class="stack">
  <div>${eyebrow({ text: 'Aid appeals' })}<h1>Review changed circumstances</h1><p class="muted">The appeal keeps the student’s statement with its evidence and routes a decision to an independent aid reviewer.</p></div>
  <section class="card"><h2>Appeals</h2><p>No appeals are included in this local demonstration.</p><p>Nothing changes an award until the reviewer records a decision and reason.</p></section>
</div>`
