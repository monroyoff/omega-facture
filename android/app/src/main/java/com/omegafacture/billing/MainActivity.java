package com.omegafacture.billing;

import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.URLUtil;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import androidx.core.splashscreen.SplashScreen;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private static final String USER_AGENT_MARKER = "OmegaFactureAndroid/1.0";
    private static final String EXPORTS_DIR_NAME = "exports";
    private static final long MAX_CACHE_AGE_MS = 24L * 60L * 60L * 1000L;

    private OmegaNativeBridge omegaNativeBridge;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        try {
            SplashScreen.installSplashScreen(this);
        } catch (Exception ignored) {
        }

        super.onCreate(savedInstanceState);

        configureBackNavigation();
        configureWebView();
    }

    private void configureBackNavigation() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                Bridge currentBridge = getBridge();
                WebView webView = currentBridge != null ? currentBridge.getWebView() : null;
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }

    private void configureWebView() {
        try {
            Bridge currentBridge = getBridge();
            if (currentBridge == null) {
                return;
            }
            WebView webView = currentBridge.getWebView();
            if (webView == null) {
                return;
            }

            WebSettings settings = webView.getSettings();
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
            settings.setDomStorageEnabled(true);

            String currentUa = settings.getUserAgentString();
            if (currentUa == null) {
                currentUa = "";
            }
            if (!currentUa.contains("OmegaFactureAndroid/")) {
                settings.setUserAgentString((currentUa + " " + USER_AGENT_MARKER).trim());
            }

            omegaNativeBridge = new OmegaNativeBridge();
            webView.addJavascriptInterface(omegaNativeBridge, "OmegaNative");

            currentBridge.setWebViewClient(new OmegaWebViewClient(currentBridge));

            webView.setDownloadListener(new OmegaDownloadListener(webView));
        } catch (Exception ignored) {
        }
    }

    private boolean isExternalUri(Uri uri) {
        if (uri == null) {
            return false;
        }
        String scheme = uri.getScheme();
        if (scheme != null) {
            String lowerScheme = scheme.toLowerCase(Locale.ROOT);
            if ("mailto".equals(lowerScheme)
                    || "tel".equals(lowerScheme)
                    || "sms".equals(lowerScheme)
                    || "whatsapp".equals(lowerScheme)
                    || "market".equals(lowerScheme)) {
                return true;
            }
        }
        String host = uri.getHost();
        if (host != null) {
            String lowerHost = host.toLowerCase(Locale.ROOT);
            return "wa.me".equals(lowerHost)
                    || "api.whatsapp.com".equals(lowerHost)
                    || "chat.whatsapp.com".equals(lowerHost)
                    || "play.google.com".equals(lowerHost);
        }
        return false;
    }

    private void openExternalUri(Uri uri) {
        if (uri == null) {
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException ex) {
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
            String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";
            final String message;
            if ("whatsapp".equals(scheme) || host.contains("whatsapp") || "wa.me".equals(host)) {
                message = "WhatsApp n'est pas installé sur cet appareil.";
            } else if ("mailto".equals(scheme)) {
                message = "Aucune application de messagerie disponible.";
            } else if ("tel".equals(scheme)) {
                message = "Aucune application d'appel disponible.";
            } else {
                message = "Aucune application compatible trouvée pour ouvrir ce lien.";
            }
            runOnUiThread(() -> Toast.makeText(MainActivity.this, message, Toast.LENGTH_LONG).show());
        } catch (Exception ex) {
            runOnUiThread(() -> Toast.makeText(
                    MainActivity.this,
                    "Impossible d'ouvrir ce lien externe.",
                    Toast.LENGTH_SHORT
            ).show());
        }
    }

    private class OmegaWebViewClient extends BridgeWebViewClient {

        OmegaWebViewClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request != null ? request.getUrl() : null;
            if (isExternalUri(uri)) {
                openExternalUri(uri);
                return true;
            }
            return super.shouldOverrideUrlLoading(view, request);
        }

        @Deprecated
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            if (url != null) {
                Uri uri = Uri.parse(url);
                if (isExternalUri(uri)) {
                    openExternalUri(uri);
                    return true;
                }
            }
            return super.shouldOverrideUrlLoading(view, url);
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
            int statusCode = errorResponse != null ? errorResponse.getStatusCode() : 0;
            // Ne bascule sur offline.html que pour les erreurs serveur 5xx sur le document principal
            if (request != null && request.isForMainFrame() && statusCode >= 500) {
                super.onReceivedHttpError(view, request, errorResponse);
            }
        }
    }

    private class OmegaDownloadListener implements DownloadListener {

        private final WebView webView;

        OmegaDownloadListener(WebView webView) {
            this.webView = webView;
        }

        @Override
        public void onDownloadStart(
                String url,
                String userAgent,
                String contentDisposition,
                String mimeType,
                long contentLength
        ) {
            if (url == null || url.trim().isEmpty()) {
                return;
            }

            if (url.startsWith("data:")) {
                String guessedName = URLUtil.guessFileName(url, contentDisposition, mimeType);
                if (omegaNativeBridge != null) {
                    omegaNativeBridge.saveBase64File(url, guessedName, mimeType);
                }
                return;
            }

            if (url.startsWith("blob:")) {
                String guessedName = URLUtil.guessFileName(url, contentDisposition, mimeType);
                String safeMime = (mimeType != null && !mimeType.trim().isEmpty())
                        ? mimeType
                        : "application/octet-stream";
                String js = "(function(){"
                        + "fetch(" + JSONObject.quote(url) + ")"
                        + ".then(function(r){return r.blob();})"
                        + ".then(function(b){"
                        + "var reader=new FileReader();"
                        + "reader.onloadend=function(){"
                        + "if(window.OmegaNative&&typeof reader.result==='string'){"
                        + "window.OmegaNative.saveBase64File(reader.result,"
                        + JSONObject.quote(guessedName) + ","
                        + JSONObject.quote(safeMime) + ");"
                        + "}};"
                        + "reader.readAsDataURL(b);"
                        + "}).catch(function(){});"
                        + "})();";
                runOnUiThread(() -> webView.evaluateJavascript(js, null));
                return;
            }

            if (url.startsWith("https://") || url.startsWith("http://")) {
                try {
                    String fileName = sanitizeFileName(
                            URLUtil.guessFileName(url, contentDisposition, mimeType),
                            mimeType
                    );
                    DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                    if (mimeType != null && !mimeType.trim().isEmpty()) {
                        request.setMimeType(mimeType);
                    }
                    String cookies = CookieManager.getInstance().getCookie(url);
                    if (cookies != null && !cookies.isEmpty()) {
                        request.addRequestHeader("Cookie", cookies);
                    }
                    if (userAgent != null && !userAgent.isEmpty()) {
                        request.addRequestHeader("User-Agent", userAgent);
                    }
                    request.setTitle(fileName);
                    request.setDescription("Téléchargement depuis OMEGA FACTURE");
                    request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
                    } else {
                        request.setDestinationInExternalFilesDir(
                                MainActivity.this,
                                Environment.DIRECTORY_DOWNLOADS,
                                fileName
                        );
                    }

                    DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(request);
                        runOnUiThread(() -> Toast.makeText(
                                MainActivity.this,
                                "Téléchargement lancé : " + fileName,
                                Toast.LENGTH_SHORT
                        ).show());
                        return;
                    }
                } catch (Exception ignored) {
                }

                // Fallback navigateur système si DownloadManager indisponible
                openExternalUri(Uri.parse(url));
            }
        }
    }

    private String resolveMimeType(String fileName, String providedMime) {
        if (providedMime != null && !providedMime.trim().isEmpty()
                && !"application/octet-stream".equalsIgnoreCase(providedMime.trim())) {
            return providedMime.trim();
        }
        if (fileName != null) {
            String lower = fileName.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".pdf")) return "application/pdf";
            if (lower.endsWith(".csv")) return "text/csv";
            if (lower.endsWith(".png")) return "image/png";
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
            if (lower.endsWith(".xlsx")) {
                return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            }
            if (lower.endsWith(".json")) return "application/json";
            String ext = MimeTypeMap.getFileExtensionFromUrl(lower);
            if (ext != null && !ext.isEmpty()) {
                String detected = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                if (detected != null && !detected.isEmpty()) {
                    return detected;
                }
            }
        }
        return "application/octet-stream";
    }

    private String sanitizeFileName(String rawName, String mimeType) {
        String name = rawName != null ? rawName.trim() : "";
        name = name.replace("\\", "_").replace("/", "_").replace("..", "_");
        name = name.replaceAll("[^a-zA-Z0-9._\\-() ]", "_").trim();
        if (name.isEmpty() || ".".equals(name)) {
            name = "omega_facture_" + System.currentTimeMillis();
        }
        if (!name.contains(".") && mimeType != null) {
            String lowerMime = mimeType.toLowerCase(Locale.ROOT);
            if (lowerMime.contains("pdf")) name += ".pdf";
            else if (lowerMime.contains("csv")) name += ".csv";
            else if (lowerMime.contains("png")) name += ".png";
            else if (lowerMime.contains("jpeg") || lowerMime.contains("jpg")) name += ".jpg";
        }
        return name;
    }

    private void cleanupOldExports(File exportsDir) {
        try {
            File[] files = exportsDir.listFiles();
            if (files == null) {
                return;
            }
            long now = System.currentTimeMillis();
            for (File file : files) {
                if (file.isFile() && (now - file.lastModified()) > MAX_CACHE_AGE_MS) {
                    //noinspection ResultOfMethodCallIgnored
                    file.delete();
                }
            }
        } catch (Exception ignored) {
        }
    }

    private boolean saveToMediaStoreDownloads(byte[] data, String fileName, String mimeType) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return false;
        }
        try {
            ContentResolver resolver = getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
            values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/OMEGA FACTURE");
            values.put(MediaStore.Downloads.IS_PENDING, 1);

            Uri itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (itemUri == null) {
                return false;
            }
            try (OutputStream out = resolver.openOutputStream(itemUri)) {
                if (out == null) {
                    resolver.delete(itemUri, null, null);
                    return false;
                }
                out.write(data);
                out.flush();
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(itemUri, values, null, null);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    public class OmegaNativeBridge {

        @JavascriptInterface
        public boolean saveBase64File(String base64Data, String fileName, String mimeType) {
            if (base64Data == null || base64Data.trim().isEmpty()) {
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Document vide : impossible d'enregistrer le fichier.",
                        Toast.LENGTH_SHORT
                ).show());
                return false;
            }

            try {
                String cleanBase64 = base64Data.trim();
                String detectedMime = mimeType;

                if (cleanBase64.startsWith("data:")) {
                    int commaIndex = cleanBase64.indexOf(',');
                    if (commaIndex > 0) {
                        String header = cleanBase64.substring(5, commaIndex);
                        int semiIndex = header.indexOf(';');
                        String uriMime = semiIndex > 0 ? header.substring(0, semiIndex) : header;
                        if ((detectedMime == null || detectedMime.trim().isEmpty()) && !uriMime.isEmpty()) {
                            detectedMime = uriMime;
                        }
                        cleanBase64 = cleanBase64.substring(commaIndex + 1);
                    }
                }

                byte[] fileBytes = Base64.decode(cleanBase64, Base64.DEFAULT);
                if (fileBytes == null || fileBytes.length == 0) {
                    return false;
                }

                final String resolvedMime = resolveMimeType(fileName, detectedMime);
                final String safeFileName = sanitizeFileName(fileName, resolvedMime);

                File exportsDir = new File(getCacheDir(), EXPORTS_DIR_NAME);
                if (!exportsDir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    exportsDir.mkdirs();
                }
                cleanupOldExports(exportsDir);

                File outFile = new File(exportsDir, safeFileName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(fileBytes);
                    fos.flush();
                }

                final boolean savedInDownloads = saveToMediaStoreDownloads(fileBytes, safeFileName, resolvedMime);

                final Uri contentUri = FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        outFile
                );

                runOnUiThread(() -> {
                    try {
                        String toastMsg = savedInDownloads
                                ? "Enregistré dans Téléchargements : " + safeFileName
                                : "Document prêt : " + safeFileName;
                        Toast.makeText(MainActivity.this, toastMsg, Toast.LENGTH_SHORT).show();

                        Intent shareIntent = new Intent(Intent.ACTION_SEND);
                        shareIntent.setType(resolvedMime);
                        shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                        shareIntent.putExtra(Intent.EXTRA_SUBJECT, safeFileName);
                        shareIntent.setClipData(ClipData.newRawUri(safeFileName, contentUri));
                        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                        Intent chooser = Intent.createChooser(shareIntent, "Partager ou ouvrir " + safeFileName);
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(chooser);
                    } catch (Exception ex) {
                        Toast.makeText(
                                MainActivity.this,
                                "Fichier enregistré, mais impossible d'ouvrir le menu de partage.",
                                Toast.LENGTH_LONG
                        ).show();
                    }
                });

                return true;
            } catch (Exception ex) {
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Erreur lors de l'export du document.",
                        Toast.LENGTH_LONG
                ).show());
                return false;
            }
        }

        @JavascriptInterface
        public boolean printCurrentPage(String jobName) {
            final String safeJobName = (jobName == null || jobName.trim().isEmpty())
                    ? "OMEGA FACTURE - Document"
                    : jobName.trim();

            runOnUiThread(() -> {
                try {
                    Bridge currentBridge = getBridge();
                    WebView webView = currentBridge != null ? currentBridge.getWebView() : null;
                    if (webView == null) {
                        return;
                    }
                    PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (printManager == null) {
                        Toast.makeText(
                                MainActivity.this,
                                "Service d'impression Android indisponible sur cet appareil.",
                                Toast.LENGTH_LONG
                        ).show();
                        return;
                    }
                    PrintDocumentAdapter printAdapter = webView.createPrintDocumentAdapter(safeJobName);
                    PrintAttributes attributes = new PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                            .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                            .build();
                    printManager.print(safeJobName, printAdapter, attributes);
                } catch (Exception ex) {
                    Toast.makeText(
                            MainActivity.this,
                            "Impossible de lancer l'impression.",
                            Toast.LENGTH_LONG
                    ).show();
                }
            });

            return true;
        }
    }
}
