// Ringtone, incoming call popup and notifications (while the chat is open in a tab)
(() => {
  const $ = (id) => document.getElementById(id);
  let audio, ringTimer, stopTimer, note, video = false;
  const sw = navigator.serviceWorker?.register('/sw.js').catch(() => null);

  // Browsers allow sound and permission prompts only after a tap, so set up on Join
  let permission = Promise.resolve();
  $('login').addEventListener('submit', () => {
    audio ||= new AudioContext();
    audio.resume();
    if (window.Notification?.permission === 'default') permission = Notification.requestPermission();
  });

  const app = window.NchatAndroid;
  let joined = null; // details of the chat we are in

  // Accept was pressed on the Android call screen: join the room, then the call
  window.answerFromApp = () => {
    const [kind, room] = (app?.takeAnswer() || '').split('|');
    if (!kind) return;
    const button = kind === 'video' ? 'videoCall' : 'audioCall';
    if (joined && $('title').textContent === `# ${room}`) return $(button).click();
    const saved = JSON.parse(localStorage.getItem('nchat-app') || 'null');
    if (!saved) return;
    if (joined) { // joined another room: reload and join the right one
      localStorage.setItem('nchat-app', JSON.stringify({ ...saved, room, answer: kind }));
      return location.reload();
    }
    autoJoin({ ...saved, room }, button);
  };

  function autoJoin(saved, button) {
    $('name').value = saved.name;
    $('room').value = saved.room;
    $('password').value = saved.password;
    window.answerButton = button;
    $('login').requestSubmit();
  }

  window.onFcmToken = (token) => socket.emit('device-token', token);

  // inside the Android app only: stay logged in, so a call can be answered in one tap
  if (app) {
    socket.once('connect', () => {
      const saved = JSON.parse(localStorage.getItem('nchat-app') || 'null');
      const [kind, room] = (app.takeAnswer() || '').split('|');
      if (!saved) return;
      const answer = kind || saved.answer;
      const button = answer && (answer === 'video' ? 'videoCall' : 'audioCall');
      autoJoin({ ...saved, room: room || saved.room }, button);
    });
  }

  window.subscribePush = async (key) => {
    if (app) {
      joined = true;
      localStorage.setItem('nchat-app', JSON.stringify({
        name: $('name').value, room: $('room').value, password: $('password').value,
      }));
      app.register();
      if (window.answerButton) $(window.answerButton).click();
      window.answerButton = null;
      return;
    }
    try {
      await permission;
      if (window.Notification?.permission !== 'granted') return;
      await sw;
      const reg = await navigator.serviceWorker.ready;
      const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
      const applicationServerKey = Uint8Array.from(raw, (c) => c.charCodeAt(0));
      const sub = await reg.pushManager.getSubscription() ||
        await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      socket.emit('push-subscribe', sub.toJSON());
    } catch (err) {
      console.warn('Push not available:', err.message);
    }
  };

  function beep(freq, at, length) {
    if (!audio) return;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = freq;
    gain.gain.value = 0.15;
    osc.connect(gain).connect(audio.destination);
    osc.start(audio.currentTime + at);
    osc.stop(audio.currentTime + at + length);
  }

  async function notify(title, body, tag) {
    if (window.Notification?.permission !== 'granted') return null;
    const options = { body, tag, renotify: true };
    const reg = await sw;
    if (reg?.active) {
      await reg.showNotification(title, options);
      return { close: async () => (await reg.getNotifications({ tag })).forEach((n) => n.close()) };
    }
    return new Notification(title, options);
  }

  function ring() {
    beep(880, 0, 0.35);
    beep(660, 0.45, 0.35);
    navigator.vibrate?.([300, 150, 300]);
  }

  function stop() {
    clearInterval(ringTimer);
    clearTimeout(stopTimer);
    navigator.vibrate?.(0);
    $('incoming').hidden = true;
    note?.then((n) => n?.close()).catch(() => {});
    note = null;
  }

  socket.on('incoming-call', (call) => {
    if (!$('call').hidden) return; // already in a call
    stop();
    video = call.video;
    const text = `${call.name} is calling (${video ? 'video' : 'audio'})`;
    $('caller').textContent = text;
    $('incoming').hidden = false;
    ring();
    ringTimer = setInterval(ring, 2000);
    stopTimer = setTimeout(stop, 30000);
    note = notify('Incoming call', text, 'call');
    note.catch(() => {});
  });

  socket.on('message', (m) => {
    if (m.id === socket.id || !document.hidden) return;
    beep(1000, 0, 0.12);
    notify(m.name, m.text, 'message').catch(() => {});
  });

  socket.on('call-active', ({ count }) => count || stop()); // caller hung up
  socket.on('disconnect', stop);
  $('accept').onclick = () => $(video ? 'videoCall' : 'audioCall').click();
  $('decline').onclick = () => {
    stop();
    socket.emit('call-decline'); // tell the caller
  };
  // joining the call in any way stops the ringing
  ['audioCall', 'videoCall'].forEach((id) => $(id).addEventListener('click', stop));
})();
