import { status } from '../src/sandbox.js'
import { createWebSocketProxy } from '../src/websocket.js'

export default createWebSocketProxy(async () => {
  if (process.env.VERCEL_ENV !== 'production') return null
  return (await status(process.env)).websocketUrl
})
