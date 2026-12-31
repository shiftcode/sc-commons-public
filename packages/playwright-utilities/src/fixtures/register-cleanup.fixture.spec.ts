import path from 'node:path'

import { beforeAll, describe, expect, it } from 'vitest'

import { runPlaywright, type ScenarioResult } from '../../test/run-playwright.js'

/** Runs the scenarios in `test/register-cleanup` with playwright and checks how each of them ended. */
describe('registerCleanup', () => {
  let results: Record<string, ScenarioResult>

  beforeAll(async () => {
    const config = path.resolve(import.meta.dirname, '../../test/register-cleanup/playwright.config.ts')
    results = await runPlaywright(config)
  }, 120_000)

  it('passes the test when nothing is registered', () => {
    expect(results['no cleanup']).toEqual({ status: 'passed', errors: [], attachments: {} })
  })

  it('runs the cleanup after the test', () => {
    expect(results['cleanup of a passing test']).toEqual({
      status: 'passed',
      errors: [],
      attachments: { test: 'test running', cleanup: 'test done' },
    })
  })

  it('runs the cleanup of a failing test', () => {
    expect(results['failing test']).toEqual({
      status: 'failed',
      errors: ['Error: the test failed'],
      attachments: { cleanup: 'done' },
    })
  })

  it('runs the cleanups in parallel', () => {
    // the first cleanup waits for the second one to start
    expect(results['cleanups depending on each other']).toEqual({
      status: 'passed',
      errors: [],
      attachments: { first: 'done', second: 'done' },
    })
  })

  describe('unregister', () => {
    it('does not run the unregistered cleanup', () => {
      expect(results['unregistered cleanup']).toEqual({
        status: 'passed',
        errors: [],
        attachments: { registered: 'done' },
      })
    })

    it('only removes its own registration of a cleanup registered several times', () => {
      expect(results['cleanup registered several times']).toEqual({
        status: 'passed',
        errors: [],
        attachments: { 'run 1': 'done', 'run 2': 'done' },
      })
    })
  })

  describe('when cleanups fail', () => {
    it('fails the test with the error of every failing cleanup', () => {
      expect(results['failing cleanups'].status).toBe('failed')
      expect(results['failing cleanups'].errors).toEqual([
        'AggregateError: cleanup failed',
        'Error: async cleanup failed',
        'Error: sync cleanup failed',
      ])
    })

    it('still runs the other cleanups', () => {
      expect(results['failing cleanups'].attachments).toEqual({ 'other cleanup': 'done' })
    })

    it('reports them in addition to the error of the test', () => {
      expect(results['failing test and cleanup'].status).toBe('failed')
      expect(results['failing test and cleanup'].errors).toEqual([
        'Error: the test failed',
        'AggregateError: cleanup failed',
        'Error: the cleanup failed',
      ])
    })
  })
})
