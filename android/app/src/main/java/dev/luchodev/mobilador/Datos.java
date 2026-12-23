package dev.luchodev.mobilador;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;

/** Lo que la app guarda: perfiles, ajustes, la llave del servicio y los archivos que necesita la activación. */
final class Datos {
    static final String CARPETA_EXTERNA = "/storage/emulated/0/Android/data/dev.luchodev.mobilador/files";
    static final String COMANDO = "adb shell sh " + CARPETA_EXTERNA + "/activar.sh";

    private Datos() {}

    static SharedPreferences p(Context c) { return c.getApplicationContext().getSharedPreferences("mobilador", Context.MODE_PRIVATE); }

    static List<Perfil> perfiles(Context c) {
        List<Perfil> l = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(p(c).getString("perfiles", "[]"));
            for (int i = 0; i < a.length() && l.size() < 50; i++) { JSONObject o = a.optJSONObject(i); if (o != null) l.add(Perfil.de(o)); }
        } catch (Exception e) { l.clear(); }
        if (l.isEmpty()) l.add(Perfil.inicial());
        return l;
    }

    static void guardarPerfiles(Context c, List<Perfil> l) {
        try {
            JSONArray a = new JSONArray();
            for (Perfil q : l) a.put(q.json());
            p(c).edit().putString("perfiles", a.toString()).apply();
        } catch (Exception e) { /* un perfil que no se puede escribir no reemplaza a los guardados */ }
    }

    static int elegido(Context c) { int n = perfiles(c).size(), i = p(c).getInt("elegido", 0); return i >= 0 && i < n ? i : 0; }
    static void elegir(Context c, int i) { p(c).edit().putInt("elegido", i).apply(); }
    static Perfil perfil(Context c) { return perfiles(c).get(elegido(c)); }

    /** Opacidad de las teclas sobre el juego, de 20 a 80 %. Android no deja pasar toques bajo una capa más opaca. */
    static int opacidad(Context c) { return Math.max(20, Math.min(80, p(c).getInt("opacidad", 60))); }
    static void opacidad(Context c, int v) { p(c).edit().putInt("opacidad", v).apply(); }
    static boolean verTeclas(Context c) { return p(c).getBoolean("verTeclas", true); }
    static void verTeclas(Context c, boolean v) { p(c).edit().putBoolean("verTeclas", v).apply(); }
    static int teclaMira(Context c) { return p(c).getInt("teclaMira", Teclas.ACENTO_GRAVE); }
    static void teclaMira(Context c, int v) { p(c).edit().putInt("teclaMira", v).apply(); }

    /** La llave con la que el servicio reconoce a esta app. Se crea una vez y no sale del celular. */
    static synchronized String llave(Context c) {
        String k = p(c).getString("llave", "");
        if (k.length() < 32) {
            byte[] b = new byte[16];
            new SecureRandom().nextBytes(b);
            StringBuilder s = new StringBuilder();
            for (byte x : b) s.append(String.format("%02x", x));
            k = s.toString();
            p(c).edit().putString("llave", k).commit();
        }
        return k;
    }

    private static void copiar(Context c, String origen, File destino) throws Exception {
        File temporal = new File(destino.getPath() + ".tmp");
        try (InputStream e = c.getAssets().open(origen); OutputStream s = new FileOutputStream(temporal)) {
            byte[] b = new byte[65536];
            for (int n; (n = e.read(b)) > 0;) s.write(b, 0, n);
        }
        if (!temporal.renameTo(destino)) { destino.delete(); if (!temporal.renameTo(destino)) throw new Exception("no se pudo escribir " + destino.getName()); }
    }

    /**
     * Deja en la carpeta de la app (la que alcanza `adb shell`) lo que la activación necesita: el guion, el servicio para
     * el procesador de este celular y scrcpy-server. Devuelve "" si todo fue bien, o qué falló.
     */
    static synchronized String prepararArchivos(Context c) {
        try {
            File dir = c.getExternalFilesDir(null);
            if (dir == null) return "El almacenamiento del celular no está disponible.";
            PackageInfo info = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            String marca = info.versionName + "/" + info.lastUpdateTime;
            File guion = new File(dir, "activar.sh"), servicio = new File(dir, "servicio"), servidor = new File(dir, "scrcpy-server.jar");
            if (marca.equals(p(c).getString("archivos", "")) && guion.exists() && servicio.exists() && servidor.exists()) return "";
            String elegida = null;
            String[] hay = c.getAssets().list("");
            for (String abi : Build.SUPPORTED_ABIS) {
                if (hay != null) for (String a : hay) if (a.equals("servicio-" + abi)) elegida = a;
                if (elegida != null) break;
            }
            if (elegida == null) return "Esta versión no trae el servicio para el procesador de este celular (" + Build.SUPPORTED_ABIS[0] + ").";
            copiar(c, elegida, servicio);
            copiar(c, "scrcpy-server.jar", servidor);
            copiar(c, "activar.sh", guion);
            p(c).edit().putString("archivos", marca).apply();
            return "";
        } catch (Exception e) {
            return "No se pudieron preparar los archivos de activación: " + e.getMessage();
        }
    }
}
