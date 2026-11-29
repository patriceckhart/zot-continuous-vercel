import { createServer } from 'node:http'
import WebSocket, { WebSocketServer } from 'ws'

const maxPayload = 32 * 1024 * 1024

export function createWebSocketProxy(resolveTarget: () => Promise<string | null>) {
  const server = createServer((_request, response) => {
    response.writeHead(426, { 'Cache-Control': 'no-store' }).end()
  })
  const clients = new WebSocketServer({ noServer: true, maxPayload })

  server.on('upgrade', async (request, socket, head) => {
    const reject = (status: string) => {
      if (!socket.destroyed) socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    }
    socket.on('error', () => socket.destroy())
    if (request.headers['sec-websocket-protocol']) return reject('400 Bad Request')
    try {
      const target = await resolveTarget()
      if (!target) return reject('503 Service Unavailable')
      if (socket.destroyed) return
      const upstream = new WebSocket(target, {
        headers: request.headers.origin === undefined ? undefined : { Origin: request.headers.origin },
        handshakeTimeout: 5000,
        maxPayload,
        perMessageDeflate: false,
      })
      socket.once('close', () => upstream.terminate())
      const rejectUpstream = () => reject('502 Bad Gateway')
      upstream.on('error', rejectUpstream)
      upstream.once('open', () => {
        if (socket.destroyed) return upstream.terminate()
        clients.handleUpgrade(request, socket, head, downstream => {
          const forward = (from: WebSocket, to: WebSocket) => {
            from.on('message', (data, binary) => {
              if (to.readyState !== WebSocket.OPEN) return
              if (to.bufferedAmount > maxPayload) return to.terminate()
              to.send(data, { binary }, error => { if (error) to.terminate() })
            })
            from.on('close', (code) => {
              if (to.readyState === WebSocket.OPEN) to.close(code === 1000 ? 1000 : 1011)
            })
            from.on('error', () => to.terminate())
          }
          upstream.off('error', rejectUpstream)
          forward(downstream, upstream)
          forward(upstream, downstream)
        })
      })
    } catch {
      reject('502 Bad Gateway')
    }
  })
  return server
}
