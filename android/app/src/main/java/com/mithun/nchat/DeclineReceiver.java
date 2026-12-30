package com.mithun.nchat;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import java.net.HttpURLConnection;
import java.net.URL;

/** Tells the server that the call was declined, without opening the app. */
public class DeclineReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        PushService.cancelCall(context);
        String callId = intent.getStringExtra("callId");
        if (callId == null || !callId.matches("[a-f0-9-]{36}")) return;
        PendingResult result = goAsync();
        new Thread(() -> {
            try {
                HttpURLConnection c = (HttpURLConnection)
                        new URL(MainActivity.URL + "/api/decline/" + callId).openConnection();
                c.setRequestMethod("POST");
                c.setConnectTimeout(8000);
                c.setReadTimeout(8000);
                c.getResponseCode();
                c.disconnect();
            } catch (Exception ignored) {
                // the caller's 60 second timeout still ends the call
            } finally {
                result.finish();
            }
        }).start();
    }
}
