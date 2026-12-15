# Mobile experience validation

Implementation: step **5.3.4**. Physical-device acceptance: **5.3.6**, pending.

The owner confirmed on December 4, 2026 that no physical iOS or Android test devices are available. No test below is evidence of a physical-device run or a native/store application. The product remains an installable web application.

## Automated local evidence

`npm --workspace @highered/ui-kernel test` covers:

- Previously loaded records become visibly stale after connection loss; no offline identity request or fixture fallback occurs in connected mode.
- Offline requests/decisions are refused. Connection restoration triggers no automatic submission or request retry.
- A lost acknowledgement stays uncertain, including a late server reply after disconnect. Fresh session/record reads and an explicit check of the current request precede another decision.
- Restoring a backgrounded/frozen page requires fresh session and record reads before another decision.
- Switching authenticated identities clears old records and the previous person's uncertain-result state.
- Only build-pinned public assets enter CacheStorage. Assets are fetched without credentials and verified against build hashes and byte sizes. API, authentication, query-bearing and mutation requests bypass that cache.
- Bad public responses fail installation without retaining their contents. Other applications' caches survive cleanup. Active/waiting public caches are bounded; source maps are excluded.
- Install/update lifecycle and translation catalog completeness are checked without forcing an app reload.

`npm --workspace @highered/ui-suite test` runs isolated headless Chromium checks when Chrome is available (`CHROME_PATH` may select the test browser). CI installs Chrome; a missing browser is an explicit skipped check, not device evidence. The mobile browser tests:

1. Build student, advisor and suite applications into temporary directories and serve them locally.
2. Inspect browser-parsed install manifests, icons and the registered service worker; reopen the existing hash route offline and inspect cache keys after an API read.
3. Check 320px and 390px phone viewports, touch-sized buttons, unique control ids and horizontal overflow.
4. Use the actual student/advisor modules and request-domain controls against a deterministic local HTTP fixture: submit a student request, sign in as an advisor, enter a reason, disconnect before submitting, reconnect and refresh.
5. Interrupt an approval after the fixture server receives it. Verify that the UI reports uncertainty, the reason survives, reconnection sends no duplicate approval, and refreshed server evidence requires an explicit check before enabling another decision.
6. Check the advisor journey in RTL layout at 200% text size. Existing shared themes remain available; new status messages use whole translation keys (English/Spanish) and browser-locale timestamps. Existing domain labels remain with their owning views; no new domain fields or mobile-only screen are added.

Observed local runs on December 4, 2026 used desktop Chromium emulation on macOS. Unit and browser outputs are repeatable through the commands above. Screenshots for visual review can be written to a temporary directory with `MOBILE_SCREENSHOT_DIR`; they contain fixture data only. These checks do not validate physical device installation, Safari behavior, hardware keyboards/notches, or OS standalone lifecycle.

## Student mobile home — step 8.27.28

Below 768px the student's Home is the shared mobile shell (steps 8.2.7, 8.2.8): the role label as the one h1, a hamburger for navigation, view-as and display choices, the AI section first (ask box and one suggested question per card), then five condensed cards: next class, balance, your offer, open decision and degree progress. Each card summarises a screen the student already has, from the same models (`src/mobile-home.js`), and has an ask action and an open action. Other screens keep the compact header. The shell holds no records, so the offer and its task checklist, which used to be on Home, are also drawn on Registration and events (the same component), which the Your offer card and the assistant's Open my offer button open. The connected host still renders the compact header on Home (limit recorded by 8.2.8).

Checks, all automated and local (desktop Chrome emulation, no physical device):

- `npm --workspace @highered/ui-student test` runs `src/mobile-home.test.js`: at most five cards, each opening a student route and naming the reads of its screen (a denied read withholds the card), English/Spanish key parity of the card messages, summaries with locale-formatted dates, times and amounts, and an answer for every card, with and without the card context.
- `src/mobile-home-browser.test.js` mounts the real host in headless Chrome at 320, 390 and 767px, in en-US and es-US, left to right and right to left, at 100% and 200% text. It asserts one h1, no horizontal overflow, every control named, the AI section before the cards, five cards, and that each card's ask shows an answer that says which card it is about and each card's open action reaches its screen.
- `src/rail-browser.test.js` was updated deliberately: narrow Home is now the mobile shell, and every other narrow screen keeps the compact header; wide screens keep the rail.

G-036: card words are whole en-US/es-US messages (`src/mobile-copy.js`); dates, times and amounts use the shared formatters; text size, language and direction come from the saved preferences. G-037: the assistant only explains and drafts; a card ask carries its context to `assistant.ask` and runs the same consent check and governed paths, so no new authority exists. Not covered: physical devices (step 5.3.6).

## Installation and cache boundary

Student, advisor and suite Vite configurations opt into a shared build plugin. Build output contains a manifest, token-derived PNG icons (180/192/512px), and a service worker tied to the public file hashes. Development/HMR is never cached by that worker. Use a production build and a secure origin for installation checks; loopback HTTP is suitable for desktop local checks. A phone's loopback address refers to the phone itself.

The existing app base path and platform setup are reused. No new credential, endpoint, provider or environment setting is needed. Configuration of the live college API remains with the existing setup workflow. Private responses use the existing network-only API client and are not put into offline storage. Previously shown records exist only in page memory and disappear on reload/account replacement. Typed reasons are retained only in the page while refreshing the same identity, never as a background submission queue.

The public cache is limited to 256 entries and 16 MiB of build files. Its version changes with public bytes and worker code. Updates wait for controlled app windows to close; there is no `skipWaiting`, forced reload, background synchronization or mutation retry. An installed shell can launch offline; college records still require current server access. Installation and storage can be unavailable in a browser, so the online experience remains usable.

This follows the [Vite plugin hooks](https://vite.dev/guide/api-plugin.html), the browser's [service-worker lifecycle](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration), and the [PWA public-asset caching model](https://web.dev/learn/pwa/assets-and-data). The browser tests use the [Chrome DevTools Protocol](https://chromedevtools.github.io/devtools-protocol/).

## Required physical-device checklist — step 5.3.6

For **each** actual iOS and Android device, record the model, OS/browser versions, test date, build identity, and observed result for every row. All rows are **unverified** until that evidence exists.

| Check | iOS physical device | Android physical device |
| --- | --- | --- |
| Install from supported browser; launch from Home Screen | Unverified | Unverified |
| Sign in, preserve return route, switch accounts without old records/reasons | Unverified | Unverified |
| Student submits a governed request and sees the server response | Unverified | Unverified |
| Advisor opens current request, enters reason and decides once | Unverified | Unverified |
| Touch, focus, keyboard, large text, RTL, theme, portrait/landscape safe areas | Unverified | Unverified |
| Offline initial launch; no cached identity or college records | Unverified | Unverified |
| Disconnect before dispatch; no submission recorded or queued | Unverified | Unverified |
| Interrupt after dispatch; uncertain outcome, fresh records and explicit check | Unverified | Unverified |
| Close/reopen and application update during an unfinished decision | Unverified | Unverified |

No external test host is deployed by this step. If a reachable secure host is needed for physical devices, obtain the user's confirmation for that particular deployment first. Record real defects under their owning PMO steps; never replace this table with emulator results.
