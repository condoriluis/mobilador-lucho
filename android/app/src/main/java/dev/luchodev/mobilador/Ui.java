package dev.luchodev.mobilador;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

/** Piezas de la interfaz: una sola paleta, sobria y oscura, la misma que en la app de PC. */
final class Ui {
    static final int FONDO = 0xFF111315, TARJETA = 0xFF1A1D20, LINEA = 0xFF2A2F34, BOTON = 0xFF23272B, BOTON_PULSADO = 0xFF2E3338,
            TINTA = 0xFFE6E8EA, SUAVE = 0xFFA3AAB1, ACENTO = 0xFF8DB5AC, ACENTO_PULSADO = 0xFF7AA39A, SOBRE_ACENTO = 0xFF10201D, ALERTA = 0xFFDCB27C;

    private Ui() {}

    static int dp(Context c, float v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }

    static GradientDrawable caja(int color, float radio, int borde) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color); g.setCornerRadius(radio);
        if (borde != 0) g.setStroke(1, borde);
        return g;
    }

    static TextView texto(Context c, CharSequence t, float sp, int color) {
        TextView v = new TextView(c);
        v.setText(t); v.setTextSize(sp); v.setTextColor(color); v.setLineSpacing(0, 1.15f);
        return v;
    }

    static TextView titulo(Context c, CharSequence t) {
        TextView v = texto(c, t, 16, TINTA);
        v.setTypeface(Typeface.DEFAULT_BOLD);
        return v;
    }

    /** Un botón: de al menos 44 dp de alto, para acertarle con el dedo. */
    static TextView boton(Context c, CharSequence t, boolean principal) {
        TextView v = texto(c, t, 15, principal ? SOBRE_ACENTO : TINTA);
        if (principal) v.setTypeface(Typeface.DEFAULT_BOLD);
        v.setGravity(Gravity.CENTER);
        v.setMinHeight(dp(c, 44)); v.setMinWidth(dp(c, 44));
        v.setPadding(dp(c, 14), dp(c, 8), dp(c, 14), dp(c, 8));
        float r = dp(c, 8);
        StateListDrawable s = new StateListDrawable();
        s.addState(new int[] { android.R.attr.state_pressed }, caja(principal ? ACENTO_PULSADO : BOTON_PULSADO, r, principal ? 0 : LINEA));
        s.addState(new int[] { -android.R.attr.state_enabled }, caja(TARJETA, r, LINEA));
        s.addState(new int[0], caja(principal ? ACENTO : BOTON, r, principal ? 0 : LINEA));
        v.setBackground(s);
        v.setClickable(true); v.setFocusable(true);
        return v;
    }

    static LinearLayout columna(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.VERTICAL);
        return l;
    }

    static LinearLayout fila(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }

    static LinearLayout tarjeta(Context c) {
        LinearLayout l = columna(c);
        int p = dp(c, 16);
        l.setPadding(p, p, p, p);
        l.setBackground(caja(TARJETA, dp(c, 12), LINEA));
        return l;
    }

    static LinearLayout.LayoutParams ancho(Context c, int arriba) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(c, arriba);
        return p;
    }

    /** Para repartir el ancho de una fila entre varios botones. */
    static LinearLayout.LayoutParams parte(Context c, int izquierda) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        p.leftMargin = dp(c, izquierda);
        return p;
    }

    interface AlMover { void valor(int v); }

    /** Una barra con su nombre y su valor a la vista. */
    static View barra(Context c, final String nombre, final int min, int max, int valor, final String unidad, final AlMover al) {
        LinearLayout l = columna(c);
        final TextView t = texto(c, nombre + ": " + valor + unidad, 14, SUAVE);
        SeekBar s = new SeekBar(c);
        s.setMax(max - min); s.setProgress(Math.max(0, Math.min(max - min, valor - min)));
        s.setMinimumHeight(dp(c, 44));
        s.setProgressTintList(ColorStateList.valueOf(ACENTO)); s.setThumbTintList(ColorStateList.valueOf(ACENTO)); s.setProgressBackgroundTintList(ColorStateList.valueOf(0xFF5B646C));
        s.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar b, int p, boolean delUsuario) {
                t.setText(nombre + ": " + (p + min) + unidad);
                if (delUsuario) al.valor(p + min);
            }
            @Override public void onStartTrackingTouch(SeekBar b) {}
            @Override public void onStopTrackingTouch(SeekBar b) {}
        });
        l.addView(t); l.addView(s, ancho(c, 0));
        return l;
    }
}
