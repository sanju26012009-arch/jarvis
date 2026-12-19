package app.jarvis;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import java.util.ArrayList;
import java.util.regex.Pattern;

/**
 * Listens for "Hey Jarvis" in a loop, using the phone's own speech recogniser.
 * It only runs after the user turns Hey Jarvis on, and it stops the moment the wake phrase is heard.
 */
final class WakeWord {
    interface Listener {
        void onWake(String transcript);

        void onProblem(String message);
    }

    /** Same rule as the web page: the sentence must start with (hey) jarvis. */
    static final Pattern START = Pattern.compile(
            "^[\\s,.!?-]*(?:(?:hey|hi|hello|ok|okay|yo)[\\s,.!?-]+)?(?:jarvis|jarvice|jarviz)(?=$|[\\s,.!?-])[\\s,.!?-]*(.*)$",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL);

    private static final String PREFS = "jarvis_wake";
    private static final String MUTED = "muted";

    private final Context ctx;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer rec;
    private boolean on = false;
    private int failures = 0;

    WakeWord(Context ctx, Listener listener) {
        this.ctx = ctx.getApplicationContext();
        this.listener = listener;
    }

    void start() {
        main.post(() -> {
            if (on) return;
            on = true;
            failures = 0;
            quiet(true);
            begin();
        });
    }

    void stop() {
        main.post(this::halt);
    }

    private void halt() {
        on = false;
        main.removeCallbacksAndMessages(null);
        kill();
        quiet(false);
    }

    /** Must be called when the service goes away. */
    void shutdown() {
        halt();
    }

    private void begin() {
        if (!on) return;
        if (ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            problem("Allow the microphone for Jarvis first.");
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(ctx)) {
            problem("This phone has no speech recogniser. Turn on Google speech services.");
            return;
        }
        kill();
        try {
            if (Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)) {
                rec = SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx);
            } else {
                rec = SpeechRecognizer.createSpeechRecognizer(ctx);
            }
        } catch (Throwable t) {
            retry(2000);
            return;
        }
        rec.setRecognitionListener(new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {
            }

            @Override
            public void onBeginningOfSpeech() {
            }

            @Override
            public void onRmsChanged(float rmsdB) {
            }

            @Override
            public void onBufferReceived(byte[] buffer) {
            }

            @Override
            public void onEndOfSpeech() {
            }

            @Override
            public void onPartialResults(Bundle partialResults) {
            }

            @Override
            public void onEvent(int eventType, Bundle params) {
            }

            @Override
            public void onResults(Bundle results) {
                if (!on) return;
                failures = 0;
                ArrayList<String> list = results == null ? null : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (list != null) {
                    for (String s : list) {
                        if (s != null && START.matcher(s.trim()).matches()) {
                            halt();
                            listener.onWake(s.trim());
                            return;
                        }
                    }
                }
                retry(100);
            }

            @Override
            public void onError(int error) {
                if (!on) return;
                switch (error) {
                    case SpeechRecognizer.ERROR_NO_MATCH:
                    case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                        retry(150); // silence is normal
                        break;
                    case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                        retry(1000);
                        break;
                    case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                        problem("Allow the microphone for Jarvis first.");
                        break;
                    case 12: // language not supported
                    case 13: // language unavailable
                        problem("The speech recogniser does not have this language ready. Download it in Google speech settings.");
                        break;
                    case 10: // too many requests
                        retry(30000);
                        break;
                    default:
                        failures++;
                        if (failures > 10) {
                            problem("The speech recogniser keeps failing. Check the internet and Google speech services.");
                        } else {
                            retry(Math.min(15000, 800 * failures));
                        }
                }
            }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.getPackageName());
        try {
            rec.startListening(i);
        } catch (Throwable t) {
            retry(1500);
        }
    }

    private void retry(long delayMs) {
        main.removeCallbacksAndMessages(null);
        main.postDelayed(this::begin, delayMs);
    }

    private void problem(String message) {
        halt();
        listener.onProblem(message);
    }

    private void kill() {
        if (rec == null) return;
        try {
            rec.cancel();
        } catch (Throwable ignored) {
        }
        try {
            rec.destroy();
        } catch (Throwable ignored) {
        }
        rec = null;
    }

    /* The recogniser plays a start sound every time it restarts. Silence notification sounds while it listens,
       but only the streams the user had not already muted, and give back exactly those afterwards. */

    private static final int[] STREAMS = {AudioManager.STREAM_NOTIFICATION, AudioManager.STREAM_SYSTEM};
    private static final String MASK = "mask";

    private void quiet(boolean mute) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (mute == p.getBoolean(MUTED, false)) return;
        if (mute) {
            AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            int mask = 0;
            if (am != null) {
                for (int i = 0; i < STREAMS.length; i++) {
                    try {
                        if (!am.isStreamMute(STREAMS[i])) {
                            am.adjustStreamVolume(STREAMS[i], AudioManager.ADJUST_MUTE, 0);
                            mask |= 1 << i;
                        }
                    } catch (Throwable ignored) {
                    }
                }
            }
            p.edit().putBoolean(MUTED, true).putInt(MASK, mask).apply();
        } else {
            give(ctx, p.getInt(MASK, 0));
            p.edit().putBoolean(MUTED, false).putInt(MASK, 0).apply();
        }
    }

    private static void give(Context ctx, int mask) {
        AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        if (am == null) return;
        for (int i = 0; i < STREAMS.length; i++) {
            if ((mask & (1 << i)) == 0) continue;
            try {
                am.adjustStreamVolume(STREAMS[i], AudioManager.ADJUST_UNMUTE, 0);
            } catch (Throwable ignored) {
            }
        }
    }

    /** If the app was killed while it had notification sounds silenced, give them back. */
    static void restoreIfStuck(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (p.getBoolean(MUTED, false) && JarvisService.instance == null) {
            give(ctx, p.getInt(MASK, 0));
            p.edit().putBoolean(MUTED, false).putInt(MASK, 0).apply();
        }
    }
}
