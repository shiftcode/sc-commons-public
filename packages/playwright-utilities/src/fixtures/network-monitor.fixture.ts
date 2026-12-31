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
 * Monitors all network requests of a page and collects those that fail
 * (status code >= 400 or request failures).
 * Tests can announce expected failures via {@link expectFailingRequest}.
 */
export class NetworkMonitor {
  readonly #page: Page
  readonly #failedRequests: FailedRequest[] = []
  readonly #expected: ExpectedFailure[] = []

  constructor(page: Page) {
    this.#page = page
    this.#page.on('response', this.#onResponse)
    this.#page.on('requestfailed', this.#onRequestFailed)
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
    this.#page.removeListener('response', this.#onResponse)
    this.#page.removeListener('requestfailed', this.#onRequestFailed)
  }

  #matches(expected: ExpectedFailure, failure: FailedRequest): boolean {
    if (expected.status !== undefined && expected.status !== failure.status) {
      return false
    }
    if (typeof expected.matcher === 'string') {
      return failure.url.includes(expected.matcher)
    }
    // a RegExp with the g or y flag continues at the end of its last match
    expected.matcher.lastIndex = 0
    return expected.matcher.test(failure.url)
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
 * @example
 * ```ts
 * test('my test', async ({ page, networkMonitor }) => {
 *   networkMonitor.expectFailingRequest(/\/monthly$/)
 *   await page.route(/\/monthly$/, (route) => route.abort())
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
