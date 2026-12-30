# Chat App

Real-time chat: rooms, online users, typing indicator, last 50 messages per room.

## Run
1. Install Node.js (LTS)
2. `npm install`
3. `npm start`
4. Open http://localhost:3000 in two tabs

Messages are saved in MongoDB. Voice/video calls use WebRTC (up to 4 people, STUN only). Web Push sends notifications when the app is closed.

Required environment variables: `MONGODB_URI` and `APP_PASSWORD`. Never commit them.
