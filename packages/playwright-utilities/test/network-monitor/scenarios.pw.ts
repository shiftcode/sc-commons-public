/**
 * Scenarios for the networkMonitor fixture. Some of them are meant to fail:
 * the expected outcome of each is asserted in `src/fixtures/network-monitor.fixture.spec.ts`.
 */
import { expect, type Page, test as base } from '@playwright/test'

import { type NetworkMonitor, networkMonitor } from '../../src/fixtures/network-monitor.fixture.js'
import { SLOW_DELAY } from '../test-server.js'

const test = base.extend<{ networkMonitor: NetworkMonitor }>({
  networkMonitor: [networkMonitor, { auto: true }],
})

interface RequestOptions {
  method: string
  headers: Record<string, string>
  body: string
}

/** resolves when the request is done, whether it failed or not */
async function request(page: Page, path: string, options?: RequestOptions): Promise<void> {
  await page.evaluate(
    async ([url, init]) =>
      fetch(url, init).then(
        () => undefined,
        () => undefined,
      ),
    [path, options] as const,
  )
}

/** resolves when the request is sent */
async function startRequest(page: Page, path: string): Promise<void> {
  const sent = page.waitForRequest((req) => new URL(req.url()).pathname === path)
  await page.evaluate(
    (url) =>
      void fetch(url)
        .then(async (res) => res.text())
        .catch(() => undefined),
    path,
  )
  await sent
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('no failing request', async ({ page }) => {
  await request(page, '/status/200')
})

test('unexpected 500', async ({ page }) => {
  await request(page, '/status/500', {
    method: 'POST',
    headers: { authorization: 'Bearer secret-token', 'x-custom': 'visible' },
    body: 'the-body',
  })
})

test('unexpected 404', async ({ page }) => {
  await request(page, '/status/404')
})

test('unexpected network failure', async ({ page }) => {
  await request(page, '/reset')
})

test('aborted request', async ({ page }) => {
  const requested = page.waitForRequest(/\/slow$/)
  await page.evaluate(() => void fetch('/slow').catch(() => undefined))
  await requested
  // the navigation aborts the pending request
  await page.goto('/')
})

test('announced by string', async ({ page, networkMonitor: monitor }) => {
  monitor.expectFailingRequest('/status/500')
  await request(page, '/status/500')
})

test('announced by regexp and status', async ({ page, networkMonitor: monitor }) => {
  monitor.expectFailingRequest(/\/status\/\d+$/, 404)
  await request(page, '/status/404')
})

test('announced by global and sticky regexp', async ({ page, networkMonitor: monitor }) => {
  // such a regexp keeps state between matches
  monitor.expectFailingRequest(/\/status\/500$/g)
  monitor.expectFailingRequest(/http:\/\/[^/]+\/status\/404/y)
  await request(page, '/status/500')
  await request(page, '/status/404')
})

test('announced network failure', async ({ page, networkMonitor: monitor }) => {
  monitor.expectFailingRequest('/reset', 0)
  await request(page, '/reset')
})

test('announced failure among others', async ({ page, networkMonitor: monitor }) => {
  monitor.expectFailingRequest('/status/500')
  await request(page, '/status/500')
  await request(page, '/status/403')
})

test('announced with another status', async ({ page, networkMonitor: monitor }) => {
  monitor.expectFailingRequest('/status/500', 404)
  await request(page, '/status/500')
})

test('announced but not failing', async ({ page, networkMonitor: monitor }) => {
  monitor.expectFailingRequest('/status/200')
  monitor.expectFailingRequest(/\/never-requested$/)
  await request(page, '/status/200')
})

test('waits for an ongoing request', async ({ page, baseURL, networkMonitor: monitor }) => {
  expect(monitor.ongoingRequests).toEqual([])
  const start = Date.now()
  await startRequest(page, '/slow-body')
  expect(monitor.ongoingRequests).toEqual([`${baseURL}/slow-body`])

  await monitor.waitForOngoing('/slow-body')
  // not only until the response started
  expect(Date.now() - start).toBeGreaterThanOrEqual(SLOW_DELAY - 50)
  expect(monitor.ongoingRequests).toEqual([])
})

test('waits for a failing ongoing request', async ({ page, networkMonitor: monitor }) => {
  monitor.expectFailingRequest('/slow-reset', 0)
  await startRequest(page, '/slow-reset')

  await monitor.waitForOngoing(/\/slow-reset$/g)
  expect(monitor.ongoingRequests).toEqual([])
  expect(monitor.unmetExpectations).toEqual([])
})

test('waits only for the matching ongoing requests', async ({ page, baseURL, networkMonitor: monitor }) => {
  await startRequest(page, '/slow')
  await startRequest(page, '/slow-body')

  await monitor.waitForOngoing(/\/slow-body$/)
  expect(monitor.ongoingRequests).toEqual([`${baseURL}/slow`])
  // nothing to wait for
  await monitor.waitForOngoing('/status/200')
})
