# Atlas header and menu layout

Owner screenshot and request 2026-12-14: Atlas's Display dropdown is squeezed into a narrow strip, clipping Theme, Language and Text size controls. Put the hamburger at the far right of the header in left-to-right layout and provide a readable viewport-bounded dropdown.

Preserve the existing host-view header, account indicator, refresh action and accessible menu name. Use inline-end alignment (mirrored for RTL), existing design tokens and the current disclosure semantics. The menu must have usable width independent of its icon's width, must not inherit a 100%-of-icon width cap, and must remain within the viewport with vertical scrolling when necessary. Do not shrink text or clip labels to hide overflow.

Scope the repair to host-view header layout so role-specific standard, compact and rail layouts retain their behavior. Test the real authenticated Atlas header/menu with keyboard focus and dismissal, theme/language/text-size controls, 320px, screenshot-like narrow widths and desktop, 100% and 200% text, and both LTR and RTL. Confirm the menu reaches the header's inline end, controls remain usable, and the document has no horizontal overflow. Keep all authentication and authorization behavior unchanged.

No new screen or settings are introduced: this repairs the existing visual comparison screen's display controls. No new configuration, credential, endpoint or onboarding is required.
