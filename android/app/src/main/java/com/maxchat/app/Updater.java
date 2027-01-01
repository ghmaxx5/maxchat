package com.maxchat.app;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.pm.PackageInfoCompat;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/** Updates MaxChat from inside MaxChat, for as long as it isn't in the Play Store. Android still asks the person to confirm. */
final class Updater {
    interface Step { void at(long got, long total); }
    interface Told { void failed(boolean stopped); }
    static class Bad extends Exception { Bad(String why) { super(why); } }
    static volatile Told told;
    /** The attempt under way. Clearing away an older one is also reported, and must not be taken for this one. */
    private static volatile int now = -1;
    private static final long MOST = 200L * 1048576;
    private Updater() {}

    static File file(Context x) { return new File(x.getCacheDir(), "update/MaxChat.apk"); }

    @SuppressWarnings("deprecation")
    private static Set<Signature> signers(PackageInfo i) {
        Signature[] s = Build.VERSION.SDK_INT >= 28 && i.signingInfo != null ? i.signingInfo.getApkContentsSigners() : i.signatures; return s == null ? new HashSet<>() : new HashSet<>(Arrays.asList(s));
    }

    /** Only a newer MaxChat, signed with the same key as this one, may be installed. Anything else is thrown away. */
    @SuppressWarnings("deprecation")
    static PackageInfo check(Context x) {
        File f = file(x); if (!f.exists()) return null;
        try {
            PackageManager m = x.getPackageManager(); int want = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
            PackageInfo got = m.getPackageArchiveInfo(f.getPath(), want), mine = m.getPackageInfo(x.getPackageName(), want);
            if (got != null && got.packageName.equals(mine.packageName) && PackageInfoCompat.getLongVersionCode(got) > PackageInfoCompat.getLongVersionCode(mine)) {
                // Some Android versions can't read the key from a file. The installer checks it again either way.
                Set<Signature> a = signers(got); if (a.isEmpty() || a.equals(signers(mine))) return got;
            }
        } catch (Exception e) { /* not a file we can use */ }
        f.delete(); return null;
    }

    static PackageInfo fetch(Context x, String url, long code, Step step) throws Exception {
        PackageInfo had = check(x); if (had != null && PackageInfoCompat.getLongVersionCode(had) >= code) return had;
        File f = file(x), part = new File(f.getPath() + ".part"); File dir = f.getParentFile(); if (dir != null && !dir.exists() && !dir.mkdirs()) throw new Bad("space");
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        if ((x.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0 && !"https".equals(c.getURL().getProtocol())) throw new Bad("file");
        try {
            c.setConnectTimeout(20000); c.setReadTimeout(30000); c.setRequestProperty("Accept-Encoding", "identity");
            if (c.getResponseCode() != 200) throw new Bad("file");
            long total = Build.VERSION.SDK_INT >= 24 ? c.getContentLengthLong() : c.getContentLength(), got = 0, last = 0; if (total > MOST) throw new Bad("file");
            if (total > 0 && dir != null && dir.getUsableSpace() < total * 3) throw new Bad("space");
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                byte[] b = new byte[32768]; int n;
                while ((n = in.read(b)) > 0) { out.write(b, 0, n); got += n; if (got > MOST) throw new Bad("file"); long now = System.currentTimeMillis(); if (now - last > 60) { last = now; step.at(got, total); } }
            }
            if (total > 0 && got < total) throw new IOException("cut off"); step.at(got, got);
        } catch (Exception e) { part.delete(); throw e; } finally { c.disconnect(); }
        f.delete(); if (!part.renameTo(f)) throw new Bad("space");
        PackageInfo i = check(x); if (i == null) throw new Bad("file"); return i;
    }

    static boolean allowed(Context x) { return Build.VERSION.SDK_INT < 26 || x.getPackageManager().canRequestPackageInstalls(); }

    static void install(Activity a) throws Exception {
        File f = file(a); if (check(a) == null) throw new Bad("file");
        PackageInstaller in = a.getPackageManager().getPackageInstaller(); now = -1; for (PackageInstaller.SessionInfo old : in.getMySessions()) try { in.abandonSession(old.getSessionId()); } catch (Exception e) { /* already gone */ }
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL); p.setAppPackageName(a.getPackageName()); p.setSize(f.length());
        // The person already said yes in MaxChat. Android may then skip its own box, once MaxChat is what installed MaxChat.
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = in.createSession(p); now = id;
        try (PackageInstaller.Session s = in.openSession(id)) {
            try (InputStream from = new FileInputStream(f); OutputStream to = s.openWrite("MaxChat", 0, f.length())) { byte[] b = new byte[65536]; int n; while ((n = from.read(b)) > 0) to.write(b, 0, n); s.fsync(to); }
            a.getSharedPreferences("look", Context.MODE_PRIVATE).edit().putLong("updating", System.currentTimeMillis()).apply();
            s.commit(PendingIntent.getBroadcast(a, 71, new Intent(a, Answer.class), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
        }
    }

    /** What the installer says: ask the person, or why it stopped. When it works, Android closes MaxChat before this is heard. */
    public static class Answer extends BroadcastReceiver {
        @SuppressWarnings("deprecation")
        @Override public void onReceive(Context x, Intent i) {
            int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE); if (i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) != now) return;
            if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) { Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT); if (ask != null) try { x.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return; } catch (Exception e) { /* told below */ } }
            if (s == PackageInstaller.STATUS_SUCCESS) return;
            x.getSharedPreferences("look", Context.MODE_PRIVATE).edit().remove("updating").apply(); Told t = told; if (t != null) t.failed(s == PackageInstaller.STATUS_FAILURE_ABORTED);
        }
    }

    /** Runs in the new version. Android has just closed MaxChat, so this offers the way back in. */
    static void done(Context x) {
        File f = file(x); if (f.exists()) f.delete();
        android.content.SharedPreferences look = x.getSharedPreferences("look", Context.MODE_PRIVATE); long at = look.getLong("updating", 0); look.edit().remove("updating").apply();
        if (System.currentTimeMillis() - at > 15 * 60000 || !NotificationManagerCompat.from(x).areNotificationsEnabled()) return;
        if (Build.VERSION.SDK_INT >= 26) { NotificationChannel ch = new NotificationChannel("updates", "Updates", NotificationManager.IMPORTANCE_HIGH); ch.setSound(null, null); x.getSystemService(NotificationManager.class).createNotificationChannel(ch); }
        String name = ""; try { name = " " + x.getPackageManager().getPackageInfo(x.getPackageName(), 0).versionName; } catch (Exception e) { /* say it without the number */ }
        Intent open = new Intent(x, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Notification n = new NotificationCompat.Builder(x, "updates").setSmallIcon(R.drawable.ic_stat_max).setColor(0xFFCF450E).setContentTitle("You\u2019re on MaxChat" + name).setContentText("Tap to open it and see what\u2019s new").setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(x, 72, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build();
        try { x.getSystemService(NotificationManager.class).notify(7201, n); } catch (SecurityException e) { /* not allowed to show it */ }
    }
}
