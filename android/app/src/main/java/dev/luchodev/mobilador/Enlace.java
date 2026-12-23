package dev.luchodev.mobilador;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * La conexión con el servicio de teclas (el que se activa desde la PC). Vive dentro del propio celular, en 127.0.0.1.
 * Se reconecta sola mientras alguien la necesite. Todos los avisos llegan en el hilo de la interfaz.
 */
final class Enlace {
    static final int PUERTO = 27631;

    interface Oyente {
        /** Cambió algo: conexión, aparatos, mapeo o mira. */
        void alCambiar();
        /** El servicio acaba de aceptar la conexión: hay que contarle pantalla, perfil y demás. */
        void alConectar();
        /** Llegó la tecla que se estaba esperando. */
        void alTecla(int codigo);
    }

    private static Enlace unico;
    static synchronized Enlace de(Context c) { if (unico == null) unico = new Enlace(c.getApplicationContext()); return unico; }

    private final Context contexto;
    private final Handler interfaz = new Handler(Looper.getMainLooper());
    private final CopyOnWriteArrayList<Oyente> oyentes = new CopyOnWriteArrayList<>();
    private final Set<Object> usuarios = new HashSet<>();
    private final ExecutorService escritor = Executors.newSingleThreadExecutor();
    private Thread hilo;
    private volatile Socket enchufe;
    private volatile OutputStream salida;

    // Estado, siempre leído en el hilo de la interfaz.
    boolean conectado, activo, mira;
    int teclados, mouses;

    private Enlace(Context c) { contexto = c; }

    /** Quien necesita la conexión se apunta; al borrarse el último, se cierra. */
    synchronized void usar(Object quien, Oyente oyente) {
        usuarios.add(quien);
        if (oyente != null && !oyentes.contains(oyente)) oyentes.add(oyente);
        if (hilo == null) { hilo = new Thread(this::correr, "enlace"); hilo.setDaemon(true); hilo.start(); }
    }

    synchronized void dejar(Object quien, Oyente oyente) {
        usuarios.remove(quien);
        if (oyente != null) oyentes.remove(oyente);
        if (usuarios.isEmpty()) {
            cerrar(); if (hilo != null) hilo.interrupt(); hilo = null;
            interfaz.post(() -> { if (!hayHilo()) { conectado = false; activo = false; mira = false; teclados = 0; mouses = 0; } });
        }
    }

    private synchronized boolean hacefalta(Thread yo) { return hilo == yo && !usuarios.isEmpty(); }
    /** Un hilo viejo que aún se está cerrando no debe pisar el estado del nuevo. */
    private synchronized boolean soy(Thread yo) { return hilo == yo; }
    private synchronized boolean hayHilo() { return hilo != null; }

    private void cerrar() {
        Socket s = enchufe;
        enchufe = null; salida = null;
        if (s != null) try { s.close(); } catch (Exception e) { /* ya estaba cerrado */ }
    }

    /** Envía órdenes al servicio (una o varias líneas). Si no hay conexión no pasa nada: al conectar se manda todo de nuevo. */
    void enviar(final String lineas) {
        escritor.execute(() -> {
            OutputStream s = salida;
            if (s == null) return;
            try { s.write((lineas.endsWith("\n") ? lineas : lineas + "\n").getBytes("UTF-8")); s.flush(); }
            catch (Exception e) { cerrar(); }
        });
    }

    private void correr() {
        Thread yo = Thread.currentThread();
        while (hacefalta(yo)) {
            Socket s = new Socket();
            try {
                s.connect(new InetSocketAddress(InetAddress.getByAddress(new byte[] { 127, 0, 0, 1 }), PUERTO), 800);
                s.setTcpNoDelay(true);
                s.setSoTimeout(2000); // el saludo llega enseguida o no llega
                OutputStream o = s.getOutputStream();
                o.write(("LLAVE " + Datos.llave(contexto) + "\n").getBytes("UTF-8")); o.flush();
                BufferedReader lector = new BufferedReader(new InputStreamReader(s.getInputStream(), "UTF-8"));
                String linea = lector.readLine();
                if (linea != null && linea.startsWith("HOLA") && hacefalta(yo)) {
                    s.setSoTimeout(0);
                    enchufe = s; salida = o;
                    interfaz.post(() -> { if (!soy(yo)) return; conectado = true; activo = false; mira = false; for (Oyente y : oyentes) y.alConectar(); avisar(); });
                    while ((linea = lector.readLine()) != null) { final String l = linea; interfaz.post(() -> { if (soy(yo)) leer(l); }); }
                }
            } catch (Exception e) { /* el servicio no está activado, o se cerró: se reintenta */ }
            try { s.close(); } catch (Exception e) { /* nada */ }
            if (enchufe == s) { enchufe = null; salida = null; }
            interfaz.post(() -> { if (soy(yo) && conectado) { conectado = false; activo = false; mira = false; teclados = 0; mouses = 0; avisar(); } });
            try { Thread.sleep(1500); } catch (InterruptedException e) { /* se revisa si aún hace falta */ }
        }
    }

    private void avisar() { for (Oyente y : oyentes) y.alCambiar(); }

    private static int numero(String s) { try { return Integer.parseInt(s.trim()); } catch (Exception e) { return 0; } }

    private void leer(String l) {
        String[] t = l.trim().split(" +");
        if (t.length < 2) return;
        switch (t[0]) {
            case "ENTRADAS": if (t.length >= 3) { teclados = numero(t[1]); mouses = numero(t[2]); avisar(); } break;
            case "ACTIVO": activo = numero(t[1]) != 0; if (!activo) mira = false; avisar(); break;
            case "MIRA": mira = numero(t[1]) != 0; avisar(); break;
            case "TECLA": { int codigo = numero(t[1]); for (Oyente y : oyentes) y.alTecla(codigo); break; }
            default: break;
        }
    }
}
