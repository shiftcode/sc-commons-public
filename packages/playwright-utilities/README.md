# playwright-utilities

> 🎯 Target runtime: es2024 ([Node >= 24](https://node.green/#ES2024))

This package contains utilities for [Playwright](https://playwright.dev) tests.

**Required peer dependencies:**

- `@playwright/test`

## Fixtures

### networkMonitor

Monitors the requests of the page and fails the test if a request fails (status >= 400 or a network failure)
without being announced, or if an announced failure does not happen.
The unexpected failures are attached to the report as `failed-requests.json`.

```ts
import { test as base } from '@playwright/test'
import { type NetworkMonitor, networkMonitor } from '@shiftcode/playwright-utilities'

export const test = base.extend<{ networkMonitor: NetworkMonitor }>({
  networkMonitor: [networkMonitor, { auto: true }],
})

test('shows an error when loading fails', async ({ page, networkMonitor }) => {
  networkMonitor.expectFailingRequest(/\/monthly$/, 500)
  // ...
})
```

It also tracks the ongoing requests, a test can wait for them to end:

```ts
test('shows the icons', async ({ page, networkMonitor }) => {
  await page.goto('/my-page')
  await networkMonitor.waitForOngoing(/\.svg$/)
  // ...
})
```

### registerCleanup

Registers functions to run after the test, also if it failed. All of them run, in parallel, even if one fails.
A failing cleanup fails the test. `registerCleanup` returns a function to unregister the cleanup again.

```ts
import { test as base } from '@playwright/test'
import { type RegisterCleanup, registerCleanup } from '@shiftcode/playwright-utilities'

export const test = base.extend<{ registerCleanup: RegisterCleanup }>({ registerCleanup })

test('creates an item', async ({ page, registerCleanup }) => {
  // ...
  registerCleanup(async () => deleteItem(id))
})
```

## Development

The fixtures are tested in a real browser: the vitest specs run the playwright scenarios in `test/` against a local
server and check how each scenario ended. This needs the browser to be installed once:

```bash
npx playwright install chromium
```
