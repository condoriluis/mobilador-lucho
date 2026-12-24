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
                    .setMessage("Hace falta la app Shizuku (gratis y de código abierto) y Android 11 o superior.\n\n1. Instala Shizuku desde Google Play.\n2. Ábrela y sigue «Iniciar mediante depuración inalámbrica»: te pide activar las Opciones de desarrollador y emparejar con un código, con el wifi encendido.\n3. Vuelve aquí y pulsa otra vez «Activar sin PC».\n\nHay que iniciar Shizuku de nuevo cada vez que el celular se reinicia.")
                    .setNegativeButton("Cerrar", null)
                    .setPositiveButton("Buscar Shizuku", (d, w) -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + SinPc.SHIZUKU))); } catch (Exception e) { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + SinPc.SHIZUKU))); } catch (Exception f) { decir("Busca «Shizuku» en Google Play."); } } }).show();
            return;
        }
        if (!SinPc.enMarcha()) {
            new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert).setTitle("Shizuku no está iniciado")
                    .setMessage("Abre Shizuku y pulsa «Iniciar» en «Iniciar mediante depuración inalámbrica» (con el wifi encendido). Después vuelve aquí.")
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
                .setMessage("Pulsa en tu teclado la tecla que quieras, o un botón del mouse.").setNegativeButton("Cancelar", null);
        if (quitable) b.setNeutralButton("Sin tecla", (d, w) -> { ConTecla c = esperando; esperando = null; if (c != null) c.usar(0); });
        dialogoTecla = b.create();
        dialogoTecla.setOnKeyListener((d, k, e) -> {
            int codigo = e.getScanCode();
            // «Atrás» del propio celular cierra el diálogo; todo lo demás es la tecla elegida.
            if (codigo <= 0 || (k == android.view.KeyEvent.KEYCODE_BACK && codigo != 1)) return false;
            if (k == android.view.KeyEvent.KEYCODE_VOLUME_UP || k == android.view.KeyEvent.KEYCODE_VOLUME_DOWN || k == android.view.KeyEvent.KEYCODE_POWER) return false;
            if (e.getAction() == android.view.KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) tomarTecla(codigo);
            return true;
        });
        dialogoTecla.setOnDismissListener(d -> { if (esperando != null) esperando = null; if (enlace.conectado) enlace.enviar("NOCAPTURA"); });
        dialogoTecla.show();
        View v = dialogoTecla.getWindow().getDecorView();
        v.setOnGenericMotionListener((w, e) -> {
            if (e.getActionMasked() == android.view.MotionEvent.ACTION_SCROLL) { tomarTecla(e.getAxisValue(android.view.MotionEvent.AXIS_VSCROLL) > 0 ? Teclas.RUEDA_ARRIBA : Teclas.RUEDA_ABAJO); return true; }
            if (e.getActionMasked() != android.view.MotionEvent.ACTION_BUTTON_PRESS) return false;
            switch (e.getActionButton()) { // el clic izquierdo no: hace falta para pulsar «Cancelar»
                case android.view.MotionEvent.BUTTON_SECONDARY: tomarTecla(273); return true;
                case android.view.MotionEvent.BUTTON_TERTIARY: tomarTecla(274); return true;
                case android.view.MotionEvent.BUTTON_BACK: tomarTecla(275); return true;
                case android.view.MotionEvent.BUTTON_FORWARD: tomarTecla(276); return true;
                default: return false;
            }
        });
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

    private void tarjetaTeclas(final List<Perfil> perfiles, final int elegido) {
        final Perfil q = perfiles.get(elegido);
        LinearLayout t = Ui.tarjeta(this);
        t.addView(Ui.titulo(this, "Teclas de «" + q.nombre + "»"));
        t.addView(Ui.texto(this, "Toca una tecla para cambiarla, o su nombre para renombrarla. Dónde toca cada una se acomoda sobre el juego.", 13, Ui.SUAVE), Ui.ancho(this, 4));
        final Runnable guardar = () -> { Datos.guardarPerfiles(this, perfiles); recargar(); };
        for (int i = 0; i < q.controles.size(); i++) {
            final Perfil.Control k = q.controles.get(i);
            final String titulo = k.nombre.isEmpty() ? k.nombreTipo() + " " + (i + 1) : k.nombre;
            final View.OnClickListener renombrar = v -> pedirNombre("Nombre del control", k.nombre, n -> { k.nombre = n.length() > 24 ? n.substring(0, 24) : n; guardar.run(); });
            if (k.tipo == Perfil.TOQUE || k.tipo == Perfil.MACRO)
                t.addView(filaTecla(titulo, k.nombre.isEmpty() ? null : k.nombreTipo(), renombrar, k.tecla, v -> pedirTecla("Tecla para «" + titulo + "»", false, c -> { k.tecla = c; guardar.run(); })), Ui.ancho(this, 6));
            else if (k.tipo == Perfil.PALANCA) {
                t.addView(filaTecla(titulo + ": arriba", null, renombrar, k.arriba, v -> pedirTecla("Arriba", false, c -> { k.arriba = c; guardar.run(); })), Ui.ancho(this, 6));
                t.addView(filaTecla(titulo + ": abajo", null, renombrar, k.abajo, v -> pedirTecla("Abajo", false, c -> { k.abajo = c; guardar.run(); })), Ui.ancho(this, 6));
                t.addView(filaTecla(titulo + ": izquierda", null, renombrar, k.izquierda, v -> pedirTecla("Izquierda", false, c -> { k.izquierda = c; guardar.run(); })), Ui.ancho(this, 6));
                t.addView(filaTecla(titulo + ": derecha", null, renombrar, k.derecha, v -> pedirTecla("Derecha", false, c -> { k.derecha = c; guardar.run(); })), Ui.ancho(this, 6));
            } else if (k.tipo == Perfil.MIRA) {
                t.addView(Ui.barra(this, titulo + ", sensibilidad horizontal", 1, 200, k.sx, "", v -> { k.sx = v; Datos.guardarPerfiles(this, perfiles); avisarServicio(); }), Ui.ancho(this, 10));
                t.addView(Ui.barra(this, titulo + ", sensibilidad vertical", 1, 200, k.sy, "", v -> { k.sy = v; Datos.guardarPerfiles(this, perfiles); avisarServicio(); }), Ui.ancho(this, 4));
            }
        }
        TextView editar = Ui.boton(this, "Añadir o mover teclas en la pantalla", true);
        editar.setOnClickListener(v -> {
            if (!Settings.canDrawOverlays(this)) { decir("Primero da el permiso del paso 1."); return; }
            try { startForegroundService(new Intent(this, Servicio.class).setAction(Servicio.EDITAR)); } catch (Exception e) { decir("No se pudo abrir el editor: " + e.getMessage()); }
        });
        t.addView(editar, Ui.ancho(this, 12));
        cuerpo.addView(t, Ui.ancho(this, 12));
    }

    private void tarjetaMaestras() {
        LinearLayout t = Ui.tarjeta(this);
        t.addView(Ui.titulo(this, "Teclas maestras y cursor"));
        t.addView(Ui.texto(this, "Valen en todos los perfiles y nunca llegan al juego.", 13, Ui.SUAVE), Ui.ancho(this, 4));
        t.addView(filaTecla("Cursor / mira", "Cambia entre el cursor y mover la cámara", null, Datos.teclaMira(this), v -> pedirTecla("Cursor / mira", true, c -> { Datos.maestra(this, "teclaMira", c); recargar(); })), Ui.ancho(this, 8));
        t.addView(filaTecla("Activar / pausar", "Enciende y apaga todas las teclas", null, Datos.teclaMapeo(this), v -> pedirTecla("Activar / pausar las teclas", true, c -> { Datos.maestra(this, "teclaMapeo", c); recargar(); })), Ui.ancho(this, 6));
        t.addView(filaTecla("Ver / ocultar", "Muestra u oculta las teclas sobre el juego", null, Datos.teclaVer(this), v -> pedirTecla("Ver / ocultar las teclas", true, c -> { Datos.maestra(this, "teclaVer", c); recargar(); })), Ui.ancho(this, 6));
        t.addView(Ui.barra(this, "Velocidad del cursor", 10, 200, Datos.velocidadCursor(this), "", v -> { Datos.velocidadCursor(this, v); avisarServicio(); }), Ui.ancho(this, 12));
        t.addView(Ui.barra(this, "Tamaño del cursor", 16, 56, Datos.tamanoCursor(this), "", v -> { Datos.tamanoCursor(this, v); avisarServicio(); }), Ui.ancho(this, 4));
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

    private View paso(String numero, String titulo, String detalle, boolean hecho) {
        LinearLayout f = Ui.fila(this);
        f.setGravity(Gravity.TOP);
        TextView n = Ui.texto(this, hecho ? "✓" : numero, 13, hecho ? Ui.SOBRE_ACENTO : Ui.TINTA);
        n.setGravity(Gravity.CENTER); n.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL); g.setColor(hecho ? Ui.ACENTO : Ui.BOTON);
        n.setBackground(g);
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(Ui.dp(this, 26), Ui.dp(this, 26));
        l.rightMargin = Ui.dp(this, 12);
        f.addView(n, l);
        LinearLayout c = Ui.columna(this);
        c.addView(Ui.texto(this, titulo, 15, Ui.TINTA));
        if (detalle != null) c.addView(Ui.texto(this, detalle, 13, Ui.SUAVE));
        f.addView(c, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        return f;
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
        nombres.addView(Ui.texto(this, "por luchodev · teclado y mouse para tus juegos", 13, Ui.SUAVE));
        cabecera.addView(nombres);
        cuerpo.addView(cabecera);

        // Estado y pasos
        LinearLayout estado = Ui.tarjeta(this);
        LinearLayout linea = Ui.fila(this);
        linea.addView(punto(conectado ? Ui.ACENTO : Ui.ALERTA));
        linea.addView(Ui.titulo(this, conectado ? "Servicio activo" : enlace.anticuado ? "Activa el servicio otra vez" : "Servicio sin activar"));
        estado.addView(linea);
        if (conectado) {
            estado.addView(Ui.texto(this, "Teclado: " + (enlace.teclados > 0 ? "conectado" : "no hay") + "   ·   Mouse: " + (enlace.mouses > 0 ? "conectado" : "no hay"), 14, Ui.SUAVE), Ui.ancho(this, 6));
            if (enlace.teclados == 0 && enlace.mouses == 0)
                estado.addView(Ui.texto(this, "Conecta un teclado y un mouse al celular (cable OTG o Bluetooth), o usa los de la PC con Mobilador USB en modo «App de teclas».", 13, Ui.SUAVE), Ui.ancho(this, 6));
        } else {
            estado.addView(Ui.texto(this, enlace.anticuado ? "La app se actualizó y en el celular sigue el servicio anterior. Repite el paso 2 para usar el nuevo." : "El servicio es lo que convierte tus teclas en toques. Android solo deja arrancarlo con permisos de depuración, y hay que repetirlo cada vez que el celular se reinicia.", 13, Ui.SUAVE), Ui.ancho(this, 6));
        }
        if (!problemaArchivos.isEmpty()) {
            TextView aviso = Ui.texto(this, problemaArchivos, 13, Ui.ALERTA);
            estado.addView(aviso, Ui.ancho(this, 8));
        }
        cuerpo.addView(estado, Ui.ancho(this, 16));

        LinearLayout pasos = Ui.tarjeta(this);
        pasos.addView(Ui.titulo(this, "Para dejarlo listo"));
        pasos.addView(paso("1", "Permite mostrar sobre otras apps", permiso ? null : "Hace falta para dibujar las teclas encima del juego.", permiso), Ui.ancho(this, 12));
        if (!permiso) {
            TextView dar = Ui.boton(this, "Dar permiso", true);
            dar.setOnClickListener(v -> { try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))); } catch (Exception e) { try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)); } catch (Exception f) { decir("Búscalo en Ajustes › Apps › Mobilador USB › Mostrar sobre otras apps."); } } });
            pasos.addView(dar, Ui.ancho(this, 8));
        }
        pasos.addView(paso("2", "Activa el servicio", conectado ? null : "Sin PC: con la app Shizuku y la depuración inalámbrica (Android 11 o superior). Con PC: conecta el celular por USB y, en Mobilador USB para PC, pulsa «Activar en el celular».", conectado), Ui.ancho(this, 14));
        if (!conectado) {
            TextView sinPc = Ui.boton(this, activando ? "Activando…" : "Activar sin PC", true);
            sinPc.setEnabled(!activando);
            sinPc.setOnClickListener(v -> activarSinPc());
            pasos.addView(sinPc, Ui.ancho(this, 8));
            TextView copiar = Ui.boton(this, "Copiar el comando (para hacerlo a mano)", false);
            copiar.setOnClickListener(v -> { ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Activar Mobilador USB", Datos.COMANDO)); decir("Comando copiado."); });
            pasos.addView(copiar, Ui.ancho(this, 8));
        }
        pasos.addView(paso("3", "Inicia el botón flotante y abre tu juego", "Desde el botón flotante activas las teclas y las acomodas sobre los botones del juego.", enMarcha), Ui.ancho(this, 14));
        TextView iniciar = Ui.boton(this, enMarcha ? "Detener el botón flotante" : "Iniciar el botón flotante", !enMarcha);
        iniciar.setEnabled(permiso || enMarcha);
        if (!permiso && !enMarcha) iniciar.setTextColor(Ui.SUAVE);
        iniciar.setOnClickListener(v -> {
            if (Servicio.enMarcha) stopService(new Intent(this, Servicio.class));
            else { try { startForegroundService(new Intent(this, Servicio.class)); } catch (Exception e) { decir("No se pudo iniciar: " + e.getMessage()); } }
            cuerpo.postDelayed(() -> { if (visible) pintar(); }, 400);
        });
        pasos.addView(iniciar, Ui.ancho(this, 10));
        cuerpo.addView(pasos, Ui.ancho(this, 12));

        // Perfiles
        final List<Perfil> perfiles = Datos.perfiles(this);
        final int elegido = Datos.elegido(this);
        LinearLayout tarjeta = Ui.tarjeta(this);
        tarjeta.addView(Ui.titulo(this, "Perfil de teclas"));
        tarjeta.addView(Ui.texto(this, "Un perfil por juego.", 13, Ui.SUAVE), Ui.ancho(this, 4));
        for (int i = 0; i < perfiles.size(); i++) {
            final int n = i;
            Perfil q = perfiles.get(i);
            TextView b = Ui.boton(this, q.nombre + "   ·   " + q.controles.size() + " controles", false);
            b.setGravity(Gravity.CENTER_VERTICAL | Gravity.LEFT);
            if (i == elegido) { b.setBackground(Ui.caja(0xFF1D2A28, Ui.dp(this, 8), Ui.ACENTO)); b.setTypeface(Typeface.DEFAULT_BOLD); }
            b.setOnClickListener(v -> { Datos.elegir(this, n); recargar(); });
            tarjeta.addView(b, Ui.ancho(this, i == 0 ? 10 : 6));
        }
        LinearLayout acciones = Ui.fila(this);
        TextView nuevo = Ui.boton(this, "Nuevo", false), renombrar = Ui.boton(this, "Renombrar", false), duplicar = Ui.boton(this, "Duplicar", false), eliminar = Ui.boton(this, "Eliminar", false);
        nuevo.setOnClickListener(v -> pedirNombre("Nuevo perfil", "", nombre -> { Perfil q = Perfil.inicial(); q.nombre = nombre; perfiles.add(q); Datos.guardarPerfiles(this, perfiles); Datos.elegir(this, perfiles.size() - 1); recargar(); }));
        renombrar.setOnClickListener(v -> pedirNombre("Renombrar perfil", perfiles.get(elegido).nombre, nombre -> { perfiles.get(elegido).nombre = nombre; Datos.guardarPerfiles(this, perfiles); recargar(); }));
        duplicar.setOnClickListener(v -> { Perfil q = perfiles.get(elegido).copia(); q.nombre = (q.nombre + " (copia)").substring(0, Math.min(40, q.nombre.length() + 8)); perfiles.add(q); Datos.guardarPerfiles(this, perfiles); Datos.elegir(this, perfiles.size() - 1); recargar(); });
        eliminar.setTextColor(perfiles.size() > 1 ? Ui.ALERTA : Ui.SUAVE);
        eliminar.setOnClickListener(v -> {
            if (perfiles.size() <= 1) { decir("Tiene que quedar al menos un perfil."); return; }
            new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert).setTitle("Eliminar «" + perfiles.get(elegido).nombre + "»").setMessage("Se borran sus teclas. No se puede deshacer.")
                    .setNegativeButton("Cancelar", null)
                    .setPositiveButton("Eliminar", (d, w) -> { perfiles.remove(elegido); Datos.guardarPerfiles(this, perfiles); Datos.elegir(this, Math.max(0, elegido - 1)); recargar(); }).show();
        });
        acciones.addView(nuevo, Ui.parte(this, 0)); acciones.addView(renombrar, Ui.parte(this, 6)); acciones.addView(duplicar, Ui.parte(this, 6)); acciones.addView(eliminar, Ui.parte(this, 6));
        for (TextView t : new TextView[] { nuevo, renombrar, duplicar, eliminar }) { t.setTextSize(13); t.setPadding(Ui.dp(this, 4), Ui.dp(this, 8), Ui.dp(this, 4), Ui.dp(this, 8)); }
        tarjeta.addView(acciones, Ui.ancho(this, 10));
        cuerpo.addView(tarjeta, Ui.ancho(this, 12));

        tarjetaTeclas(perfiles, elegido);
        tarjetaMaestras();

        // Ajustes
        LinearLayout ajustes = Ui.tarjeta(this);
        ajustes.addView(Ui.titulo(this, "Teclas sobre el juego"));
        final boolean ver = Datos.verTeclas(this);
        TextView mostrar = Ui.boton(this, ver ? "Se muestran mientras juegas" : "Ocultas mientras juegas", false);
        mostrar.setOnClickListener(v -> { Datos.verTeclas(this, !ver); recargar(); });
        ajustes.addView(mostrar, Ui.ancho(this, 10));
        ajustes.addView(Ui.barra(this, "Opacidad", 20, 100, Datos.opacidad(this), " %", v -> { Datos.opacidad(this, v); avisarServicio(); }), Ui.ancho(this, 10));
        cuerpo.addView(ajustes, Ui.ancho(this, 12));

        TextView nota = Ui.texto(this, "Algunos juegos no permiten jugar con teclado y mouse y pueden suspender la cuenta. Úsalo bajo tu responsabilidad.", 12, Ui.SUAVE);
        cuerpo.addView(nota, Ui.ancho(this, 16));
        String version = "";
        try { version = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { /* sin versión */ }
        cuerpo.addView(Ui.texto(this, "Versión " + version + " · usa scrcpy-server (Apache 2.0) para simular los toques.", 12, Ui.SUAVE), Ui.ancho(this, 6));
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
