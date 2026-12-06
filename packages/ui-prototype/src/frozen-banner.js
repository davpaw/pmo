// Frozen surface banner (step 7.10.30). Wording follows the vocabulary in
// docs/EXPERIENCE-PACKAGE-DECISION.md: the suite (ui-suite) is the demo surface.
// The text is defined once here and written with textContent, never as markup.
export const FROZEN_BANNER_TEXT =
  'Frozen prototype. No new features and not shown to buyers. The suite (ui-suite) is the demo surface.'

/** Put the banner above the app root once; calling it again only refreshes the text. */
export const installFrozenBanner = (doc = document) => {
  const host = doc.getElementById('app')
  if (!host?.parentNode) return null
  let banner = doc.getElementById('frozen-banner')
  if (!banner) {
    banner = doc.createElement('div')
    banner.id = 'frozen-banner'
    banner.className = 'frozen-banner'
    banner.setAttribute('role', 'note')
    host.parentNode.insertBefore(banner, host)
  }
  banner.textContent = FROZEN_BANNER_TEXT
  return banner
}
