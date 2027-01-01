package com.maxchat.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;
import android.util.Base64;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.app.RemoteInput;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Ringing, call notifications and message notifications. Used by the app and by the quiet page that runs while the app is closed. */
final class Alerts {
    static final String DECLINE = "com.maxchat.app.DECLINE", CALL = "com.maxchat.app.CALL", CHAT = "com.maxchat.app.CHAT";
    private static final int ALERT = 72, NOTE = 80, SUMMARY = 81;
    private static final String GROUP = "chats", TAG = "chat:";

    /** Marks our own notification's buttons: other apps can open MaxChat, but can't answer a call with it. */
    static String token = "";
    private static MediaPlayer player;
    private static Ringtone phone;
    private static Vibrator shaker;
    private static PowerManager.WakeLock awake;

    // ---- the page that is running: the app itself, or the quiet one
    interface Page { void got(JSONObject o); }
    private static Page page;
    private static final List<JSONObject> waiting = new ArrayList<>();
    /** Replies typed on an alert are kept on the phone until the page says they were sent. */
    private static android.content.SharedPreferences replies(Context x) { return x.getSharedPreferences("replies", Context.MODE_PRIVATE); }
    static void keep(Context x, JSONObject o) { try { o.put("key", UUID.randomUUID().toString()); } catch (JSONException e) { return; } replies(x).edit().putString(o.optString("key"), o.toString()).commit(); }
    static void sent(Context x, String key) { replies(x).edit().remove(key).apply(); }
    /** A reply is still waiting to reach the server. */
    static boolean holding(Context x) { return !replies(x).getAll().isEmpty(); }
    static void dropReplies(Context x) { replies(x).edit().clear().apply(); }

    static synchronized void listen(Context x, Page p) { page = p; if (p != null) { for (Object v : replies(x).getAll().values()) try { p.got(new JSONObject(String.valueOf(v))); } catch (JSONException e) { /* unreadable */ } List<JSONObject> w = new ArrayList<>(waiting); waiting.clear(); for (JSONObject o : w) p.got(o); } }
    static synchronized void leave(Page p) { if (page == p) page = null; }
    static synchronized void tell(JSONObject o) { if (page != null) page.got(o); else if (waiting.size() < 50 && !o.has("key")) waiting.add(o); }
    static JSONObject act(String what) { try { return new JSONObject().put("act", what); } catch (JSONException e) { return new JSONObject(); } }

    static boolean mine(Intent i) { return i != null && !token.isEmpty() && token.equals(i.getStringExtra("token")); }

    /** A round picture of someone, or their first letter on their colour. */
    static Bitmap round(String photo, String letter, String color) {
        int n = 256; Bitmap out = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888); Canvas c = new Canvas(out); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        try {
            if (photo != null && photo.startsWith("data:image/")) {
                byte[] b = Base64.decode(photo.substring(photo.indexOf(',') + 1), Base64.DEFAULT); Bitmap in = BitmapFactory.decodeByteArray(b, 0, b.length);
                int s = Math.min(in.getWidth(), in.getHeight()); Bitmap sq = Bitmap.createScaledBitmap(Bitmap.createBitmap(in, (in.getWidth() - s) / 2, (in.getHeight() - s) / 2, s, s), n, n, true);
                p.setShader(new BitmapShader(sq, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)); c.drawCircle(n / 2f, n / 2f, n / 2f, p); return out;
            }
        } catch (Exception e) { p.setShader(null); }
        try { p.setColor(Color.parseColor(color)); } catch (Exception e) { p.setColor(0xFFCF450E); }
        c.drawCircle(n / 2f, n / 2f, n / 2f, p);
        p.setColor(Color.WHITE); p.setTextSize(112); p.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL)); p.setTextAlign(Paint.Align.CENTER);
        Rect r = new Rect(); p.getTextBounds(letter, 0, letter.length(), r); c.drawText(letter, n / 2f, n / 2f - r.exactCenterY(), p);
        return out;
    }

    static Person person(String name, Bitmap face) {
        Person.Builder p = new Person.Builder().setName(name).setImportant(true); if (face != null) p.setIcon(IconCompat.createWithBitmap(face)); return p.build();
    }

    // ---- calls
    private static PendingIntent opens(Context x, String what, int code) {
        Intent i = new Intent(x, MainActivity.class).setAction(CALL).putExtra("act", what).putExtra("token", token).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(x, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Drop down over the app in use, or fill the screen if the phone is locked or its screen is off. */
    static void incoming(Context x, String who, String text, boolean vid, Bitmap face) {
        token = UUID.randomUUID().toString();
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel("incoming", "Incoming calls", NotificationManager.IMPORTANCE_HIGH);
            ch.setSound(null, null); ch.enableVibration(false); ch.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC); x.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        PendingIntent open = opens(x, "open", 1), no = PendingIntent.getBroadcast(x, 3, new Intent(DECLINE).setPackage(x.getPackageName()).putExtra("token", token), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        CallService.face = face;
        try {
            NotificationManagerCompat.from(x).notify(ALERT, new NotificationCompat.Builder(x, "incoming").setSmallIcon(R.drawable.ic_stat_call).setColor(0xFFCF450E)
                .setContentText(text).setStyle(NotificationCompat.CallStyle.forIncomingCall(person(who, face), no, opens(x, "answer", 2)).setIsVideo(vid))
                .setCategory(NotificationCompat.CATEGORY_CALL).setPriority(NotificationCompat.PRIORITY_MAX).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(open).setFullScreenIntent(open, true).setOngoing(true).setTimeoutAfter(60000).build());
        } catch (SecurityException e) { /* notifications are off: it still rings */ }
    }
    static void hideCall(Context x) { NotificationManagerCompat.from(x).cancel(ALERT); }

    static boolean ring(Context x, String tone, boolean vibrate) {
        calm(x); AudioManager am = (AudioManager) x.getSystemService(Context.AUDIO_SERVICE); int mode = am.getRingerMode();
        awake = ((PowerManager) x.getSystemService(Context.POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "maxchat:ring"); awake.acquire(65000);
        AudioAttributes as = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        if (mode == AudioManager.RINGER_MODE_NORMAL) try {
            // The ringtone set for normal calls. Android plays it for us, so no access to the phone's music files is needed.
            if ("phone".equals(tone) && Build.VERSION.SDK_INT >= 28) { phone = RingtoneManager.getRingtone(x, Settings.System.DEFAULT_RINGTONE_URI); if (phone != null) { phone.setAudioAttributes(as); phone.setLooping(true); phone.play(); } }
            else {
                int id = "classic".equals(tone) ? R.raw.ring_classic : "ripple".equals(tone) ? R.raw.ring_ripple : R.raw.ring_rise;
                player = new MediaPlayer(); player.setAudioAttributes(as); player.setDataSource(x, Uri.parse("android.resource://" + x.getPackageName() + "/" + id)); player.setLooping(true); player.prepare(); player.start();
            }
        } catch (Exception e) { player = null; phone = null; }
        if (mode != AudioManager.RINGER_MODE_SILENT && vibrate) try {
            shaker = (Vibrator) x.getSystemService(Context.VIBRATOR_SERVICE); long[] beat = { 0, 400, 200, 400, 800 };
            if (Build.VERSION.SDK_INT >= 26) shaker.vibrate(VibrationEffect.createWaveform(beat, 0), as); else shaker.vibrate(beat, 0, as);
        } catch (Exception e) { shaker = null; }
        return player != null || phone != null;
    }

    /** No more sound or buzzing, but the call keeps waiting. */
    static void mute() { if (player != null) player.setVolume(0, 0); if (phone != null) { phone.stop(); phone = null; } if (shaker != null) { shaker.cancel(); shaker = null; } }

    static void calm(Context x) {
        token = ""; hideCall(x);
        if (player != null) { try { player.stop(); player.release(); } catch (Exception e) { /* already gone */ } player = null; }
        if (phone != null) { phone.stop(); phone = null; }
        if (shaker != null) { shaker.cancel(); shaker = null; }
        if (awake != null) { if (awake.isHeld()) awake.release(); awake = null; }
    }

    // ---- messages
    private static final Map<String, JSONObject> notes = new HashMap<>();
    private static int code(String cid, int n) { return cid.hashCode() * 31 + n; }

    private static AudioAttributes asNote() { return new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build(); }
    private static Ringtone trying;
    /** Plays a message sound once at the notification volume. Returns why it can't be heard, or nothing. */
    static String sample(Context x, String tone) {
        if (trying != null) { trying.stop(); trying = null; }
        if (tone.isEmpty()) return "";
        AudioManager am = (AudioManager) x.getSystemService(Context.AUDIO_SERVICE);
        if (am.getRingerMode() != AudioManager.RINGER_MODE_NORMAL) return "quiet";
        if (am.getStreamVolume(AudioManager.STREAM_NOTIFICATION) == 0) return "volume";
        int raw = "phone".equals(tone) ? 0 : x.getResources().getIdentifier("msg_" + tone, "raw", x.getPackageName());
        if (raw == 0 && RingtoneManager.getActualDefaultRingtoneUri(x, RingtoneManager.TYPE_NOTIFICATION) == null) return "unset";
        trying = RingtoneManager.getRingtone(x, raw == 0 ? Settings.System.DEFAULT_NOTIFICATION_URI : Uri.parse("android.resource://" + x.getPackageName() + "/" + raw));
        if (trying != null) { trying.setAudioAttributes(asNote()); trying.play(); }
        return "";
    }

    private static String channel(Context x, String tone) {
        String id = "msg_" + tone;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager m = x.getSystemService(NotificationManager.class);
            if (m.getNotificationChannel(id) == null) {
                NotificationChannel ch = new NotificationChannel(id, "none".equals(tone) ? "Messages, silent" : "phone".equals(tone) ? "Messages" : "Messages, " + Character.toUpperCase(tone.charAt(0)) + tone.substring(1), "none".equals(tone) ? NotificationManager.IMPORTANCE_LOW : NotificationManager.IMPORTANCE_HIGH);
                int raw = x.getResources().getIdentifier("msg_" + tone, "raw", x.getPackageName());
                // "phone" points at whatever notification sound the phone is set to, so changing it there changes it here too.
                Uri sound = raw != 0 ? Uri.parse("android.resource://" + x.getPackageName() + "/" + raw) : "phone".equals(tone) ? Settings.System.DEFAULT_NOTIFICATION_URI : null;
                if (sound != null) ch.setSound(sound, asNote());
                ch.enableVibration(!"none".equals(tone)); m.createNotificationChannel(ch);
            }
        }
        return id;
    }

    /** o: { cid, title, group, photo, letter, color, tone, conv, reply, lines: [{ name, text, at, me, photo, letter, color }] } */
    static void message(Context x, JSONObject o, boolean silent) {
        String cid = o.optString("cid"); JSONArray lines = o.optJSONArray("lines"); if (cid.isEmpty() || lines == null || lines.length() == 0) return;
        // A change to an alert already showing makes no sound, and never brings back one that was swiped away.
        if (o.optBoolean("update")) { if (!showing(x, cid)) return; silent = true; }
        String title = o.optString("title", "MaxChat"); boolean group = o.optBoolean("group"); notes.put(cid, o);
        Bitmap face = round(o.isNull("photo") ? null : o.optString("photo", null), o.optString("letter", "M"), o.optString("color", "#CF450E"));
        NotificationCompat.MessagingStyle style = new NotificationCompat.MessagingStyle(new Person.Builder().setName("You").build()).setGroupConversation(group);
        if (group) style.setConversationTitle(title);
        long at = 0;
        for (int i = 0; i < lines.length(); i++) {
            JSONObject l = lines.optJSONObject(i); if (l == null) continue; at = l.optLong("at", System.currentTimeMillis());
            Bitmap f = l.optBoolean("me") ? null : group ? round(l.isNull("photo") ? null : l.optString("photo", null), l.optString("letter", "?"), l.optString("color", "#CF450E")) : face;
            style.addMessage(l.optString("text"), at, l.optBoolean("me") ? null : person(l.optString("name", title), f));
        }
        Intent go = new Intent(x, MainActivity.class).setAction(CHAT).putExtra("cid", cid).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        String ch = channel(x, o.optString("tone", "phone"));
        Notification hidden = new NotificationCompat.Builder(x, ch).setSmallIcon(R.drawable.ic_stat_max).setColor(0xFFCF450E).setContentTitle("MaxChat").setContentText("New message").build();
        NotificationCompat.Builder b = new NotificationCompat.Builder(x, ch).setSmallIcon(R.drawable.ic_stat_max).setColor(0xFFCF450E).setLargeIcon(face).setStyle(style)
            .setContentIntent(PendingIntent.getActivity(x, code(cid, 1), go, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE).setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true).setWhen(at).setShowWhen(true).setSilent(silent)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(hidden).setGroup(GROUP).setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN);
        if (o.optBoolean("reply")) {
            int open = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            b.addAction(new NotificationCompat.Action.Builder(R.drawable.ic_stat_max, "Reply", PendingIntent.getBroadcast(x, code(cid, 2), NoteReceiver.intent(x, "reply", cid), open))
                .addRemoteInput(new RemoteInput.Builder("text").setLabel("Message").build()).setAllowGeneratedReplies(true).setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY).setShowsUserInterface(false).build());
            b.addAction(new NotificationCompat.Action.Builder(R.drawable.ic_stat_max, "Mark as read", PendingIntent.getBroadcast(x, code(cid, 3), NoteReceiver.intent(x, "read", cid), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ).setShowsUserInterface(false).build());
        }
        // Android shows chats it knows as conversations, with the person's picture. Left out when names are kept private.
        if (o.optBoolean("conv")) try {
            ShortcutManagerCompat.pushDynamicShortcut(x, new ShortcutInfoCompat.Builder(x, cid).setShortLabel(title).setLongLived(true).setIcon(IconCompat.createWithBitmap(face)).setPerson(person(title, face)).setIntent(go).build()); b.setShortcutId(cid);
        } catch (Exception e) { /* a plain notification will do */ }
        try {
            NotificationManagerCompat m = NotificationManagerCompat.from(x); m.notify(TAG + cid, NOTE, b.build());
            m.notify(SUMMARY, new NotificationCompat.Builder(x, ch).setSmallIcon(R.drawable.ic_stat_max).setColor(0xFFCF450E).setContentTitle("MaxChat").setContentText("New messages").setGroup(GROUP).setGroupSummary(true).setAutoCancel(true).setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN).build());
        } catch (SecurityException e) { /* notifications are off */ }
    }

    /** They answered from the notification: show it there straight away. */
    static void replied(Context x, String cid, String text) {
        JSONObject o = notes.get(cid); if (o == null) { clear(x, cid); return; }
        try { o.getJSONArray("lines").put(new JSONObject().put("me", true).put("text", text).put("at", System.currentTimeMillis())); message(x, o, true); } catch (JSONException e) { clear(x, cid); }
    }
    private static boolean showing(Context x, String cid) {
        if (Build.VERSION.SDK_INT < 23) return false;
        try { for (StatusBarNotification n : ((NotificationManager) x.getSystemService(Context.NOTIFICATION_SERVICE)).getActiveNotifications()) if ((TAG + cid).equals(n.getTag())) return true; } catch (Exception e) { /* not showing, then */ }
        return false;
    }
    static void clear(Context x, String cid) { notes.remove(cid); NotificationManagerCompat.from(x).cancel(TAG + cid, NOTE); tidy(x, null); }

    /** Takes away alerts for chats that have been read, here or on another device. */
    static void tidy(Context x, List<String> keep) {
        if (Build.VERSION.SDK_INT < 23) return;
        try {
            int left = 0; NotificationManager m = (NotificationManager) x.getSystemService(Context.NOTIFICATION_SERVICE);
            for (StatusBarNotification n : m.getActiveNotifications()) {
                String t = n.getTag(); if (t == null || !t.startsWith(TAG)) continue; String cid = t.substring(TAG.length());
                if (keep != null && !keep.contains(cid)) { notes.remove(cid); m.cancel(t, NOTE); } else left++;
            }
            if (left == 0) m.cancel(SUMMARY);
        } catch (Exception e) { /* nothing to tidy */ }
    }
}
