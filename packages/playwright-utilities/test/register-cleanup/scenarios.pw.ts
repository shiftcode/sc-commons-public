/**
 * Scenarios for the registerCleanup fixture. Some of them are meant to fail:
 * the expected outcome of each is asserted in `src/fixtures/register-cleanup.fixture.spec.ts`.
 */
import { test as base } from '@playwright/test'

import { type RegisterCleanup, registerCleanup } from '../../src/fixtures/register-cleanup.fixture.js'

const test = base.extend<{ registerCleanup: RegisterCleanup }>({ registerCleanup })

/** leaves a trace in the report, the spec checks which cleanups ran */
async function attach(name: string, body = 'done'): Promise<void> {
  await test.info().attach(name, { body })
}

// playwright requires a destructuring pattern as first argument
// eslint-disable-next-line no-empty-pattern
test('no cleanup', ({}) => {
  // nothing registered
})

test('cleanup of a passing test', async ({ registerCleanup: register }) => {
  let state = 'test running'
  register(async () => attach('cleanup', state))
  await attach('test', state)
  state = 'test done'
})

test('failing test', ({ registerCleanup: register }) => {
  register(async () => attach('cleanup'))
  throw new Error('the test failed')
})

test('failing cleanups', ({ registerCleanup: register }) => {
  register(async () => Promise.reject(new Error('async cleanup failed')))
  register(() => {
    throw new Error('sync cleanup failed')
  })
  register(async () => attach('other cleanup'))
})

test('failing test and cleanup', ({ registerCleanup: register }) => {
  register(async () => Promise.reject(new Error('the cleanup failed')))
  throw new Error('the test failed')
})

test('cleanups depending on each other', ({ registerCleanup: register }) => {
  // would time out if the cleanups ran one after the other
  const { promise: secondStarted, resolve: startSecond } = Promise.withResolvers<void>()
  register(async () => {
    await secondStarted
    await attach('first')
  })
  register(async () => {
    startSecond()
    await attach('second')
  })
})

test('unregistered cleanup', ({ registerCleanup: register }) => {
  const unregister = register(async () => attach('unregistered'))
  register(async () => attach('registered'))
  unregister()
  // a second call has no effect
  unregister()
})

test('cleanup registered several times', ({ registerCleanup: register }) => {
  let runs = 0
  const cleanup = async (): Promise<void> => attach(`run ${++runs}`)
  const unregister = register(cleanup)
  register(cleanup)
  register(cleanup)
  unregister()
})
