package uz.cakeout.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * The CakeOut customer app for Android: a window onto the live app at /app/ (apps/web/customer), so new designs and
 * features reach everyone without a new APK. This shell only adds what a phone app needs: its own icon, the back
 * button, opening Telegram and other apps, and a proper screen when there is no internet.
 */
public class MainActivity extends Activity {
  private WebView web;
  private View offline;
  private FrameLayout root;
  private String home;
  private boolean failed;
  private ConnectivityManager.NetworkCallback net;

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    try {
      home = getPackageManager().getApplicationInfo(getPackageName(), PackageManager.GET_META_DATA).metaData.getString("url");
    } catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); }
    root = new FrameLayout(this);
    setContentView(root);
    WebView.setWebContentsDebuggingEnabled(getPackageName().endsWith(".test")); // lets automatic tests drive the test app only
    web = createWeb();
    root.addView(web, full());
    offline = createOffline();
    root.addView(offline, full());
    if (state == null || web.restoreState(state) == null) web.loadUrl(home);
    // Come back by itself when the connection does.
    net = new ConnectivityManager.NetworkCallback() {
      @Override public void onAvailable(Network n) { runOnUiThread(() -> { if (failed) retry(); }); }
    };
    ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).registerDefaultNetworkCallback(net);
  }

  private static FrameLayout.LayoutParams full() {
    return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
  }

  private WebView createWeb() {
    WebView w = new WebView(this);
    WebSettings s = w.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true); // basket, favourites and sign-in live here and survive app updates
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setUserAgentString(s.getUserAgentString() + " CakeOutApp/" + version());
    w.setBackgroundColor(Color.WHITE);
    w.setVisibility(View.INVISIBLE); // the start screen shows until the app has drawn
    w.setOverScrollMode(View.OVER_SCROLL_NEVER);
    CookieManager.getInstance().setAcceptThirdPartyCookies(w, false);
    w.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if ("https".equals(u.getScheme()) && Uri.parse(home).getHost().equals(u.getHost())) return false;
        if (r.isForMainFrame()) openOutside(u);
        return true;
      }
      @Override public void onPageStarted(WebView v, String url, Bitmap icon) { failed = false; }
      @Override public void onPageCommitVisible(WebView v, String url) {
        if (failed) return;
        v.setVisibility(View.VISIBLE);
        offline.setVisibility(View.GONE);
      }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) fail(); }
      @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) { if (r.isForMainFrame() && e.getStatusCode() >= 500) fail(); }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { // low memory: start again instead of crashing
        root.removeView(v);
        v.destroy();
        web = createWeb();
        root.addView(web, 0, full());
        web.loadUrl(home);
        return true;
      }
    });
    return w;
  }

  private String version() {
    try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (PackageManager.NameNotFoundException e) { return "0"; }
  }

  /** Telegram, payment apps, phone and mail links open in their own apps. */
  private void openOutside(Uri u) {
    String s = u.getScheme();
    if (!"https".equals(s) && !"tg".equals(s) && !"tel".equals(s) && !"mailto".equals(s)) return;
    try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException ignored) { }
  }

  private void fail() {
    failed = true;
    web.setVisibility(View.INVISIBLE);
    offline.setVisibility(View.VISIBLE);
  }

  private void retry() {
    offline.setVisibility(View.GONE);
    if (web.getUrl() == null || web.getUrl().startsWith("about:")) web.loadUrl(home); else web.reload();
  }

  private View createOffline() {
    float d = getResources().getDisplayMetrics().density;
    LinearLayout box = new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setGravity(Gravity.CENTER);
    box.setPadding((int) (32 * d), 0, (int) (32 * d), 0);
    box.setBackgroundColor(Color.WHITE);
    TextView title = text(R.string.offline_title, 22, true), sub = text(R.string.offline_text, 16, false);
    Button b = new Button(this);
    b.setText(R.string.retry);
    b.setAllCaps(false);
    b.setTextSize(16);
    b.setTextColor(Color.WHITE);
    b.setStateListAnimator(null);
    GradientDrawable bg = new GradientDrawable();
    bg.setColor(getColor(R.color.brand));
    bg.setCornerRadius(16 * d);
    b.setBackground(bg);
    b.setOnClickListener(v -> retry());
    box.addView(title);
    box.addView(sub);
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (int) (54 * d));
    lp.topMargin = (int) (24 * d);
    box.addView(b, lp);
    box.setVisibility(View.GONE);
    return box;
  }

  private TextView text(int id, int sp, boolean bold) {
    TextView t = new TextView(this);
    t.setText(id);
    t.setTextSize(sp);
    t.setTextColor(Color.rgb(43, 20, 32));
    t.setGravity(Gravity.CENTER);
    t.setPadding(0, 8, 0, 8);
    if (bold) t.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
    return t;
  }

  @Override public void onBackPressed() {
    if (!failed && web.canGoBack()) web.goBack(); else super.onBackPressed();
  }
  @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onPause() { web.onPause(); super.onPause(); }
  @Override protected void onDestroy() {
    ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(net);
    root.removeAllViews();
    web.destroy();
    super.onDestroy();
  }
}
