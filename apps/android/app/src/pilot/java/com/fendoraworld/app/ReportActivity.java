package com.fendoraworld.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** Test build only. Shows why the app could not open, for a screenshot. */
public class ReportActivity extends Activity {
    static final String EXTRA_REPORT = "report";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String report = getIntent().getStringExtra(EXTRA_REPORT);

        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        int edge = Math.round(24 * getResources().getDisplayMetrics().density);
        page.setPadding(edge, edge * 2, edge, edge * 2);

        TextView title = new TextView(this);
        title.setText(R.string.report_title);
        title.setTextSize(22);
        page.addView(title);

        Button share = new Button(this);
        share.setText(R.string.report_share);
        share.setOnClickListener(view -> startActivity(Intent.createChooser(
                new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, report), null)));
        page.addView(share);

        Button open = new Button(this);
        open.setText(R.string.report_open);
        open.setOnClickListener(view -> {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(getString(R.string.launch_url)))
                        .addCategory(Intent.CATEGORY_BROWSABLE));
            } catch (ActivityNotFoundException e) {
                open.setEnabled(false);
            }
        });
        page.addView(open);

        TextView details = new TextView(this);
        details.setText(report);
        details.setTextIsSelectable(true);
        page.addView(details);

        ScrollView scroll = new ScrollView(this);
        scroll.addView(page);
        setContentView(scroll);
    }
}
