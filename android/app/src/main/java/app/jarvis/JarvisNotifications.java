package app.jarvis;

import android.app.Notification;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayDeque;
import java.util.Iterator;

/** Remembers the latest notifications so Jarvis can tell you what came in. Only used if you turn this on. */
public class JarvisNotifications extends NotificationListenerService {
    static volatile JarvisNotifications instance;
    private static final ArrayDeque<String[]> RECENT = new ArrayDeque<>();

    @Override
    public void onListenerConnected() {
        instance = this;
    }

    @Override
    public void onListenerDisconnected() {
        instance = null;
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            Notification n = sbn.getNotification();
            if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            if (getPackageName().equals(sbn.getPackageName())) return;
            Bundle e = n.extras;
            CharSequence title = e.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence text = e.getCharSequence(Notification.EXTRA_TEXT);
            PackageManager pm = getPackageManager();
            String app = sbn.getPackageName();
            try {
                app = String.valueOf(pm.getApplicationLabel(pm.getApplicationInfo(sbn.getPackageName(), 0)));
            } catch (Exception ignored) {
            }
            String[] row = {app, title == null ? "" : title.toString(), text == null ? "" : text.toString(), String.valueOf(sbn.getPostTime())};
            synchronized (RECENT) {
                RECENT.addFirst(row);
                while (RECENT.size() > 40) RECENT.removeLast();
            }
        } catch (Throwable ignored) {
        }
    }

    static JSONArray list(int limit) {
        JSONArray out = new JSONArray();
        synchronized (RECENT) {
            Iterator<String[]> it = RECENT.iterator();
            while (it.hasNext() && out.length() < Math.max(1, limit)) {
                String[] r = it.next();
                JSONObject o = new JSONObject();
                Bridge.put(o, "app", r[0]);
                Bridge.put(o, "title", r[1]);
                Bridge.put(o, "text", r[2]);
                Bridge.put(o, "time", r[3]);
                out.put(o);
            }
        }
        return out;
    }
}
