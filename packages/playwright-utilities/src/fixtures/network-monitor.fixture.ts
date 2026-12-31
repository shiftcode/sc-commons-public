import type { Page, PlaywrightTestArgs, Request, Response, TestFixture } from '@playwright/test'

export interface FailedRequest {
  url: string
  status: number
  statusText: string
  request?: {
    url: string
    method: string
    headers: Record<string, string>
    postData?: string | null
  }
}

interface ExpectedFailure {
  matcher: string | RegExp
  status?: number
}

/** not written to the report, which is uploaded as artifact */
const REDACTED_HEADERS = ['authorization', 'cookie']

/**
 * Monitors all network requests of a page:
 * - collects those that fail (status code >= 400 or request failures).
 *   Tests can announce expected failures via {@link expectFailingRequest}.
 * - tracks the ongoing ones, tests can wait for them via {@link waitForOngoing}.
 */
export class NetworkMonitor {
  readonly #page: Page
  readonly #failedRequests: FailedRequest[] = []
  readonly #expected: ExpectedFailure[] = []
  /** the ongoing requests, each with a promise that resolves when the request ended */
  readonly #ongoing = new Map<Request, PromiseWithResolvers<void>>()

  constructor(page: Page) {
    this.#page = page
    this.#page.on('request', this.#onRequest)
    this.#page.on('requestfinished', this.#onRequestEnded)
    this.#page.on('response', this.#onResponse)
    this.#page.on('requestfailed', this.#onRequestFailed)
  }

  /** the urls of the requests that have not ended yet */
  get ongoingRequests(): readonly string[] {
    return [...this.#ongoing.keys()].map((request) => request.url())
  }

  /**
   * waits until the currently ongoing requests to the given url ended: their response is fully received or they failed.
   * Requests started later are not awaited.
   * @param url a string (matches if contained in the request url) or a RegExp
   */
  async waitForOngoing(url: string | RegExp): Promise<void> {
    const matching = [...this.#ongoing].filter(([request]) => matchesUrl(url, request.url()))
    await Promise.all(matching.map(async ([, ended]) => ended.promise))
  }

  /**
   * declares that a request to the given url is expected to fail during this test.
   * @param url a string (matches if contained in the request url) or a RegExp
   * @param status optional: only matches failures with this status (0 for network failures)
   *
   * The test fails if no matching failure occurred.
   */
  expectFailingRequest(url: string | RegExp, status?: number): void {
    this.#expected.push({ matcher: url, status })
  }

  /** all failed requests that were not announced via {@link expectFailingRequest} */
  get unexpectedFailures(): FailedRequest[] {
    return this.#failedRequests.filter((f) => !this.#expected.some((e) => this.#matches(e, f)))
  }

  /** announced failures (see {@link expectFailingRequest}) that never happened */
  get unmetExpectations(): string[] {
    const unmet = this.#expected.filter((e) => !this.#failedRequests.some((f) => this.#matches(e, f)))
    return unmet.map((e) => String(e.matcher))
  }

  destroy(): void {
    this.#page.removeListener('request', this.#onRequest)
    this.#page.removeListener('requestfinished', this.#onRequestEnded)
    this.#page.removeListener('response', this.#onResponse)
    this.#page.removeListener('requestfailed', this.#onRequestFailed)
  }

  #matches(expected: ExpectedFailure, failure: FailedRequest): boolean {
    return (
      (expected.status === undefined || expected.status === failure.status) && matchesUrl(expected.matcher, failure.url)
    )
  }

  readonly #onRequest = (request: Request): void => {
    this.#ongoing.set(request, Promise.withResolvers())
  }

  readonly #onRequestEnded = (request: Request): void => {
    this.#ongoing.get(request)?.resolve()
    this.#ongoing.delete(request)
  }

  readonly #onResponse = (response: Response): void => {
    const status = response.status()
    if (status >= 400) {
      const req = response.request()
      this.#failedRequests.push({
        url: response.url(),
        status,
        statusText: response.statusText(),
        request: {
          url: req.url(),
          method: req.method(),
          headers: redactHeaders(req.headers()),
          postData: req.postData(),
        },
      })
    }
  }

  readonly #onRequestFailed = (request: Request): void => {
    this.#onRequestEnded(request)
    const errorText = request.failure()?.errorText ?? 'Unknown error'
    // chrome:  net::ERR_ABORTED
    // firefox: NS_BINDING_ABORTED
    // safari:  cancelled
    if (/^(net::ERR_ABORTED|NS_BINDING_ABORTED|cancelled)$/.test(errorText)) {
      return
    }
    this.#failedRequests.push({ url: request.url(), status: 0, statusText: errorText })
  }
}

function matchesUrl(matcher: string | RegExp, url: string): boolean {
  if (typeof matcher === 'string') {
    return url.includes(matcher)
  }
  // a RegExp with the g or y flag continues at the end of its last match
  matcher.lastIndex = 0
  return matcher.test(url)
}

function redactHeaders(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [name, REDACTED_HEADERS.includes(name) ? '<redacted>' : value]),
  )
}

/**
 * Monitors all network requests made during a test (auto fixture) and fails the test at the end if
 * - there were failed requests (status code >= 400 or request failures) that were not announced
 * - or an announced failure did not happen.
 * The unexpected failures are attached as `failed-requests.json` to the test report.
 *
 * It also allows to wait for ongoing requests.
 * @example
 * ```ts
 * test('my test', async ({ page, networkMonitor }) => {
 *   networkMonitor.expectFailingRequest(/\/monthly$/)
 *   await page.route(/\/monthly$/, (route) => route.abort())
 *   await page.goto('/my-page')
 *   // wait for the svg requests to end
 *   await networkMonitor.waitForOngoing(/\.svg$/)
 * })
 * ```
 */
export const networkMonitor: TestFixture<NetworkMonitor, PlaywrightTestArgs> = async ({ page }, use, testInfo) => {
  const monitor = new NetworkMonitor(page)
  await use(monitor)
  monitor.destroy()

  const unmet = monitor.unmetExpectations
  const unexpected = monitor.unexpectedFailures

  // attached first: the details are needed as well when the test fails for an unmet expectation
  if (unexpected.length > 0) {
    await testInfo.attach('failed-requests.json', {
      body: JSON.stringify(unexpected, null, 2),
      contentType: 'application/json',
    })
  }

  if (unmet.length > 0) {
    throw new Error(`Expected failing requests did not fail:\n${unmet.map((u) => `- ${u}`).join('\n')}`)
  }

  if (unexpected.length > 0) {
    throw new Error(
      `There were failed requests:\n${unexpected.map((req) => `- ${req.url} (status: ${req.status})`).join('\n')}`,
    )
  }
}
