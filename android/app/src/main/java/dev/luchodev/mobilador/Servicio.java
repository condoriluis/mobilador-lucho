package dev.luchodev.mobilador;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.graphics.RectF;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.List;

/**
 * Lo que se ve sobre el juego: el botón flotante con su menú, las teclas dibujadas y el editor.
 * También le cuenta al servicio de teclas qué perfil usar, el tamaño de la pantalla y cuándo mapear.
 */
public class Servicio extends Service implements Enlace.Oyente {
    static final String CERRAR = "dev.luchodev.mobilador.CERRAR", RECARGAR = "dev.luchodev.mobilador.RECARGAR", EDITAR = "dev.luchodev.mobilador.EDITAR";
    /** Android 12 o superior no deja pasar toques bajo una capa ajena más opaca que 80 %. Se deja un margen. */
    private static final float OPACIDAD_CAPA = 0.78f;
    static volatile boolean enMarcha;

    private WindowManager ventanas;
    private Enlace enlace;
    private Flotante boton;
    private LinearLayout menu;
    private VistaTeclas teclas, mapa;
    private Cursor cursor;
    private FrameLayout capa, editor;
    private View barra;
    private LinearLayout panel;
    private ScrollView cajaPanel;
    private WindowManager.LayoutParams lugarBoton, lugarMenu, lugarCapa, lugarEditor;
    private boolean puestoBoton, puestoMenu, puestaCapa, puestoEditor, quiereActivo, creado;
    private Perfil perfil, borrador;
    private int indice, ancho = 1, alto = 1;
    private interface AlCapturar { void tecla(int codigo); }
    private AlCapturar esperando;
    private DisplayManager.DisplayListener oyentePantalla;

    @Override public IBinder onBind(Intent i) { return null; }

    // ---------- vida del servicio ----------
    @Override public void onCreate() {
        super.onCreate();
        try { avisoFijo(); } catch (Exception e) { stopSelf(); return; }
        if (!Settings.canDrawOverlays(this)) { stopSelf(); return; }
        ventanas = (WindowManager) getSystemService(WINDOW_SERVICE);
        cargar(); medir();
        crearVentanas();
        oyentePantalla = new DisplayManager.DisplayListener() {
            @Override public void onDisplayAdded(int id) {}
            @Override public void onDisplayRemoved(int id) {}
            @Override public void onDisplayChanged(int id) { alGirar(); }
        };
        ((DisplayManager) getSystemService(DISPLAY_SERVICE)).registerDisplayListener(oyentePantalla, null);
        enlace = Enlace.de(this);
        enlace.usar(this, this);
        creado = true; enMarcha = true;
        poner(boton, lugarBoton); puestoBoton = true;
        if (enlace.conectado) alConectar();
        refrescar();
    }

    @Override public int onStartCommand(Intent i, int banderas, int id) {
        if (!creado) { stopSelf(); return START_NOT_STICKY; }
        String accion = i == null ? null : i.getAction();
        if (CERRAR.equals(accion)) { stopSelf(); return START_NOT_STICKY; }
        if (RECARGAR.equals(accion) && borrador == null) { cargar(); sincronizar(); refrescar(); }
        if (EDITAR.equals(accion)) editar();
        return START_STICKY;
    }

    @Override public void onDestroy() {
        enMarcha = false;
        if (creado) {
            enlace.enviar("NOCAPTURA\nACTIVO 0");
            enlace.dejar(this, this);
            ((DisplayManager) getSystemService(DISPLAY_SERVICE)).unregisterDisplayListener(oyentePantalla);
            if (puestoMenu) quitar(menu);
            if (puestaCapa) quitar(capa);
            if (puestoEditor) quitar(editor);
            if (puestoBoton) quitar(boton);
        }
        super.onDestroy();
    }

    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); if (creado) alGirar(); }

    private void avisoFijo() {
        NotificationManager avisos = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel canal = new NotificationChannel("estado", "Mobilador en marcha", NotificationManager.IMPORTANCE_LOW);
        canal.setShowBadge(false);
        avisos.createNotificationChannel(canal);
        int inmutable = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent abrir = PendingIntent.getActivity(this, 0, new Intent(this, Principal.class), inmutable);
        PendingIntent cerrar = PendingIntent.getService(this, 1, new Intent(this, Servicio.class).setAction(CERRAR), inmutable);
        Notification n = new Notification.Builder(this, "estado")
                .setSmallIcon(getApplicationInfo().icon)
                .setContentTitle("Mobilador USB en marcha")
                .setContentText("Toca el botón flotante para activar o editar las teclas.")
                .setContentIntent(abrir).setOngoing(true)
                .addAction(new Notification.Action.Builder(null, "Cerrar", cerrar).build())
                .build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(1, n);
    }

    // ---------- datos y pantalla ----------
    private void cargar() {
        List<Perfil> todos = Datos.perfiles(this);
        indice = Datos.elegido(this);
        perfil = todos.get(indice);
    }

    private void medir() {
        Point p = new Point();
        ventanas.getDefaultDisplay().getRealSize(p);
        ancho = Math.max(1, p.x); alto = Math.max(1, p.y);
    }

    private void alGirar() {
        int a = ancho, b = alto;
        medir();
        if (a == ancho && b == alto) return;
        enlace.enviar("PANTALLA " + ancho + " " + alto);
        for (WindowManager.LayoutParams l : new WindowManager.LayoutParams[] { lugarCapa, lugarEditor }) { l.width = ancho; l.height = alto; }
        lugarBoton.x = Math.max(0, Math.min(ancho - lugarBoton.width, lugarBoton.x * ancho / a));
        lugarBoton.y = Math.max(0, Math.min(alto - lugarBoton.height, lugarBoton.y * alto / b));
        cerrarMenu();
        if (puestoBoton) actualizar(boton, lugarBoton);
        if (puestaCapa) actualizar(capa, lugarCapa);
        if (puestoEditor) { ponerBarra(); actualizar(editor, lugarEditor); mapa.anchoReal = ancho; mapa.altoReal = alto; pintarPanel(); mapa.invalidate(); }
        refrescar();
    }

    /** Le cuenta al servicio de teclas todo lo que necesita. Se repite cada vez que se conecta. */
    private void sincronizar() {
        enlace.enviar("PANTALLA " + ancho + " " + alto + "\n" + Datos.ordenes(this) + perfil.ordenes() + "ACTIVO " + (quiereActivo && borrador == null ? 1 : 0));
    }

    @Override public void alConectar() { esperando = null; sincronizar(); }
    @Override public void alCambiar() { if (!enlace.conectado) esperando = null; refrescar(); if (borrador != null && esperando == null) pintarPanel(); }
    @Override public void alCursor(float x, float y, int estado) { cursor.mover(x, y, estado); }
    @Override public void alPedido(String cual) {
        if (borrador != null) return; // mientras se edita no se activa nada
        if ("MAPEO".equals(cual)) activar(!enlace.activo);
        else if ("VER".equals(cual)) { Datos.verTeclas(this, !Datos.verTeclas(this)); refrescar(); }
    }
    @Override public void alTecla(int codigo) {
        AlCapturar a = esperando;
        esperando = null;
        if (a != null && codigo > 0) a.tecla(codigo);
        if (borrador != null) { pintarPanel(); mapa.invalidate(); }
    }

    // ---------- ventanas ----------
    private WindowManager.LayoutParams lugar(int w, int h, int banderas) {
        WindowManager.LayoutParams l = new WindowManager.LayoutParams(w, h, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                banderas | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT);
        l.gravity = Gravity.TOP | Gravity.LEFT;
        if (Build.VERSION.SDK_INT >= 28) l.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        // La pantalla entera, sin descontar las barras de Android: si no, las teclas se dibujarían corridas.
        if (Build.VERSION.SDK_INT >= 30) { l.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS; l.setFitInsetsTypes(0); }
        return l;
    }
    private void poner(View v, WindowManager.LayoutParams l) { try { ventanas.addView(v, l); } catch (Exception e) { /* sin permiso de superposición */ } }
    private void quitar(View v) { try { ventanas.removeViewImmediate(v); } catch (Exception e) { /* ya no estaba */ } }
    private void actualizar(View v, WindowManager.LayoutParams l) { try { ventanas.updateViewLayout(v, l); } catch (Exception e) { /* ya no estaba */ } }

    private void crearVentanas() {
        int t = Ui.dp(this, 46);
        boton = new Flotante(this);
        lugarBoton = lugar(t, t, 0);
        lugarBoton.x = ancho - t - Ui.dp(this, 10); lugarBoton.y = Math.round(alto * 0.22f);

        // Las teclas y el cursor propio, mientras se juega: no reciben toques. Van en una sola ventana porque Android suma
        // la opacidad de todas las que haya encima del punto que se toca.
        capa = new FrameLayout(this);
        teclas = new VistaTeclas(this);
        cursor = new Cursor(this);
        capa.addView(teclas, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        capa.addView(cursor, new FrameLayout.LayoutParams(1, 1));
        lugarCapa = lugar(ancho, alto, WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);

        editor = new FrameLayout(this);
        editor.setBackgroundColor(0x55000000);
        mapa = new VistaTeclas(this);
        mapa.editable = true;
        mapa.oyente = new VistaTeclas.Oyente() {
            @Override public void alElegir() { soltarCaptura(); pintarPanel(); }
            @Override public void alMover() {}
        };
        editor.addView(mapa, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        ponerBarra();
        panel = Ui.columna(this);
        int p = Ui.dp(this, 12);
        panel.setPadding(p, p, p, p);
        cajaPanel = new ScrollView(this);
        cajaPanel.setBackground(Ui.caja(0xF21A1D20, Ui.dp(this, 12), Ui.LINEA));
        cajaPanel.addView(panel);
        editor.addView(cajaPanel);
        lugarEditor = lugar(ancho, alto, WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);
    }

    /** Pone y quita cada cosa según el estado. Se llama después de cualquier cambio. */
    private void refrescar() {
        if (!creado) return;
        boolean editando = borrador != null;
        boolean activo = enlace.conectado && enlace.activo;
        boton.activo = activo; boton.invalidate();
        boolean verBoton = !editando;
        if (verBoton != puestoBoton) { if (verBoton) poner(boton, lugarBoton); else quitar(boton); puestoBoton = verBoton; }
        boolean verCapa = activo && !editando; // aunque las teclas estén ocultas, el cursor se ve
        teclas.perfil = perfil; teclas.anchoReal = ancho; teclas.altoReal = alto; teclas.mira = enlace.mira; teclas.teclaMira = Datos.teclaMira(this);
        teclas.setVisibility(Datos.verTeclas(this) ? View.VISIBLE : View.GONE);
        teclas.setAlpha(Datos.opacidad(this) / 100f);
        lugarCapa.alpha = OPACIDAD_CAPA;
        if (verCapa && !puestaCapa) poner(capa, lugarCapa); else if (!verCapa && puestaCapa) quitar(capa); else if (verCapa) actualizar(capa, lugarCapa);
        puestaCapa = verCapa;
        teclas.invalidate();
        cursor.ajustar(); cursor.mover(enlace.cursorX, enlace.cursorY, enlace.cursorEstado);
        if (puestoMenu) { cerrarMenu(); }
    }

    private void decir(String texto) { Toast.makeText(getApplicationContext(), texto, Toast.LENGTH_LONG).show(); }

    // ---------- menú del botón flotante ----------
    private TextView opcion(String texto, View.OnClickListener al) {
        TextView b = Ui.boton(this, texto, false);
        b.setOnClickListener(al);
        return b;
    }

    private void abrirMenu() {
        cerrarMenu();
        menu = Ui.columna(this);
        int p = Ui.dp(this, 10);
        menu.setPadding(p, p, p, p);
        menu.setBackground(Ui.caja(0xF21A1D20, Ui.dp(this, 12), Ui.LINEA));
        String estado = enlace.anticuado ? "La app se actualizó.\nActiva el servicio otra vez." : !enlace.conectado ? "Servicio sin activar.\nActívalo desde la app."
                : "Teclado: " + (enlace.teclados > 0 ? "conectado" : "no hay") + "\nMouse: " + (enlace.mouses > 0 ? "conectado" : "no hay");
        TextView t = Ui.texto(this, perfil.nombre + "\n" + estado, 13, Ui.SUAVE);
        menu.addView(t);
        final boolean activo = enlace.conectado && enlace.activo;
        menu.addView(opcion(activo ? "Pausar teclas" : "Activar teclas", v -> { cerrarMenu(); activar(!activo); }), Ui.ancho(this, 8));
        menu.addView(opcion("Editar teclas", v -> { cerrarMenu(); editar(); }), Ui.ancho(this, 6));
        final boolean ver = Datos.verTeclas(this);
        menu.addView(opcion(ver ? "Ocultar teclas" : "Mostrar teclas", v -> { Datos.verTeclas(this, !ver); cerrarMenu(); refrescar(); }), Ui.ancho(this, 6));
        menu.addView(opcion("Cerrar Mobilador", v -> stopSelf()), Ui.ancho(this, 6));
        menu.setOnTouchListener((v, e) -> { if (e.getActionMasked() == MotionEvent.ACTION_OUTSIDE) cerrarMenu(); return false; });
        int w = Ui.dp(this, 210);
        lugarMenu = lugar(w, ViewGroup.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH);
        boolean aLaDerecha = lugarBoton.x + lugarBoton.width / 2 > ancho / 2;
        lugarMenu.x = aLaDerecha ? Math.max(0, lugarBoton.x - w - Ui.dp(this, 8)) : lugarBoton.x + lugarBoton.width + Ui.dp(this, 8);
        lugarMenu.y = Math.max(0, Math.min(alto - Ui.dp(this, 290), lugarBoton.y));
        poner(menu, lugarMenu);
        puestoMenu = true;
    }

    private void cerrarMenu() { if (puestoMenu) { quitar(menu); puestoMenu = false; } }

    private void activar(boolean si) {
        if (si && !enlace.conectado) { decir("Primero activa el servicio: abre Mobilador USB y sigue el paso 2."); return; }
        if (si && enlace.teclados == 0 && enlace.mouses == 0) decir("Aún no hay teclado ni mouse conectados al celular.");
        quiereActivo = si;
        enlace.enviar("ACTIVO " + (si ? 1 : 0));
        int m = Datos.teclaMira(this);
        if (si) decir("Teclas activas." + (m > 0 ? " " + Teclas.nombre(m) + " cambia entre el cursor y la mira." : ""));
    }

    // ---------- editor ----------
    private void editar() {
        if (borrador != null) return;
        cargar();
        borrador = perfil.copia();
        cerrarMenu(); ponerBarra();
        enlace.enviar("ACTIVO 0"); // mientras se edita no se mapea nada
        mapa.perfil = borrador; mapa.anchoReal = ancho; mapa.altoReal = alto; mapa.elegido = -1; mapa.teclaMira = Datos.teclaMira(this);
        pintarPanel();
        refrescar();
        poner(editor, lugarEditor); puestoEditor = true;
    }

    private void cerrarEditor(boolean guardar) {
        if (borrador == null) return;
        soltarCaptura();
        if (guardar) {
            List<Perfil> todos = Datos.perfiles(this);
            if (indice >= 0 && indice < todos.size()) { todos.set(indice, borrador); Datos.guardarPerfiles(this, todos); }
            perfil = borrador;
        }
        borrador = null;
        quitar(editor); puestoEditor = false;
        sincronizar();
        refrescar();
        if (guardar) { decir("Teclas guardadas."); enlace.avisar(); }
    }

    /** En horizontal caben todos los botones del editor en un renglón, y queda más sitio para el panel. */
    private boolean unRenglon() { return ancho > alto && ancho >= Ui.dp(this, 660); }
    private void ponerBarra() {
        if (barra != null) editor.removeView(barra);
        barra = barraEditor();
        editor.addView(barra, 1, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.CENTER_HORIZONTAL));
    }

    private void soltarCaptura() { if (esperando != null) { esperando = null; enlace.enviar("NOCAPTURA"); } }

    private void anadir(int tipo) {
        if (borrador.controles.size() >= Perfil.MAX_CONTROLES) return;
        if (tipo == Perfil.MIRA && borrador.tieneMira()) { decir("Este perfil ya tiene una mira."); return; }
        Perfil.Control k = new Perfil.Control();
        k.tipo = tipo;
        // Cada control nuevo aparece un poco corrido, para que no queden uno encima del otro.
        float corrimiento = (borrador.controles.size() % 5) * 0.04f;
        k.x = 0.40f + corrimiento; k.y = 0.45f + corrimiento;
        if (tipo == Perfil.PALANCA) { k.x = 0.18f; k.y = 0.68f; }
        if (tipo == Perfil.MACRO) k.puntos.add(new float[] { Perfil.entre(k.x + 0.07f, 0, 1), k.y });
        borrador.controles.add(k);
        mapa.elegido = borrador.controles.size() - 1; mapa.punto = 0;
        soltarCaptura(); pintarPanel(); mapa.invalidate();
    }

    /**
     * La barra del editor, en dos renglones para que quepa también con el celular en vertical: arriba Cancelar y
     * Guardar, siempre a la vista (sin ellos no habría forma de salir del editor); abajo, lo que se puede añadir.
     */
    private View barraEditor() {
        int p = Ui.dp(this, 6);
        LinearLayout salir = Ui.fila(this);
        TextView cancelar = opcion("Cancelar", v -> cerrarEditor(false));
        TextView guardar = Ui.boton(this, "Guardar", true);
        guardar.setOnClickListener(v -> cerrarEditor(true));
        salir.addView(cancelar, new LinearLayout.LayoutParams(Ui.dp(this, 120), ViewGroup.LayoutParams.WRAP_CONTENT));
        LinearLayout.LayoutParams g = new LinearLayout.LayoutParams(Ui.dp(this, 120), ViewGroup.LayoutParams.WRAP_CONTENT);
        g.leftMargin = p;
        salir.addView(guardar, g);

        LinearLayout anadir = Ui.fila(this);
        String[] nombres = { "+ Botón", "+ Palanca", "+ Mira", "+ Macro" };
        final int[] tipos = { Perfil.TOQUE, Perfil.PALANCA, Perfil.MIRA, Perfil.MACRO };
        for (int i = 0; i < nombres.length; i++) {
            final int tipo = tipos[i];
            TextView t = opcion(nombres[i], v -> anadir(tipo));
            t.setTextSize(13); t.setPadding(Ui.dp(this, 9), Ui.dp(this, 8), Ui.dp(this, 9), Ui.dp(this, 8));
            LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            l.leftMargin = i == 0 ? 0 : p;
            anadir.addView(t, l);
        }
        // Si aun así no cupiera (letra muy grande), el renglón se desliza.
        android.widget.HorizontalScrollView deslizable = new android.widget.HorizontalScrollView(this);
        deslizable.setHorizontalScrollBarEnabled(false);
        deslizable.addView(anadir);

        boolean uno = unRenglon();
        LinearLayout b = uno ? Ui.fila(this) : Ui.columna(this);
        if (!uno) b.setGravity(Gravity.CENTER_HORIZONTAL);
        b.setPadding(p, p, p, p);
        b.setBackground(Ui.caja(0xF21A1D20, Ui.dp(this, 12), Ui.LINEA));
        b.addView(salir, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        LinearLayout.LayoutParams abajo = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        if (uno) abajo.leftMargin = Ui.dp(this, 14); else abajo.topMargin = p;
        b.addView(deslizable, abajo);
        FrameLayout marco = new FrameLayout(this);
        int m = Ui.dp(this, 8);
        marco.setPadding(m, Ui.dp(this, uno ? 8 : 28), m, 0); // por debajo de la barra de estado y de la cámara
        marco.addView(b);
        return marco;
    }

    /** Un botón que espera la siguiente tecla (o botón del mouse) y la entrega. */
    private View botonTecla(final String nombre, int codigo, final AlCapturar al) {
        final TextView b = opcion(nombre + ": " + Teclas.nombre(codigo), null);
        b.setOnClickListener(v -> {
            if (esperando != null) { soltarCaptura(); pintarPanel(); return; }
            if (!enlace.conectado) { decir("Para elegir teclas, activa primero el servicio (paso 2 de la app)."); return; }
            if (enlace.teclados == 0 && enlace.mouses == 0) { decir("Conecta un teclado o un mouse al celular para elegir la tecla."); return; }
            esperando = al;
            enlace.enviar("CAPTURA");
            b.setText("Pulsa una tecla o un botón del mouse…");
            b.setTextColor(Ui.ACENTO);
        });
        return b;
    }

    private View conmutador(final String texto, final Runnable al) { return opcion(texto, v -> { al.run(); pintarPanel(); mapa.invalidate(); }); }

    private void pintarPanel() {
        if (borrador == null) return;
        panel.removeAllViews();
        final int i = mapa.elegido;
        final Perfil.Control k = i >= 0 && i < borrador.controles.size() ? borrador.controles.get(i) : null;
        // El panel se aparta al lado contrario del control elegido, para no taparlo.
        boolean aLaIzquierda = k != null && k.x > 0.5f;
        FrameLayout.LayoutParams l = new FrameLayout.LayoutParams(Math.min(Ui.dp(this, 250), ancho - Ui.dp(this, 20)), ViewGroup.LayoutParams.WRAP_CONTENT, (aLaIzquierda ? Gravity.LEFT : Gravity.RIGHT) | Gravity.BOTTOM);
        l.leftMargin = l.rightMargin = Ui.dp(this, 10); l.topMargin = Ui.dp(this, unRenglon() ? 82 : 150); l.bottomMargin = Ui.dp(this, 16);
        cajaPanel.setLayoutParams(l);
        if (k == null) {
            panel.addView(Ui.titulo(this, "Editando «" + borrador.nombre + "»"));
            panel.addView(Ui.texto(this, "Arrastra cada control hasta el botón del juego que debe tocar. Toca uno para elegir su tecla. Añade más con los botones de arriba.", 13, Ui.SUAVE), Ui.ancho(this, 6));
            if (borrador.tieneMira()) panel.addView(botonTecla("Tecla de la mira", Datos.teclaMira(this), c -> { Datos.maestra(this, "teclaMira", c); mapa.teclaMira = c; }), Ui.ancho(this, 10));
            return;
        }
        panel.addView(Ui.titulo(this, k.titulo()));
        if (k.tipo == Perfil.TOQUE || k.tipo == Perfil.MACRO) panel.addView(botonTecla("Tecla", k.tecla, c -> k.tecla = c), Ui.ancho(this, 8));
        if (k.tipo == Perfil.PALANCA) {
            panel.addView(botonTecla("Arriba", k.arriba, c -> k.arriba = c), Ui.ancho(this, 8));
            panel.addView(botonTecla("Abajo", k.abajo, c -> k.abajo = c), Ui.ancho(this, 6));
            panel.addView(botonTecla("Izquierda", k.izquierda, c -> k.izquierda = c), Ui.ancho(this, 6));
            panel.addView(botonTecla("Derecha", k.derecha, c -> k.derecha = c), Ui.ancho(this, 6));
            panel.addView(Ui.barra(this, "Tamaño", 3, 40, Math.round(k.radio * 100), " %", v -> { k.radio = v / 100f; mapa.invalidate(); }), Ui.ancho(this, 10));
        }
        if (k.tipo == Perfil.MIRA) {
            panel.addView(Ui.texto(this, "Ponla sobre una zona libre de la mitad derecha: desde ahí se arrastra la cámara.", 13, Ui.SUAVE), Ui.ancho(this, 6));
            panel.addView(Ui.barra(this, "Sensibilidad horizontal", 1, 200, k.sx, "", v -> k.sx = v), Ui.ancho(this, 10));
            panel.addView(Ui.barra(this, "Sensibilidad vertical", 1, 200, k.sy, "", v -> k.sy = v), Ui.ancho(this, 4));
            panel.addView(conmutador("Invertir vertical: " + (k.invertir ? "sí" : "no"), () -> k.invertir = !k.invertir), Ui.ancho(this, 4));
            panel.addView(botonTecla("Tecla de la mira", Datos.teclaMira(this), c -> { Datos.maestra(this, "teclaMira", c); mapa.teclaMira = c; }), Ui.ancho(this, 6));
        }
        if (k.tipo == Perfil.MACRO) {
            panel.addView(conmutador(k.secuencia ? "Toca: uno tras otro" : "Toca: todo a la vez", () -> k.secuencia = !k.secuencia), Ui.ancho(this, 6));
            if (k.secuencia) {
                panel.addView(Ui.barra(this, "Pausa entre toques", 20, 500, Math.min(500, k.pausa), " ms", v -> k.pausa = v), Ui.ancho(this, 8));
                panel.addView(conmutador("Repetir al mantener: " + (k.repetir ? "sí" : "no"), () -> k.repetir = !k.repetir), Ui.ancho(this, 4));
            }
            panel.addView(opcion("Añadir punto (" + (k.puntos.size() + 1) + ")", v -> {
                if (k.puntos.size() >= Perfil.MAX_PUNTOS) return;
                float[] ultimo = k.puntos.isEmpty() ? new float[] { k.x, k.y } : k.puntos.get(k.puntos.size() - 1);
                k.puntos.add(new float[] { Perfil.entre(ultimo[0] + 0.06f, 0, 1), ultimo[1] });
                pintarPanel(); mapa.invalidate();
            }), Ui.ancho(this, 6));
            if (!k.puntos.isEmpty()) panel.addView(opcion("Quitar el último punto", v -> { k.puntos.remove(k.puntos.size() - 1); mapa.punto = 0; pintarPanel(); mapa.invalidate(); }), Ui.ancho(this, 6));
        }
        TextView eliminar = opcion("Eliminar", v -> { soltarCaptura(); borrador.controles.remove(k); mapa.elegido = -1; pintarPanel(); mapa.invalidate(); });
        eliminar.setTextColor(Ui.ALERTA);
        panel.addView(eliminar, Ui.ancho(this, 12));
    }

    // ---------- cursor propio ----------
    /** Un círculo que marca dónde tocaría el dedo. Se mueve sin redibujar nada: solo cambia de sitio. */
    private final class Cursor extends View {
        private final Paint pincel = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final int[] sitio = new int[2];
        private boolean pulsando;

        Cursor(Context c) { super(c); setVisibility(GONE); }

        void ajustar() {
            int t = Ui.dp(Servicio.this, Datos.tamanoCursor(Servicio.this));
            ViewGroup.LayoutParams l = getLayoutParams();
            if (l.width != t) { l.width = l.height = t; setLayoutParams(l); }
        }

        void mover(float x, float y, int estado) {
            if (estado == 0) { if (getVisibility() != GONE) setVisibility(GONE); return; }
            capa.getLocationOnScreen(sitio);
            float medio = getLayoutParams().width / 2f;
            setTranslationX(x * ancho - sitio[0] - medio); setTranslationY(y * alto - sitio[1] - medio);
            if (pulsando != (estado == 2)) { pulsando = estado == 2; invalidate(); }
            if (getVisibility() != VISIBLE) setVisibility(VISIBLE);
        }

        @Override protected void onDraw(Canvas c) {
            float m = getWidth() / 2f, d = getResources().getDisplayMetrics().density, r = m - 2.5f * d;
            pincel.setStyle(Paint.Style.FILL); pincel.setColor(pulsando ? 0xCC8DB5AC : 0x40E6E8EA);
            c.drawCircle(m, m, pulsando ? r * 0.85f : r, pincel);
            // Borde oscuro y borde claro: se distingue sobre cualquier fondo.
            pincel.setStyle(Paint.Style.STROKE); pincel.setStrokeWidth(4 * d); pincel.setColor(0xB3111315); c.drawCircle(m, m, r, pincel);
            pincel.setStrokeWidth(2 * d); pincel.setColor(Ui.TINTA); c.drawCircle(m, m, r, pincel);
            pincel.setStyle(Paint.Style.FILL); pincel.setColor(Ui.TINTA); c.drawCircle(m, m, 1.8f * d, pincel);
        }
    }

    // ---------- botón flotante ----------
    private final class Flotante extends View {
        boolean activo;
        private final Paint pincel = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF caja = new RectF();
        private float x0, y0; private int vx, vy; private boolean movido, habiaMenu;
        private final int holgura;

        Flotante(Context c) { super(c); holgura = ViewConfiguration.get(c).getScaledTouchSlop(); setContentDescription("Mobilador USB"); }

        @Override protected void onDraw(Canvas c) {
            float w = getWidth(), h = getHeight(), d = getResources().getDisplayMetrics().density;
            pincel.setStyle(Paint.Style.FILL); pincel.setColor(0xD91A1D20);
            c.drawCircle(w / 2, h / 2, w / 2 - d, pincel);
            pincel.setStyle(Paint.Style.STROKE); pincel.setStrokeWidth((activo ? 2.2f : 1.2f) * d); pincel.setColor(activo ? Ui.ACENTO : 0xFF5B646C);
            c.drawCircle(w / 2, h / 2, w / 2 - 1.5f * d, pincel);
            // El dibujo del icono: un mando.
            pincel.setStrokeWidth(1.6f * d); pincel.setColor(activo ? Ui.ACENTO : Ui.TINTA);
            caja.set(w * 0.24f, h * 0.36f, w * 0.76f, h * 0.64f);
            c.drawRoundRect(caja, 5 * d, 5 * d, pincel);
            c.drawLine(w * 0.56f, h * 0.5f, w * 0.68f, h * 0.5f, pincel); c.drawLine(w * 0.62f, h * 0.44f, w * 0.62f, h * 0.56f, pincel);
            pincel.setStyle(Paint.Style.FILL); c.drawCircle(w * 0.37f, h * 0.5f, 2.2f * d, pincel);
        }

        @Override public boolean onTouchEvent(MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN: x0 = e.getRawX(); y0 = e.getRawY(); vx = lugarBoton.x; vy = lugarBoton.y; movido = false; habiaMenu = puestoMenu; return true;
                case MotionEvent.ACTION_MOVE: {
                    float dx = e.getRawX() - x0, dy = e.getRawY() - y0;
                    if (!movido && Math.hypot(dx, dy) < holgura) return true;
                    if (!movido) { movido = true; cerrarMenu(); }
                    lugarBoton.x = Math.max(0, Math.min(ancho - getWidth(), vx + Math.round(dx)));
                    lugarBoton.y = Math.max(0, Math.min(alto - getHeight(), vy + Math.round(dy)));
                    actualizar(this, lugarBoton);
                    return true;
                }
                case MotionEvent.ACTION_UP: if (!movido) { if (puestoMenu || habiaMenu) cerrarMenu(); else abrirMenu(); } return true;
                default: return true;
            }
        }
    }
}
