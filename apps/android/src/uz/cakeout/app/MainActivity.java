package uz.cakeout.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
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
 * Both CakeOut apps for Android (app.conf: customers, hamkor.conf: bakeries). Each is a window onto its live page, /app/ or
 * /partner/, so new designs and features reach everyone without a new APK. This shell only adds what a phone app needs: its
 * own icon, the back button, opening Telegram and other apps, photos, the camera, bars in the colour of the open screen, and
 * a proper screen without internet.
 */
public class MainActivity extends Activity {
  private WebView web;
  private View offline;
  private FrameLayout root;
  private String home;
  private boolean failed, painted;
  private ConnectivityManager.NetworkCallback net;
  private static final int PHOTO = 1, FILES = 2;
  private ValueCallback<Uri[]> picking; // the page waits for photos or files
  private WebChromeClient.FileChooserParams wanted;
  private Uri photo;
  private PermissionRequest scanning; // the page waits for the camera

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
        if (ours(u)) return false;
        if (r.isForMainFrame()) openOutside(u);
        return true;
      }
      @Override public void onPageStarted(WebView v, String url, Bitmap icon) { failed = painted = false; }
      @Override public void onPageCommitVisible(WebView v, String url) {
        if (failed) return;
        if (!painted) paintBars("#ffffff");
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
    w.addJavascriptInterface(new Object() { // used by useBarColor in apps/web/kit/phone.ts
      @JavascriptInterface public void bars(String color) { runOnUiThread(() -> { painted = true; if (!failed) paintBars(color); }); }
    }, "CakeOutShell");
    w.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
        picked(null); // a question that was left open
        picking = done;
        wanted = p;
        if (!p.isCaptureEnabled()) chooseFiles();
        else if (mayUseCamera()) takePhoto();
        else requestPermissions(new String[] { Manifest.permission.CAMERA }, PHOTO);
        return true;
      }
      @Override public void onPermissionRequest(PermissionRequest r) { // the camera for reading the code on a fridge; nothing else, and only for our own page
        boolean camera = r.getResources().length == 1 && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r.getResources()[0]);
        if (!camera || !ours(r.getOrigin())) { r.deny(); return; }
        if (mayUseCamera()) { r.grant(r.getResources()); return; }
        scanning = r;
        requestPermissions(new String[] { Manifest.permission.CAMERA }, 0);
      }
    });
    return w;
  }

  private boolean mayUseCamera() { return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; }
  @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
    boolean yes = mayUseCamera();
    if (scanning != null) { if (yes) scanning.grant(scanning.getResources()); else scanning.deny(); scanning = null; }
    if (code == PHOTO && picking != null) { if (yes) takePhoto(); else chooseFiles(); } // no camera allowed: the gallery still works
  }

  private void takePhoto() {
    photo = PhotoProvider.fresh(this);
    Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
    i.setClipData(ClipData.newRawUri("", photo));
    try { startActivityForResult(i, PHOTO); } catch (ActivityNotFoundException | SecurityException e) { chooseFiles(); }
  }
  private void chooseFiles() {
    String[] types = wanted.getAcceptTypes();
    boolean any = types.length == 0 || types[0].isEmpty();
    Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(any || types.length > 1 ? "*/*" : types[0])
      .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, wanted.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);
    if (types.length > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, types);
    try { startActivityForResult(i, FILES); } catch (ActivityNotFoundException e) { picked(null); }
  }
  @Override protected void onActivityResult(int code, int result, Intent data) {
    if (result != RESULT_OK) { picked(null); return; }
    if (code == PHOTO) { picked(photo != null && PhotoProvider.file(this, photo).length() > 0 ? new Uri[] { photo } : null); return; }
    ClipData many = data == null ? null : data.getClipData();
    if (many == null) { picked(data == null || data.getData() == null ? null : new Uri[] { data.getData() }); return; }
    Uri[] all = new Uri[many.getItemCount()];
    for (int i = 0; i < all.length; i++) all[i] = many.getItemAt(i).getUri();
    picked(all);
  }
  /** Gives the page what was chosen; it must always hear something, or its button stays dead. */
  private void picked(Uri[] files) {
    if (picking != null) picking.onReceiveValue(files);
    picking = null;
  }

  /** The phone's bars above and below the app, with dark signs on a light colour and light ones on a dark colour. */
  private void paintBars(String color) {
    int c;
    try { c = Color.parseColor(color); } catch (IllegalArgumentException e) { return; }
    boolean light = Color.luminance(c) > 0.5;
    int signs = light ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0;
    getWindow().setStatusBarColor(c);
    if (Build.VERSION.SDK_INT >= 26) { // older phones can't draw dark signs at the bottom, there the bar keeps its first colour
      getWindow().setNavigationBarColor(c);
      if (light) signs |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
    }
    getWindow().getDecorView().setSystemUiVisibility(signs);
  }

  /** A page of our own site. */
  private boolean ours(Uri u) { Uri h = Uri.parse(home); return h.getScheme().equals(u.getScheme()) && h.getHost().equals(u.getHost()); }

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
    paintBars("#ffffff");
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
