package dev.luchodev.mobilador;

import android.content.Context;
import android.content.pm.PackageManager;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.lang.reflect.Method;

import rikka.shizuku.Shizuku;

/**
 * Activar el servicio sin PC. Lo hace Shizuku, una app libre que arranca con la «Depuración inalámbrica» de Android 11
 * o superior y deja ejecutar órdenes con los mismos permisos que `adb shell`. Aquí solo se le pide correr activar.sh.
 */
final class SinPc {
    static final String SHIZUKU = "moe.shizuku.privileged.api";
    static final int PEDIDO = 7;

    private SinPc() {}

    static boolean instalado(Context c) {
        try { c.getPackageManager().getPackageInfo(SHIZUKU, 0); return true; } catch (Exception e) { return false; }
    }

    /** Shizuku está arrancado y esta app puede hablar con él. */
    static boolean enMarcha() { try { return Shizuku.pingBinder(); } catch (Throwable t) { return false; } }

    static boolean permitido() {
        try { return !Shizuku.isPreV11() && Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED; } catch (Throwable t) { return false; }
    }

    static void pedirPermiso() { try { Shizuku.requestPermission(PEDIDO); } catch (Throwable t) { /* Shizuku se cerró entretanto */ } }

    /** Corre el guion de activación. Devuelve lo último que dijo; lanza si no se pudo ni empezar. No llamar en el hilo de la interfaz. */
    static String activar() throws Exception {
        // Shizuku ya no ofrece esto como método público, pero lo conserva: es la forma que usan las apps que solo necesitan una orden.
        Method nuevo = Shizuku.class.getDeclaredMethod("newProcess", String[].class, String[].class, String.class);
        nuevo.setAccessible(true);
        Process p = (Process) nuevo.invoke(null, new String[] { "sh", Datos.CARPETA_EXTERNA + "/activar.sh" }, null, null);
        String ultima = "";
        try (BufferedReader lector = new BufferedReader(new InputStreamReader(p.getInputStream(), "UTF-8"))) {
            for (String l; (l = lector.readLine()) != null;) if (!l.trim().isEmpty()) ultima = l.trim();
        }
        if (ultima.isEmpty()) try (BufferedReader lector = new BufferedReader(new InputStreamReader(p.getErrorStream(), "UTF-8"))) {
            for (String l; (l = lector.readLine()) != null;) if (!l.trim().isEmpty()) ultima = l.trim();
        }
        p.waitFor();
        return ultima.isEmpty() ? "El celular no contestó." : ultima;
    }
}
