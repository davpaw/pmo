// The root shell has two scroll panes: the sidebar and the module window.
// The shell replaces its markup on every render, which would reset both panes
// to the top, so their positions are read before a render and put back after
// it. A route change is the one case that does not put the module window
// back: the module being opened starts at the top.

export const NARROW_LAYOUT_QUERY = '(max-width: 980px)'

const SIDEBAR = '.sidebar'
const MODULE_WINDOW = '.content-panel'

const isNarrowLayout = () => typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia(NARROW_LAYOUT_QUERY).matches

export const readScrollPositions = (host) => ({
  sidebar: host.querySelector(SIDEBAR)?.scrollTop ?? 0,
  moduleWindow: host.querySelector(MODULE_WINDOW)?.scrollTop ?? 0,
})

// On a wide screen the module window is its own scroll pane, so it is reset.
// On a narrow screen the page scrolls as one column, so the window is brought
// to the top of the view instead.
export const showModuleAtTop = (host, { narrow = isNarrowLayout() } = {}) => {
  const moduleWindow = host.querySelector(MODULE_WINDOW)
  if (!moduleWindow) return
  moduleWindow.scrollTop = 0
  if (narrow && typeof moduleWindow.scrollIntoView === 'function') {
    moduleWindow.scrollIntoView({ block: 'start' })
  }
}

export const restoreScrollPositions = (host, saved, { routeChanged = false, narrow } = {}) => {
  const sidebar = host.querySelector(SIDEBAR)
  if (sidebar) sidebar.scrollTop = saved.sidebar

  if (routeChanged) {
    showModuleAtTop(host, narrow === undefined ? undefined : { narrow })
    return
  }
  const moduleWindow = host.querySelector(MODULE_WINDOW)
  if (moduleWindow) moduleWindow.scrollTop = saved.moduleWindow
}
