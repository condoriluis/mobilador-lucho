package dev.luchodev.mobilador;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.view.MotionEvent;
import android.view.View;

/**
 * Dibuja los controles de un perfil sobre el juego. En modo de edición, además, deja elegirlos y arrastrarlos.
 * Las posiciones del perfil van de 0 a 1 sobre la pantalla entera, no sobre esta vista.
 */
final class VistaTeclas extends View {
    interface Oyente {
        /** Cambió el control elegido. */ void alElegir();
        /** Se tocó un control sin arrastrarlo: se le quiere cambiar la tecla. */ void alTocar(boolean conMouse);
        /** Doble toque en un sitio vacío (de 0 a 1): botón nuevo ahí. */ void alDoble(float x, float y);
        /** Se tocó la × del control elegido. */ void alQuitar();
        void alSoltar();
    }

    Perfil perfil;
    int anchoReal = 1, altoReal = 1;
    boolean editable, mira;
    int teclaMira;
    /** Control elegido (-1: ninguno) y cuál de sus puntos: 0 es el control, 1 en adelante los puntos de una macro. */
    int elegido = -1, punto;
    /** El control elegido está esperando su tecla. */
    boolean esperando;
    Oyente oyente;

    private final Paint relleno = new Paint(Paint.ANTI_ALIAS_FLAG), borde = new Paint(Paint.ANTI_ALIAS_FLAG), letra = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final int[] sitio = new int[2];
    private final float r, rPunto, d;
    private boolean arrastrando, movido, enVacio;
    private float x0, y0, difX, difY, vacioX, vacioY;
    private long vacioCuando;
    private final int holgura;

    VistaTeclas(Context c) {
        super(c);
        d = c.getResources().getDisplayMetrics().density;
        r = 20 * d; rPunto = 13 * d;
        holgura = android.view.ViewConfiguration.get(c).getScaledTouchSlop();
        borde.setStyle(Paint.Style.STROKE);
        letra.setTextAlign(Paint.Align.CENTER); letra.setTypeface(Typeface.DEFAULT_BOLD);
    }

    private float px(float x) { return x * anchoReal - sitio[0]; }
    private float py(float y) { return y * altoReal - sitio[1]; }

    private void ficha(Canvas c, float x, float y, float radio, String texto, boolean marcada) {
        relleno.setColor(marcada ? 0xE61D2A28 : 0xB3111315);
        borde.setColor(marcada ? Ui.ACENTO : 0xCC8DB5AC); borde.setStrokeWidth((marcada ? 2.5f : 1.2f) * d);
        c.drawCircle(x, y, radio, relleno); c.drawCircle(x, y, radio, borde);
        if (texto == null || texto.isEmpty()) return;
        letra.setColor(Ui.TINTA);
        float t = 12 * d; letra.setTextSize(t);
        float ancho = letra.measureText(texto), cabe = radio * 2 - 6 * d;
        if (ancho > cabe) letra.setTextSize(Math.max(7 * d, t * cabe / ancho));
        c.drawText(texto, x, y - (letra.descent() + letra.ascent()) / 2, letra);
    }

    @Override protected void onDraw(Canvas c) {
        if (perfil == null) return;
        getLocationOnScreen(sitio);
        for (int i = 0; i < perfil.controles.size(); i++) {
            Perfil.Control k = perfil.controles.get(i);
            float x = px(k.x), y = py(k.y);
            boolean m = editable && i == elegido;
            switch (k.tipo) {
                case Perfil.PALANCA: {
                    float radio = k.radio * altoReal;
                    relleno.setColor(0x33111315); c.drawCircle(x, y, radio, relleno);
                    borde.setColor(m ? Ui.ACENTO : 0x998DB5AC); borde.setStrokeWidth((m ? 2.5f : 1.2f) * d); c.drawCircle(x, y, radio, borde);
                    float a = Math.max(radio - rPunto - 2 * d, rPunto);
                    ficha(c, x, y - a, rPunto, Teclas.nombre(k.arriba), false); ficha(c, x, y + a, rPunto, Teclas.nombre(k.abajo), false);
                    ficha(c, x - a, y, rPunto, Teclas.nombre(k.izquierda), false); ficha(c, x + a, y, rPunto, Teclas.nombre(k.derecha), false);
                    break;
                }
                case Perfil.MIRA: {
                    boolean viva = mira && !editable;
                    ficha(c, x, y, r * 1.15f, "", m || viva);
                    borde.setColor(viva || m ? Ui.ACENTO : 0xCC8DB5AC); borde.setStrokeWidth(1.2f * d);
                    c.drawLine(x - r * 0.6f, y, x + r * 0.6f, y, borde); c.drawLine(x, y - r * 0.6f, x, y + r * 0.6f, borde);
                    letra.setColor(Ui.TINTA); letra.setTextSize(11 * d);
                    c.drawText("Mira · " + Teclas.nombre(teclaMira), x, y + r * 1.15f + 14 * d, letra);
                    break;
                }
                case Perfil.MACRO: {
                    borde.setColor(0x998DB5AC); borde.setStrokeWidth(1 * d);
                    float ax = x, ay = y;
                    for (float[] q : k.puntos) { float bx = px(q[0]), by = py(q[1]); c.drawLine(ax, ay, bx, by, borde); ax = bx; ay = by; }
                    for (int n = 0; n < k.puntos.size(); n++) ficha(c, px(k.puntos.get(n)[0]), py(k.puntos.get(n)[1]), rPunto, String.valueOf(n + 2), m && punto == n + 1);
                    ficha(c, x, y, r, Teclas.nombre(k.tecla), m && punto == 0);
                    break;
                }
                default: ficha(c, x, y, r, m && esperando ? "…" : Teclas.nombre(k.tecla), m);
            }
        }
        if (editable && elegido >= 0 && elegido < perfil.controles.size()) {
            Perfil.Control k = perfil.controles.get(elegido);
            float x = quitarX(k), y = quitarY(k), b = 4 * d;
            relleno.setColor(0xF21A1D20); c.drawCircle(x, y, 11 * d, relleno);
            borde.setColor(Ui.ALERTA); borde.setStrokeWidth(1.6f * d); c.drawCircle(x, y, 11 * d, borde);
            c.drawLine(x - b, y - b, x + b, y + b, borde); c.drawLine(x - b, y + b, x + b, y - b, borde);
        }
    }

    private float quitarX(Perfil.Control k) { return px(k.x) + r + 6 * d; }
    private float quitarY(Perfil.Control k) { return py(k.y) - r - 6 * d; }

    /** Busca qué hay bajo el dedo; lo último dibujado gana. Deja el resultado en `elegido` y `punto`. */
    private boolean buscar(float x, float y) {
        float margen = 10 * d;
        for (int i = perfil.controles.size() - 1; i >= 0; i--) {
            Perfil.Control k = perfil.controles.get(i);
            if (k.tipo == Perfil.MACRO) for (int n = k.puntos.size() - 1; n >= 0; n--)
                if (Math.hypot(x - px(k.puntos.get(n)[0]), y - py(k.puntos.get(n)[1])) <= rPunto + margen) { elegido = i; punto = n + 1; return true; }
            float radio = k.tipo == Perfil.PALANCA ? Math.max(k.radio * altoReal, r) : r + margen;
            if (Math.hypot(x - px(k.x), y - py(k.y)) <= radio) { elegido = i; punto = 0; return true; }
        }
        return false;
    }

    @Override public boolean onTouchEvent(MotionEvent e) {
        if (!editable || perfil == null) return false;
        // Los demás botones del mouse no arrastran: pueden ser justo la tecla que se quiere asignar.
        if (e.getActionMasked() == MotionEvent.ACTION_DOWN && (e.getButtonState() & ~MotionEvent.BUTTON_PRIMARY) != 0) { arrastrando = false; enVacio = false; return true; }
        getLocationOnScreen(sitio);
        float ex = e.getX(), ey = e.getY();
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN: {
                x0 = ex; y0 = ey; movido = false; enVacio = false;
                if (elegido >= 0 && elegido < perfil.controles.size()) {
                    Perfil.Control k = perfil.controles.get(elegido);
                    if (Math.hypot(ex - quitarX(k), ey - quitarY(k)) <= 18 * d) { arrastrando = false; if (oyente != null) oyente.alQuitar(); return true; }
                }
                int antes = elegido, antesPunto = punto;
                arrastrando = buscar(ex, ey);
                if (arrastrando) {
                    // Se arrastra desde donde se agarró: el control no salta al centro del dedo.
                    Perfil.Control k = perfil.controles.get(elegido);
                    float[] q = punto == 0 ? new float[] { k.x, k.y } : k.puntos.get(punto - 1);
                    difX = px(q[0]) - ex; difY = py(q[1]) - ey;
                } else { enVacio = true; elegido = -1; }
                if (antes != elegido || antesPunto != punto) { if (oyente != null) oyente.alElegir(); invalidate(); }
                return true;
            }
            case MotionEvent.ACTION_MOVE: {
                if (!movido && Math.hypot(ex - x0, ey - y0) < holgura) return true;
                movido = true;
                if (!arrastrando || elegido < 0 || elegido >= perfil.controles.size()) return true;
                Perfil.Control k = perfil.controles.get(elegido);
                float x = Perfil.entre((ex + difX + sitio[0]) / anchoReal, 0, 1), y = Perfil.entre((ey + difY + sitio[1]) / altoReal, 0, 1);
                if (punto == 0) {
                    // Al mover una macro, sus puntos van con ella.
                    for (float[] q : k.puntos) { q[0] = Perfil.entre(q[0] + x - k.x, 0, 1); q[1] = Perfil.entre(q[1] + y - k.y, 0, 1); }
                    k.x = x; k.y = y;
                } else if (punto - 1 < k.puntos.size()) { k.puntos.get(punto - 1)[0] = x; k.puntos.get(punto - 1)[1] = y; }
                invalidate();
                return true;
            }
            case MotionEvent.ACTION_UP: {
                boolean toque = !movido;
                if (arrastrando && oyente != null) { if (toque) oyente.alTocar(e.getToolType(0) == MotionEvent.TOOL_TYPE_MOUSE); else oyente.alSoltar(); }
                if (enVacio && toque) {
                    if (e.getEventTime() - vacioCuando < 400 && Math.hypot(ex - vacioX, ey - vacioY) < 40 * d) {
                        vacioCuando = 0;
                        if (oyente != null) oyente.alDoble(Perfil.entre((ex + sitio[0]) / anchoReal, 0, 1), Perfil.entre((ey + sitio[1]) / altoReal, 0, 1));
                    } else { vacioCuando = e.getEventTime(); vacioX = ex; vacioY = ey; }
                }
                arrastrando = false; enVacio = false;
                return true;
            }
            case MotionEvent.ACTION_CANCEL: arrastrando = false; enVacio = false; return true;
            default: return true;
        }
    }
}
