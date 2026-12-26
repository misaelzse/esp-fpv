package org.espdroid.app.capture;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import java.io.Closeable;
import java.io.File;
import java.io.FileDescriptor;
import java.io.IOException;

/**
 * A photo or video being written. From Android 10 it goes to the gallery, which shows it once it is kept. Before that,
 * the gallery needs a permission over every file of the person, so it goes to the folder of the app instead.
 */
final class GalleryFile implements Closeable {
    enum Kind {
        PHOTO("image/png", ".png", Environment.DIRECTORY_PICTURES),
        VIDEO("video/mp4", ".mp4", Environment.DIRECTORY_MOVIES);

        final String type;
        final String ending;
        final String folder;

        Kind(String type, String ending, String folder) {
            this.type = type;
            this.ending = ending;
            this.folder = folder;
        }
    }

    private static final String ALBUM = "esp-droid";

    private final ContentResolver resolver;
    private final Uri entry;
    private final File file;
    private final ParcelFileDescriptor descriptor;
    private boolean kept;

    static GalleryFile create(Context context, Kind kind, String name) throws IOException {
        return Build.VERSION.SDK_INT >= 29 ? inGallery(context.getContentResolver(), kind, name)
                : inAppFolder(context, kind, name);
    }

    private static GalleryFile inGallery(ContentResolver resolver, Kind kind, String name) throws IOException {
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name + kind.ending);
        values.put(MediaStore.MediaColumns.MIME_TYPE, kind.type);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, kind.folder + "/" + ALBUM);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri entry = resolver.insert(kind == Kind.PHOTO ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                : MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
        if (entry == null) throw new IOException("the gallery refused the file");
        try {
            ParcelFileDescriptor descriptor = resolver.openFileDescriptor(entry, "rw");
            if (descriptor == null) throw new IOException("the gallery did not open the file");
            return new GalleryFile(resolver, entry, null, descriptor);
        } catch (IOException | RuntimeException e) {
            resolver.delete(entry, null, null);
            throw e;
        }
    }

    private static GalleryFile inAppFolder(Context context, Kind kind, String name) throws IOException {
        File folder = context.getExternalFilesDir(kind.folder);
        if (folder == null) throw new IOException("no storage");
        File file = new File(folder, name + kind.ending);
        return new GalleryFile(null, null, file, ParcelFileDescriptor.open(file,
                ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE | ParcelFileDescriptor.MODE_READ_WRITE));
    }

    private GalleryFile(ContentResolver resolver, Uri entry, File file, ParcelFileDescriptor descriptor) {
        this.resolver = resolver;
        this.entry = entry;
        this.file = file;
        this.descriptor = descriptor;
    }

    FileDescriptor descriptor() {
        return descriptor.getFileDescriptor();
    }

    /** Call it when everything is written. A file closed without this is deleted. */
    void keep() {
        kept = true;
    }

    @Override public void close() throws IOException {
        descriptor.close();
        if (entry == null) {
            if (!kept && !file.delete()) throw new IOException("an unfinished file stayed in the folder");
        } else if (kept) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(entry, values, null, null);
        } else {
            resolver.delete(entry, null, null);
        }
    }
}
