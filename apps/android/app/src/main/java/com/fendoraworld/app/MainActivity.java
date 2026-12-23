package com.fendoraworld.app;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

/** Fendora's own window. Shows fendoraworld.com inside the app, without a separate browser. */
public class MainActivity extends ComponentActivity {
    private static final long SPLASH_LIMIT_MILLIS = 6_000;
    private static final String STATE_PAYING = "paying";
    private static final String STATE_CHECKOUT = "checkout";

    private LinkPolicy links;
    private FrameLayout pages;
    private WebView main;
    /** A page opened in a new window, such as a bank's card check. Sits above the main page. */
    private WebView popup;
    private View offline;
    private View paymentBar;
    private TextView paymentHost;

    private boolean ready;
    private boolean paying;
    private String checkoutUrl;
    private String failedUrl;
    private ValueCallback<Uri[]> pendingFiles;
    private ActivityResultLauncher<Intent> filePicker;

    @Override
    protected void onCreate(Bundle state) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        super.onCreate(state);
        splash.setKeepOnScreenCondition(() -> !ready);
        new Handler(Looper.getMainLooper()).postDelayed(() -> ready = true, SPLASH_LIMIT_MILLIS);

        links = new LinkPolicy(getString(R.string.host_name));
        setContentView(R.layout.activity_main);
        pages = findViewById(R.id.pages);
        main = findViewById(R.id.web);
        offline = findViewById(R.id.offline);
        paymentBar = findViewById(R.id.payment_bar);
        paymentHost = findViewById(R.id.payment_host);
        findViewById(R.id.retry).setOnClickListener(view -> retry());
        findViewById(R.id.payment_close).setOnClickListener(view -> leavePayment());
        fitSystemBars();

        filePicker = registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            ValueCallback<Uri[]> files = pendingFiles;
            pendingFiles = null;
            if (files != null) {
                files.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(
                        result.getResultCode(), result.getData()));
            }
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                goBack();
            }
        });

        setUp(main);
        if (state != null) {
            paying = state.getBoolean(STATE_PAYING);
            checkoutUrl = state.getString(STATE_CHECKOUT);
        }
        if (state == null || main.restoreState(state) == null) main.loadUrl(startUrl(getIntent()));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        // A Fendora link or shortcut. Opening the app from its icon keeps the current page.
        if (intent.getData() != null) {
            closePopup();
            main.loadUrl(startUrl(intent));
        }
    }

    private String startUrl(Intent intent) {
        Uri link = intent.getData();
        if (link != null && links.decide(link.toString(), false) == LinkPolicy.Target.APP) return link.toString();
        return getString(R.string.launch_url);
    }

    /** Keeps pages clear of the status bar, navigation bar and keyboard. */
    private void fitSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        WindowInsetsControllerCompat bars =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(!night);
        bars.setAppearanceLightNavigationBars(!night);
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.root), (view, insets) -> {
            Insets edge = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(edge.left, edge.top, edge.right, edge.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
    }

    @SuppressLint("SetJavaScriptEnabled") // Fendora and Paystack both need it.
    private void setUp(WebView web) {
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(true);
        settings.setUserAgentString(settings.getUserAgentString() + " FendoraApp/" + versionName());
        web.setBackgroundColor(getColor(R.color.surface));
        // Paystack's card check runs in a frame from another site and needs its own cookies.
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.setWebViewClient(new PageClient());
        web.setWebChromeClient(new WindowClient());
        web.setDownloadListener((url, agent, disposition, type, length) -> download(url, disposition, type));
    }

    private String versionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            return "0";
        }
    }

    /** @return true when the app has dealt with the link and the page must not load it. */
    private boolean follow(WebView web, String url) {
        LinkPolicy.Target target = links.decide(url, paying);
        switch (target) {
            case APP:
                if (web == popup && paying) {
                    // Paystack returned to Fendora in its own window: finish in the main one.
                    closePopup();
                    main.loadUrl(url);
                    return true;
                }
                return false;
            case PAYMENT:
                if (!paying) {
                    paying = true;
                    checkoutUrl = isFendoraPage(main.getUrl()) ? main.getUrl() : null;
                }
                return false;
            case PAYMENT_CLOSED:
                leavePayment();
                return true;
            case OUTSIDE:
                openOutside(url);
                if (web == popup && web.copyBackForwardList().getSize() == 0) web.post(this::closePopup);
                return true;
            default:
                return true;
        }
    }

    private boolean isFendoraPage(String url) {
        return url != null && links.decide(url, false) == LinkPolicy.Target.APP;
    }

    private void openOutside(String url) {
        if (links.decide(url, false) == LinkPolicy.Target.BLOCK) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_LONG).show();
        }
    }

    private void download(String url, String disposition, String type) {
        if (isFendoraPage(url)) {
            Downloads.saveFromFendora(this, url, disposition, type);
            Toast.makeText(this, R.string.download_started, Toast.LENGTH_SHORT).show();
        } else if (url.startsWith("data:")) {
            boolean saved = isFendoraPage(main.getUrl()) && Downloads.saveImage(this, url);
            Toast.makeText(this, saved ? R.string.download_saved : R.string.download_failed, Toast.LENGTH_LONG).show();
        } else {
            openOutside(url);
        }
    }

    /** Returns to the Fendora checkout, which asks the server whether the payment went through. */
    private void leavePayment() {
        closePopup();
        paying = false;
        main.loadUrl(checkoutUrl != null ? checkoutUrl : getString(R.string.orders_url));
        showAddress(null);
    }

    private void goBack() {
        if (popup != null) {
            if (popup.canGoBack()) popup.goBack(); else closePopup();
        } else if (paying) {
            // Stepping back through a bank's pages can repeat a request; leave as a whole instead.
            leavePayment();
        } else if (offline.getVisibility() != View.VISIBLE && main.canGoBack()) {
            main.goBack();
        } else {
            leaveApp();
        }
    }

    /** Opened from its icon, the app closes to the home screen; opened from a link, to where the link was. */
    private void leaveApp() {
        if (getIntent().getData() == null) {
            startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
                    .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else {
            moveTaskToBack(true);
        }
    }

    private void closePopup() {
        if (popup == null) return;
        WebView closing = popup;
        popup = null;
        pages.removeView(closing);
        closing.destroy();
        showAddress(main.getUrl());
    }

    /** While paying, shows which site the customer is on, as a browser would. */
    private void showAddress(String url) {
        boolean outsideFendora = url != null && url.startsWith("https://") && !isFendoraPage(url);
        paymentBar.setVisibility(paying && outsideFendora ? View.VISIBLE : View.GONE);
        if (outsideFendora) paymentHost.setText(Uri.parse(url).getHost());
    }

    private void showOffline(String url) {
        failedUrl = url;
        offline.setVisibility(View.VISIBLE);
        ready = true;
    }

    private void retry() {
        offline.setVisibility(View.GONE);
        // Never resend a payment page: go back to Fendora and check its status there.
        if (paying) leavePayment();
        else main.loadUrl(failedUrl != null ? failedUrl : getString(R.string.launch_url));
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putBoolean(STATE_PAYING, paying);
        state.putString(STATE_CHECKOUT, checkoutUrl);
        main.saveState(state);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush(); // Keep the customer signed in if Android closes the app.
    }

    @Override
    protected void onDestroy() {
        if (popup != null) popup.destroy();
        pages.removeView(main);
        main.destroy();
        super.onDestroy();
    }

    private final class PageClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView web, WebResourceRequest request) {
            // Frames inside a page, such as Paystack's card check, load normally.
            return request.isForMainFrame() && follow(web, request.getUrl().toString());
        }

        @Override
        public void onPageStarted(WebView web, String url, Bitmap icon) {
            if (web == main && isFendoraPage(url)) paying = false;
            showAddress(url);
        }

        @Override
        public void onPageCommitVisible(WebView web, String url) {
            ready = true;
        }

        @Override
        public void onReceivedError(WebView web, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame() && web == main) showOffline(request.getUrl().toString());
        }

        @Override
        public boolean onRenderProcessGone(WebView web, RenderProcessGoneDetail detail) {
            // Android reclaimed the page's memory. Start the window again instead of crashing.
            if (web == popup) {
                closePopup();
            } else {
                getIntent().setData(null);
                finish();
                startActivity(new Intent(MainActivity.this, MainActivity.class));
            }
            return true;
        }
    }

    private final class WindowClient extends WebChromeClient {
        @Override
        public boolean onCreateWindow(WebView opener, boolean dialog, boolean userGesture, Message result) {
            if (!userGesture && !paying) return false;
            closePopup();
            popup = new WebView(MainActivity.this);
            setUp(popup);
            pages.addView(popup, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            ((WebView.WebViewTransport) result.obj).setWebView(popup);
            result.sendToTarget();
            return true;
        }

        @Override
        public void onCloseWindow(WebView web) {
            if (web == popup) closePopup();
        }

        @Override
        public boolean onShowFileChooser(WebView web, ValueCallback<Uri[]> files, FileChooserParams params) {
            if (pendingFiles != null) pendingFiles.onReceiveValue(null);
            pendingFiles = files;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("image/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                filePicker.launch(pick);
            } catch (ActivityNotFoundException e) {
                pendingFiles = null;
                files.onReceiveValue(null);
                Toast.makeText(MainActivity.this, R.string.no_app, Toast.LENGTH_LONG).show();
            }
            return true;
        }
    }
}
