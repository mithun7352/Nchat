// Voice/video calls with WebRTC. The server only passes connection details;
// audio and video go directly between browsers.
(() => {
  const RTC = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
  const $ = (id) => document.getElementById(id);
  const peers = new Map(); // socket id -> { pc, box, queue }
  let stream = null, starting = false, noAnswer;

  function info(text) {
    const el = document.createElement('div');
    el.className = 'system';
    el.textContent = text;
    $('messages').append(el);
    $('messages').scrollTop = $('messages').scrollHeight;
  }

  function tile(label, media, muted) {
    const box = document.createElement('figure');
    const video = document.createElement('video');
    video.autoplay = video.playsInline = true;
    video.muted = muted;
    video.srcObject = media;
    const cap = document.createElement('figcaption');
    cap.textContent = label;
    box.append(video, cap);
    $('videos').append(box);
    return box;
  }

  function peer(id, name) {
    if (peers.has(id)) return peers.get(id);
    clearTimeout(noAnswer); // someone answered
    const pc = new RTCPeerConnection(RTC);
    const remote = new MediaStream();
    const p = { pc, box: tile(name, remote, false), queue: Promise.resolve() };
    peers.set(id, p);
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    pc.ontrack = (e) => {
      remote.addTrack(e.track);
      p.box.querySelector('video').play().catch(() => {});
    };
    pc.onicecandidate = (e) => e.candidate && socket.emit('signal', { to: id, candidate: e.candidate });
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') p.box.querySelector('figcaption').textContent = `${name} (could not connect)`;
    };
    return p;
  }

  function drop(id) {
    const p = peers.get(id);
    if (!p) return;
    p.pc.close();
    p.box.remove();
    peers.delete(id);
  }

  function end(tell = true) {
    if (!stream) return;
    clearTimeout(noAnswer);
    if (tell) socket.emit('call-leave');
    [...peers.keys()].forEach(drop);
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
    $('videos').replaceChildren();
    $('call').hidden = true;
  }

  async function start(video) {
    if (stream || starting) return;
    starting = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video });
    } catch {
      alert('Please allow microphone/camera access');
      return;
    } finally {
      starting = false;
    }
    $('call').hidden = false;
    $('banner').hidden = true;
    $('cam').hidden = !video;
    $('mic').textContent = 'Mute';
    $('cam').textContent = 'Camera off';
    tile('You', stream, true);
    socket.emit('call-join', (res) => {
      if (!res.ok) { end(false); alert(res.error); return; }
      if (!res.peers.length) {
        socket.emit('call-ring', video); // first caller rings the room
        noAnswer = setTimeout(() => { info('No answer'); end(); }, 60000);
      }
      res.peers.forEach(async ({ id, name }) => {
        const { pc } = peer(id, name);
        await pc.setLocalDescription(await pc.createOffer());
        socket.emit('signal', { to: id, description: pc.localDescription });
      });
    });
  }

  socket.on('signal', ({ from, name, description, candidate }) => {
    if (!stream) return;
    const p = peer(from, name);
    p.queue = p.queue.then(async () => {
      if (description) {
        await p.pc.setRemoteDescription(description);
        if (description.type === 'offer') {
          await p.pc.setLocalDescription(await p.pc.createAnswer());
          socket.emit('signal', { to: from, description: p.pc.localDescription });
        }
      } else if (candidate) {
        await p.pc.addIceCandidate(candidate);
      }
    }).catch((err) => console.error(err));
  });

  function toggle(kind, button, on, off) {
    const t = stream?.getTracks().find((x) => x.kind === kind);
    if (!t) return;
    t.enabled = !t.enabled;
    button.textContent = t.enabled ? on : off;
  }

  // when the last other person leaves, end the call here too
  socket.on('call-left', (id) => {
    if (!peers.has(id)) return;
    drop(id);
    if (!peers.size) end();
  });
  socket.on('call-declined', (name) => {
    info(`${name} declined the call`);
    if (!peers.size) end(); // nobody else is connected
  });
  socket.on('call-active', ({ count }) => {
    $('banner').hidden = !count || !!stream;
    $('banner').textContent = `Call in progress (${count}). Tap Audio or Video to join.`;
  });
  socket.on('disconnect', () => end(false));
  $('audioCall').onclick = () => start(false);
  $('videoCall').onclick = () => start(true);
  $('mic').onclick = () => toggle('audio', $('mic'), 'Mute', 'Unmute');
  $('cam').onclick = () => toggle('video', $('cam'), 'Camera off', 'Camera on');
  $('hang').onclick = () => end();
})();
