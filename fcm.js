// Firebase push for the Android app. Does nothing until FIREBASE_SERVICE_ACCOUNT is set.
const { initializeApp, cert } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');

module.exports = (db) => {
  const devices = db.collection('devices');
  let messaging = null;
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (raw) messaging = getMessaging(initializeApp({ credential: cert(JSON.parse(raw)) }));
    else console.log('Android push is off: FIREBASE_SERVICE_ACCOUNT is not set');
  } catch {
    console.error('FIREBASE_SERVICE_ACCOUNT is not a valid service account JSON');
  }

  return {
    async save(token, room) {
      if (typeof token !== 'string' || !/^[\w:-]{50,400}$/.test(token)) return null;
      await devices.updateOne({ _id: token }, { $set: { room } }, { upsert: true });
      return token;
    },
    async send(room, except, data, ttlSeconds) {
      if (!messaging) return;
      const list = await devices.find({ room }).toArray();
      await Promise.all(list.filter((d) => d._id !== except).map((d) =>
        messaging.send({ token: d._id, data, android: { priority: 'high', ttl: ttlSeconds * 1000 } })
          .catch((err) => {
            if (err.code === 'messaging/registration-token-not-registered') return devices.deleteOne({ _id: d._id });
            console.error('Android push failed:', err.code || err.message);
          })));
    },
  };
};
