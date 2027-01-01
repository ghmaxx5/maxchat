package com.maxchat.app;

import android.app.PictureInPictureParams;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.util.Rational;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    /** True during a video call: leaving the app then shrinks the call into a floating window. */
    private boolean floats = false;
    /** How many of these are open. While there are none, the quiet page takes over. */
    static int alive = 0;
    /** Whether MaxChat is on screen right now. */
    static volatile boolean seen = false;

    @Override
    public void onCreate(Bundle state) {
        alive++; QuietPage.stop();
        // Opened by a call while the phone is locked: show it over the lock screen from the first moment.
        if (getIntent() != null && Alerts.CALL.equals(getIntent().getAction()) && Alerts.mine(getIntent()) && Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        registerPlugin(CallHelperPlugin.class);
        super.onCreate(state);
        // Someone who allowed only their rough location is not asked about it again each time.
        if (getBridge() != null) getBridge().getWebView().setWebChromeClient(new com.getcapacitor.BridgeWebChromeClient(getBridge()) {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, android.webkit.GeolocationPermissions.Callback answer) { if (CallHelperPlugin.mayLocate(MainActivity.this)) answer.invoke(origin, true, false); else super.onGeolocationPermissionsShowPrompt(origin, answer); }
        });
        // The first picture is already in my theme's colour, so opening MaxChat never flashes black.
        android.content.SharedPreferences look = getSharedPreferences("look", MODE_PRIVATE);
        if (look.contains("color")) paint(this, getBridge() == null ? null : getBridge().getWebView(), look.getString("color", "#0a0607"), look.getBoolean("light", false));
        // Android's start picture stays on top until the chats are drawn underneath, so nothing blank or half drawn shows.
        shown = false; cover = null;
        if (Build.VERSION.SDK_INT >= 31) getSplashScreen().setOnExitAnimationListener(v -> {
            cover = v; if (shown) uncover(); else new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(MainActivity::uncover, 6000);
        });
        // Back closes whatever is open in the app first; on the home screen it leaves MaxChat running.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // A call over the lock screen: Back must not lead to the chats behind it.
                if (((android.app.KeyguardManager) getSystemService(KEYGUARD_SERVICE)).isKeyguardLocked()) return;
                WebView web = getBridge() == null ? null : getBridge().getWebView();
                if (web != null && web.canGoBack()) web.goBack(); else if (!floatNow()) moveTaskToBack(true);
            }
        });
    }

    private static volatile boolean shown = false;
    /** Android's start picture, while it still covers the page (a window.SplashScreenView). */
    private static View cover;
    private static void uncover() {
        View v = cover; cover = null; if (v == null || Build.VERSION.SDK_INT < 31) return;
        v.animate().alpha(0).setDuration(160).withEndAction(((android.window.SplashScreenView) v)::remove).start();
    }
    /** The page has something to show. home: someone is signed in, so from now on MaxChat opens in their theme. */
    static void shown(android.app.Activity a, boolean home) { shown = true; uncover(); a.getSharedPreferences("look", MODE_PRIVATE).edit().putBoolean("in", home).apply(); dress(a); }
    /** Which start picture Android shows next time. */
    static void dress(android.app.Activity a) {
        if (Build.VERSION.SDK_INT < 31) return;
        android.content.SharedPreferences p = a.getSharedPreferences("look", MODE_PRIVATE);
        try { a.getSplashScreen().setSplashScreenTheme(!p.getBoolean("in", false) ? R.style.AppTheme_NoActionBarLaunch : p.getBoolean("light", false) ? R.style.AppTheme_OpenLight : R.style.AppTheme_OpenDark); } catch (Exception e) { /* keeps the usual one */ }
    }

    /** The system bars and everything behind the page, in one colour. */
    static void paint(android.app.Activity a, WebView web, String color, boolean light) {
        try {
            android.view.Window w = a.getWindow(); int c = android.graphics.Color.parseColor(color);
            w.setStatusBarColor(c); w.setNavigationBarColor(Build.VERSION.SDK_INT >= 26 || !light ? c : android.graphics.Color.BLACK); w.getDecorView().setBackgroundColor(c); if (web != null) web.setBackgroundColor(c);
            androidx.core.view.WindowInsetsControllerCompat i = androidx.core.view.WindowCompat.getInsetsController(w, w.getDecorView()); i.setAppearanceLightStatusBars(light); i.setAppearanceLightNavigationBars(light);
        } catch (Exception e) { /* keep the current colours */ }
    }

    @Override
    public void onDestroy() {
        super.onDestroy(); alive--;
        android.content.Context x = getApplicationContext();
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> { if (alive == 0) CatchUp.alone(x); }, 800);
    }

    @Override
    public void onStart() { super.onStart(); seen = true; }

    /** Left for another app, or about to close: finish what's still going out, and look once more for news. */
    @Override
    public void onStop() { super.onStop(); seen = false; CatchUp.now(getApplicationContext()); }

    boolean canFloat() { return Build.VERSION.SDK_INT >= 26 && getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE); }

    void setFloats(boolean on) {
        floats = on && canFloat();
        if (canFloat() && Build.VERSION.SDK_INT >= 31) try { setPictureInPictureParams(shape()); } catch (Exception ignored) { }
        // The call ended while it was floating: put the little window away.
        if (!on && canFloat() && isInPictureInPictureMode()) moveTaskToBack(true);
    }

    private PictureInPictureParams shape() {
        PictureInPictureParams.Builder b = new PictureInPictureParams.Builder().setAspectRatio(new Rational(9, 16));
        // The part of the call that becomes the window, so Android can shrink it smoothly from there.
        View v = getWindow().getDecorView(); int w = v.getWidth(), t = v.getHeight(), h = Math.min(t, w * 16 / 9);
        if (w > 0) b.setSourceRectHint(new Rect(0, (t - h) / 2, w, (t + h) / 2));
        if (Build.VERSION.SDK_INT >= 31) b.setAutoEnterEnabled(floats).setSeamlessResizeEnabled(true);
        return b.build();
    }

    private boolean floatNow() {
        if (!floats || Build.VERSION.SDK_INT < 26) return false;
        try { return enterPictureInPictureMode(shape()); } catch (Exception e) { return false; }
    }

    @Override
    public void onUserLeaveHint() {
        super.onUserLeaveHint();
        // Android 12 and newer do this by themselves.
        if (Build.VERSION.SDK_INT < 31) floatNow();
    }

    @Override
    public void onPictureInPictureModeChanged(boolean on, @NonNull Configuration c) {
        super.onPictureInPictureModeChanged(on, c);
        if (getBridge() != null) getBridge().triggerWindowJSEvent("maxpip", "{ \"on\": " + on + " }");
    }
}
