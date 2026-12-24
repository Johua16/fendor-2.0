package com.fendoraworld.app;

import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.MimeTypeMap;
import android.webkit.URLUtil;

import java.io.IOException;
import java.io.OutputStream;

/** Saves files that Fendora pages offer, such as a store's QR code or the vendor agreement. */
final class Downloads {
    private Downloads() {}

    /** Downloads a Fendora file as the signed-in customer. The caller checks the address first. */
    static void saveFromFendora(Context context, String url, String disposition, String type) {
        String name = URLUtil.guessFileName(url, disposition, type);
        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url))
                .setTitle(name)
                .setMimeType(type)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        String cookies = CookieManager.getInstance().getCookie(url);
        if (cookies != null) request.addRequestHeader("Cookie", cookies);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
        } else {
            // Older phones need a storage permission for the shared folder; use the app's own.
            request.setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, name);
        }
        context.getSystemService(DownloadManager.class).enqueue(request);
    }

    /** Saves a picture the page made itself, sent as data:image/png;base64,... */
    static boolean saveImage(Context context, String dataUrl) {
        int comma = dataUrl.indexOf(',');
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || comma < 0
                || !dataUrl.startsWith("data:image/") || !dataUrl.substring(0, comma).endsWith(";base64")) return false;
        String type = dataUrl.substring("data:".length(), dataUrl.indexOf(';'));
        ContentValues file = new ContentValues();
        file.put(MediaStore.Downloads.DISPLAY_NAME, "fendora-" + System.currentTimeMillis() + "."
                + MimeTypeMap.getSingleton().getExtensionFromMimeType(type));
        file.put(MediaStore.Downloads.MIME_TYPE, type);
        Uri saved = context.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, file);
        if (saved == null) return false;
        try (OutputStream out = context.getContentResolver().openOutputStream(saved)) {
            if (out == null) return false;
            out.write(Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT));
            return true;
        } catch (IOException | IllegalArgumentException e) {
            context.getContentResolver().delete(saved, null, null);
            return false;
        }
    }
}
