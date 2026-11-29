import { test, expect } from 'bun:test'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import WebSocket, { WebSocketServer } from 'ws'
import { createWebSocketProxy } from '../src/websocket.js'

test('relays frames and origin to the current sandbox', async () => {
  const upstream = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  upstream.on('connection', (ws, request) => {
    ws.on('message', data => ws.send(`${request.headers.origin} ${data}`))
  })
  await once(upstream, 'listening')
  const proxy = createWebSocketProxy(async () => `ws://127.0.0.1:${(upstream.address() as AddressInfo).port}`)
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  const client = new WebSocket(`ws://127.0.0.1:${(proxy.address() as AddressInfo).port}/api/ws`, { headers: { Origin: 'null' } })
  try {
    await once(client, 'open')
    const received = once(client, 'message')
    client.send('synthetic')
    expect(String((await received)[0])).toBe('null synthetic')
  } finally {
    client.terminate()
    proxy.close()
    for (const ws of upstream.clients) ws.terminate()
    upstream.close()
  }
})
