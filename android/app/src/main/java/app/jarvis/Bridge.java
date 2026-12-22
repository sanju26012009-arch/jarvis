package app.jarvis;

import android.Manifest;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.AlarmClock;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.speech.SpeechRecognizer;
import android.util.DisplayMetrics;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * The only door from the web page to the phone. One method, answers come back asynchronously.
 * Sending an SMS, placing a call and screen control always show a confirmation on the phone itself,
 * so a page script cannot do them silently.
 */
public class Bridge {
    private static final Set<String> SCHEMES = new HashSet<>(Arrays.asList(
            "https", "http", "tel", "sms", "smsto", "mailto", "geo", "whatsapp", "google.navigation", "market", "spotify", "vnd.youtube"));

    private final MainActivity act;
    private final WebView web;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private volatile long controlUntil = 0;

    Bridge(MainActivity act, WebView web) {
        this.act = act;
        this.web = web;
        this.controlUntil = act.getSharedPreferences("jarvis_ctl", Context.MODE_PRIVATE).getLong("until", 0L);
    }

    /* ---------- entry point ---------- */

    @JavascriptInterface
    public void invoke(final String id, final String name, final String args) {
        pool.execute(() -> {
            JSONObject out;
            try {
                out = dispatch(name, new JSONObject(args == null || args.isEmpty() ? "{}" : args));
            } catch (Throwable t) {
                String m = t.getMessage();
                out = bad(m == null || m.isEmpty() ? t.toString() : m);
            }
            reply(id, out.toString());
        });
    }

    private void reply(String id, String json) {
        final String js = "window.__jvReply&&window.__jvReply(" + JSONObject.quote(id) + "," + JSONObject.quote(json) + ")";
        act.runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    private JSONObject dispatch(String name, JSONObject a) throws Exception {
        switch (name) {
            case "info":
                return info();
            case "sms":
                return sms(a);
            case "call":
                return placeCall(a);
            case "contacts":
                return findContacts(a.optString("query"));
            case "apps":
                return apps(a);
            case "open_uri":
                return openUri(a.optString("uri"));
            case "torch":
                return torch(a.optBoolean("on", true));
            case "volume":
                return volume(a);
            case "brightness":
                return brightness(a.optInt("level", 50));
            case "alarm":
                return launch(new Intent(AlarmClock.ACTION_SET_ALARM)
                        .putExtra(AlarmClock.EXTRA_HOUR, a.optInt("hour"))
                        .putExtra(AlarmClock.EXTRA_MINUTES, a.optInt("minute"))
                        .putExtra(AlarmClock.EXTRA_MESSAGE, a.optString("label", "Jarvis"))
                        .putExtra(AlarmClock.EXTRA_SKIP_UI, true));
            case "timer":
                return launch(new Intent(AlarmClock.ACTION_SET_TIMER)
                        .putExtra(AlarmClock.EXTRA_LENGTH, Math.max(1, a.optInt("seconds", 60)))
                        .putExtra(AlarmClock.EXTRA_MESSAGE, a.optString("label", "Jarvis"))
                        .putExtra(AlarmClock.EXTRA_SKIP_UI, true));
            case "settings":
                return settings(a.optString("page"));
            case "clipboard":
                return clipboard(a.optString("text"));
            case "vibrate":
                return vibrate(a.optInt("ms", 300));
            case "keep_awake":
                return keepAwake(a.optBoolean("on", true));
            case "background":
                return background(a.optBoolean("on", true));
            case "wake_service":
                return wakeService(a.optBoolean("on", true));
            case "wake":
                return JarvisService.setListening(a.optBoolean("on", true))
                        ? ok("listening", a.optBoolean("on", true))
                        : bad("Hey Jarvis is not running. Turn it on in Settings.");
            case "notifications":
                return notifications(a.optInt("limit", 15));
            case "enable_control":
                return enableControl();
            case "stop_control": {
                controlUntil = 0;
                saveControl();
                JarvisAccessibility s = JarvisAccessibility.instance;
                if (s != null) s.hud(null);
                return ok();
            }
            case "caption":
                JarvisService.showCaption(a.optString("text", ""));
                return ok();
            case "hud": {
                JarvisAccessibility s = JarvisAccessibility.instance;
                if (s == null) return bad("Screen control is off.");
                s.hud(a.optBoolean("on", true) ? a.optString("text", "Jarvis is working") : null);
                return ok();
            }
            case "screen":
                return screen(a.optBoolean("shot", true));
            case "tap":
                return tap(a);
            case "tap_text":
                return tapText(a.optString("text"));
            case "point": {
                JarvisAccessibility s = needControl();
                return s.point(a.optString("text", ""), a.has("index") ? a.optInt("index", -1) : -1)
                        ? ok() : bad("Nothing on this screen matches that. Open the right page first.");
            }
            case "type":
                return typeText(a);
            case "swipe": {
                JarvisAccessibility s = needControl();
                return s.swipe((float) a.optDouble("x1"), (float) a.optDouble("y1"), (float) a.optDouble("x2"), (float) a.optDouble("y2"), a.optLong("ms", 350))
                        ? ok() : bad("Swipe failed.");
            }
            case "scroll":
                return needControl().scroll(a.optString("dir", "down")) ? ok() : bad("Nothing to scroll.");
            case "global":
                return needControl().global(a.optString("action")) ? ok() : bad("That system action is not available.");
            default:
                return bad("Unknown phone action: " + name);
        }
    }

    private void saveControl() {
        SharedPreferences.Editor e = act.getSharedPreferences("jarvis_ctl", Context.MODE_PRIVATE).edit();
        e.putLong("until", controlUntil);
        e.apply();
    }

    /* ---------- json helpers ---------- */

    static JSONObject ok() {
        return put(new JSONObject(), "ok", true);
    }

    static JSONObject ok(String k, Object v) {
        return put(ok(), k, v);
    }

    static JSONObject bad(String message) {
        return put(put(new JSONObject(), "ok", false), "error", message);
    }

    static JSONObject put(JSONObject o, String k, Object v) {
        try {
            o.put(k, v);
        } catch (JSONException ignored) {
        }
        return o;
    }

    /* ---------- permissions, confirmation, launching ---------- */

    private boolean granted(String p) {
        return act.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean perm(final String p) throws InterruptedException {
        if (granted(p)) return true;
        final CountDownLatch latch = new CountDownLatch(1);
        final boolean[] result = {false};
        act.runOnUiThread(() -> act.ensure(new String[]{p}, () -> {
            result[0] = true;
            latch.countDown();
        }, latch::countDown));
        latch.await(90, TimeUnit.SECONDS);
        return result[0];
    }

    private Context ctx() {
        JarvisAccessibility s = JarvisAccessibility.instance;
        return s != null ? s : act;
    }

    private JSONObject launch(Intent i) {
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx().startActivity(i);
            return ok();
        } catch (Exception e) {
            return bad("Nothing on this phone could do that (" + e.getClass().getSimpleName() + ").");
        }
    }

    private boolean confirm(final String title, final String message) throws InterruptedException {
        return choose(title, message, null) > 0;
    }

    /** Shows Allow / Deny, plus an optional longer Allow. Returns 0 for Deny, 1 for Allow, 2 for the longer Allow. */
    private int choose(final String title, final String message, final String longer) throws InterruptedException {
        if (!act.resumed) {
            try {
                ctx().startActivity(new Intent(act, MainActivity.class)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
            } catch (Exception ignored) {
            }
            long end = System.currentTimeMillis() + 4000;
            while (!act.resumed && System.currentTimeMillis() < end) Thread.sleep(100);
        }
        if (!act.resumed) throw new IllegalStateException("Open the Jarvis app so you can approve this on the screen.");
        final CountDownLatch latch = new CountDownLatch(1);
        final int[] answer = {0};
        act.runOnUiThread(() -> {
            AlertDialog.Builder b = new AlertDialog.Builder(act)
                    .setTitle(title)
                    .setMessage(message)
                    .setCancelable(false)
                    .setPositiveButton("Allow", (d, w) -> {
                        answer[0] = 1;
                        latch.countDown();
                    })
                    .setNegativeButton("Deny", (d, w) -> latch.countDown());
            if (longer != null) {
                b.setNeutralButton(longer, (d, w) -> {
                    answer[0] = 2;
                    latch.countDown();
                });
            }
            b.show();
        });
        latch.await(120, TimeUnit.SECONDS);
        return answer[0];
    }

    /* ---------- device ---------- */

    private JSONObject info() {
        JSONObject o = ok();
        put(o, "device", Build.MANUFACTURER + " " + Build.MODEL);
        put(o, "android", Build.VERSION.RELEASE);
        Intent b = act.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (b != null) {
            int level = b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
            int scale = b.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
            int status = b.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
            put(o, "battery", scale > 0 ? level * 100 / scale : -1);
            put(o, "charging", status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL);
        }
        put(o, "screenControlService", JarvisAccessibility.instance != null);
        put(o, "screenControlAllowed", System.currentTimeMillis() < controlUntil);
        put(o, "notificationAccess", JarvisNotifications.instance != null);
        put(o, "contactsPermission", granted(Manifest.permission.READ_CONTACTS));
        put(o, "background", JarvisService.running);
        put(o, "wakeService", JarvisService.wakeEnabled);
        put(o, "wakeAvailable", SpeechRecognizer.isRecognitionAvailable(act));
        return o;
    }

    private JSONObject torch(boolean on) throws Exception {
        CameraManager cm = (CameraManager) act.getSystemService(Context.CAMERA_SERVICE);
        for (String id : cm.getCameraIdList()) {
            CameraCharacteristics cc = cm.getCameraCharacteristics(id);
            Boolean flash = cc.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
            Integer facing = cc.get(CameraCharacteristics.LENS_FACING);
            if (Boolean.TRUE.equals(flash) && facing != null && facing == CameraCharacteristics.LENS_FACING_BACK) {
                cm.setTorchMode(id, on);
                return ok("torch", on);
            }
        }
        return bad("This phone has no flashlight.");
    }

    private JSONObject volume(JSONObject a) {
        AudioManager am = (AudioManager) act.getSystemService(Context.AUDIO_SERVICE);
        String st = a.optString("stream", "music");
        int stream = st.equals("ring") ? AudioManager.STREAM_RING : st.equals("alarm") ? AudioManager.STREAM_ALARM : AudioManager.STREAM_MUSIC;
        String dir = a.optString("direction");
        if (a.has("level")) {
            int max = am.getStreamMaxVolume(stream);
            int pct = Math.max(0, Math.min(100, a.optInt("level")));
            am.setStreamVolume(stream, Math.round(max * pct / 100f), AudioManager.FLAG_SHOW_UI);
        } else if (dir.equals("up")) {
            am.adjustStreamVolume(stream, AudioManager.ADJUST_RAISE, AudioManager.FLAG_SHOW_UI);
        } else if (dir.equals("down")) {
            am.adjustStreamVolume(stream, AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI);
        } else if (dir.equals("mute")) {
            am.adjustStreamVolume(stream, AudioManager.ADJUST_MUTE, AudioManager.FLAG_SHOW_UI);
        } else {
            return bad("Give a level from 0 to 100, or a direction: up, down or mute.");
        }
        return ok("volume", am.getStreamVolume(stream) * 100 / Math.max(1, am.getStreamMaxVolume(stream)));
    }

    private JSONObject brightness(int level) {
        if (!Settings.System.canWrite(act)) {
            launch(new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:" + act.getPackageName())));
            return bad("Allow 'Modify system settings' for Jarvis on the screen that just opened, then ask again.");
        }
        int v = Math.max(1, Math.min(100, level)) * 255 / 100;
        Settings.System.putInt(act.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL);
        Settings.System.putInt(act.getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, v);
        return ok("brightness", level);
    }

    private JSONObject settings(String page) {
        String action;
        switch (page) {
            case "wifi":
                action = Settings.ACTION_WIFI_SETTINGS;
                break;
            case "bluetooth":
                action = Settings.ACTION_BLUETOOTH_SETTINGS;
                break;
            case "location":
                action = Settings.ACTION_LOCATION_SOURCE_SETTINGS;
                break;
            case "display":
                action = Settings.ACTION_DISPLAY_SETTINGS;
                break;
            case "sound":
                action = Settings.ACTION_SOUND_SETTINGS;
                break;
            case "battery":
                action = Settings.ACTION_BATTERY_SAVER_SETTINGS;
                break;
            case "airplane":
                action = Settings.ACTION_AIRPLANE_MODE_SETTINGS;
                break;
            case "accessibility":
                action = Settings.ACTION_ACCESSIBILITY_SETTINGS;
                break;
            case "notification_access":
                action = Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS;
                break;
            case "internet":
                action = Build.VERSION.SDK_INT >= 29 ? Settings.Panel.ACTION_INTERNET_CONNECTIVITY : Settings.ACTION_WIFI_SETTINGS;
                break;
            case "app":
                return launch(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + act.getPackageName())));
            case "dnd":
                action = "android.settings.ZEN_MODE_SETTINGS";
                break;
            case "nfc":
                action = "android.settings.NFC_SETTINGS";
                break;
            case "mobile_data":
                action = "android.settings.DATA_ROAMING_SETTINGS";
                break;
            case "hotspot":
                action = "android.settings.WIRELESS_SETTINGS";
                break;
            case "apps":
                action = "android.settings.MANAGE_APPLICATIONS_SETTINGS";
                break;
            case "storage":
                action = "android.settings.INTERNAL_STORAGE_SETTINGS";
                break;
            case "date":
                action = "android.settings.DATE_SETTINGS";
                break;
            case "language":
                action = "android.settings.LOCALE_SETTINGS";
                break;
            case "security":
                action = "android.settings.SECURITY_SETTINGS";
                break;
            case "volume_panel":
                action = Build.VERSION.SDK_INT >= 29 ? "android.settings.panel.action.VOLUME" : Settings.ACTION_SOUND_SETTINGS;
                break;
            default:
                action = Settings.ACTION_SETTINGS;
        }
        JSONObject r = launch(new Intent(action));
        if (!r.optBoolean("ok") && !Settings.ACTION_SETTINGS.equals(action)) {
            JSONObject r2 = launch(new Intent(Settings.ACTION_SETTINGS));
            if (r2.optBoolean("ok")) return ok("note", "That exact page is not on this phone, so the main Settings screen was opened.");
        }
        return r;
    }

    private JSONObject clipboard(final String text) {
        act.runOnUiThread(() -> {
            ClipboardManager cm = (ClipboardManager) act.getSystemService(Context.CLIPBOARD_SERVICE);
            cm.setPrimaryClip(ClipData.newPlainText("Jarvis", text));
        });
        return ok();
    }

    private JSONObject vibrate(int ms) {
        Vibrator v = (Vibrator) act.getSystemService(Context.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return bad("No vibration motor.");
        v.vibrate(VibrationEffect.createOneShot(Math.max(10, Math.min(2000, ms)), VibrationEffect.DEFAULT_AMPLITUDE));
        return ok();
    }

    private JSONObject keepAwake(final boolean on) {
        act.runOnUiThread(() -> {
            if (on) act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        return ok("keep_awake", on);
    }

    private JSONObject background(boolean on) {
        if (on) {
            if (!granted(Manifest.permission.RECORD_AUDIO)) return bad("Allow the microphone first.");
            act.startForegroundService(new Intent(act, JarvisService.class));
        } else {
            act.startService(new Intent(act, JarvisService.class).setAction("stop"));
        }
        return ok("background", on);
    }

    private JSONObject wakeService(boolean on) {
        try {
            if (on) {
                if (!granted(Manifest.permission.RECORD_AUDIO)) return bad("Allow the microphone first.");
                if (!SpeechRecognizer.isRecognitionAvailable(act)) return bad("This phone has no speech recogniser. Turn on Google speech services.");
                act.startForegroundService(new Intent(act, JarvisService.class).setAction("wake_start"));
            } else if (JarvisService.instance != null) {
                act.startService(new Intent(act, JarvisService.class).setAction("wake_stop"));
            }
        } catch (Throwable t) {
            return bad("Could not change Hey Jarvis: " + t.getClass().getSimpleName());
        }
        return ok("wakeService", on);
    }

    /* ---------- messages, calls, contacts, apps ---------- */

    /** Returns {display name, number} or null. */
    private String[] resolve(String who) throws InterruptedException {
        String raw = who == null ? "" : who.trim();
        String digits = raw.replaceAll("[^0-9+]", "");
        if (digits.replace("+", "").length() >= 6 && raw.matches("[0-9+()\\-\\s]+")) return new String[]{digits, digits};
        if (raw.isEmpty() || !perm(Manifest.permission.READ_CONTACTS)) return null;
        try (Cursor c = act.getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                new String[]{ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER},
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " LIKE ?", new String[]{"%" + raw + "%"},
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC")) {
            if (c != null && c.moveToFirst()) return new String[]{c.getString(0), c.getString(1).replaceAll("[^0-9+]", "")};
        }
        return null;
    }

    private JSONObject findContacts(String q) throws Exception {
        if (!perm(Manifest.permission.READ_CONTACTS)) return bad("Contacts permission was not granted.");
        JSONArray list = new JSONArray();
        try (Cursor c = act.getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                new String[]{ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER},
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " LIKE ?", new String[]{"%" + (q == null ? "" : q) + "%"},
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC")) {
            while (c != null && c.moveToNext() && list.length() < 8) {
                JSONObject o = new JSONObject();
                o.put("name", c.getString(0));
                o.put("number", c.getString(1));
                list.put(o);
            }
        }
        return ok("contacts", list);
    }

    private JSONObject sms(JSONObject a) throws Exception {
        String text = a.optString("text").trim();
        if (text.isEmpty()) return bad("The message is empty.");
        String[] who = resolve(a.optString("to"));
        if (who == null) return bad("No phone number found for '" + a.optString("to") + "'. Ask the user for the number.");
        if (!confirm("Jarvis wants to write a text", "To: " + who[0] + " (" + who[1] + ")\n\n" + text + "\n\nThe Messages app opens with this ready. You tap Send.")) return bad("The user did not approve it on the phone.");
        // Jarvis does not hold the SMS permission: the phone's own Messages app sends it when the user taps Send.
        Intent i = new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(who[1])));
        i.putExtra("sms_body", text);
        JSONObject r = launch(i);
        if (r.optBoolean("ok")) put(r, "ready_for", who[0]);
        return r;
    }

    private JSONObject placeCall(JSONObject a) throws Exception {
        String[] who = resolve(a.optString("to"));
        if (who == null) return bad("No phone number found for '" + a.optString("to") + "'. Ask the user for the number.");
        if (!confirm("Jarvis wants to call", who[0] + " (" + who[1] + ")\n\nThe dialer opens with the number. You tap the green call button.")) return bad("The user did not approve it on the phone.");
        // Jarvis does not hold the CALL_PHONE permission: the dialer places the call when the user taps it.
        JSONObject r = launch(new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(who[1]))));
        if (r.optBoolean("ok")) put(r, "ready_for", who[0]);
        return r;
    }

    private JSONObject apps(JSONObject a) {
        PackageManager pm = act.getPackageManager();
        List<ResolveInfo> list = pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0);
        String want = a.optString("open").trim().toLowerCase(Locale.ROOT);
        if (!want.isEmpty()) {
            ResolveInfo best = null;
            int score = 0;
            for (ResolveInfo r : list) {
                String label = String.valueOf(r.loadLabel(pm)).toLowerCase(Locale.ROOT);
                int s = label.equals(want) ? 3 : label.startsWith(want) ? 2 : label.contains(want) ? 1 : 0;
                if (s > score) {
                    score = s;
                    best = r;
                }
            }
            if (best == null) return bad("No installed app matches '" + want + "'.");
            Intent li = pm.getLaunchIntentForPackage(best.activityInfo.packageName);
            if (li == null) return bad("That app cannot be launched.");
            JSONObject r = launch(li);
            return r.optBoolean("ok") ? ok("opened", String.valueOf(best.loadLabel(pm))) : r;
        }
        String q = a.optString("query").trim().toLowerCase(Locale.ROOT);
        JSONArray names = new JSONArray();
        for (ResolveInfo r : list) {
            String label = String.valueOf(r.loadLabel(pm));
            if (q.isEmpty() || label.toLowerCase(Locale.ROOT).contains(q)) names.put(label);
        }
        return ok("apps", names);
    }

    private JSONObject openUri(String uri) {
        Uri u = Uri.parse(uri == null ? "" : uri.trim());
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        if (!SCHEMES.contains(scheme)) return bad("That kind of link is not allowed.");
        return launch(new Intent(Intent.ACTION_VIEW, u));
    }

    private JSONObject notifications(int limit) {
        if (JarvisNotifications.instance == null) {
            return bad("Notification access is off. Use the settings action with page notification_access and turn it on for Jarvis.");
        }
        return ok("notifications", JarvisNotifications.list(limit));
    }

    /* ---------- screen control (accessibility) ---------- */

    private JSONObject enableControl() throws Exception {
        int choice = choose("Let Jarvis control your screen?",
                "Jarvis may read what is on screen and tap, type and swipe, for 1 hour or 8 hours as you choose. A white ring shows each touch. Password fields are never read. Say stop or turn off the Accessibility service to end it.",
                "Allow 8 hours");
        if (choice == 0) return bad("The user declined screen control.");
        final long hours = choice == 2 ? 8 : 1;
        controlUntil = System.currentTimeMillis() + hours * 60L * 60L * 1000L;
        saveControl();
        boolean serviceOn = JarvisAccessibility.instance != null;
        JSONObject o = ok();
        put(o, "serviceOn", serviceOn);
        if (!serviceOn) {
            launch(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
            put(o, "note", "Allowed. Now turn on 'Jarvis screen control' in the Accessibility screen that just opened. If it is greyed out on Android 13 or newer, open Jarvis App info, tap the three dots and choose Allow restricted settings.");
        } else {
            put(o, "note", "Screen control is on for " + (hours == 8 ? "8 hours." : "60 minutes."));
        }
        return o;
    }

    private JarvisAccessibility needControl() {
        JarvisAccessibility s = JarvisAccessibility.instance;
        if (s == null) {
            throw new IllegalStateException("The Jarvis screen control service is off. Turn it on under Accessibility.");
        }
        if (System.currentTimeMillis() > controlUntil) {
            throw new IllegalStateException("The user has not allowed screen control, or it expired. Call enable_control first.");
        }
        return s;
    }

    private JSONObject screen(boolean shot) {
        JarvisAccessibility s = needControl();
        JSONObject o = ok();
        put(o, "tree", s.dump());
        DisplayMetrics dm = act.getResources().getDisplayMetrics();
        put(o, "w", dm.widthPixels);
        put(o, "h", dm.heightPixels);
        if (shot) {
            String img = s.shotBlocking();
            if (img != null) put(o, "shot", img);
        }
        return o;
    }

    private JSONObject tap(JSONObject a) {
        JarvisAccessibility s = needControl();
        if (a.has("index")) return s.tapIndex(a.optInt("index")) ? ok() : bad("Could not tap that item. Read the screen again.");
        return s.tap((float) a.optDouble("x"), (float) a.optDouble("y")) ? ok() : bad("The tap failed.");
    }

    private JSONObject tapText(String text) {
        return needControl().tapText(text) ? ok() : bad("No visible item with the text '" + text + "'.");
    }

    private JSONObject typeText(JSONObject a) {
        JarvisAccessibility s = needControl();
        boolean done = s.typeText(a.optString("text"), a.has("index") ? a.optInt("index") : -1, a.optBoolean("submit", false));
        return done ? ok() : bad("No text box to type into. Tap a text box first.");
    }
}
