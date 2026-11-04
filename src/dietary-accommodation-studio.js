export const renderDietaryAccommodationStudio = ({ escapeHtml = String, request = {} } = {}) => {
  const status = escapeHtml(request.status || 'Waiting for dining review')
  return `<section class="panel food-panel-block dietary-accommodation-studio" aria-labelledby="dietary-accommodation-title">
    <p class="eyebrow">Dietary accommodation review</p>
    <h3 id="dietary-accommodation-title">Review the dining need, not a diagnosis</h3>
    <p>Dining staff see the requested service need and affected location. Clinical detail stays with health services.</p>
    <dl><div><dt>Status</dt><dd>${status}</dd></div><div><dt>Decision owner</dt><dd>Dining manager</dd></div></dl>
    <button type="button" class="secondary-button">Open accommodation request</button>
  </section>`
}
