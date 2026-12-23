package com.fendoraworld.app;

import android.app.Application;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Process;
import android.util.Log;

/** Test build only. Opens {@link ReportActivity} on a crash, so a tester can screenshot the reason. */
public class TestApp extends Application {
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

    private void showReport(String reason) {
        String phone = Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE;
        startActivity(new Intent(this, ReportActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK)
                .putExtra(ReportActivity.EXTRA_REPORT, phone + "\n\n" + reason));
    }
}
