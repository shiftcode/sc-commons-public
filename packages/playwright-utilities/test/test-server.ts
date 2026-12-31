import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface TestServer {
  baseURL: string
  close: () => Promise<void>
}

export const SLOW_DELAY = 300

/**
 * A http server for the playwright scenarios:
 * - `/status/<code>` responds with the given status
 * - `/reset` closes the connection without a response
 * - `/slow` never responds
 * - `/slow-body` responds at once, the body ends after {@link SLOW_DELAY}
 * - `/slow-reset` closes the connection without a response after {@link SLOW_DELAY}
 * - everything else responds with an empty html page
 */
export async function startTestServer(): Promise<TestServer> {
  const server: Server = createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost')
    const status = /^\/status\/(\d{3})$/.exec(pathname)?.[1]
    if (status) {
      res.writeHead(Number(status), { 'content-type': 'application/json' }).end('{}')
    } else if (pathname === '/reset') {
      req.socket.destroy()
    } else if (pathname === '/slow-body') {
      res.writeHead(200, { 'content-type': 'text/plain' }).write('start')
      setTimeout(() => res.end('end'), SLOW_DELAY)
    } else if (pathname === '/slow-reset') {
      setTimeout(() => req.socket.destroy(), SLOW_DELAY)
    } else if (pathname !== '/slow') {
      res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>test</title>')
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    baseURL: `http://127.0.0.1:${port}`,
    close: async () => {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    },
  }
}
