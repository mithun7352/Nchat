package com.mithun.nchat;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.google.firebase.messaging.FirebaseMessaging;

public class MainActivity extends Activity {
    static final String URL = "https://nchat-2fle.onrender.com";
    static volatile boolean visible = false;
    private WebView web;
    private String pendingAnswer; // "audio" or "video"
    private String pendingRoom;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Bridge(), "NchatAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // only our own site may load inside the app, because it can use the bridge
                if (Uri.parse(URL).getHost().equals(request.getUrl().getHost())) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (Uri.parse(URL).getHost().equals(request.getOrigin().getHost())) {
                    request.grant(request.getResources());
                } else {
                    request.deny();
                }
            }
        });
        askPermissions();
        readIntent(getIntent());
        web.loadUrl(URL);
    }

    private void askPermissions() {
        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissions(new String[]{Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO,
                    Manifest.permission.POST_NOTIFICATIONS}, 1);
        } else {
            requestPermissions(new String[]{Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO}, 1);
        }
        if (Build.VERSION.SDK_INT >= 34
                && !getSystemService(NotificationManager.class).canUseFullScreenIntent()) {
            startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                    Uri.parse("package:" + getPackageName())));
        }
    }

    private void readIntent(Intent intent) {
        pendingAnswer = intent.getStringExtra("answer");
        pendingRoom = intent.getStringExtra("room");
        if (pendingAnswer != null) PushService.cancelCall(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        readIntent(intent);
        if (pendingAnswer != null) web.evaluateJavascript("window.answerFromApp && window.answerFromApp()", null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
    }

    @Override
    protected void onPause() {
        visible = false;
        super.onPause();
    }

    class Bridge {
        @JavascriptInterface
        public void register() {
            FirebaseMessaging.getInstance().getToken().addOnSuccessListener(token ->
                    web.evaluateJavascript("window.onFcmToken && window.onFcmToken('" + token + "')", null));
        }

        // returns "audio|room" or "video|room" once, after the user pressed Accept
        @JavascriptInterface
        public synchronized String takeAnswer() {
            if (pendingAnswer == null) return "";
            String result = pendingAnswer + "|" + (pendingRoom == null ? "" : pendingRoom);
            pendingAnswer = null;
            return result;
        }
    }
}
