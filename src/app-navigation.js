import { getVisibleProjectTree } from './portal-data-platform.js'
import { getActiveUser } from './schedule-catalog-state.js'

export const renderNavigation = (currentRoute) => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)

  return visibleSections
    .map(
      (section) => `
        <section class="nav-group">
          <div class="group-header">
            <span class="group-label">${section.label}</span>
            <small>${section.summary}</small>
          </div>
          <ul class="menu-list">
            <li class="menu-item">
              <button type="button" class="menu-button ${currentRoute === section.id ? 'active' : ''}" data-route="${section.id}">
                <span>${section.label} overview</span>
                <span class="menu-arrow">→</span>
              </button>
            </li>
            ${section.items
              .map(
                (item) => `
                  <li class="menu-item">
                    <button type="button" class="menu-button ${currentRoute === `${section.id}/${item.id}` ? 'active' : ''}" data-route="${section.id}/${item.id}">
                      <span>${item.label}</span>
                      <span class="menu-arrow">→</span>
                    </button>
                    <ul class="nested-menu">
                      ${item.children
                        .map(
                          (child, index) => `
                            <li>
                              <button type="button" class="nested-link ${currentRoute === `${section.id}/${item.id}/${index}` ? 'active' : ''}" data-route="${section.id}/${item.id}/${index}">${child}</button>
                            </li>
                          `,
                        )
                        .join('')}
                    </ul>
                  </li>
                `,
              )
              .join('')}
          </ul>
        </section>
      `,
    )
    .join('')
}
