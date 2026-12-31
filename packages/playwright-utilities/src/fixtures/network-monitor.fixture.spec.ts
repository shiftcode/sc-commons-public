import path from 'node:path'

import { beforeAll, describe, expect, it } from 'vitest'

import { runPlaywright, type ScenarioResult } from '../../test/run-playwright.js'
import { startTestServer } from '../../test/test-server.js'

/**
 * Runs the scenarios in `test/network-monitor` with playwright, in a real browser against a local server,
 * and checks how each of them ended.
 */
describe('networkMonitor', () => {
  let results: Record<string, ScenarioResult>
  let baseURL: string

  beforeAll(async () => {
    const server = await startTestServer()
    baseURL = server.baseURL
    try {
      const config = path.resolve(import.meta.dirname, '../../test/network-monitor/playwright.config.ts')
      results = await runPlaywright(config, baseURL)
    } finally {
      await server.close()
    }
  }, 120_000)

  describe('passes the test', () => {
    it.each([
      'no failing request',
      'aborted request',
      'announced by string',
      'announced by regexp and status',
      'announced by global and sticky regexp',
      'announced network failure',
    ])('%s', (scenario) => {
      expect(results[scenario]).toMatchObject({ status: 'passed', errors: [] })
    })
  })

  describe('ongoing requests', () => {
    // the assertions are part of the scenarios
    it.each([
      'waits for an ongoing request',
      'waits for a failing ongoing request',
      'waits only for the matching ongoing requests',
    ])('%s', (scenario) => {
      expect(results[scenario]).toMatchObject({ status: 'passed', errors: [] })
    })
  })

  describe('fails the test with the unexpected failures', () => {
    it.each([
      ['unexpected 500', '/status/500', 500],
      ['unexpected 404', '/status/404', 404],
      ['unexpected network failure', '/reset', 0],
      // the announced /status/500 is not listed
      ['announced failure among others', '/status/403', 403],
    ])('%s', (scenario, urlPath, status) => {
      expect(results[scenario].status).toBe('failed')
      expect(results[scenario].errors).toEqual([
        `Error: There were failed requests:\n- ${baseURL}${urlPath} (status: ${status})`,
      ])
    })
  })

  describe('fails the test when an announced failure did not happen', () => {
    it('announced but not failing', () => {
      expect(results['announced but not failing'].status).toBe('failed')
      expect(results['announced but not failing'].errors).toEqual([
        'Error: Expected failing requests did not fail:\n- /status/200\n- /\\/never-requested$/',
      ])
    })

    it('announced with another status', () => {
      expect(results['announced with another status'].status).toBe('failed')
      expect(results['announced with another status'].errors).toEqual([
        'Error: Expected failing requests did not fail:\n- /status/500',
      ])
    })
  })

  describe('attaches the unexpected failures to the report', () => {
    it('with the request, without credentials', () => {
      const attachment = results['unexpected 500'].attachments['failed-requests.json']
      expect(attachment).not.toContain('secret-token')
      expect(JSON.parse(attachment)).toEqual([
        {
          url: `${baseURL}/status/500`,
          status: 500,
          statusText: 'Internal Server Error',
          request: {
            url: `${baseURL}/status/500`,
            method: 'POST',
            headers: expect.objectContaining({ authorization: '<redacted>', 'x-custom': 'visible' }) as unknown,
            postData: 'the-body',
          },
        },
      ])
    })

    it('with the error of a network failure', () => {
      const attachment = results['unexpected network failure'].attachments['failed-requests.json']
      expect(JSON.parse(attachment)).toEqual([
        { url: `${baseURL}/reset`, status: 0, statusText: expect.stringMatching(/^net::ERR_/) as unknown },
      ])
    })

    it('also when the test fails for an unmet expectation', () => {
      // announced with status 404, failed with 500
      const attachment = results['announced with another status'].attachments['failed-requests.json']
      expect(JSON.parse(attachment)).toEqual([
        expect.objectContaining({ url: `${baseURL}/status/500`, status: 500 }) as unknown,
      ])
    })

    it('not when the test passes', () => {
      expect(results['announced by string'].attachments).toEqual({})
    })
  })
})
