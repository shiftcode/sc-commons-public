import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'

import type { JSONReport, JSONReportSuite } from '@playwright/test/reporter'

export interface ScenarioResult {
  status: string
  /** messages of all errors, without ansi colors and code frame */
  errors: string[]
  /** the inline attachments by name */
  attachments: Record<string, string>
}

const RUN_TIMEOUT = 90_000
const PLAYWRIGHT_CLI = createRequire(import.meta.url).resolve('@playwright/test/cli')

/**
 * Runs the playwright tests of the given config in a process of its own.
 * @param baseURL for scenarios which need a server
 * @returns the results by test title
 */
export async function runPlaywright(configFile: string, baseURL?: string): Promise<Record<string, ScenarioResult>> {
  const outputDir = await mkdtemp(path.join(tmpdir(), 'playwright-utilities-'))
  const reportFile = path.join(outputDir, 'report.json')
  try {
    const output = await new Promise<string>((resolve) => {
      execFile(
        process.execPath,
        [PLAYWRIGHT_CLI, 'test', '--config', configFile, '--reporter', 'json'],
        {
          // well above a normal run, which takes a few seconds
          timeout: RUN_TIMEOUT,
          killSignal: 'SIGKILL',
          env: {
            ...process.env,
            E2E_BASE_URL: baseURL,
            E2E_OUTPUT_DIR: path.join(outputDir, 'test-results'),
            PLAYWRIGHT_JSON_OUTPUT_FILE: reportFile,
          },
        },
        // exits with 1 as some scenarios are meant to fail
        (_error, stdout, stderr) => resolve(`${stdout}\n${stderr}`),
      )
    })
    const report = await readFile(reportFile, 'utf8').then(
      (json) => JSON.parse(json) as JSONReport,
      () => {
        throw new Error(`playwright wrote no report:\n${output}`)
      },
    )
    if (report.errors.length > 0) {
      throw new Error(`playwright failed:\n${report.errors.map((e) => e.message).join('\n')}`)
    }
    return Object.fromEntries(report.suites.flatMap(collectResults))
  } finally {
    await rm(outputDir, { recursive: true, force: true })
  }
}

function collectResults(suite: JSONReportSuite): Array<[string, ScenarioResult]> {
  const own = suite.specs.map((spec): [string, ScenarioResult] => {
    const result = spec.tests[0].results[0]
    return [
      spec.title,
      {
        status: result.status ?? 'unknown',
        errors: result.errors.map((e) => withoutCodeFrame(stripVTControlCharacters(e.message ?? ''))),
        attachments: Object.fromEntries(
          result.attachments
            .filter((a) => a.body !== undefined)
            .map((a) => [a.name, Buffer.from(a.body ?? '', 'base64').toString('utf8')]),
        ),
      },
    ]
  })
  return [...own, ...(suite.suites ?? []).flatMap(collectResults)]
}

/** playwright appends a code frame and the location to the message */
function withoutCodeFrame(message: string): string {
  return message.split('\n\n')[0]
}
