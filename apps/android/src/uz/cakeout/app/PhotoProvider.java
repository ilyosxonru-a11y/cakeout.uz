package uz.cakeout.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** One photo on its way from the phone's camera app to the page. Only the camera app chosen by MainActivity may write it. */
public class PhotoProvider extends ContentProvider {
  /** A new empty place for a photo; the one before it is removed. */
  static Uri fresh(Context c) {
    File[] old = c.getCacheDir().listFiles((d, name) -> name.startsWith("photo-"));
    if (old != null) for (File f : old) f.delete();
    return Uri.parse("content://" + c.getPackageName() + ".photo/photo-" + System.currentTimeMillis() + ".jpg");
  }
  static File file(Context c, Uri u) { return new File(c.getCacheDir(), new File(String.valueOf(u.getLastPathSegment())).getName()); }

  @Override public boolean onCreate() { return true; }
  @Override public String getType(Uri u) { return "image/jpeg"; }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
    return ParcelFileDescriptor.open(file(getContext(), u), ParcelFileDescriptor.parseMode(mode));
  }
  @Override public Cursor query(Uri u, String[] columns, String where, String[] args, String order) {
    String[] all = { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
    MatrixCursor c = new MatrixCursor(columns == null ? all : columns);
    MatrixCursor.RowBuilder row = c.newRow();
    row.add(OpenableColumns.DISPLAY_NAME, u.getLastPathSegment());
    row.add(OpenableColumns.SIZE, file(getContext(), u).length());
    return c;
  }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int update(Uri u, ContentValues v, String where, String[] args) { return 0; }
  @Override public int delete(Uri u, String where, String[] args) { return 0; }
}
