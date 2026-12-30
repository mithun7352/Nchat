// Web Push: notifications that arrive even when the chat is closed
const webpush = require('web-push');

// only real browser push services, so the server can't be made to call other URLs
const HOSTS = ['fcm.googleapis.com', '.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];
function valid(sub) {
  try {
    const url = new URL(sub.endpoint);
    return url.protocol === 'https:' &&
      HOSTS.some((h) => (h.startsWith('.') ? url.hostname.endsWith(h) : url.hostname === h)) &&
      typeof sub.keys?.p256dh === 'string' && typeof sub.keys?.auth === 'string';
  } catch {
    return false;
  }
}

module.exports = async (db) => {
  const config = db.collection('config');
  const subs = db.collection('subscriptions');
  // keys are created once and kept in the database, so there is nothing to set up
  await config.updateOne({ _id: 'vapid' }, { $setOnInsert: webpush.generateVAPIDKeys() }, { upsert: true });
  const keys = await config.findOne({ _id: 'vapid' });
  webpush.setVapidDetails('https://github.com/mithun7352/Nchat', keys.publicKey, keys.privateKey);

  return {
    publicKey: keys.publicKey,
    async save(sub, room) {
      if (!valid(sub)) return null;
      const clean = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
      await subs.updateOne({ _id: sub.endpoint }, { $set: { room, sub: clean } }, { upsert: true });
      return sub.endpoint;
    },
    async send(room, except, payload, ttl) {
      const list = await subs.find({ room }).toArray();
      await Promise.all(list.filter((s) => s._id !== except).map((s) =>
        webpush.sendNotification(s.sub, JSON.stringify(payload), { TTL: ttl, urgency: 'high' }).catch((err) => {
          if (err.statusCode === 404 || err.statusCode === 410) return subs.deleteOne({ _id: s._id });
          console.error('Push failed:', err.statusCode || err.message);
        })));
    },
  };
};
