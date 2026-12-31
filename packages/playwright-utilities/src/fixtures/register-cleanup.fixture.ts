import type { TestFixture } from '@playwright/test'

export type CleanupFn = () => Promise<void> | void

/** removes the cleanup function again, it will not run after the test */
export type UnregisterCleanup = () => void

/**
 * The functions run after the test, also if it failed. All of them run, in parallel, even if one fails.
 * @returns a function to unregister the cleanup function
 */
export type RegisterCleanup = (fn: CleanupFn) => UnregisterCleanup

// playwright requires a destructuring pattern as first argument
// eslint-disable-next-line no-empty-pattern
export const registerCleanup: TestFixture<RegisterCleanup, object> = async ({}, use) => {
  // a function registered twice, runs twice, each registration is unregistered on its own
  const registrations = new Set<{ fn: CleanupFn }>()

  function _registerCleanup(fn: CleanupFn): UnregisterCleanup {
    const registration = { fn }
    registrations.add(registration)
    return () => void registrations.delete(registration)
  }

  await use(_registerCleanup)
  const results = await Promise.allSettled([...registrations].map(async ({ fn }) => fn()))
  const errors = results.filter((result) => result.status === 'rejected').map((result) => result.reason as unknown)
  if (errors.length) {
    throw new AggregateError(errors, 'cleanup failed')
  }
}
