package xyz.luminasouls.ai;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.Manifest;
import android.content.pm.PackageManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;

/** LuminaSouls AI for Android: the original LuminaSouls AI web app in a native shell. Updates arrive with the web app automatically. */
public class MainActivity extends Activity {
  private static final String HOME = BuildConfig.API_BASE + "/";
  private static final int PICK = 7;
  private WebView web;
  private ImageView splash;
  private ValueCallback<Uri[]> pending;
  private PermissionRequest micReq;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    FrameLayout root = new FrameLayout(this);
    root.setBackgroundColor(Color.parseColor("#0B0A24"));
    web = new WebView(this);
    web.setBackgroundColor(Color.parseColor("#0B0A24"));
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setUserAgentString(s.getUserAgentString() + " LuminaSoulsAI-Android/1");
    CookieManager.getInstance().setAcceptCookie(true);
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (u.toString().startsWith(BuildConfig.API_BASE)) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
        return true;
      }
      @Override public void onPageFinished(WebView v, String url) {
        if (splash != null) { splash.animate().alpha(0f).setDuration(350).withEndAction(() -> splash.setVisibility(View.GONE)); }
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onPermissionRequest(PermissionRequest r) {
        runOnUiThread(() -> {
          boolean audio = false; for (String x : r.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(x)) audio = true;
          if (!audio) { r.deny(); return; }
          if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
          else { micReq = r; requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 9); }
        });
      }
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (pending != null) pending.onReceiveValue(null);
        pending = cb;
        try { startActivityForResult(p.createIntent(), PICK); } catch (Exception e) { pending = null; return false; }
        return true;
      }
    });
    root.addView(web, new FrameLayout.LayoutParams(-1, -1));
    splash = new ImageView(this);
    splash.setImageResource(R.drawable.splash_logo);
    splash.setScaleType(ImageView.ScaleType.CENTER);
    splash.setBackgroundColor(Color.parseColor("#0B0A24"));
    root.addView(splash, new FrameLayout.LayoutParams(-1, -1));
    setContentView(root);
    if (b != null) web.restoreState(b); else web.loadUrl(HOME);
  }

  @Override protected void onActivityResult(int req, int res, Intent data) {
    if (req == PICK && pending != null) { pending.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data)); pending = null; return; }
    super.onActivityResult(req, res, data);
  }
  @Override public void onRequestPermissionsResult(int c, String[] p, int[] g) {
    if (c == 9 && micReq != null) { if (g.length > 0 && g[0] == PackageManager.PERMISSION_GRANTED) micReq.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else micReq.deny(); micReq = null; }
  }
  @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }
  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
