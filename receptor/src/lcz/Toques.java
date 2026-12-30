package lcz;

import android.net.LocalServerSocket;
import android.net.LocalSocket;
import android.os.Process;
import android.view.InputDevice;
import android.view.InputEvent;
import android.view.MotionEvent;

import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.EOFException;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.concurrent.locks.LockSupport;

/**
 * Receptor de toques de Mobilador LcZ. Corre en el celular con los permisos de `adb shell` mientras dura la partida.
 * Hace lo mismo que el control de scrcpy, con dos diferencias que importan para la cámara:
 * - su movimiento se reparte aquí a ritmo exacto (ver Camara): con los toques tal como llegan, los retrasos del cable se
 *   veían en el juego como cambios de velocidad;
 * - las posiciones llevan decimales.
 * Mensaje de 32 bytes: 3, acción (1), dedo (8), x e y en 1/256 de píxel (4 y 4), paso del reparto en microsegundos (4),
 * presión (2), hora en microsegundos de la PC (8). Acciones: 0 apoyar, 1 levantar, 2 mover, 3 mover la cámara.
 */
public final class Toques implements Runnable {
    private static final int APOYAR = 0, LEVANTAR = 1, MOVER = 2, CAMARA = 3, MAX = 10;

    private final MotionEvent.PointerProperties[] quien = new MotionEvent.PointerProperties[MAX];
    private final MotionEvent.PointerCoords[] donde = new MotionEvent.PointerCoords[MAX];
    private final long[] dedos = new long[MAX];
    private int cuantos;
    private long apoyado;
    private final Reloj reloj = new Reloj();
    private final Object entrada;
    private final Method inyectar;
    private long avisado, ultima;
    private final Camara camara = new Camara();
    private long idCamara = -1, paso = 4000;

    private Toques() throws ReflectiveOperationException {
        Class<?> c;
        try {
            c = Class.forName("android.hardware.input.InputManagerGlobal"); // Android 14 o superior
        } catch (ClassNotFoundException e) {
            c = Class.forName("android.hardware.input.InputManager");
        }
        entrada = c.getMethod("getInstance").invoke(null);
        inyectar = c.getMethod("injectInputEvent", InputEvent.class, int.class);
        for (int i = 0; i < MAX; i++) {
            quien[i] = new MotionEvent.PointerProperties();
            quien[i].toolType = MotionEvent.TOOL_TYPE_FINGER;
            donde[i] = new MotionEvent.PointerCoords();
            donde[i].size = 0;
        }
    }

    public static void main(String... args) throws Exception {
        Toques t = new Toques(); // si este Android no lo permite, falla aquí, antes de saludar
        LocalServerSocket puerta = new LocalServerSocket(args[0]);
        LocalSocket s = puerta.accept();
        puerta.close();
        s.getOutputStream().write(3); // el saludo dice qué mensajes entiende; el de scrcpy es 0
        t.conPrioridad();
        Thread reparto = new Thread(t);
        reparto.setDaemon(true);
        reparto.start();
        DataInputStream d = new DataInputStream(new BufferedInputStream(s.getInputStream(), 4096));
        try {
            while (true) {
                t.leer(d);
            }
        } catch (EOFException e) {
            // la PC se fue
        } finally {
            t.soltar();
            s.close();
        }
    }

    private void conPrioridad() {
        try {
            Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_DISPLAY);
        } catch (RuntimeException e) {
            // sin prioridad también funciona
        }
    }

    /** El reparto de la cámara. Con el mouse quieto no hace nada. */
    @Override
    public void run() {
        conPrioridad();
        long toca = 0;
        while (true) {
            synchronized (this) {
                while (idCamara < 0 || !camara.pendiente()) {
                    try {
                        wait();
                    } catch (InterruptedException e) {
                        return;
                    }
                }
                long ahora = micros();
                if (ahora >= toca) {
                    if (camara.avanzar(ahora)) moverCamara(ahora);
                    toca = ahora - toca > paso ? ahora + paso : toca + paso;
                }
            }
            LockSupport.parkNanos(Math.max(50, toca - micros()) * 1000);
        }
    }

    private static long micros() {
        return System.nanoTime() / 1000;
    }

    private void moverCamara(long ahora) {
        int i = buscar(idCamara);
        donde[i].x = camara.x;
        donde[i].y = camara.y;
        enviar(MOVER, ahora);
    }

    private int buscar(long id) {
        int i = 0;
        while (i < cuantos && dedos[i] != id) i++;
        return i;
    }

    private void leer(DataInputStream d) throws java.io.IOException {
        int tipo = d.readUnsignedByte(), accion = d.readUnsignedByte();
        long id = d.readLong();
        float x = d.readInt() / 256f, y = d.readInt() / 256f;
        int cada = d.readInt();
        float presion = d.readUnsignedShort() / 65535f;
        long pc = d.readLong();
        if (tipo != 3) throw new java.io.IOException("mensaje desconocido: " + tipo);
        long llegada = micros(), hora = reloj.pasar(pc, llegada);
        synchronized (this) {
            if (accion == CAMARA) seguir(id, x, y, hora, llegada, cada);
            else tocar(accion, id, x, y, presion, hora);
        }
    }

    private void seguir(long id, float x, float y, long hora, long llegada, int cada) {
        int i = buscar(id);
        if (i == cuantos) return;
        if (idCamara != id) {
            idCamara = id;
            camara.apoyar(donde[i].x, donde[i].y, hora);
        }
        if (cada >= 500 && cada <= 20000) paso = cada;
        camara.mover(x, y, hora, llegada);
        notifyAll();
    }

    private void tocar(int accion, long id, float x, float y, float presion, long hora) {
        int i = buscar(id);
        if (id == idCamara && accion != MOVER) { // se levanta: antes, lo que faltara por repartir
            if (camara.acabar()) moverCamara(hora);
            idCamara = -1;
        }
        if (i == cuantos) {
            if (accion != APOYAR || cuantos == MAX) return;
            dedos[i] = id;
            quien[i].id = libre();
            cuantos++;
        } else if (accion == APOYAR) {
            accion = MOVER;
        }
        donde[i].x = x;
        donde[i].y = y;
        donde[i].pressure = presion;
        if (cuantos == 1 && accion == APOYAR) apoyado = Math.max(ultima, hora);
        int a = accion;
        if (cuantos > 1 && accion != MOVER) {
            a = (accion == APOYAR ? MotionEvent.ACTION_POINTER_DOWN : MotionEvent.ACTION_POINTER_UP) | i << MotionEvent.ACTION_POINTER_INDEX_SHIFT;
        }
        enviar(a, hora);
        if (accion == LEVANTAR) quitar(i);
    }

    /** Las horas nunca van hacia atrás, sean del dedo que sean. */
    private void enviar(int accion, long hora) {
        ultima = Math.max(ultima, hora);
        MotionEvent e = MotionEvent.obtain(apoyado / 1000, ultima / 1000, accion, cuantos, quien, donde, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0);
        try {
            inyectar.invoke(entrada, e, 0); // 0: sin esperar a que el juego lo atienda
        } catch (InvocationTargetException f) {
            long ahora = System.nanoTime();
            if (avisado == 0 || ahora - avisado > 3000000000L) {
                avisado = ahora;
                System.err.println(f.getCause());
            }
        } catch (IllegalAccessException f) {
            throw new IllegalStateException(f);
        } finally {
            e.recycle();
        }
    }

    /** El número más bajo sin usar: Android los quiere pequeños y que no cambien mientras el dedo siga apoyado. */
    private int libre() {
        for (int n = 0; ; n++) {
            int i = 0;
            while (i < cuantos && quien[i].id != n) i++;
            if (i == cuantos) return n;
        }
    }

    private void quitar(int i) {
        MotionEvent.PointerProperties q = quien[i];
        MotionEvent.PointerCoords p = donde[i];
        cuantos--;
        for (int j = i; j < cuantos; j++) {
            dedos[j] = dedos[j + 1];
            quien[j] = quien[j + 1];
            donde[j] = donde[j + 1];
        }
        quien[cuantos] = q;
        donde[cuantos] = p;
    }

    /** Si se corta el cable no puede quedar ningún dedo apoyado. */
    private synchronized void soltar() {
        while (cuantos > 0) {
            int i = cuantos - 1;
            tocar(LEVANTAR, dedos[i], donde[i].x, donde[i].y, 0, micros());
        }
    }
}
