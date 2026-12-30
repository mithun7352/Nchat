const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { MongoClient } = require('mongodb');
const crypto = require('crypto');
const setupPush = require('./push');
const setupFcm = require('./fcm');

// Secrets come from environment variables, never from the code
const { MONGODB_URI, APP_PASSWORD } = process.env;
if (!MONGODB_URI || !APP_PASSWORD) {
  console.error('Set MONGODB_URI and APP_PASSWORD environment variables');
  process.exit(1);
}
const hash = (v) => crypto.createHash('sha256').update(String(v)).digest();
const passwordOk = (v) => crypto.timingSafeEqual(hash(v), hash(APP_PASSWORD));
let fails = 0; // wrong passwords in the current minute
setInterval(() => (fails = 0), 60000).unref();
let messages; // MongoDB collection
let push;
let fcm;
const calls = new Map(); // callId -> { room, name of caller }

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e5 });

app.use(express.static(path.join(__dirname, 'public')));

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function sendUsers(room) {
  const ids = io.sockets.adapter.rooms.get(room) || new Set();
  io.to(room).emit('users', [...ids].map((id) => io.sockets.sockets.get(id).data.name));
}

const callRoom = (room) => `call:${room}`;
const callIds = (room) => [...(io.sockets.adapter.rooms.get(callRoom(room)) || [])];
const callStatus = (room) => {
  const count = callIds(room).length;
  io.to(room).emit('call-active', { count });
  if (count) return;
  // nobody left in the call: stop ringing on Android phones
  for (const [id, call] of calls) if (call.room === room) calls.delete(id);
  fcm.send(room, null, { type: 'cancel' }, 45).catch((err) => console.error(err.message));
};

// Decline button on the Android call screen. callId is random and only sent to that room's phones.
app.post('/api/decline/:id', (req, res) => {
  const call = calls.get(req.params.id);
  if (call) io.to(callRoom(call.room)).emit('call-declined', 'Someone');
  res.sendStatus(204);
});

io.on('connection', (socket) => {
  socket.on('join', async (data, ack) => {
    if (typeof ack !== 'function' || socket.data.room || socket.data.joining) return;
    if (fails >= 20) return ack({ ok: false, error: 'Too many wrong attempts. Try after a minute.' });
    if (!passwordOk(data?.password)) {
      fails++;
      return ack({ ok: false, error: 'Wrong password' });
    }
    const name = clean(data?.name, 20);
    const room = clean(data?.room, 30).toLowerCase() || 'general';
    if (!name) return ack({ ok: false, error: 'Enter your name' });
    socket.data.joining = true;
    try {
      const history = await messages.find({ room }, { projection: { _id: 0 } })
        .sort({ time: -1 }).limit(50).toArray();
      if (!socket.connected) return;
      Object.assign(socket.data, { name, room });
      socket.join(room);
      ack({ ok: true, room, history: history.reverse(), pushKey: push.publicKey });
      socket.to(room).emit('system', `${name} joined`);
      sendUsers(room);
      socket.emit('call-active', { count: callIds(room).length });
    } catch (err) {
      console.error(err.message);
      ack({ ok: false, error: 'Database error, try again' });
    } finally {
      socket.data.joining = false;
    }
  });

  socket.on('message', async (text) => {
    const { name, room } = socket.data;
    const body = clean(text, 500);
    if (!room || !body) return;
    const msg = { id: socket.id, name, text: body, time: Date.now() };
    io.to(room).emit('message', msg);
    push.send(room, socket.data.endpoint, { title: `${name} (${room})`, body, tag: 'message' }, 3600)
      .catch((err) => console.error(err.message));
    fcm.send(room, socket.data.token, { type: 'message', title: `${name} (${room})`, body }, 3600)
      .catch((err) => console.error(err.message));
    try {
      await messages.insertOne({ ...msg, room });
    } catch (err) {
      console.error(err.message);
    }
  });

  socket.on('push-subscribe', async (subscription) => {
    const { room } = socket.data;
    if (!room) return;
    try {
      socket.data.endpoint = await push.save(subscription, room);
    } catch (err) {
      console.error(err.message);
    }
  });

  socket.on('device-token', async (token) => {
    const { room } = socket.data;
    if (!room) return;
    try {
      socket.data.token = await fcm.save(token, room);
    } catch (err) {
      console.error(err.message);
    }
  });

  socket.on('call-join', (ack) => {
    const { room } = socket.data;
    if (!room || typeof ack !== 'function') return;
    const ids = callIds(room).filter((id) => id !== socket.id);
    if (ids.length >= 4) return ack({ ok: false, error: 'Call is full (max 4)' });
    socket.join(callRoom(room));
    ack({ ok: true, peers: ids.map((id) => ({ id, name: io.sockets.sockets.get(id).data.name })) });
    callStatus(room);
  });

  // relay only between two people who are in the same call
  socket.on('signal', (data) => {
    const { room, name } = socket.data;
    const ids = room ? callIds(room) : [];
    if (!ids.includes(socket.id) || !ids.includes(data?.to)) return;
    io.to(data.to).emit('signal', { from: socket.id, name, description: data.description, candidate: data.candidate });
  });

  function leaveCall() {
    const { room } = socket.data;
    if (!room) return;
    socket.leave(callRoom(room));
    socket.to(callRoom(room)).emit('call-left', socket.id);
    callStatus(room);
  }
  socket.on('call-leave', leaveCall);
  socket.on('call-decline', () => {
    const { room, name } = socket.data;
    if (room) socket.to(callRoom(room)).emit('call-declined', name);
  });
  socket.on('call-ring', (video) => {
    const { room, name } = socket.data;
    if (!room || !socket.rooms.has(callRoom(room))) return;
    socket.to(room).except(callRoom(room)).emit('incoming-call', { name, video: !!video });
    push.send(room, socket.data.endpoint, {
      title: `Incoming ${video ? 'video' : 'audio'} call`, body: `${name} is calling in ${room}`, tag: 'call',
    }, 30).catch((err) => console.error(err.message));
    const callId = crypto.randomUUID();
    calls.set(callId, { room, name });
    fcm.send(room, socket.data.token, { type: 'call', name, room, video: video ? '1' : '0', callId }, 45)
      .catch((err) => console.error(err.message));
  });
  socket.on('disconnecting', () => {
    if (socket.rooms.has(callRoom(socket.data.room))) leaveCall();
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
(async () => {
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  messages = client.db('nchat').collection('messages');
  await messages.createIndex({ room: 1, time: -1 });
  push = await setupPush(client.db('nchat'));
  fcm = setupFcm(client.db('nchat'));
  server.listen(PORT, () => console.log(`Chat app: http://localhost:${PORT}`));
})().catch((err) => {
  console.error('MongoDB connection failed:', err.message);
  process.exit(1);
});
