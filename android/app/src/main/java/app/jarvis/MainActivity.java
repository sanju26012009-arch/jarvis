package app.jarvis;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Hosts the Jarvis web app and gives it the phone abilities a browser does not have. */
public class MainActivity extends Activity {
    static final String HOST = "sanju26012009-arch.github.io";
    static final String HOME = "https://" + HOST + "/jarvis/";
    static final int REQ_FILE = 11;

    static volatile MainActivity current;
    static volatile String pendingWake;
    static volatile boolean pendingListen;

    volatile boolean resumed = false;
    private volatile boolean pageLoaded = false;
    private WebView web;
    private Bridge bridge;
    private ValueCallback<Uri[]> fileCallback;
    private final Map<Integer, Runnable[]> waiting = new HashMap<>();
    private int nextCode = 100;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        current = this;
        if (getIntent() != null && getIntent().getBooleanExtra("listen", false)) pendingListen = true;
        WakeWord.restoreIfStuck(this);
        getWindow().setStatusBarColor(Color.parseColor("#02070E"));
        getWindow().setNavigationBarColor(Color.parseColor("#02070E"));

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#02070E"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " JarvisAndroid/1");
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);

        bridge = new Bridge(this, web);
        web.addJavascriptInterface(bridge, "JarvisAndroid");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("https".equals(u.getScheme()) && HOST.equals(u.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                } catch (Exception ignored) {
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                flushWake(2500);
                flushListen(2500);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) view.loadUrl("file:///android_asset/offline.html");
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest req) {
                runOnUiThread(() -> {
                    List<String> need = new ArrayList<>();
                    for (String r : req.getResources()) {
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) need.add(Manifest.permission.RECORD_AUDIO);
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) need.add(Manifest.permission.CAMERA);
                    }
                    ensure(need.toArray(new String[0]), () -> req.grant(req.getResources()), req::deny);
                });
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(final String origin, final GeolocationPermissions.Callback cb) {
                ensure(new String[]{Manifest.permission.ACCESS_FINE_LOCATION},
                        () -> cb.invoke(origin, true, false),
                        () -> cb.invoke(origin, false, false));
            }

            @Override
            public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        web.setDownloadListener((url, ua, cd, mime, len) -> {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (Exception ignored) {
            }
        });

        web.loadUrl(HOME);
        if (Build.VERSION.SDK_INT >= 33) {
            ensure(new String[]{Manifest.permission.POST_NOTIFICATIONS}, () -> { }, () -> { });
        }
    }

    /** Runs JavaScript in the page from any thread. */
    void js(final String code) {
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript(code, null);
        });
    }

    private void flushWake(long delayMs) {
        final String w = pendingWake;
        if (w == null || !pageLoaded || web == null) return;
        pendingWake = null;
        web.postDelayed(() -> js("window.__jvWake&&window.__jvWake(" + JSONObject.quote(w) + ")"), delayMs);
    }

    /** The "Ask Jarvis" Quick Settings tile was tapped: tell the page to start listening. */
    private void flushListen(long delayMs) {
        if (!pendingListen || !pageLoaded || web == null) return;
        pendingListen = false;
        web.postDelayed(() -> js("window.__jvListen&&window.__jvListen()"), delayMs);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getBooleanExtra("listen", false)) pendingListen = true;
        flushWake(300);
        flushListen(300);
    }

    /** "Hey Jarvis" was heard: hand the sentence to the page. */
    static void deliverWake(Context ctx, String text) {
        MainActivity a = current;
        if (a != null && a.pageLoaded) {
            a.js("window.__jvWake&&window.__jvWake(" + JSONObject.quote(text) + ")");
            return;
        }
        // The page is not running (the app was closed): open it, and leave a tap-to-open notice in case Android blocks that.
        pendingWake = text;
        Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        try {
            ctx.startActivity(open);
        } catch (Throwable ignored) {
        }
        try {
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel("jarvis_wake", "Jarvis heard you", NotificationManager.IMPORTANCE_HIGH));
            nm.notify(2, new Notification.Builder(ctx, "jarvis_wake")
                    .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                    .setContentTitle("Jarvis heard you")
                    .setContentText("Tap to open Jarvis")
                    .setContentIntent(PendingIntent.getActivity(ctx, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                    .setAutoCancel(true)
                    .setTimeoutAfter(10000)
                    .build());
        } catch (Throwable ignored) {
        }
    }

    static void deliverProblem(String message) {
        MainActivity a = current;
        if (a != null && a.pageLoaded) a.js("window.__jvWakeProblem&&window.__jvWakeProblem(" + JSONObject.quote(message) + ")");
    }

    /** The STOP button on the floating caption was tapped: tell the page to end the running phone job. */
    static void deliverStop() {
        MainActivity a = current;
        if (a != null && a.pageLoaded) a.js("window.__jvStop&&window.__jvStop()");
    }

    /** Asks for runtime permissions (UI thread only), then runs ok or no. */
    void ensure(String[] perms, Runnable ok, Runnable no) {
        List<String> missing = new ArrayList<>();
        for (String p : perms) {
            if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) missing.add(p);
        }
        if (missing.isEmpty()) {
            ok.run();
            return;
        }
        int code = nextCode++;
        waiting.put(code, new Runnable[]{ok, no});
        requestPermissions(missing.toArray(new String[0]), code);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        Runnable[] w = waiting.remove(code);
        if (w == null) return;
        boolean all = results.length > 0;
        for (int r : results) {
            if (r != PackageManager.PERMISSION_GRANTED) all = false;
        }
        (all ? w[0] : w[1]).run();
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == REQ_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileCallback = null;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
    }

    @Override
    protected void onPause() {
        resumed = false;
        super.onPause(); // the page is deliberately not paused, so Jarvis keeps working in the background
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    protected void onDestroy() {
        if (current == this) current = null;
        pageLoaded = false;
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
