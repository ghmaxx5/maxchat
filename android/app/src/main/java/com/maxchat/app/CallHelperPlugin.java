package com.maxchat.app;

import android.Manifest;
import androidx.core.location.LocationManagerCompat;
import androidx.core.content.pm.PackageInfoCompat;
import android.os.SystemClock;
import android.location.LocationManager;
import android.content.pm.PackageManager;
import android.content.pm.PackageInfo;
import android.app.Activity;
import android.app.KeyguardManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.Image;
import android.media.ImageReader;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.ImageView;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.common.api.ResolvableApiException;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.LocationSettingsRequest;
import com.google.android.gms.location.Priority;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;

/** The few things a web page can't do itself: calls in the background, screen sharing, fingerprint, hiding the screen. */
@CapacitorPlugin(name = "CallHelper", permissions = @Permission(alias = "place", strings = { Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION }))
public class CallHelperPlugin extends Plugin {
    private static final int STRONG = BiometricManager.Authenticators.BIOMETRIC_WEAK;
    private String name = "";
    private boolean video = false, inCall = false, floats = false;
    private PowerManager.WakeLock near;
    private MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private HandlerThread thread;
    private Handler worker;
    private Bitmap last;
    private boolean fresh = false;
    private PluginCall waiting;

    // ---- sign in with Google
    @PluginMethod
    public void google(PluginCall call) {
        GetCredentialRequest ask = new GetCredentialRequest.Builder().addCredentialOption(new GetSignInWithGoogleOption.Builder(call.getString("client", "")).build()).build();
        CredentialManager.create(getContext()).getCredentialAsync(getActivity(), ask, null, ContextCompat.getMainExecutor(getContext()), new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
            @Override
            public void onResult(GetCredentialResponse r) {
                Credential c = r.getCredential();
                if (!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) { call.reject("Unexpected sign-in answer", "google-failed"); return; }
                JSObject o = new JSObject(); o.put("token", GoogleIdTokenCredential.createFrom(c.getData()).getIdToken()); call.resolve(o);
            }
            @Override
            public void onError(@NonNull GetCredentialException e) {
                call.reject(String.valueOf(e.getMessage()), e instanceof GetCredentialCancellationException ? "cancelled" : e instanceof NoCredentialException ? "no-google" : "google-failed");
            }
        });
    }

    // ---- someone is calling
    static final String HANG = "com.maxchat.app.HANG";
    private final BroadcastReceiver buttons = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { if (HANG.equals(i.getAction())) act("hang"); else if (Intent.ACTION_USER_PRESENT.equals(i.getAction())) act("look"); else if (Alerts.mine(i)) { calm(); act("decline"); } }
    };
    private final Alerts.Page page = o -> { try { notifyListeners("callaction", JSObject.fromJSONObject(o), true); } catch (JSONException e) { /* nothing to pass on */ } };
    /** How the app was opened: for a call, or for one chat. */
    private JSObject launch = new JSObject();

    static List<String> list(JSONArray a) { List<String> l = new ArrayList<>(); for (int i = 0; a != null && i < a.length(); i++) l.add(a.optString(i)); return l; }

    @Override
    public void load() {
        turnOn = getBridge().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), r -> { PluginCall c = placing; placing = null; if (c != null) place(c, r.getResultCode() == Activity.RESULT_OK || located(), false); });
        IntentFilter f = new IntentFilter(HANG); f.addAction(Alerts.DECLINE); f.addAction(Intent.ACTION_USER_PRESENT);
        ContextCompat.registerReceiver(getContext(), buttons, f, ContextCompat.RECEIVER_NOT_EXPORTED);
        Intent in = getActivity().getIntent();
        if (in != null && Alerts.CALL.equals(in.getAction()) && Alerts.mine(in)) { boolean yes = "answer".equals(in.getStringExtra("act")); launch.put("call", true).put("answer", yes); if (yes) Alerts.calm(getContext()); else Alerts.hideCall(getContext()); }
        else if (in != null && Alerts.CHAT.equals(in.getAction())) launch.put("cid", in.getStringExtra("cid"));
        // Used once: coming back to MaxChat later must not open the same chat again.
        getActivity().setIntent(new Intent(Intent.ACTION_MAIN));
    }

    private void act(String what) { notifyListeners("callaction", new JSObject().put("act", what), true); }

    /** The page is ready to hear about replies and the like. */
    @PluginMethod
    public void launch(PluginCall call) {
        Alerts.listen(getContext(), page); JSObject o = launch; launch = new JSObject();
        o.put("locked", ((KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE)).isKeyguardLocked()); call.resolve(o);
    }

    @Override protected void handleOnResume() { super.handleOnResume(); act("look"); }

    @Override
    protected void handleOnNewIntent(Intent i) {
        super.handleOnNewIntent(i);
        if (Alerts.CHAT.equals(i.getAction())) { notifyListeners("callaction", new JSObject().put("act", "chat").put("cid", i.getStringExtra("cid")), true); return; }
        if (!Alerts.CALL.equals(i.getAction()) || !Alerts.mine(i)) return;
        Alerts.hideCall(getContext());
        if ("answer".equals(i.getStringExtra("act"))) act("answer");
    }

    /** MaxChat isn't on screen: drop down over the app in use, or fill the screen if the phone is locked or its screen is off. */
    @PluginMethod
    public void incoming(PluginCall call) {
        Context x = getContext(); boolean vid = Boolean.TRUE.equals(call.getBoolean("video", false)); String who = call.getString("name", "MaxChat");
        // The power button was pressed while it rang: go quiet, and leave the call waiting behind the dark screen.
        if (Boolean.TRUE.equals(call.getBoolean("again", false)) && !((PowerManager) x.getSystemService(Context.POWER_SERVICE)).isInteractive()) {
            Alerts.mute();
            getActivity().runOnUiThread(() -> { if (Build.VERSION.SDK_INT >= 27) getActivity().setTurnScreenOn(false); }); call.resolve(); return;
        }
        overLock(true);
        Alerts.incoming(x, who, call.getString("text", vid ? "Incoming video call" : "Incoming voice call"), vid, Alerts.round(call.getString("photo"), call.getString("letter", "M"), call.getString("color", "#CF450E")));
        call.resolve();
    }

    private ImageView cover;
    /** What the call screen looks like, shown while the page behind it wakes up. */
    @PluginMethod
    public void cover(PluginCall call) {
        String d = call.getString("d", ""); byte[] b = Base64.decode(d.substring(d.indexOf(',') + 1), Base64.DEFAULT); Bitmap pic = BitmapFactory.decodeByteArray(b, 0, b.length); call.resolve();
        if (pic != null) getActivity().runOnUiThread(() -> {
            uncover(0); if (Alerts.token.isEmpty()) return;
            WebView web = getBridge().getWebView(); cover = new ImageView(getActivity()); cover.setScaleType(ImageView.ScaleType.FIT_XY); cover.setImageBitmap(pic);
            ((ViewGroup) web.getParent()).addView(cover, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        });
    }

    private void uncover(int ms) {
        ImageView v = cover; cover = null; if (v == null) return;
        v.animate().alpha(0f).setDuration(ms).withEndAction(() -> { if (v.getParent() != null) ((ViewGroup) v.getParent()).removeView(v); });
    }

    /** Fade the picture away once the page has really been drawn. */
    private void reveal() {
        getActivity().runOnUiThread(() -> {
            if (cover == null) return;
            getBridge().getWebView().postVisualStateCallback(1, new WebView.VisualStateCallback() { @Override public void onComplete(long id) { getBridge().getWebView().postOnAnimation(() -> uncover(180)); } });
            getBridge().getWebView().postDelayed(() -> uncover(180), 2500);
        });
    }

    /** MaxChat is on screen now: the notification has done its job. */
    @PluginMethod
    public void seen(PluginCall call) {
        Alerts.hideCall(getContext()); reveal();
        KeyguardManager k = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE); call.resolve(new JSObject().put("locked", k.isKeyguardLocked()));
    }

    @PluginMethod
    public void ring(PluginCall call) { call.resolve(new JSObject().put("sound", Alerts.ring(getContext(), call.getString("tone", "phone"), Boolean.TRUE.equals(call.getBoolean("vibrate", true))))); }

    // ---- messages
    @PluginMethod
    public void sample(PluginCall call) { String why = ""; try { why = Alerts.sample(getContext(), call.getString("tone", "phone")); } catch (Exception e) { /* nothing to play */ } call.resolve(new JSObject().put("why", why)); }

    @PluginMethod
    public void note(PluginCall call) { Alerts.message(getContext().getApplicationContext(), call.getData(), false); call.resolve(); }

    @PluginMethod
    public void replied(PluginCall call) { Alerts.sent(getContext(), call.getString("key", "")); call.resolve(); }

    /** Alerts stay only for chats that still have something unread. */
    @PluginMethod
    public void tidy(PluginCall call) { Alerts.tidy(getContext(), list(call.getArray("keep"))); call.resolve(); }

    /** Stop ringing. "keep" is for answering: the call stays on top of the lock screen. */
    @PluginMethod
    public void hush(PluginCall call) { calm(); if (!Boolean.TRUE.equals(call.getBoolean("keep", false)) && !inCall) overLock(false); getActivity().runOnUiThread(() -> uncover(120)); call.resolve(); }

    private void calm() { Alerts.calm(getContext()); }

    private void overLock(boolean on) {
        Activity a = getActivity(); if (a == null) return;
        a.runOnUiThread(() -> {
            // The call is over and the phone is still locked: go back to the lock screen.
            if (!on && ((KeyguardManager) a.getSystemService(Context.KEYGUARD_SERVICE)).isKeyguardLocked()) a.moveTaskToBack(true);
            if (Build.VERSION.SDK_INT >= 27) { a.setShowWhenLocked(on); a.setTurnScreenOn(on); }
            else { int f = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON; if (on) a.getWindow().addFlags(f); else a.getWindow().clearFlags(f); }
        });
    }

    /** Stay connected in the background, so calls can ring. */
    /** This phone's address for wake-ups, and the groups it listens to. */
    @PluginMethod
    public void push(PluginCall call) {
        Context x = getContext().getApplicationContext();
        if (Boolean.TRUE.equals(call.getBoolean("forget", false))) { Push.forget(x); call.resolve(); return; }
        if (call.getArray("groups") != null) Push.groups(x, new java.util.HashSet<>(list(call.getArray("groups"))));
        Push.ask(x, t -> { CatchUp.set(x, CatchUp.on(x)); call.resolve(new JSObject().put("token", t)); });
    }

    @PluginMethod
    public void stay(PluginCall call) {
        CatchUp.set(getContext().getApplicationContext(), Boolean.TRUE.equals(call.getBoolean("on", false)));
        call.resolve();
    }

    /** Phones that have been still for a long time cut background connections unless battery use is unrestricted. */
    @PluginMethod
    public void battery(PluginCall call) {
        Uri me = Uri.parse("package:" + getContext().getPackageName());
        // "open": Android's own yes-or-no question, or its battery page on phones without one. "app": MaxChat's page in the
        // phone's settings, where every brand keeps its battery choice. Both answer once the person is back.
        Intent[] ways = Boolean.TRUE.equals(call.getBoolean("app", false)) ? new Intent[] { new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me) }
            : Boolean.TRUE.equals(call.getBoolean("open", false)) && !unheld() ? new Intent[] { new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, me), new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS) } : new Intent[0];
        for (Intent i : ways) try { startActivityForResult(call, i, "powered"); return; } catch (Exception e) { /* no such page on this phone */ }
        call.resolve(new JSObject().put("free", unheld()));
    }
    private boolean unheld() { return ((PowerManager) getContext().getSystemService(Context.POWER_SERVICE)).isIgnoringBatteryOptimizations(getContext().getPackageName()); }
    @ActivityCallback
    private void powered(PluginCall call, ActivityResult result) { if (call != null) call.resolve(new JSObject().put("free", unheld())); }

    // ---- sending where I am
    private ActivityResultLauncher<IntentSenderRequest> turnOn;
    private PluginCall placing;
    private long asked = 0;
    static boolean mayLocate(Context c) { return ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED || ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }
    private boolean located() { return LocationManagerCompat.isLocationEnabled((LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE)); }
    private void place(PluginCall call, boolean on, boolean blocked) { call.resolve(new JSObject().put("allowed", mayLocate(getContext())).put("on", on).put("blocked", blocked)); }

    /** Gets ready to find the phone: Android's Allow question, then its question to switch Location on.
     *  "page": MaxChat's page in the phone's settings instead, for when Android no longer asks. Answers once the person is back. */
    @PluginMethod
    public void place(PluginCall call) {
        if (Boolean.TRUE.equals(call.getBoolean("page", false))) startActivityForResult(call, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName())), "placeBack");
        else if (mayLocate(getContext())) switchOn(call);
        else { asked = SystemClock.elapsedRealtime(); requestPermissionForAlias("place", call, "placeAsked"); }
    }
    @PermissionCallback
    private void placeAsked(PluginCall call) {
        if (call == null) return;
        // After a refusal Android says whether it will ask again. It also says no when its question was only closed once, so that
        // counts only from the second time, or when the answer came faster than any finger.
        android.content.SharedPreferences look = getContext().getSharedPreferences("look", Context.MODE_PRIVATE); int times = look.getInt("placeAsked", 0) + 1; look.edit().putInt("placeAsked", times).apply();
        if (!mayLocate(getContext())) place(call, located(), (times > 1 || SystemClock.elapsedRealtime() - asked < 600) && !getActivity().shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION)); else switchOn(call);
    }
    @ActivityCallback
    private void placeBack(PluginCall call, ActivityResult result) { if (call == null) return; if (mayLocate(getContext())) switchOn(call); else place(call, located(), true); }
    private void switchOn(PluginCall call) {
        if (located()) { place(call, true, false); return; }
        LocationSettingsRequest want = new LocationSettingsRequest.Builder().addLocationRequest(new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 5000).build()).setAlwaysShow(true).build();
        LocationServices.getSettingsClient(getActivity()).checkLocationSettings(want).addOnSuccessListener(r -> place(call, true, false)).addOnFailureListener(e -> {
            if (e instanceof ResolvableApiException) try { placing = call; turnOn.launch(new IntentSenderRequest.Builder(((ResolvableApiException) e).getResolution()).build()); return; } catch (Exception x) { placing = null; }
            // Phones without Google's services: their own Location page.
            try { startActivityForResult(call, new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS), "placeOn"); } catch (Exception x) { place(call, false, false); }
        });
    }
    @ActivityCallback
    private void placeOn(PluginCall call, ActivityResult result) { if (call != null) place(call, located(), false); }

    /** Which MaxChat is installed here. */
    @PluginMethod
    public void about(PluginCall call) {
        try { PackageInfo i = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0); call.resolve(new JSObject().put("name", i.versionName).put("code", PackageInfoCompat.getLongVersionCode(i)).put("trusted", Updater.allowed(getContext())).put("updated", i.lastUpdateTime - i.firstInstallTime > 2000)); }
        catch (Exception e) { call.reject("unknown"); }
    }

    // ---- updating from inside MaxChat
    private boolean fetching = false;

    /** Downloads the new version and makes sure it really is MaxChat. Says how far it got on the way. */
    @PluginMethod
    public void fetchUpdate(PluginCall call) {
        String url = call.getString("url", ""); long code = call.getLong("code", 0L) == null ? 0 : call.getLong("code", 0L); if (fetching) { call.reject("busy", "busy"); return; } fetching = true;
        new Thread(() -> {
            try { PackageInfo i = Updater.fetch(getContext().getApplicationContext(), url, code, (got, total) -> notifyListeners("update", new JSObject().put("got", got).put("total", total))); fetching = false; call.resolve(new JSObject().put("name", i.versionName)); }
            catch (Updater.Bad e) { fetching = false; call.reject(e.getMessage(), e.getMessage()); }
            catch (Exception e) { fetching = false; call.reject("offline", "offline"); }
        }, "update").start();
    }

    /** Hands it to Android, which asks the person. The first time, Android also wants a switch turned on for MaxChat. */
    @PluginMethod
    public void installUpdate(PluginCall call) {
        if (Updater.allowed(getContext())) { putIn(call); return; }
        try { startActivityForResult(call, new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())), "installAsked"); } catch (Exception e) { call.reject("blocked", "blocked"); }
    }
    @ActivityCallback
    private void installAsked(PluginCall call, ActivityResult result) { if (call == null) return; if (Updater.allowed(getContext())) putIn(call); else call.resolve(new JSObject().put("allowed", false)); }
    private void putIn(PluginCall call) {
        Updater.told = stopped -> notifyListeners("update", new JSObject().put("failed", true).put("stopped", stopped));
        new Thread(() -> { try { Updater.install(getActivity()); call.resolve(new JSObject().put("allowed", true)); } catch (Exception e) { call.reject("file", "file"); } }, "install").start();
    }

    // ---- where a call is heard, and its tones
    private MediaPlayer note;
    private boolean closing = false;
    private AudioManager audio() { return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE); }

    /** Speaker or earpiece. Headphones win over the earpiece, and over the speaker until someone asks for it. */
    @PluginMethod
    public void route(PluginCall call) {
        boolean loud = Boolean.TRUE.equals(call.getBoolean("speaker", false)), first = Boolean.TRUE.equals(call.getBoolean("first", false)); AudioManager am = audio(); closing = false;
        try {
            am.setMode(AudioManager.MODE_IN_COMMUNICATION);
            if (Build.VERSION.SDK_INT >= 31) {
                AudioDeviceInfo out = null, ear = null, head = null;
                for (AudioDeviceInfo d : am.getAvailableCommunicationDevices()) {
                    int t = d.getType(); if (t == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) out = d; else if (t == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) ear = d; else head = d;
                }
                if (first && head != null) loud = false;
                AudioDeviceInfo to = loud ? out : head != null ? head : ear != null ? ear : out; if (to != null) am.setCommunicationDevice(to);
                if (to == out) loud = true;
            } else { if (first && am.isWiredHeadsetOn()) loud = false; am.setSpeakerphoneOn(loud); }
        } catch (Exception e) { /* keep Android's own choice */ }
        getActivity().runOnUiThread(() -> getActivity().setVolumeControlStream(AudioManager.STREAM_VOICE_CALL));
        call.resolve(new JSObject().put("speaker", loud));
    }

    @PluginMethod
    public void tone(PluginCall call) {
        String k = call.getString("kind", ""); hushNote();
        int id = "back".equals(k) ? R.raw.call_back : "declined".equals(k) ? R.raw.call_declined : "busy".equals(k) ? R.raw.call_busy : "picked".equals(k) ? R.raw.call_picked : "ended".equals(k) ? R.raw.call_ended : 0;
        if (id != 0) try {
            MediaPlayer p = new MediaPlayer(); note = p;
            p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            p.setDataSource(getContext(), Uri.parse("android.resource://" + getContext().getPackageName() + "/" + id)); p.setLooping("back".equals(k)); p.prepare();
            p.setOnCompletionListener(x -> { if (note == p) hushNote(); if (closing) free(); }); p.start();
        } catch (Exception e) { note = null; }
        call.resolve();
    }

    private void hushNote() { MediaPlayer p = note; note = null; if (p != null) try { p.stop(); p.release(); } catch (Exception e) { /* already gone */ } }

    private void free() {
        closing = false; hushNote(); AudioManager am = audio();
        try { if (Build.VERSION.SDK_INT >= 31) am.clearCommunicationDevice(); else am.setSpeakerphoneOn(false); am.setMode(AudioManager.MODE_NORMAL); } catch (Exception e) { /* nothing to undo */ }
        if (getActivity() != null) getActivity().runOnUiThread(() -> getActivity().setVolumeControlStream(AudioManager.USE_DEFAULT_STREAM_TYPE));
    }

    // ---- calls
    @PluginMethod
    public void begin(PluginCall call) {
        name = call.getString("name", ""); video = Boolean.TRUE.equals(call.getBoolean("video", false)); inCall = true; calm();
        CallService.since = call.getLong("since", 0L);
        if (call.getString("letter") != null) CallService.face = Alerts.round(call.getString("photo"), call.getString("letter"), call.getString("color", "#CF450E"));
        start(projection != null, ok -> call.resolve());
        // Hold the phone to your ear on a voice call and the screen turns off.
        if (!video) {
            PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            if (near == null && pm.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) near = pm.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "maxchat:call");
            if (near != null && !near.isHeld()) near.acquire(4 * 60 * 60 * 1000L);
        }
        getActivity().runOnUiThread(() -> getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
    }

    // A video call shrinks into a floating window when you leave the app.
    @PluginMethod
    public void pip(PluginCall call) { floats = Boolean.TRUE.equals(call.getBoolean("on", false)); applyFloat(floats); call.resolve(); }

    private void applyFloat(boolean on) { if (getActivity() instanceof MainActivity) getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).setFloats(on)); }

    @PluginMethod
    public void end(PluginCall call) { finishCall(); call.resolve(); }

    private void finishCall() {
        inCall = false; floats = false; CallService.since = 0; applyFloat(false); overLock(false); stopSharing(false);
        // Let a last tone finish before giving the speaker back.
        if (note != null && !note.isLooping()) closing = true; else free();
        if (near != null && near.isHeld()) near.release();
        getContext().stopService(new Intent(getContext(), CallService.class));
        if (getActivity() != null) getActivity().runOnUiThread(() -> getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
    }

    private void start(boolean sharing, CallService.Ready then) {
        CallService.ready = then;
        try { ContextCompat.startForegroundService(getContext(), CallService.intent(getContext(), name, video, sharing)); }
        catch (Exception e) { CallService.ready = null; then.run(false); }
    }

    // ---- screen sharing
    @PluginMethod
    public void share(PluginCall call) {
        MediaProjectionManager m = (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        // The permission window is not "leaving the app".
        applyFloat(false);
        startActivityForResult(call, m.createScreenCaptureIntent(), "allowed");
    }

    @ActivityCallback
    private void allowed(PluginCall call, ActivityResult result) {
        applyFloat(floats);
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) { call.reject("cancelled"); return; }
        // Android wants the sharing notification up before the capture begins.
        start(true, ok -> {
            if (!ok) { call.reject("Couldn't start sharing"); return; }
            try { capture(result); call.resolve(); } catch (Exception e) { stopSharing(true); call.reject("Couldn't start sharing"); }
        });
    }

    private synchronized void capture(ActivityResult result) {
        MediaProjectionManager m = (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        thread = new HandlerThread("share"); thread.start(); worker = new Handler(thread.getLooper());
        projection = m.getMediaProjection(result.getResultCode(), result.getData());
        projection.registerCallback(new MediaProjection.Callback() { @Override public void onStop() { stopSharing(true); } }, worker);
        DisplayMetrics d = new DisplayMetrics(); getActivity().getWindowManager().getDefaultDisplay().getRealMetrics(d);
        float k = Math.min(1f, 1280f / Math.max(d.widthPixels, d.heightPixels));
        int w = Math.round(d.widthPixels * k) & ~1, h = Math.round(d.heightPixels * k) & ~1;
        reader = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 2);
        reader.setOnImageAvailableListener(this::take, worker);
        display = projection.createVirtualDisplay("MaxChat", w, h, d.densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader.getSurface(), null, worker);
    }

    private synchronized void take(ImageReader r) {
        if (r != reader) return;
        try (Image im = r.acquireLatestImage()) {
            if (im == null) return;
            Image.Plane p = im.getPlanes()[0]; ByteBuffer b = p.getBuffer(); int w = p.getRowStride() / p.getPixelStride();
            if (last == null || last.getWidth() != w || last.getHeight() != im.getHeight()) last = Bitmap.createBitmap(w, im.getHeight(), Bitmap.Config.ARGB_8888);
            last.copyPixelsFromBuffer(b); fresh = true;
            if (waiting != null) { PluginCall c = waiting; waiting = null; send(c); }
        } catch (Exception e) { /* the next frame will do */ }
    }

    private void send(PluginCall c) {
        fresh = false;
        int w = reader.getWidth(); Bitmap cut = last.getWidth() == w ? last : Bitmap.createBitmap(last, 0, 0, w, last.getHeight());
        ByteArrayOutputStream out = new ByteArrayOutputStream(120000); cut.compress(Bitmap.CompressFormat.JPEG, 62, out); if (cut != last) cut.recycle();
        c.resolve(new JSObject().put("d", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)));
    }

    /** The next picture of the screen; empty if nothing changed for a second, or stopped once sharing is over. */
    @PluginMethod
    public synchronized void frame(PluginCall call) {
        if (projection == null || worker == null) { call.resolve(new JSObject().put("stopped", true)); return; }
        worker.post(() -> { synchronized (this) {
            if (projection == null) { call.resolve(new JSObject().put("stopped", true)); return; }
            if (fresh) { send(call); return; }
            waiting = call;
            worker.postDelayed(() -> { synchronized (this) { if (waiting == call) { waiting = null; call.resolve(new JSObject()); } } }, 1000);
        } });
    }

    @PluginMethod
    public void unshare(PluginCall call) { stopSharing(true); call.resolve(); }

    private synchronized void stopSharing(boolean keepCall) {
        if (projection == null && thread == null) return;
        MediaProjection p = projection; projection = null;
        if (waiting != null) { waiting.resolve(new JSObject().put("stopped", true)); waiting = null; }
        if (display != null) { display.release(); display = null; }
        if (reader != null) { reader.close(); reader = null; }
        if (p != null) try { p.stop(); } catch (Exception e) { /* already stopped */ }
        if (thread != null) { thread.quitSafely(); thread = null; worker = null; }
        last = null; fresh = false;
        if (keepCall && inCall) start(false, ok -> { });
    }

    // ---- privacy
    @PluginMethod
    public void canVerify(PluginCall call) {
        call.resolve(new JSObject().put("ok", BiometricManager.from(getContext()).canAuthenticate(STRONG) == BiometricManager.BIOMETRIC_SUCCESS));
    }

    @PluginMethod
    public void verify(PluginCall call) {
        getActivity().runOnUiThread(() -> new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()), new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult r) { call.resolve(); }
            @Override public void onAuthenticationError(int code, @NonNull CharSequence text) { call.reject(text.toString()); }
        }).authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle(call.getString("title", "Unlock MaxChat")).setNegativeButtonText("Use PIN").setAllowedAuthenticators(STRONG).build()));
    }

    @PluginMethod
    public void secure(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> { Window w = getActivity().getWindow(); if (on) w.addFlags(WindowManager.LayoutParams.FLAG_SECURE); else w.clearFlags(WindowManager.LayoutParams.FLAG_SECURE); call.resolve(); });
    }

    /** Matches the system bars to the current look. */
    @PluginMethod
    public void shown(PluginCall call) { getActivity().runOnUiThread(() -> { MainActivity.shown(getActivity(), Boolean.TRUE.equals(call.getBoolean("home", false))); call.resolve(); }); }

    @PluginMethod
    public void bars(PluginCall call) {
        String color = call.getString("color", "#000000"); boolean light = Boolean.TRUE.equals(call.getBoolean("light", false));
        getContext().getSharedPreferences("look", Context.MODE_PRIVATE).edit().putString("color", color).putBoolean("light", light).apply();
        getActivity().runOnUiThread(() -> {
            MainActivity.paint(getActivity(), getBridge().getWebView(), color, light); MainActivity.dress(getActivity());
            call.resolve();
        });
    }

    @Override protected void handleOnDestroy() { Alerts.leave(page); calm(); finishCall(); try { getContext().unregisterReceiver(buttons); } catch (Exception e) { /* never registered */ } }
}
