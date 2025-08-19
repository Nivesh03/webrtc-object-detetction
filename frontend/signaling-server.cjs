// Simple WebRTC signaling server using Node.js and ws
// Usage: node signaling-server.js

const WebSocket = require('ws')
const PORT = 3001

const wss = new WebSocket.Server({ port: PORT })

// Map of roomId -> [ws, ws]
const rooms = {}

wss.on('connection', (ws) => {
  let roomId = null

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message)
      if (data.type === 'join') {
        roomId = data.roomId
        if (!rooms[roomId]) rooms[roomId] = []
        // Prevent duplicate connections in the same room
        if (!rooms[roomId].includes(ws)) {
          rooms[roomId].push(ws)
        }
        // Broadcast 'joined' to all clients in the room
        rooms[roomId].forEach((client) => {
          console.log("relaying message to room", roomId)
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: 'joined', roomId }))
          }
        })
        console.log(`Room ${roomId} now has ${rooms[roomId].length} clients`)
      } else if (roomId && rooms[roomId]) {
        // Relay all other messages (offer, answer, candidate) to other clients in the room
        rooms[roomId].forEach((client) => {
          if (client !== ws && client.readyState === WebSocket.OPEN) {
            console.log("relaying signaling message to room", roomId)
            client.send(message)
          }
        })
      }
    } catch (e) {
      ws.send(JSON.stringify({ type: 'error', message: e.message }))
    }
  })

  ws.on('close', () => {
    if (roomId && rooms[roomId]) {
      rooms[roomId] = rooms[roomId].filter((client) => client !== ws)
      if (rooms[roomId].length === 0) delete rooms[roomId]
    }
  })
})

console.log(`WebRTC signaling server running on ws://localhost:${PORT}`)
