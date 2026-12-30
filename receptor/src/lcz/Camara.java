package lcz;

/**
 * El arrastre de la cámara, repartido a ritmo exacto con el reloj del celular. Los movimientos llegan por el cable a
 * destiempo: aquí se guardan unos milisegundos y se entrega, en cada paso, el sitio donde estaba el mouse en ese momento.
 * No inventa nada: solo pasa por sitios recibidos y se detiene en el último. Tiempos en microsegundos.
 */
final class Camara {
    private static final int N = 256;
    private static final long HUECO = 10000, MENOS = 2000, MAS = 12000;
    private final long[] cuando = new long[N];
    private final float[] xs = new float[N], ys = new float[N];
    private int primero, cuantos;
    /** Cuánto se guarda: lo justo para que el 95 % de los movimientos haya llegado a tiempo. Se mide sobre la marcha. */
    private double espera = 5000;
    float x, y;

    void apoyar(float x, float y, long hora) {
        primero = 0;
        cuantos = 1;
        cuando[0] = hora;
        this.x = xs[0] = x;
        this.y = ys[0] = y;
    }

    void mover(float nx, float ny, long hora, long llegada) {
        int u = (primero + cuantos - 1) % N;
        long antes = cuando[u];
        if (hora - antes <= HUECO) { // para dar el sitio justo después de `antes` hacía falta este movimiento
            espera += llegada - antes > espera ? 95 : -5;
            espera = Math.max(MENOS, Math.min(MAS, espera));
        }
        if (cuantos == N) {
            primero = (primero + 1) % N;
            cuantos--;
        }
        int i = (primero + cuantos++) % N;
        cuando[i] = hora;
        xs[i] = nx;
        ys[i] = ny;
    }

    /** Pone en x, y el sitio que toca ahora. Devuelve si cambió. */
    boolean avanzar(long ahora) {
        double q = ahora - espera;
        while (cuantos > 1 && cuando[(primero + 1) % N] <= q) {
            primero = (primero + 1) % N;
            cuantos--;
        }
        float nx = xs[primero], ny = ys[primero];
        if (cuantos > 1) {
            int b = (primero + 1) % N;
            // Tras un rato quieto, el movimiento nuevo empezó hace un instante, no cuando se paró el anterior.
            double t0 = Math.max(cuando[primero], cuando[b] - HUECO), f = Math.max(0, (q - t0) / (cuando[b] - t0));
            nx += (xs[b] - nx) * f;
            ny += (ys[b] - ny) * f;
        }
        boolean cambia = nx != x || ny != y;
        x = nx;
        y = ny;
        return cambia;
    }

    /** Lo último recibido, sin esperar: antes de levantar el dedo. */
    boolean acabar() {
        int u = (primero + cuantos - 1) % N;
        boolean cambia = xs[u] != x || ys[u] != y;
        x = xs[u];
        y = ys[u];
        return cambia;
    }

    boolean pendiente() {
        return cuantos > 1;
    }
}
