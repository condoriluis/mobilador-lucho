package android.view;
/** Lo justo de Android para compilar el receptor y probarlo en la PC. No va dentro de la app. */
public final class MotionEvent extends InputEvent {
    public static final int TOOL_TYPE_FINGER = 1, ACTION_POINTER_DOWN = 5, ACTION_POINTER_UP = 6, ACTION_POINTER_INDEX_SHIFT = 8;
    public static final class PointerProperties { public int id, toolType; }
    public static final class PointerCoords { public float x, y, pressure, size; }
    public String texto;
    public static MotionEvent obtain(long apoyado, long hora, int accion, int n, PointerProperties[] q, PointerCoords[] p, int meta, int botones,
            float px, float py, int equipo, int bordes, int fuente, int banderas) {
        StringBuilder b = new StringBuilder("e " + apoyado + " " + hora + " " + accion);
        for (int i = 0; i < n; i++) b.append(' ').append(q[i].id).append(':').append(p[i].x).append(':').append(p[i].y);
        MotionEvent e = new MotionEvent(); e.texto = b.toString(); return e;
    }
    public void recycle() { }
}
