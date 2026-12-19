package app.jarvis;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.Intent;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

/** Lets Jarvis read the screen and tap, type and swipe. Only used after the user allows it inside the Jarvis app. */
public class JarvisAccessibility extends AccessibilityService {
    static volatile JarvisAccessibility instance;

    private final ArrayList<AccessibilityNodeInfo> nodes = new ArrayList<>();
    private final Handler ui = new Handler(Looper.getMainLooper());

    /** A white ring that grows and fades where Jarvis touches the screen, so the user can see every tap. */
    private static final class RingView extends View {
        private final Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        private float t = 0f;
        private final float max;

        RingView(Context c, float maxPx) {
            super(c);
            max = maxPx;
            stroke.setStyle(Paint.Style.STROKE);
            stroke.setStrokeWidth(maxPx / 22f);
            stroke.setColor(Color.WHITE);
            dot.setStyle(Paint.Style.FILL);
            dot.setColor(Color.WHITE);
        }

        void progress(float v) {
            t = v;
            invalidate();
        }

        @Override
        protected void onDraw(Canvas c) {
            float cx = getWidth() / 2f, cy = getHeight() / 2f;
            float fade = 1f - t;
            float r = max * (0.18f + 0.32f * t);
            stroke.setAlpha((int) (235 * fade));
            dot.setAlpha((int) (90 * fade));
            c.drawCircle(cx, cy, r, stroke);
            c.drawCircle(cx, cy, max * 0.07f * (1f - 0.5f * t), dot);
        }
    }

    /** Shows the tap ring at screen position x,y. Safe to call from any thread; never throws. */
    void ring(final float x, final float y) {
        ui.post(() -> {
            try {
                final WindowManager wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
                if (wm == null) return;
                final int size = Math.round(88 * getResources().getDisplayMetrics().density);
                final RingView v = new RingView(this, size);
                WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                        size, size,
                        WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                                | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                                | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                        PixelFormat.TRANSLUCENT);
                lp.gravity = Gravity.TOP | Gravity.START;
                lp.x = Math.round(x - size / 2f);
                lp.y = Math.round(y - size / 2f);
                wm.addView(v, lp);
                ValueAnimator a = ValueAnimator.ofFloat(0f, 1f);
                a.setDuration(520);
                a.addUpdateListener(an -> v.progress((float) an.getAnimatedValue()));
                a.addListener(new android.animation.AnimatorListenerAdapter() {
                    @Override
                    public void onAnimationEnd(android.animation.Animator an) {
                        try {
                            wm.removeView(v);
                        } catch (Throwable ignored) {
                        }
                    }
                });
                a.start();
            } catch (Throwable ignored) {
                // A missing ring must never stop a tap.
            }
        });
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
    }

    @Override
    public boolean onUnbind(Intent intent) {
        instance = null;
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        instance = null;
        super.onDestroy();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
    }

    @Override
    public void onInterrupt() {
    }

    /* ---------- reading ---------- */

    private static String clip(String s) {
        s = s.replace('\n', ' ');
        return s.length() > 80 ? s.substring(0, 80) + "..." : s;
    }

    synchronized String dump() {
        nodes.clear();
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return "(the screen cannot be read right now: it may be off, locked or a protected screen)";
        StringBuilder sb = new StringBuilder();
        sb.append("app=").append(root.getPackageName()).append('\n');
        walk(root, sb, 0);
        return sb.toString();
    }

    private void walk(AccessibilityNodeInfo n, StringBuilder sb, int depth) {
        if (n == null || nodes.size() >= 160 || depth > 40) return;
        if (!n.isVisibleToUser()) return;
        CharSequence t = n.getText();
        CharSequence d = n.getContentDescription();
        String text = t == null ? "" : t.toString();
        String desc = d == null ? "" : d.toString();
        boolean useful = !text.isEmpty() || !desc.isEmpty() || n.isClickable() || n.isEditable() || n.isScrollable() || n.isCheckable();
        if (useful) {
            Rect r = new Rect();
            n.getBoundsInScreen(r);
            int index = nodes.size();
            nodes.add(n);
            String cls = n.getClassName() == null ? "" : n.getClassName().toString();
            cls = cls.substring(cls.lastIndexOf('.') + 1);
            sb.append('#').append(index).append(' ').append(cls);
            if (n.isPassword()) {
                sb.append(" [password field, hidden]");
            } else {
                if (!text.isEmpty()) sb.append(" \"").append(clip(text)).append('"');
                if (!desc.isEmpty() && !desc.equals(text)) sb.append(" desc=\"").append(clip(desc)).append('"');
            }
            if (n.isClickable()) sb.append(" click");
            if (n.isEditable()) sb.append(" edit");
            if (n.isScrollable()) sb.append(" scroll");
            if (n.isChecked()) sb.append(" checked");
            sb.append(" @").append(r.centerX()).append(',').append(r.centerY()).append('\n');
        }
        for (int i = 0; i < n.getChildCount(); i++) walk(n.getChild(i), sb, depth + 1);
    }

    /* ---------- acting ---------- */

    boolean tapIndex(int i) {
        if (i < 0 || i >= nodes.size()) return false;
        return clickNode(nodes.get(i));
    }

    private boolean clickNode(AccessibilityNodeInfo n) {
        for (AccessibilityNodeInfo p = n; p != null; p = p.getParent()) {
            if (p.isClickable() && p.isEnabled()) {
                Rect b = new Rect();
                p.getBoundsInScreen(b);
                ring(b.centerX(), b.centerY());
                return p.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            }
        }
        Rect r = new Rect();
        n.getBoundsInScreen(r);
        return tap(r.centerX(), r.centerY());
    }

    boolean tapText(String text) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null || text == null || text.isEmpty()) return false;
        List<AccessibilityNodeInfo> found = root.findAccessibilityNodeInfosByText(text);
        if (found == null) return false;
        for (AccessibilityNodeInfo n : found) {
            if (n.isVisibleToUser()) return clickNode(n);
        }
        return false;
    }

    boolean tap(float x, float y) {
        Path p = new Path();
        p.moveTo(x, y);
        ring(x, y);
        return gesture(p, 60);
    }

    boolean swipe(float x1, float y1, float x2, float y2, long ms) {
        Path p = new Path();
        p.moveTo(x1, y1);
        p.lineTo(x2, y2);
        ring(x1, y1);
        final long delay = Math.max(1, ms);
        ui.postDelayed(() -> ring(x2, y2), delay);
        return gesture(p, ms);
    }

    private boolean gesture(Path p, long ms) {
        GestureDescription g = new GestureDescription.Builder()
                .addStroke(new GestureDescription.StrokeDescription(p, 0, Math.max(1, ms)))
                .build();
        return dispatchGesture(g, null, null);
    }

    boolean scroll(String dir) {
        AccessibilityNodeInfo target = null;
        for (AccessibilityNodeInfo n : nodes) {
            if (n.isScrollable()) {
                target = n;
                break;
            }
        }
        boolean forward = !"up".equals(dir) && !"left".equals(dir);
        if (target != null) {
            return target.performAction(forward ? AccessibilityNodeInfo.ACTION_SCROLL_FORWARD : AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD);
        }
        DisplayMetrics dm = getResources().getDisplayMetrics();
        float cx = dm.widthPixels / 2f, top = dm.heightPixels * 0.3f, bottom = dm.heightPixels * 0.7f;
        return forward ? swipe(cx, bottom, cx, top, 350) : swipe(cx, top, cx, bottom, 350);
    }

    boolean typeText(String text, int index, boolean submit) {
        AccessibilityNodeInfo target = null;
        if (index >= 0 && index < nodes.size()) target = nodes.get(index);
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (target == null && root != null) target = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if (target == null && root != null) target = firstEditable(root, 0);
        if (target == null) return false;
        target.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
        Bundle b = new Bundle();
        b.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
        boolean done = target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, b);
        if (done && submit && Build.VERSION.SDK_INT >= 30) {
            target.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.getId());
        }
        return done;
    }

    private AccessibilityNodeInfo firstEditable(AccessibilityNodeInfo n, int depth) {
        if (n == null || depth > 40) return null;
        if (n.isEditable() && n.isVisibleToUser()) return n;
        for (int i = 0; i < n.getChildCount(); i++) {
            AccessibilityNodeInfo hit = firstEditable(n.getChild(i), depth + 1);
            if (hit != null) return hit;
        }
        return null;
    }

    boolean global(String action) {
        switch (action) {
            case "back":
                return performGlobalAction(GLOBAL_ACTION_BACK);
            case "home":
                return performGlobalAction(GLOBAL_ACTION_HOME);
            case "recents":
                return performGlobalAction(GLOBAL_ACTION_RECENTS);
            case "notifications":
                return performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS);
            case "quick_settings":
                return performGlobalAction(GLOBAL_ACTION_QUICK_SETTINGS);
            case "power":
                return performGlobalAction(GLOBAL_ACTION_POWER_DIALOG);
            case "lock":
                return Build.VERSION.SDK_INT >= 28 && performGlobalAction(GLOBAL_ACTION_LOCK_SCREEN);
            case "screenshot":
                return Build.VERSION.SDK_INT >= 28 && performGlobalAction(GLOBAL_ACTION_TAKE_SCREENSHOT);
            default:
                return false;
        }
    }

    /* ---------- seeing ---------- */

    String shotBlocking() {
        final CountDownLatch latch = new CountDownLatch(1);
        final AtomicReference<String> out = new AtomicReference<>();
        shot(img -> {
            out.set(img);
            latch.countDown();
        });
        try {
            latch.await(6, TimeUnit.SECONDS);
        } catch (InterruptedException ignored) {
        }
        return out.get();
    }

    private void shot(final Consumer<String> done) {
        if (Build.VERSION.SDK_INT < 30) {
            done.accept(null);
            return;
        }
        takeScreenshot(Display.DEFAULT_DISPLAY, getMainExecutor(), new TakeScreenshotCallback() {
            @Override
            public void onSuccess(ScreenshotResult result) {
                try {
                    Bitmap hardware = Bitmap.wrapHardwareBuffer(result.getHardwareBuffer(), result.getColorSpace());
                    Bitmap soft = hardware.copy(Bitmap.Config.ARGB_8888, false);
                    result.getHardwareBuffer().close();
                    int w = 720;
                    int h = Math.max(1, soft.getHeight() * w / Math.max(1, soft.getWidth()));
                    Bitmap small = Bitmap.createScaledBitmap(soft, w, h, true);
                    ByteArrayOutputStream bo = new ByteArrayOutputStream();
                    small.compress(Bitmap.CompressFormat.JPEG, 60, bo);
                    done.accept(Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP));
                } catch (Throwable t) {
                    done.accept(null);
                }
            }

            @Override
            public void onFailure(int errorCode) {
                done.accept(null);
            }
        });
    }
}
