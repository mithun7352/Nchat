const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e5 });

app.use(express.static(path.join(__dirname, 'public')));

const history = new Map(); // room -> last 50 messages (memory only)
const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function sendUsers(room) {
  const ids = io.sockets.adapter.rooms.get(room) || new Set();
  io.to(room).emit('users', [...ids].map((id) => io.sockets.sockets.get(id).data.name));
}

io.on('connection', (socket) => {
  socket.on('join', (data, ack) => {
    if (typeof ack !== 'function' || socket.data.room) return;
    const name = clean(data?.name, 20);
    const room = clean(data?.room, 30).toLowerCase() || 'general';
    if (!name) return ack({ ok: false });
    Object.assign(socket.data, { name, room });
    socket.join(room);
    ack({ ok: true, room, history: history.get(room) || [] });
    socket.to(room).emit('system', `${name} joined`);
    sendUsers(room);
  });

  socket.on('message', (text) => {
    const { name, room } = socket.data;
    const body = clean(text, 500);
    if (!room || !body) return;
    const msg = { id: socket.id, name, text: body, time: Date.now() };
    const list = history.get(room) || [];
    history.set(room, [...list, msg].slice(-50));
    io.to(room).emit('message', msg);
  });

  socket.on('typing', () => {
    const { name, room } = socket.data;
    if (room) socket.to(room).emit('typing', name);
  });

  socket.on('disconnect', () => {
    const { name, room } = socket.data;
    if (!room) return;
    socket.to(room).emit('system', `${name} left`);
    sendUsers(room);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Chat app: http://localhost:${PORT}`));
