package com.scarvexlabs.eduai;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int MEDIA_PERMISSION_CODE = 4201;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Configure WebView for smooth Three.js 3D labs, offline caching, and secure playback.
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebSettings settings = this.bridge.getWebView().getSettings();
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

            // Preserve Capacitor's existing client behavior while cleanly granting WebRTC
            // camera/microphone requests only for trusted origins with Android runtime permission.
            final WebChromeClient baseClient =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? this.bridge.getWebView().getWebChromeClient()
                    : null;
            this.bridge.getWebView().setWebChromeClient(new WebChromeClient() {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> {
                        String host = request.getOrigin() != null ? request.getOrigin().getHost() : "";
                        boolean trustedOrigin = "localhost".equalsIgnoreCase(host)
                            || "127.0.0.1".equalsIgnoreCase(host)
                            || "scarvexeduai.ai.studio".equalsIgnoreCase(host)
                            || (host != null && host.toLowerCase().endsWith(".run.app"));
                        if (!trustedOrigin) {
                            request.deny();
                            return;
                        }
                        List<String> granted = new ArrayList<>();
                        for (String res : request.getResources()) {
                            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                                && ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                                    == PackageManager.PERMISSION_GRANTED) {
                                granted.add(res);
                            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                                && ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                                    == PackageManager.PERMISSION_GRANTED) {
                                granted.add(res);
                            }
                        }
                        if (!granted.isEmpty()) {
                            request.grant(granted.toArray(new String[0]));
                        } else {
                            request.deny();
                        }
                    });
                }

                @Override
                public boolean onShowFileChooser(
                    android.webkit.WebView webView,
                    android.webkit.ValueCallback<android.net.Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
                ) {
                    if (baseClient != null) {
                        return baseClient.onShowFileChooser(webView, filePathCallback, fileChooserParams);
                    }
                    return super.onShowFileChooser(webView, filePathCallback, fileChooserParams);
                }

                @Override
                public boolean onJsAlert(android.webkit.WebView view, String url, String message, android.webkit.JsResult result) {
                    if (baseClient != null) return baseClient.onJsAlert(view, url, message, result);
                    return super.onJsAlert(view, url, message, result);
                }

                @Override
                public boolean onJsConfirm(android.webkit.WebView view, String url, String message, android.webkit.JsResult result) {
                    if (baseClient != null) return baseClient.onJsConfirm(view, url, message, result);
                    return super.onJsConfirm(view, url, message, result);
                }

                @Override
                public boolean onJsPrompt(android.webkit.WebView view, String url, String message, String defaultValue, android.webkit.JsPromptResult result) {
                    if (baseClient != null) return baseClient.onJsPrompt(view, url, message, defaultValue, result);
                    return super.onJsPrompt(view, url, message, defaultValue, result);
                }

                @Override
                public void onGeolocationPermissionsShowPrompt(String origin, android.webkit.GeolocationPermissions.Callback callback) {
                    if (baseClient != null) {
                        baseClient.onGeolocationPermissionsShowPrompt(origin, callback);
                        return;
                    }
                    super.onGeolocationPermissionsShowPrompt(origin, callback);
                }

                @Override
                public void onShowCustomView(android.view.View view, CustomViewCallback callback) {
                    if (baseClient != null) {
                        baseClient.onShowCustomView(view, callback);
                        return;
                    }
                    super.onShowCustomView(view, callback);
                }

                @Override
                public void onHideCustomView() {
                    if (baseClient != null) {
                        baseClient.onHideCustomView();
                        return;
                    }
                    super.onHideCustomView();
                }

                @Override
                public boolean onConsoleMessage(android.webkit.ConsoleMessage consoleMessage) {
                    if (baseClient != null) return baseClient.onConsoleMessage(consoleMessage);
                    return super.onConsoleMessage(consoleMessage);
                }
            });
        }

        requestOptionalRuntimePermissions();
    }

    private void requestOptionalRuntimePermissions() {
        List<String> needed = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS);
            }
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
            != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CAMERA);
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.RECORD_AUDIO);
        }
        if (!needed.isEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), MEDIA_PERMISSION_CODE);
        }
    }
}
