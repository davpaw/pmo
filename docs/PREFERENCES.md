# Preferences section (step 8.38.3)

One Preferences screen, built on `shared-personalization` and shown by `ui-student` first. Other `ui-*` modules mount the same component from their own menu.

## What a person can set

| Setting | Stored as | Limits |
| --- | --- | --- |
| Theme preset | `theme` | The shared preset ids |
| Custom colours | `custom` = `{ accent, bg, panel, text }` or `false` | Four `#rrggbb` values; text 4.5:1 on page and panel, accent 3:1 on both; a refused pair is named, never repaired |
| Background | `background` = `false`, `{ kind: 'preset', id }` or `{ kind: 'image', dataUrl }` | Presets are token gradients; an image is a PNG, JPEG or WebP data URL of at most 262,144 characters |
| Language, locale, time zone | `language`, `locale`, `timeZone` | Existing rules; language labels come from the message catalogues |
| Text size, reduced motion | `textSize`, `reducedMotion` | Existing rules |
| Density | `density` = `comfortable` or `compact` | Changes the spacing scale only |
| Pronouns and name | the person profile, not this store | Shown here read-only; edited on the profile screen with its visibility settings |

Everything except pronouns lives in `highered-preferences-v1` in the browser. A value that fails its rule is dropped on read and the default applies, so a damaged entry can never leave the page unreadable.

## Rules that matter

- **A background image never leaves the device.** It is chosen from a file, shrunk in the browser, kept as a data URL and applied as a CSS property. Remote addresses, SVG and other types are refused. The browser test fails if any request carries it.
- **Contrast is checked before saving.** With an image behind the page, text is also checked against the page colour as it looks after the 90% overlay over black and over white.
- **Previewing never re-renders the form.** A re-render rebuilds the screen from saved values and would erase the draft, so preview and blocking update the status line and issue list in place. Only Save and Reset go through the store.
- **Reset removes every override.** It clears the stored preferences and every root property and attribute the section set.
- **No hard-coded English.** The panel's text is in code-owned English and Spanish catalogues, whole messages only, and numbers follow the chosen locale, not the language (G-036).

## Known limits

- The panel has English and Spanish text only. The layout is tested under `dir=rtl`, but there is no right-to-left language catalogue yet.
- The preferences styles load through `theme-menu.css`, which the kernel already imports. Moving that import into `ui-kernel` needs a step that lists it.
- **Reset all** returns to the browser defaults. An institution's default theme returns on the next load, because the module has no access to the institution layer.
- Background and custom colours stay on the device. Following a person across devices needs server storage and an upload path for images, which this step does not add.
