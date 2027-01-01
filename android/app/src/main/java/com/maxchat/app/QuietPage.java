package com.maxchat.app;

import android.annotation.SuppressLint;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.core.content.ContextCompat;
import java.io.InputStream;
import java.util.HashMap;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * MaxChat without a screen. It runs the app's own page while the app is closed, because only that page holds the keys
 * that can open messages. It connects for a short while, marks messages as delivered, and asks Android to show alerts and ring.
 */
final class QuietPage {
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static WebView web;
    private static Alerts.Page page;
    private static Context app;
    /** Decline, pressed while MaxChat itself isn't open. */
    private static final BroadcastReceiver buttons = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { if (Alerts.mine(i)) { Alerts.calm(c); Alerts.tell(Alerts.act("decline")); } }
    };

    static boolean running() { return web != null; }

    static void start(Context c) { Context x = c.getApplicationContext(); main.post(() -> open(x)); }

    @SuppressLint("SetJavaScriptEnabled")
    private static void open(Context x) {
        if (web != null || MainActivity.alive > 0) return;
        try {
            WebView w = new WebView(x); web = w; app = x; ContextCompat.registerReceiver(x, buttons, new IntentFilter(Alerts.DECLINE), ContextCompat.RECEIVER_NOT_EXPORTED);
            WebSettings s = w.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            w.addJavascriptInterface(new Link(x), "MaxQuiet");
            w.setWebViewClient(new WebViewClient() {
                // Same address as the app itself, so it shares its sign-in, saved messages and keys. Nothing else may load as a page.
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                    if (!"localhost".equals(r.getUrl().getHost()) || !"https".equals(r.getUrl().getScheme())) return null;
                    String p = r.getUrl().getPath(); boolean home = p == null || p.equals("/") || p.equals("/index.html");
                    try { InputStream in = x.getAssets().open("public/index.html"); if (home) return new WebResourceResponse("text/html", "UTF-8", in); in.close(); } catch (Exception e) { /* answered below */ }
                    return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", new HashMap<>(), null);
                }
                @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
                @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { stop(); main.postDelayed(() -> { if (CatchUp.on(x)) open(x); }, 3000); return true; }
            });
            w.loadUrl("https://localhost/index.html"); w.resumeTimers();
        } catch (Exception e) { web = null; }
    }

    static void stop() {
        WebView w = web; web = null; Alerts.leave(page); page = null;
        if (w != null) { try { app.unregisterReceiver(buttons); } catch (Exception e) { /* never registered */ } w.stopLoading(); w.loadUrl("about:blank"); w.destroy(); }
    }

    private static void say(JSONObject o) { main.post(() -> { if (web != null) web.evaluateJavascript("window.quietly&&quietly(" + o.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029") + ")", null); }); }

    /** What the page may ask for. */
    static final class Link {
        private final Context x;
        Link(Context x) { this.x = x; }
        private interface Job { void run(JSONObject o) throws JSONException; }
        private void with(String json, Job j) { main.post(() -> { if (web != null) try { j.run(new JSONObject(json)); } catch (Exception e) { /* ignore a malformed request */ } }); }

        @JavascriptInterface public void ready() { main.post(() -> { if (web != null) { page = QuietPage::say; Alerts.listen(x, page); } }); }
        @JavascriptInterface public void note(String json) { with(json, o -> Alerts.message(x, o, false)); }
        @JavascriptInterface public void tidy(String json) { with(json, o -> Alerts.tidy(x, CallHelperPlugin.list(o.optJSONArray("keep")))); }
        @JavascriptInterface public void ring(String json) {
            with(json, o -> {
                Bitmap face = Alerts.round(o.isNull("photo") ? null : o.optString("photo", null), o.optString("letter", "M"), o.optString("color", "#CF450E"));
                Alerts.ring(x, o.optString("tone", "phone"), o.optBoolean("vibrate", true)); Alerts.incoming(x, o.optString("name", "MaxChat"), o.optString("text"), o.optBoolean("video"), face);
            });
        }
        @JavascriptInterface public void calm() { main.post(() -> { if (web != null) Alerts.calm(x); }); }
        @JavascriptInterface public void replied(String key) { main.post(() -> Alerts.sent(x, key)); }
        /** Everything that was waiting has come in and gone out. */
        @JavascriptInterface public void settled() { main.post(CatchUp::settled); }
        /** This phone's address for wake-ups, in case Google changed it. */
        @JavascriptInterface public String address() { return Push.address(x); }
        /** The groups I'm in now, so their wake-ups reach this phone. */
        @JavascriptInterface public void groups(String json) { with(json, o -> Push.groups(x, new java.util.HashSet<>(CallHelperPlugin.list(o.optJSONArray("groups"))))); }
        /** Nobody is signed in. */
        @JavascriptInterface public void off() { main.post(() -> CatchUp.set(x, false)); }
    }
}
