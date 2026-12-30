package com.mithun.nchat;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

public class PushService extends FirebaseMessagingService {
    static final int CALL_ID = 1;

    @Override
    public void onNewToken(String token) {
        // the web page asks for the current token every time the user joins
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> d = message.getData();
        String type = d.get("type");
        if ("cancel".equals(type)) {
            cancelCall(this);
        } else if (MainActivity.visible) {
            // the open page already rings and shows messages
        } else if ("call".equals(type)) {
            showCall(d);
        } else if ("message".equals(type)) {
            showMessage(d);
        }
    }

    static void cancelCall(Context c) {
        c.getSystemService(NotificationManager.class).cancel(CALL_ID);
        if (CallActivity.current != null) CallActivity.current.finish();
    }

    private void showCall(Map<String, String> d) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel channel = new NotificationChannel("calls", "Calls", NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[]{0, 800, 600, 800});
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(channel);

        String answer = "1".equals(d.get("video")) ? "video" : "audio";
        String text = d.get("name") + " is calling (" + answer + ")";
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        Intent screen = new Intent(this, CallActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                .putExtra("text", text).putExtra("answer", answer)
                .putExtra("room", d.get("room")).putExtra("callId", d.get("callId"));
        PendingIntent full = PendingIntent.getActivity(this, 1, screen, flags);
        PendingIntent accept = PendingIntent.getActivity(this, 2, new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                .putExtra("answer", answer).putExtra("room", d.get("room")), flags);
        PendingIntent decline = PendingIntent.getBroadcast(this, 3,
                new Intent(this, DeclineReceiver.class).putExtra("callId", d.get("callId")), flags);

        Notification n = new Notification.Builder(this, "calls")
                .setSmallIcon(android.R.drawable.sym_call_incoming)
                .setContentTitle("Incoming call")
                .setContentText(text)
                .setCategory(Notification.CATEGORY_CALL)
                .setOngoing(true)
                .setTimeoutAfter(45000)
                .setContentIntent(full)
                .setFullScreenIntent(full, true)
                .addAction(new Notification.Action.Builder(null, "Decline", decline).build())
                .addAction(new Notification.Action.Builder(null, "Accept", accept).build())
                .build();
        n.flags |= Notification.FLAG_INSISTENT; // keep ringing
        nm.notify(CALL_ID, n);
    }

    private void showMessage(Map<String, String> d) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(
                new NotificationChannel("messages", "Messages", NotificationManager.IMPORTANCE_HIGH));
        PendingIntent open = PendingIntent.getActivity(this, 4, new Intent(this, MainActivity.class),
                PendingIntent.FLAG_IMMUTABLE);
        nm.notify(2, new Notification.Builder(this, "messages")
                .setSmallIcon(android.R.drawable.sym_action_chat)
                .setContentTitle(d.get("title"))
                .setContentText(d.get("body"))
                .setContentIntent(open)
                .setAutoCancel(true)
                .build());
    }
}
