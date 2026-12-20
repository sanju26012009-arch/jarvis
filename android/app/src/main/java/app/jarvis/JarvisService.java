package app.jarvis;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;

/**
 * Keeps Jarvis alive (and allowed to use the microphone) while you use other apps.
 * It also hosts the optional "Hey Jarvis" listener.
 */
public class JarvisService extends Service {
    static volatile boolean running = false;      // background mode
    static volatile boolean wakeEnabled = false;  // Hey Jarvis switched on
    static volatile JarvisService instance;
    static volatile String caption = null;        // latest line to show in the notification

    private WakeWord wake;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
    }

    private Notification notification() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("jarvis", "Jarvis is running", NotificationManager.IMPORTANCE_LOW));
        Notification.Builder b = new Notification.Builder(this, "jarvis")
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE))
                .setOngoing(true);
        String cap = caption;
        if (cap != null) {
            b.setContentTitle("Jarvis").setContentText(cap).setStyle(new Notification.BigTextStyle().bigText(cap));
        } else if (wakeEnabled) {
            b.setContentTitle("Jarvis").setContentText("listening for hey jarvis");
        } else {
            b.setContentTitle("Jarvis is listening").setContentText("Tap to open. Turn it off inside Jarvis.");
        }
        return b.build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if ("wake_start".equals(action)) wakeEnabled = true;
        else if ("wake_stop".equals(action)) wakeEnabled = false;
        else if ("stop".equals(action)) running = false;
        else running = true;

        // Android requires startForeground right after startForegroundService, even when we are about to stop.
        try {
            Notification n = notification();
            if (Build.VERSION.SDK_INT >= 30) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(1, n);
        } catch (Throwable t) {
            running = false;
            wakeEnabled = false;
            stopSelf();
            return START_NOT_STICKY;
        }

        if (wakeEnabled && wake == null) {
            wake = new WakeWord(this, new WakeWord.Listener() {
                @Override
                public void onWake(String transcript) {
                    buzz();
                    MainActivity.deliverWake(JarvisService.this, transcript);
                }

                @Override
                public void onProblem(String message) {
                    MainActivity.deliverProblem(message);
                }
            });
        }
        if (!wakeEnabled && wake != null) {
            wake.shutdown();
            wake = null;
        }
        if (!running && !wakeEnabled) {
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_NOT_STICKY;
    }

    /** Shows what Jarvis hears and says in the notification while the app is in the background. Empty text clears it. */
    static void showCaption(String text) {
        final JarvisService s = instance;
        caption = (text == null || text.trim().isEmpty()) ? null : text.trim();
        if (s == null || !(running || wakeEnabled)) return;
        try {
            NotificationManager nm = s.getSystemService(NotificationManager.class);
            if (nm != null) nm.notify(1, s.notification());
        } catch (Throwable ignored) {
        }
    }

    /** Called from the page: start or pause the Hey Jarvis listener. False when Hey Jarvis is not switched on. */
    static boolean setListening(boolean on) {
        final JarvisService s = instance;
        if (s == null || !wakeEnabled || s.wake == null) return false;
        if (on) s.wake.start();
        else s.wake.stop();
        return true;
    }

    private void buzz() {
        try {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v != null && v.hasVibrator()) v.vibrate(VibrationEffect.createOneShot(40, VibrationEffect.DEFAULT_AMPLITUDE));
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void onDestroy() {
        if (wake != null) wake.shutdown();
        wake = null;
        running = false;
        wakeEnabled = false;
        instance = null;
        caption = null;
        super.onDestroy();
    }
}
