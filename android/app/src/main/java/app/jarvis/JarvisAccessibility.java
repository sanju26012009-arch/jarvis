package app.jarvis;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.Intent;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.RectF;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Display;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.LinearLayout;
import android.widget.TextView;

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


    /** A glowing frame that pulses around an item the user asked about; it never takes touches. */
    private static final class BoxView extends View {
        private final Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint halo = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final float d;
        private float t = 0f;

        BoxView(Context c) {
            super(c);
            d = c.getResources().getDisplayMetrics().density;
            line.setStyle(Paint.Style.STROKE);
            line.setStrokeWidth(3 * d);
            line.setColor(Color.WHITE);
            halo.setStyle(Paint.Style.STROKE);
            halo.setStrokeWidth(9 * d);
            halo.setColor(Color.rgb(0, 200, 255));
        }

        void progress(float v) {
            t = v;
            invalidate();
        }

        @Override
        protected void onDraw(Canvas c) {
            float pulse = 0.5f + 0.5f * (float) Math.sin(t * Math.PI * 6);
            float fade = t > 0.85f ? (1f - t) / 0.15f : 1f;
            halo.setAlpha((int) ((70 + 110 * pulse) * fade));
            line.setAlpha((int) (235 * fade));
            float pad = 6 * d;
            RectF box = new RectF(pad, pad, getWidth() - pad, getHeight() - pad);
            c.drawRoundRect(box, 14 * d, 14 * d, halo);
            c.drawRoundRect(box, 14 * d, 14 * d, line);
        }
    }

    /** Draws the glowing frame around the given screen rectangle for about four seconds. Safe from any thread; never throws. */
    void highlight(final Rect r) {
        ui.post(() -> {
            try {
                final WindowManager wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
                if (wm == null) return;
                final float d = getResources().getDisplayMetrics().density;
                final int pad = Math.round(10 * d);
                final int min = Math.round(48 * d);
                final int w = Math.max(r.width(), min) + 2 * pad;
                final int h = Math.max(r.height(), min) + 2 * pad;
                final BoxView v = new BoxView(this);
                WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                        w, h,
                        WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                                | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                                | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                        PixelFormat.TRANSLUCENT);
                lp.gravity = Gravity.TOP | Gravity.START;
                lp.x = r.centerX() - w / 2;
                lp.y = r.centerY() - h / 2;
                wm.addView(v, lp);
                ValueAnimator a = ValueAnimator.ofFloat(0f, 1f);
                a.setDuration(4000);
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
                // A missing highlight must never stop a job.
            }
        });
    }

    /** Finds an item by its text or description (or by the number from the last screen read) and highlights it without touching it. */
    boolean point(String text, int index) {
        Rect r = null;
        if (index >= 0 && index < nodes.size()) {
            r = new Rect();
            nodes.get(index).getBoundsInScreen(r);
        } else if (text != null && !text.isEmpty()) {
            AccessibilityNodeInfo root = getRootInActiveWindow();
            List<AccessibilityNodeInfo> found = root == null ? null : root.findAccessibilityNodeInfosByText(text);
            if (found != null) {
                for (AccessibilityNodeInfo n : found) {
                    if (n.isVisibleToUser()) {
                        r = new Rect();
                        n.getBoundsInScreen(r);
                        break;
                    }
                }
            }
        }
        if (r == null || r.isEmpty()) return false;
        highlight(r);
        return true;
    }

    private View hudView;
    private TextView hudText;
    private final Runnable hudHide = () -> hud(null);

    /** A small bar at the top of the screen saying what Jarvis is doing, with a STOP button the user can always tap. Null text hides it. */
    void hud(final String text) {
        ui.post(() -> {
            try {
                final WindowManager wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
                if (wm == null) return;
                ui.removeCallbacks(hudHide);
                if (text == null || text.isEmpty()) {
                    if (hudView != null) {
                        try {
                            wm.removeView(hudView);
                        } catch (Throwable ignored) {
                        }
                        hudView = null;
                        hudText = null;
                    }
                    return;
                }
                if (hudView == null) {
                    final float d = getResources().getDisplayMetrics().density;
                    LinearLayout row = new LinearLayout(this);
                    row.setOrientation(LinearLayout.HORIZONTAL);
                    row.setGravity(Gravity.CENTER_VERTICAL);
                    GradientDrawable bg = new GradientDrawable();
                    bg.setColor(Color.argb(228, 12, 14, 20));
                    bg.setCornerRadius(26 * d);
                    bg.setStroke(Math.max(1, Math.round(d)), Color.argb(90, 255, 255, 255));
                    row.setBackground(bg);
                    row.setPadding(Math.round(16 * d), Math.round(6 * d), Math.round(6 * d), Math.round(6 * d));
                    TextView t = new TextView(this);
                    t.setTextColor(Color.WHITE);
                    t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
                    t.setMaxLines(2);
                    t.setMaxWidth(Math.round(220 * d));
                    TextView stop = new TextView(this);
                    stop.setText("STOP");
                    stop.setTextColor(Color.WHITE);
                    stop.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
                    stop.setTypeface(null, Typeface.BOLD);
                    stop.setGravity(Gravity.CENTER);
                    GradientDrawable sbg = new GradientDrawable();
                    sbg.setColor(Color.rgb(200, 40, 40));
                    sbg.setCornerRadius(20 * d);
                    stop.setBackground(sbg);
                    stop.setPadding(Math.round(16 * d), Math.round(9 * d), Math.round(16 * d), Math.round(9 * d));
                    stop.setOnClickListener(v -> {
                        hud(null);
                        MainActivity.deliverStop();
                    });
                    LinearLayout.LayoutParams tl = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
                    tl.rightMargin = Math.round(10 * d);
                    row.addView(t, tl);
                    row.addView(stop);
                    WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                            WindowManager.LayoutParams.WRAP_CONTENT,
                            WindowManager.LayoutParams.WRAP_CONTENT,
                            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                                    | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                                    | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                            PixelFormat.TRANSLUCENT);
                    lp.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
                    lp.y = Math.round(44 * d);
                    wm.addView(row, lp);
                    hudView = row;
                    hudText = t;
                }
                hudText.setText(text);
                ui.postDelayed(hudHide, 120000);
            } catch (Throwable ignored) {
                // The caption is a nice to have; a failure must never stop the job.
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
        hud(null);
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
        for (int tries = 0; root == null && tries < 4; tries++) {
            try {
                Thread.sleep(250);
            } catch (InterruptedException ignored) {
            }
            root = getRootInActiveWindow();
        }
        if (root == null) return "(the screen cannot be read right now: it may be off, locked or a protected screen)";
        StringBuilder sb = new StringBuilder();
        sb.append("app=").append(root.getPackageName()).append('\n');
        walk(root, sb, 0);
        return sb.toString();
    }

    private void walk(AccessibilityNodeInfo n, StringBuilder sb, int depth) {
        if (n == null || nodes.size() >= 220 || depth > 40) return;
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
            if (Build.VERSION.SDK_INT >= 30) {
                CharSequence sd = n.getStateDescription();
                if (sd != null && sd.length() > 0) sb.append(" state=\"").append(clip(sd.toString())).append('"');
            }
            String vid = n.getViewIdResourceName();
            if (vid != null && vid.indexOf('/') >= 0) sb.append(" id=").append(vid.substring(vid.lastIndexOf('/') + 1));
            if (n.isClickable()) sb.append(" click");
            if (n.isEditable()) sb.append(" edit");
            if (n.isScrollable()) sb.append(" scroll");
            if (!n.isEnabled()) sb.append(" disabled");
            if (n.isCheckable()) sb.append(n.isChecked() ? " switch=ON" : " switch=OFF");
            else if (n.isChecked()) sb.append(" checked");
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
