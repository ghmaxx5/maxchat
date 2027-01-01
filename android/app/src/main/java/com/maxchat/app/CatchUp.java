package com.maxchat.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

/**
 * Fetches what's waiting while MaxChat is closed, in short runs that show nothing: when Google push says so (see Push),
 * right after MaxChat is left, and as soon as there is internet again when something is still waiting to go out.
 * It also looks now and then by itself: every few hours, or every 15 minutes on phones without Google push.
 */
public class CatchUp extends JobService {
    private static final int OFTEN = 7, NOW = 8;
    private static CatchUp running;
    private final Handler main = new Handler(Looper.getMainLooper());
    private JobParameters job;
    private boolean again;

    static boolean on(Context x) { return x.getSharedPreferences("stay", MODE_PRIVATE).getBoolean("on", false); }

    /** Someone signed in or out. */
    static void set(Context x, boolean on) {
        x.getSharedPreferences("stay", MODE_PRIVATE).edit().putBoolean("on", on).apply();
        JobScheduler s = (JobScheduler) x.getSystemService(JOB_SCHEDULER_SERVICE);
        try {
            if (!on) { s.cancel(OFTEN); s.cancel(NOW); QuietPage.stop(); Alerts.dropReplies(x); return; }
            long every = (Push.address(x).isEmpty() ? 15 : 240) * 60 * 1000L;
            for (JobInfo j : s.getAllPendingJobs()) if (j.getId() == OFTEN && j.getIntervalMillis() == every) return;
            s.schedule(new JobInfo.Builder(OFTEN, new ComponentName(x, CatchUp.class)).setPeriodic(every).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
        } catch (Exception e) { /* messages still arrive when MaxChat is opened */ }
    }

    /** As soon as there is internet. */
    static void now(Context x) {
        if (!on(x)) return;
        // Asking Android for the same run again would stop the one that is busy, in the middle of sending. Let it go on instead.
        CatchUp r = running; if (r != null) { r.endIn(75000); return; }
        JobScheduler s = (JobScheduler) x.getSystemService(JOB_SCHEDULER_SERVICE); ComponentName me = new ComponentName(x, CatchUp.class);
        try {
            if (Build.VERSION.SDK_INT >= 31 && s.schedule(new JobInfo.Builder(NOW, me).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS) return;
            s.schedule(new JobInfo.Builder(NOW, me).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
        } catch (Exception e) { /* the next regular run picks it up */ }
    }

    static boolean busy() { return running != null; }

    private static final Handler hand = new Handler(Looper.getMainLooper());
    private static final Runnable rest = CatchUp::rest;
    private static void rest() { if (running != null) return; if (!Alerts.token.isEmpty()) { hand.postDelayed(rest, 5000); return; } QuietPage.stop(); }
    /** A wake-up from Google, or a button on an alert: begin at once, without waiting for Android to start the longer run. */
    static void woken(Context x) {
        hand.post(() -> {
            if (MainActivity.alive > 0) Alerts.tell(Alerts.act("net")); else QuietPage.start(x);
            if (running != null) running.endIn(75000); else { now(x); hand.removeCallbacks(rest); hand.postDelayed(rest, 60000); }
        });
    }

    /** The page has everything: stay a little longer for an answer, then rest. */
    static void settled() { if (running != null) running.endIn(Alerts.holding(running) ? 75000 : 20000); }

    private void endIn(long ms) { main.removeCallbacksAndMessages(null); main.postDelayed(this::end, ms); }
    private void end() {
        // Not in the middle of a ringing call.
        if (!Alerts.token.isEmpty()) { endIn(5000); return; }
        if (running == this) { running = null; QuietPage.stop(); }
        JobParameters p = job; job = null; if (p != null) jobFinished(p, Alerts.holding(this)); // a reply that hasn't gone out yet gets another run
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        if (!on(this)) return false;
        if (running != null && running != this) running.end();
        if (job != null) jobFinished(job, false);
        job = p; running = this;
        // MaxChat itself is still there behind another app: this gives it time to catch up.
        Alerts.tell(Alerts.act("net")); QuietPage.start(this); endIn(MainActivity.alive > 0 ? 40000 : 75000);
        return true;
    }
    @Override
    public boolean onStopJob(JobParameters p) { main.removeCallbacksAndMessages(null); job = null; if (running == this) { running = null; Alerts.calm(this); QuietPage.stop(); } return Alerts.holding(this); }

    /** MaxChat's own window went away during a run: carry on without it. */
    static void alone(Context x) { if (running != null) { QuietPage.start(x); running.endIn(75000); } else now(x); }

    /** After a restart or an update of MaxChat. */
    public static class Boot extends BroadcastReceiver {
        @Override public void onReceive(Context x, Intent i) { String a = i.getAction(); if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) { if (on(x)) set(x, true); now(x); if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) Updater.done(x); } }
    }
}
