package dev.luchodev.mobilador;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Binder;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;

/**
 * Entrega la llave del servicio a quien lo activa, y a nadie más: solo responde a la consola de adb (o a root).
 * Así el servicio, que puede tocar la pantalla, solo obedece a esta app.
 */
public class LlaveProvider extends ContentProvider {
    private static final int RAIZ = 0, CONSOLA = 2000;

    @Override public boolean onCreate() { return true; }

    @Override public ParcelFileDescriptor openFile(Uri uri, String modo) throws FileNotFoundException {
        int quien = Binder.getCallingUid();
        if (quien != CONSOLA && quien != RAIZ) throw new SecurityException("Solo la activación puede leer la llave.");
        if (getContext() == null) throw new FileNotFoundException();
        File archivo = new File(getContext().getFilesDir(), "llave");
        try (FileOutputStream s = new FileOutputStream(archivo)) {
            s.write((Datos.llave(getContext()) + "\n").getBytes("UTF-8"));
        } catch (Exception e) {
            throw new FileNotFoundException("No se pudo preparar la llave.");
        }
        return ParcelFileDescriptor.open(archivo, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return "text/plain"; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
