package dev.luchodev.mobilador;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputFilter;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.List;

/** La pantalla de la app: estado del servicio, pasos para dejarlo listo, perfiles y ajustes. */
public class Principal extends Activity implements Enlace.Oyente {
    private Enlace enlace;
    private LinearLayout cuerpo;
    private String problemaArchivos = "";
    private boolean visible, activando;
    private final rikka.shizuku.Shizuku.OnRequestPermissionResultListener alPermitir = (pedido, resultado) -> {
        if (pedido != SinPc.PEDIDO) return;
        if (resultado == android.content.pm.PackageManager.PERMISSION_GRANTED) activarSinPc(); else decir("Sin ese permiso, Shizuku no puede activar el servicio.");
    };

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        enlace = Enlace.de(this);
        ScrollView s = new ScrollView(this);
        s.setBackgroundColor(Ui.FONDO);
        s.setFillViewport(true);
        cuerpo = Ui.columna(this);
        int p = Ui.dp(this, 16);
        cuerpo.setPadding(p, p, p, Ui.dp(this, 28));
        FrameLayout centro = new FrameLayout(this);
        // En pantallas anchas el contenido no se estira de lado a lado.
        centro.addView(cuerpo, new FrameLayout.LayoutParams(Math.min(getResources().getDisplayMetrics().widthPixels, Ui.dp(this, 560)), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL));
        s.addView(centro);
        setContentView(s);
        // Deja listos los archivos que usa la activación desde la PC.
        new Thread(() -> { final String r = Datos.prepararArchivos(getApplicationContext()); runOnUiThread(() -> { problemaArchivos = r; if (visible) pintar(); }); }).start();
        Datos.llave(this);
        try { rikka.shizuku.Shizuku.addRequestPermissionResultListener(alPermitir); } catch (Throwable t) { /* sin Shizuku no hay nada que escuchar */ }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 1);
    }

    @Override protected void onResume() { super.onResume(); visible = true; enlace.usar(this, this); pintar(); }
    @Override protected void onPause() { visible = false; enlace.dejar(this, this); super.onPause(); }

    @Override protected void onDestroy() { try { rikka.shizuku.Shizuku.removeRequestPermissionResultListener(alPermitir); } catch (Throwable t) { /* nada */ } super.onDestroy(); }

    /** Activa el servicio desde el propio celular, con Shizuku. Cada caso explica el paso que falta. */
    private void activarSinPc() {
        if (activando) return;
        if (!SinPc.instalado(this)) {
            new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert).setTitle("Activar sin PC")
                    .setMessage("1. Instala Shizuku, es gratis.\n2. Ábrela y elige Iniciar mediante depuración inalámbrica.\n3. Vuelve y pulsa Sin PC.\n\nNecesita Android 11 y wifi. Se repite al reiniciar el celular.")
                    .setNegativeButton("Cerrar", null)
                    .setPositiveButton("Buscar Shizuku", (d, w) -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + SinPc.SHIZUKU))); } catch (Exception e) { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + SinPc.SHIZUKU))); } catch (Exception f) { decir("Busca Shizuku en Google Play."); } } }).show();
            return;
        }
        if (!SinPc.enMarcha()) {
            new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert).setTitle("Shizuku no está iniciado")
                    .setMessage("Ábrelo, pulsa Iniciar y vuelve aquí.")
                    .setNegativeButton("Cerrar", null)
                    .setPositiveButton("Abrir Shizuku", (d, w) -> { Intent i = getPackageManager().getLaunchIntentForPackage(SinPc.SHIZUKU); if (i != null) startActivity(i); else decir("Abre Shizuku desde tus apps."); }).show();
            return;
        }
        if (!SinPc.permitido()) { SinPc.pedirPermiso(); return; }
        final String falta = Datos.prepararArchivos(getApplicationContext());
        if (!falta.isEmpty()) { decir(falta); return; }
        activando = true; pintar();
        new Thread(() -> {
            String r;
            try { r = SinPc.activar(); } catch (Throwable t) { r = "No se pudo activar con Shizuku: " + (t.getCause() != null ? t.getCause().getMessage() : t.getMessage()); }
            final String dicho = r;
            runOnUiThread(() -> { activando = false; decir(dicho); if (visible) pintar(); });
        }).start();
    }

    @Override public void alCambiar() { if (visible) pintar(); }
    @Override public void alConectar() {}
    @Override public void alTecla(int codigo) { tomarTecla(codigo); }

    // ---------- elegir una tecla ----------
    private interface ConTecla { void usar(int codigo); }
    private ConTecla esperando;
    private AlertDialog dialogoTecla;

    /** Espera una tecla o un botón del mouse. Sirve con el servicio sin activar: Android también dice qué tecla fue. */
    private void pedirTecla(String para, boolean quitable, ConTecla al) {
        esperando = al;
        if (enlace.conectado) enlace.enviar("CAPTURA");
        AlertDialog.Builder b = new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert).setTitle(para)
                .setMessage("Pulsa una tecla o un botón del mouse.").setNegativeButton("Cancelar", null)
                .setPositiveButton("Clic izquierdo", (d, w) -> tomarTecla(Teclas.CLIC));
        if (quitable) b.setNeutralButton("Sin tecla", (d, w) -> { ConTecla c = esperando; esperando = null; if (c != null) c.usar(0); });
        dialogoTecla = b.create();
        dialogoTecla.setOnKeyListener((d, k, e) -> {
            int codigo = Teclas.de(e); // «Atrás» del propio celular cierra el diálogo; todo lo demás es la tecla elegida
            if (codigo == 0) return false;
            if (e.getAction() == android.view.KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) tomarTecla(codigo);
            return true;
        });
        dialogoTecla.setOnDismissListener(d -> { if (esperando != null) esperando = null; if (enlace.conectado) enlace.enviar("NOCAPTURA"); });
        dialogoTecla.show();
        dialogoTecla.getWindow().getDecorView().setOnGenericMotionListener((w, e) -> { int codigo = Teclas.de(e); if (codigo == 0) return false; tomarTecla(codigo); return true; });
    }

    private void tomarTecla(int codigo) {
        ConTecla c = esperando;
        if (c == null || codigo <= 0) return;
        esperando = null;
        if (dialogoTecla != null) dialogoTecla.dismiss();
        c.usar(codigo);
    }

    /** Un renglón: qué es a la izquierda, su tecla a la derecha. */
    private View filaTecla(String nombre, String detalle, View.OnClickListener alNombre, int codigo, View.OnClickListener alTecla) {
        LinearLayout f = Ui.fila(this);
        LinearLayout t = Ui.columna(this);
        t.setGravity(Gravity.CENTER_VERTICAL); t.setMinimumHeight(Ui.dp(this, 48));
        t.addView(Ui.texto(this, nombre, 15, Ui.TINTA));
        if (detalle != null) t.addView(Ui.texto(this, detalle, 12, Ui.SUAVE));
        if (alNombre != null) t.setOnClickListener(alNombre);
        f.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView b = Ui.boton(this, codigo > 0 ? Teclas.nombre(codigo) : "Elegir", false);
        if (codigo <= 0) b.setTextColor(Ui.ALERTA);
        b.setOnClickListener(alTecla);
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(Ui.dp(this, 132), ViewGroup.LayoutParams.WRAP_CONTENT);
        l.leftMargin = Ui.dp(this, 10);
        f.addView(b, l);
        return f;
    }

    /** Un nombre con su tecla debajo de una sola mirada: dos por renglón. */
    private View celda(String nombre, View.OnClickListener alNombre, int codigo, View.OnClickListener alTecla) {
        LinearLayout f = Ui.fila(this);
        TextView t = Ui.texto(this, nombre, 14, Ui.SUAVE);
        t.setMaxLines(1); t.setEllipsize(android.text.TextUtils.TruncateAt.END); t.setGravity(Gravity.CENTER_VERTICAL); t.setMinHeight(Ui.dp(this, 44));
        if (alNombre != null) t.setOnClickListener(alNombre);
        f.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        f.addView(tecla(codigo, alTecla), new LinearLayout.LayoutParams(Ui.dp(this, 76), ViewGroup.LayoutParams.WRAP_CONTENT));
        return f;
    }
    private TextView tecla(int codigo, View.OnClickListener al) {
        TextView b = Ui.boton(this, codigo > 0 ? Teclas.nombre(codigo) : "Elegir", false);
        b.setTextSize(13); b.setMaxLines(1); b.setPadding(Ui.dp(this, 4), 0, Ui.dp(this, 4), 0);
        b.setAutoSizeTextTypeUniformWithConfiguration(8, 13, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        if (codigo <= 0) b.setTextColor(Ui.ALERTA);
        b.setOnClickListener(al);
        return b;
    }

    private void tarjetaTeclas(final List<Perfil> perfiles, final int elegido) {
        final Perfil q = perfiles.get(elegido);
        LinearLayout t = Ui.tarjeta(this);
        LinearLayout cabeza = Ui.fila(this);
        cabeza.addView(Ui.titulo(this, "Teclas"), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView editar = Ui.boton(this, "Editar en pantalla", false);
        editar.setTextSize(14); editar.setTextColor(Ui.ACENTO);
        editar.setOnClickListener(v -> {
            if (!Settings.canDrawOverlays(this)) { decir("Primero da el permiso."); return; }
            try { startForegroundService(new Intent(this, Servicio.class).setAction(Servicio.EDITAR)); } catch (Exception e) { decir("No se pudo abrir el editor."); }
        });
        cabeza.addView(editar);
        t.addView(cabeza);
        final Runnable guardar = () -> { Datos.guardarPerfiles(this, perfiles); recargar(); };
        LinearLayout par = null;
        LinearLayout deslizadores = Ui.columna(this);
        for (int i = 0; i < q.controles.size(); i++) {
            final Perfil.Control k = q.controles.get(i);
            final String titulo = k.nombre.isEmpty() ? k.nombreTipo() + " " + (i + 1) : k.nombre;
            if (k.tipo == Perfil.PALANCA) {
                LinearLayout f = Ui.fila(this);
                f.addView(Ui.texto(this, titulo, 14, Ui.SUAVE), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1.6f));
                f.addView(tecla(k.arriba, v -> pedirTecla("Arriba", false, c -> { k.arriba = c; guardar.run(); })), Ui.parte(this, 4));
                f.addView(tecla(k.izquierda, v -> pedirTecla("Izquierda", false, c -> { k.izquierda = c; guardar.run(); })), Ui.parte(this, 4));
                f.addView(tecla(k.abajo, v -> pedirTecla("Abajo", false, c -> { k.abajo = c; guardar.run(); })), Ui.parte(this, 4));
                f.addView(tecla(k.derecha, v -> pedirTecla("Derecha", false, c -> { k.derecha = c; guardar.run(); })), Ui.parte(this, 4));
                t.addView(f, Ui.ancho(this, 8));
            } else if (k.tipo == Perfil.MIRA) {
                deslizadores.addView(Ui.barra(this, "Sensibilidad horizontal", 1, 200, k.sx, "", v -> { k.sx = v; Datos.guardarPerfiles(this, perfiles); avisarServicio(); }), Ui.ancho(this, 10));
                deslizadores.addView(Ui.barra(this, "Sensibilidad vertical", 1, 200, k.sy, "", v -> { k.sy = v; Datos.guardarPerfiles(this, perfiles); avisarServicio(); }), Ui.ancho(this, 0));
            } else {
                View c = celda(titulo, v -> pedirNombre("Nombre", k.nombre, n -> { k.nombre = n.length() > 24 ? n.substring(0, 24) : n; guardar.run(); }), k.tecla,
                        v -> pedirTecla(titulo, false, x -> { avisarSiMaestra(x); k.tecla = x; guardar.run(); }));
                if (par == null) { par = Ui.fila(this); t.addView(par, Ui.ancho(this, 6)); par.addView(c, Ui.parte(this, 0)); }
                else { par.addView(c, Ui.parte(this, 14)); par = null; }
            }
        }
        if (par != null) par.addView(new View(this), Ui.parte(this, 14));
        t.addView(deslizadores);
        cuerpo.addView(t, Ui.ancho(this, 12));
    }

    private void avisarSiMaestra(int c) { String uso = Datos.usoMaestra(this, c); if (!uso.isEmpty()) decir(Teclas.nombre(c) + " ya es un atajo: " + uso); }

    private void tarjetaMaestras() {
        LinearLayout t = Ui.tarjeta(this);
        t.addView(Ui.titulo(this, "Atajos y cursor"));
        t.addView(filaTecla("Cambiar entre cursor y mira", null, null, Datos.teclaMira(this), v -> pedirTecla("Cursor o mira", true, c -> { Datos.maestra(this, "teclaMira", c); recargar(); })), Ui.ancho(this, 8));
        t.addView(filaTecla("Activar o pausar", null, null, Datos.teclaMapeo(this), v -> pedirTecla("Activar o pausar", true, c -> { Datos.maestra(this, "teclaMapeo", c); recargar(); })), Ui.ancho(this, 6));
        t.addView(filaTecla("Ver u ocultar teclas", null, null, Datos.teclaVer(this), v -> pedirTecla("Ver u ocultar teclas", true, c -> { Datos.maestra(this, "teclaVer", c); recargar(); })), Ui.ancho(this, 6));
        t.addView(Ui.barra(this, "Velocidad del cursor", 10, 200, Datos.velocidadCursor(this), "", v -> { Datos.velocidadCursor(this, v); avisarServicio(); }), Ui.ancho(this, 12));
        t.addView(Ui.barra(this, "Tamaño del cursor", 16, 56, Datos.tamanoCursor(this), "", v -> { Datos.tamanoCursor(this, v); avisarServicio(); }), Ui.ancho(this, 0));
        t.addView(Ui.barra(this, "Opacidad de las teclas", 20, 100, Datos.opacidad(this), " %", v -> { Datos.opacidad(this, v); avisarServicio(); }), Ui.ancho(this, 0));
        cuerpo.addView(t, Ui.ancho(this, 12));
    }

    private void decir(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }

    private View punto(int color) {
        View v = new View(this);
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL); g.setColor(color);
        v.setBackground(g);
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(Ui.dp(this, 10), Ui.dp(this, 10));
        l.rightMargin = Ui.dp(this, 10);
        v.setLayoutParams(l);
        return v;
    }

    private void pintar() {
        cuerpo.removeAllViews();
        final boolean permiso = Settings.canDrawOverlays(this), conectado = enlace.conectado, enMarcha = Servicio.enMarcha;

        // Cabecera
        LinearLayout cabecera = Ui.fila(this);
        ImageView icono = new ImageView(this);
        icono.setImageResource(getApplicationInfo().icon);
        LinearLayout.LayoutParams li = new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44));
        li.rightMargin = Ui.dp(this, 12);
        cabecera.addView(icono, li);
        LinearLayout nombres = Ui.columna(this);
        TextView marca = Ui.texto(this, "Mobilador USB", 20, Ui.TINTA);
        marca.setTypeface(Typeface.DEFAULT_BOLD);
        nombres.addView(marca);
        nombres.addView(Ui.texto(this, "por luchodev", 13, Ui.SUAVE));
        cabecera.addView(nombres, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        cabecera.addView(punto(conectado ? Ui.ACENTO : Ui.ALERTA));
        cabecera.addView(Ui.texto(this, conectado ? "Listo" : "Sin activar", 14, conectado ? Ui.ACENTO : Ui.ALERTA));
        cuerpo.addView(cabecera);

        // Lo que toca hacer ahora, y nada más: permiso, activar o jugar.
        LinearLayout ahora = Ui.tarjeta(this);
        if (!permiso) {
            ahora.addView(Ui.titulo(this, "Permite mostrar sobre otras apps"));
            TextView dar = Ui.boton(this, "Dar permiso", true);
            dar.setOnClickListener(v -> { try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))); } catch (Exception e) { try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)); } catch (Exception f) { decir("Está en Ajustes, Apps, Mobilador USB."); } } });
            ahora.addView(dar, Ui.ancho(this, 12));
        } else if (!conectado) {
            ahora.addView(Ui.titulo(this, enlace.anticuado ? "App actualizada: activa otra vez" : "Activa el servicio"));
            LinearLayout f = Ui.fila(this);
            TextView sinPc = Ui.boton(this, activando ? "Activando…" : "Sin PC", true), conPc = Ui.boton(this, "Con PC", false);
            sinPc.setEnabled(!activando);
            sinPc.setOnClickListener(v -> activarSinPc());
            conPc.setOnClickListener(v -> new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert).setTitle("Activar con PC")
                    .setMessage("1. Conecta el celular por USB.\n2. En la PC abre Mobilador USB, Teclas y mouse.\n3. Pulsa Activar en el celular.")
                    .setPositiveButton("Entendido", null)
                    .setNeutralButton("Copiar comando", (d, w) -> { ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Mobilador USB", Datos.COMANDO)); decir("Comando copiado"); }).show());
            f.addView(sinPc, Ui.parte(this, 0)); f.addView(conPc, Ui.parte(this, 8));
            ahora.addView(f, Ui.ancho(this, 12));
        } else ahora.addView(Ui.titulo(this, enlace.teclados > 0 && enlace.mouses > 0 ? "Teclado y mouse conectados" : enlace.teclados > 0 ? "Teclado conectado, falta el mouse" : enlace.mouses > 0 ? "Mouse conectado, falta el teclado" : "Conecta tu teclado y mouse"));
        if (!problemaArchivos.isEmpty()) ahora.addView(Ui.texto(this, problemaArchivos, 13, Ui.ALERTA), Ui.ancho(this, 8));
        if (permiso) {
            TextView iniciar = Ui.boton(this, enMarcha ? "Cerrar botón flotante" : "Abrir botón flotante", conectado && !enMarcha);
            iniciar.setOnClickListener(v -> {
                if (Servicio.enMarcha) stopService(new Intent(this, Servicio.class));
                else { try { startForegroundService(new Intent(this, Servicio.class)); } catch (Exception e) { decir("No se pudo iniciar."); } }
                cuerpo.postDelayed(() -> { if (visible) pintar(); }, 400);
            });
            ahora.addView(iniciar, Ui.ancho(this, conectado ? 12 : 8));
        }
        cuerpo.addView(ahora, Ui.ancho(this, 16));

        // Perfiles
        final List<Perfil> perfiles = Datos.perfiles(this);
        final int elegido = Datos.elegido(this);
        LinearLayout tarjeta = Ui.tarjeta(this);
        tarjeta.addView(Ui.titulo(this, "Perfil"));
        LinearLayout pastillas = Ui.fila(this);
        for (int i = 0; i < perfiles.size(); i++) {
            final int n = i;
            TextView b = Ui.boton(this, perfiles.get(i).nombre, false);
            if (i == elegido) { b.setBackground(Ui.caja(0xFF1D2A28, Ui.dp(this, 8), Ui.ACENTO)); b.setTextColor(Ui.ACENTO); b.setTypeface(Typeface.DEFAULT_BOLD); }
            b.setOnClickListener(v -> { Datos.elegir(this, n); recargar(); });
            LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            l.rightMargin = Ui.dp(this, 6);
            pastillas.addView(b, l);
        }
        android.widget.HorizontalScrollView carril = new android.widget.HorizontalScrollView(this);
        carril.setHorizontalScrollBarEnabled(false);
        carril.addView(pastillas);
        tarjeta.addView(carril, Ui.ancho(this, 10));
        LinearLayout acciones = Ui.fila(this);
        TextView nuevo = Ui.boton(this, "Nuevo", false), renombrar = Ui.boton(this, "Renombrar", false), duplicar = Ui.boton(this, "Duplicar", false), eliminar = Ui.boton(this, "Eliminar", false);
        nuevo.setOnClickListener(v -> pedirNombre("Nuevo perfil", "", nombre -> { Perfil q = Perfil.inicial(); q.nombre = nombre; perfiles.add(q); Datos.guardarPerfiles(this, perfiles); Datos.elegir(this, perfiles.size() - 1); recargar(); }));
        renombrar.setOnClickListener(v -> pedirNombre("Renombrar perfil", perfiles.get(elegido).nombre, nombre -> { perfiles.get(elegido).nombre = nombre; Datos.guardarPerfiles(this, perfiles); recargar(); }));
        duplicar.setOnClickListener(v -> { Perfil q = perfiles.get(elegido).copia(); q.nombre = (q.nombre + " (copia)").substring(0, Math.min(40, q.nombre.length() + 8)); perfiles.add(q); Datos.guardarPerfiles(this, perfiles); Datos.elegir(this, perfiles.size() - 1); recargar(); });
        eliminar.setTextColor(perfiles.size() > 1 ? Ui.ALERTA : Ui.SUAVE);
        eliminar.setOnClickListener(v -> {
            if (perfiles.size() <= 1) { decir("Tiene que quedar al menos un perfil."); return; }
            new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert).setTitle("Eliminar " + perfiles.get(elegido).nombre + "").setMessage("No se puede deshacer.")
                    .setNegativeButton("Cancelar", null)
                    .setPositiveButton("Eliminar", (d, w) -> { perfiles.remove(elegido); Datos.guardarPerfiles(this, perfiles); Datos.elegir(this, Math.max(0, elegido - 1)); recargar(); }).show();
        });
        acciones.addView(nuevo, Ui.parte(this, 0)); acciones.addView(renombrar, Ui.parte(this, 6)); acciones.addView(duplicar, Ui.parte(this, 6)); acciones.addView(eliminar, Ui.parte(this, 6));
        for (TextView t : new TextView[] { nuevo, renombrar, duplicar, eliminar }) { t.setTextSize(13); t.setPadding(Ui.dp(this, 4), Ui.dp(this, 8), Ui.dp(this, 4), Ui.dp(this, 8)); }
        tarjeta.addView(acciones, Ui.ancho(this, 10));
        cuerpo.addView(tarjeta, Ui.ancho(this, 12));

        tarjetaTeclas(perfiles, elegido);
        tarjetaMaestras();

        String version = "";
        try { version = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { /* sin versión */ }
        TextView nota = Ui.texto(this, "Algunos juegos pueden suspender cuentas por usar teclado y mouse.\nVersión " + version + ". Usa scrcpy y Shizuku, Apache 2.0.", 12, Ui.SUAVE);
        nota.setGravity(Gravity.CENTER);
        cuerpo.addView(nota, Ui.ancho(this, 16));
    }

    private void avisarServicio() {
        if (Servicio.enMarcha) try { startService(new Intent(this, Servicio.class).setAction(Servicio.RECARGAR)); } catch (Exception e) { /* se enterará al volver a iniciarse */ }
    }

    private void recargar() { avisarServicio(); pintar(); }

    private interface ConNombre { void usar(String nombre); }

    private void pedirNombre(String titulo, String actual, final ConNombre al) {
        final EditText campo = new EditText(this);
        campo.setText(actual); campo.setSingleLine(true); campo.setSelection(campo.getText().length());
        campo.setFilters(new InputFilter[] { new InputFilter.LengthFilter(40) });
        campo.setHint("Nombre del juego");
        FrameLayout caja = new FrameLayout(this);
        int p = Ui.dp(this, 20);
        caja.setPadding(p, Ui.dp(this, 8), p, 0);
        caja.addView(campo);
        new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert).setTitle(titulo).setView(caja)
                .setNegativeButton("Cancelar", null)
                .setPositiveButton("Guardar", (d, w) -> { String n = campo.getText().toString().trim(); if (n.isEmpty()) { decir("Escribe un nombre."); return; } al.usar(n); }).show();
    }
}
