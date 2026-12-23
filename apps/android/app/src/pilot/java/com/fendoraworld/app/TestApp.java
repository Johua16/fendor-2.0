package com.fendoraworld.app;

import android.app.Activity;
import android.app.Application;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.util.Log;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/**
 * Test build only. Opens {@link ReportActivity} when start-up crashes, or when the phone's browser
 * has not taken over after a few seconds, so a tester can screenshot the reason.
 */
public class TestApp extends Application {
    static final long BROWSER_WAIT_MILLIS = 10_000;

    @Override
    protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        // Installed here, not in onCreate, to cover the providers Android starts first.
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            Log.e("FendoraTest", "Crash", error);
            try {
                showReport("The app crashed.\n\n" + Log.getStackTraceString(error));
            } finally {
                Process.killProcess(Process.myPid());
            }
        });
    }

    @Override
    public void onCreate() {
        super.onCreate();
        Handler main = new Handler(Looper.getMainLooper());
        registerActivityLifecycleCallbacks(new ActivityLifecycleCallbacks() {
            private Runnable waiting;

            @Override public void onActivityResumed(Activity activity) {
                if (!(activity instanceof LauncherActivity)) return;
                waiting = () -> showReport("The phone's browser did not open Fendora.\n\n" + browsers());
                main.postDelayed(waiting, BROWSER_WAIT_MILLIS);
            }

            @Override public void onActivityPaused(Activity activity) {
                if (waiting != null) main.removeCallbacks(waiting);
            }

            @Override public void onActivityCreated(Activity activity, Bundle state) {}
            @Override public void onActivityStarted(Activity activity) {}
            @Override public void onActivityStopped(Activity activity) {}
            @Override public void onActivitySaveInstanceState(Activity activity, Bundle state) {}
            @Override public void onActivityDestroyed(Activity activity) {}
        });
    }

    private void showReport(String reason) {
        String phone = Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE;
        startActivity(new Intent(this, ReportActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK)
                .putExtra(ReportActivity.EXTRA_REPORT, phone + "\n\n" + reason));
    }

    /** The browsers this app can see, default first, with versions. */
    private String browsers() {
        PackageManager packages = getPackageManager();
        Intent view = new Intent(Intent.ACTION_VIEW, Uri.fromParts("http", "", null))
                .addCategory(Intent.CATEGORY_BROWSABLE);
        StringBuilder found = new StringBuilder();
        ResolveInfo preferred = packages.resolveActivity(view, PackageManager.MATCH_DEFAULT_ONLY);
        if (preferred != null) found.append("Default: ").append(preferred.activityInfo.packageName).append('\n');
        for (ResolveInfo browser : packages.queryIntentActivities(view, PackageManager.MATCH_ALL)) {
            String name = browser.activityInfo.packageName;
            found.append(name);
            try {
                PackageInfo info = packages.getPackageInfo(name, 0);
                found.append(' ').append(info.versionName);
            } catch (PackageManager.NameNotFoundException e) {
                found.append(" (version unknown)");
            }
            found.append('\n');
        }
        return found.length() == 0 ? "No browser found on this phone." : found.toString();
    }
}
