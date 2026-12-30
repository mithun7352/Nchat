package com.mithun.nchat;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Full screen incoming call, shown over the lock screen. */
public class CallActivity extends Activity {
    static CallActivity current;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        current = this;

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(60, 60, 60, 60);
        box.setBackgroundColor(Color.rgb(17, 24, 35));

        TextView title = new TextView(this);
        title.setText(getIntent().getStringExtra("text"));
        title.setTextColor(Color.WHITE);
        title.setTextSize(26);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, 0, 0, 120);
        box.addView(title);

        Button accept = button("Accept", Color.rgb(28, 140, 70));
        accept.setOnClickListener(v -> {
            PushService.cancelCall(this);
            getSystemService(KeyguardManager.class).requestDismissKeyguard(this, null);
            startActivity(new Intent(this, MainActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    .putExtra("answer", getIntent().getStringExtra("answer"))
                    .putExtra("room", getIntent().getStringExtra("room")));
            finish();
        });
        box.addView(accept);

        Button decline = button("Decline", Color.rgb(217, 48, 54));
        decline.setOnClickListener(v -> {
            sendBroadcast(new Intent(this, DeclineReceiver.class)
                    .putExtra("callId", getIntent().getStringExtra("callId")));
            finish();
        });
        box.addView(decline);

        setContentView(box);
        new Handler(Looper.getMainLooper()).postDelayed(this::finish, 45000);
    }

    private Button button(String label, int color) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextColor(Color.WHITE);
        b.setBackgroundColor(color);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(600, 160);
        p.setMargins(0, 20, 0, 20);
        b.setLayoutParams(p);
        return b;
    }

    @Override
    protected void onDestroy() {
        if (current == this) current = null;
        super.onDestroy();
    }
}
