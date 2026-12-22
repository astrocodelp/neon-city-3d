package com.astrocodelp.neoncity;

import android.app.AlertDialog;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.lifecycle.Lifecycle;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.util.ArrayDeque;

public class MainActivity extends BridgeActivity {

    private static final long CRASH_WINDOW_MS = 60_000;
    private static final int CRASH_LIMIT = 3;
    // Static: the process outlives the restarted activity, so the loop guard does too.
    private static final ArrayDeque<Long> crashes = new ArrayDeque<>();

    // Same rule as mobile-expo/shell-logic.js: close an open panel, else pause, else leave.
    private static final String BACK_JS = "(() => {"
        + " const open = document.querySelector('#saves:not([hidden]), #keyboard-help:not([hidden]), #heist-journal:not([hidden]),"
        + " #casino:not([hidden]), #shop:not([hidden]), #phone:not([hidden]), #photo:not([hidden]),"
        + " #dialogue:not([hidden]), #galaxy-ending:not([hidden]), .ai-cine-full');"
        + " const start = document.querySelector('#start'), loading = document.querySelector('#loading');"
        + " if (!open && (!start || !start.hidden || (loading && !loading.hidden))) return 'exit';"
        + " document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));"
        + " return 'handled';"
        + " })()";

    private boolean webViewGone;
    private boolean recoveryPending;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Cutscenes, dialogue and controller play have no touches to hold the screen on.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webViewGone || bridge == null) {
                    moveTaskToBack(true);
                    return;
                }
                bridge.getWebView().evaluateJavascript(BACK_JS, result -> {
                    if ("\"exit\"".equals(result)) moveTaskToBack(true);
                });
            }
        });

        if (bridge != null) {
            bridge.addWebViewListener(new WebViewListener() {
                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    recoverFrom(view);
                    return true; // unhandled, Android would kill the whole app
                }
            });
        }
    }

    // A WebView without a renderer cannot be reused, so the activity starts again.
    private void recoverFrom(WebView view) {
        webViewGone = true;
        ViewParent parent = view.getParent();
        if (parent instanceof ViewGroup) ((ViewGroup) parent).removeView(view);

        // Android 8 and 9 would let a restart from the background jump over the app in use.
        if (!getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) {
            recoveryPending = true;
            return;
        }

        long now = SystemClock.elapsedRealtime();
        crashes.addLast(now);
        while (now - crashes.peekFirst() >= CRASH_WINDOW_MS) crashes.removeFirst();
        if (crashes.size() < CRASH_LIMIT) {
            restart();
            return;
        }
        new AlertDialog.Builder(this)
            .setMessage("Neon City ran out of memory. Close other apps and try again.")
            .setCancelable(false)
            .setPositiveButton("Try again", (dialog, which) -> restart())
            .show();
    }

    // A kill while hidden is not a crash loop, so it restarts on return without being counted.
    @Override
    public void onResume() {
        super.onResume();
        if (recoveryPending) {
            recoveryPending = false;
            restart();
        }
    }

    private void restart() {
        startActivity(new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        finish();
    }
}
