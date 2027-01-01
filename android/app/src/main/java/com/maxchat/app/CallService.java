package com.maxchat.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/** Keeps a call (and screen sharing) alive while MaxChat is in the background, with a notification saying so. */
public class CallService extends Service {
    static final String CHANNEL = "calls";
    interface Ready { void run(boolean ok); }
    static Ready ready;
    /** The other person's picture, and when they picked up. */
    static android.graphics.Bitmap face;
    static long since = 0;

    static Intent intent(Context c, String name, boolean video, boolean sharing) {
        return new Intent(c, CallService.class).putExtra("name", name).putExtra("video", video).putExtra("sharing", sharing);
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        boolean ok = false;
        try {
            String name = i == null ? "" : i.getStringExtra("name");
            boolean video = i != null && i.getBooleanExtra("video", false), sharing = i != null && i.getBooleanExtra("sharing", false);
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "Calls in progress", NotificationManager.IMPORTANCE_LOW);
                ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(ch);
            }
            Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            String who = name == null || name.isEmpty() ? "MaxChat" : name;
            PendingIntent hang = PendingIntent.getBroadcast(this, 4, new Intent(CallHelperPlugin.HANG).setPackage(getPackageName()), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            NotificationCompat.Builder nb = new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_call).setColor(0xFFCF450E).setOngoing(true).setCategory(NotificationCompat.CATEGORY_CALL)
                .setContentText(sharing ? "Sharing your screen" : video ? "Video call" : "Voice call")
                .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                .setStyle(NotificationCompat.CallStyle.forOngoingCall(Alerts.person(who, face), hang).setIsVideo(video))
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
            if (since > 0) nb.setWhen(since).setShowWhen(true).setUsesChronometer(true);
            Notification n = nb.build();
            int type = 0;
            if (Build.VERSION.SDK_INT >= 30) {
                if (has(Manifest.permission.RECORD_AUDIO)) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
                if (video && has(Manifest.permission.CAMERA)) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA;
            }
            if (sharing && Build.VERSION.SDK_INT >= 29) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION;
            ServiceCompat.startForeground(this, 71, n, type);
            ok = true;
        } catch (Exception e) { stopSelf(); }
        Ready r = ready; ready = null; if (r != null) r.run(ok);
        return START_NOT_STICKY;
    }

    private boolean has(String p) { return ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED; }

    @Override public void onTaskRemoved(Intent i) { stopSelf(); }
}
