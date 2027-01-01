package com.maxchat.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.PowerManager;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.HashSet;
import java.util.Set;

/**
 * Google's wake-up when a message or call is waiting. It carries no text and no names: it only says "look now", and
 * MaxChat's own page then fetches and opens what's there.
 */
public class Push extends FirebaseMessagingService {
    private static SharedPreferences box(Context x) { return x.getSharedPreferences("push", MODE_PRIVATE); }
    /** This phone's address for wake-ups, or "" before Google has given one. */
    static String address(Context x) { return box(x).getString("token", ""); }

    interface Got { void token(String t); }
    static void ask(Context x, Got g) {
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(t -> {
                String s = t.isSuccessful() && t.getResult() != null ? t.getResult() : ""; if (!s.isEmpty()) box(x).edit().putString("token", s).apply(); g.token(s);
            });
        } catch (Exception e) { g.token(""); /* no Google Play services on this phone */ }
    }

    /** Which groups' wake-ups this phone gets. One push then reaches everyone in the group. */
    static void groups(Context x, Set<String> want) {
        Set<String> have = new HashSet<>(box(x).getStringSet("groups", new HashSet<>()));
        try {
            FirebaseMessaging m = FirebaseMessaging.getInstance();
            for (String g : want) if (!have.contains(g)) m.subscribeToTopic("c_" + g).addOnSuccessListener(v -> keep(x, g, true));
            for (String g : have) if (!want.contains(g)) m.unsubscribeFromTopic("c_" + g).addOnSuccessListener(v -> keep(x, g, false));
        } catch (Exception e) { /* tried again the next time MaxChat opens */ }
    }
    private static synchronized void keep(Context x, String g, boolean in) { Set<String> s = new HashSet<>(box(x).getStringSet("groups", new HashSet<>())); if (in) s.add(g); else s.remove(g); box(x).edit().putStringSet("groups", s).apply(); }

    /** Signed out: this phone's address stops working at once. */
    static void forget(Context x) { box(x).edit().clear().apply(); try { FirebaseMessaging.getInstance().deleteToken(); } catch (Exception e) { /* nothing to forget */ } }

    @Override public void onNewToken(String t) { box(this).edit().putString("token", t).putStringSet("groups", new HashSet<>()).apply(); CatchUp.now(this); }

    @Override
    public void onMessageReceived(RemoteMessage m) {
        Context x = getApplicationContext();
        // On screen it is connected and already has the news.
        if (!CatchUp.on(x) || MainActivity.seen) return;
        PowerManager.WakeLock w = ((PowerManager) x.getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "maxchat:push"); w.acquire(60000);
        CatchUp.woken(x);
        // Android may put the app back to sleep once this returns, so stay until the longer run has begun.
        for (int i = 0; i < 90 && !CatchUp.busy(); i++) try { Thread.sleep(200); } catch (InterruptedException e) { break; }
    }
}
