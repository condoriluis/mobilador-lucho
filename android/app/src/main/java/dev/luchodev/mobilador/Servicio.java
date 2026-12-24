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
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.KeyEvent;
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
    private String esperandoQue = "", aviso = ""; // qué dato espera su tecla, y por qué se rechazó la última
    private TextView pista;                       // una línea en la barra del editor: qué hacer ahora
    private Perfil.Control nuevo;                 // recién puesto y todavía sin tecla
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
        if (a == null || codigo <= 0) return;
        String uso = "Tecla de la mira".equals(esperandoQue) ? "" : Datos.usoMaestra(this, codigo);
        if (!uso.isEmpty()) { // nunca llegaría al juego: se dice, y se sigue esperando otra
            aviso = Teclas.nombre(codigo) + " ya es un atajo. Pulsa otra";
            if (enlace.conectado) enlace.enviar("CAPTURA");
            pintarPanel();
            return;
        }
        soltarCaptura();
        a.tecla(codigo);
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

        // Si el servicio no está activado, la tecla la dice Android; para eso el editor tiene que poder recibirla.
        editor = new FrameLayout(this) {
            @Override public boolean dispatchKeyEvent(KeyEvent e) {
                int codigo = esperando == null ? 0 : Teclas.de(e);
                if (codigo == 0) return super.dispatchKeyEvent(e);
                if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) alTecla(codigo);
                return true;
            }
            @Override public boolean dispatchGenericMotionEvent(MotionEvent e) {
                int codigo = esperando == null ? 0 : Teclas.de(e);
                if (codigo == 0) return super.dispatchGenericMotionEvent(e);
                alTecla(codigo);
                return true;
            }
        };
        editor.setFocusableInTouchMode(true);
        editor.setBackgroundColor(0x55000000);
        mapa = new VistaTeclas(this);
        mapa.editable = true;
        mapa.oyente = new VistaTeclas.Oyente() {
            @Override public void alElegir() { soltarCaptura(); quitarNuevo(); pintarPanel(); }
            @Override public void alTocar(boolean conMouse) {
                Perfil.Control k = elegido();
                if (k == null || !conTecla(k) || mapa.punto != 0) return;
                // Con el mouse, un clic sobre el botón que espera es justo la tecla: el clic izquierdo.
                if (conMouse && mapa.esperando) { alTecla(Teclas.CLIC); return; }
                pedirTecla("Tecla", c -> { k.tecla = c; if (nuevo == k) nuevo = null; });
            }
            @Override public void alDoble(float x, float y) { anadir(Perfil.TOQUE, x, y); }
            @Override public void alQuitar() { Perfil.Control k = elegido(); if (k != null) quitarControl(k); }
            @Override public void alSoltar() { Perfil.Control k = elegido(); if (k != null && conTecla(k) && k.tecla == 0) alTocar(false); }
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
        // Una capa a pantalla completa le cuesta trabajo a la gráfica del celular: solo está si hay algo que dibujar.
        boolean verCapa = activo && !editando && (Datos.verTeclas(this) || !enlace.mira);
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
        String estado = enlace.anticuado ? "Activa otra vez" : !enlace.conectado ? "Sin activar"
                : "Teclado: " + (enlace.teclados > 0 ? "conectado" : "no hay") + "\nMouse: " + (enlace.mouses > 0 ? "conectado" : "no hay");
        String freno = freno();
        TextView t = Ui.texto(this, perfil.nombre + "\n" + estado + (freno.isEmpty() ? "" : "\n" + freno), 13, freno.isEmpty() ? Ui.SUAVE : Ui.ALERTA);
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

    /** Lo que hace que el propio Android limite los FPS de cualquier juego, o "" si no hay nada. */
    private String freno() {
        PowerManager p = (PowerManager) getSystemService(POWER_SERVICE);
        if (p.isPowerSaveMode()) return "El ahorro de batería baja los FPS";
        if (Build.VERSION.SDK_INT >= 29 && p.getCurrentThermalStatus() >= PowerManager.THERMAL_STATUS_MODERATE) return "Celular caliente: bajan los FPS";
        return "";
    }

    private void activar(boolean si) {
        if (si && !enlace.conectado) { decir("Primero activa el servicio en la app"); return; }
        if (si && enlace.teclados == 0 && enlace.mouses == 0) decir("Aún no hay teclado ni mouse conectados al celular.");
        quiereActivo = si;
        enlace.enviar("ACTIVO " + (si ? 1 : 0));
        int m = Datos.teclaMira(this);
        if (si) decir((freno().isEmpty() ? "" : freno() + ". ") + "Teclas activas" + (m > 0 ? ". " + Teclas.nombre(m) + ": cursor o mira" : ""));
    }

    // ---------- editor ----------
    private void editar() {
        if (borrador != null) return;
        cargar();
        borrador = perfil.copia(); nuevo = null;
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
        if (nuevo != null && nuevo.tecla == 0) borrador.controles.remove(nuevo);
        nuevo = null;
        if (guardar) {
            List<Perfil> todos = Datos.perfiles(this);
            if (indice >= 0 && indice < todos.size()) { todos.set(indice, borrador); Datos.guardarPerfiles(this, todos); }
            perfil = borrador;
        }
        borrador = null;
        quitar(editor); puestoEditor = false;
        sincronizar();
        refrescar();
        if (guardar) { decir("Guardado"); enlace.avisar(); }
    }

    /** En horizontal caben todos los botones del editor en un renglón, y queda más sitio para el panel. */
    private boolean unRenglon() { return ancho > alto && ancho >= Ui.dp(this, 620); }
    private void ponerBarra() {
        if (barra != null) editor.removeView(barra);
        barra = barraEditor();
        editor.addView(barra, 1, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.CENTER_HORIZONTAL));
    }

    private void soltarCaptura() {
        aviso = ""; esperandoQue = "";
        if (mapa != null) mapa.esperando = false;
        if (esperando == null) return;
        esperando = null;
        enlace.enviar("NOCAPTURA");
        recibirTeclado(false);
    }
    private static boolean conTecla(Perfil.Control k) { return k.tipo == Perfil.TOQUE || k.tipo == Perfil.MACRO; }
    private Perfil.Control elegido() { int i = mapa.elegido; return borrador != null && i >= 0 && i < borrador.controles.size() ? borrador.controles.get(i) : null; }
    /** Espera la siguiente tecla: del servicio si está activado, y si no, de Android o de la lista. */
    private void pedirTecla(String que, AlCapturar al) {
        soltarCaptura();
        esperando = al; esperandoQue = que;
        mapa.esperando = "Tecla".equals(que);
        if (enlace.conectado && enlace.teclados > 0) enlace.enviar("CAPTURA"); else recibirTeclado(true);
        pintarPanel(); mapa.invalidate();
    }
    private void recibirTeclado(boolean si) {
        int sin = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, antes = lugarEditor.flags;
        lugarEditor.flags = si ? antes & ~sin : antes | sin;
        if (lugarEditor.flags == antes || !puestoEditor) return;
        actualizar(editor, lugarEditor);
        if (si) editor.requestFocus();
    }
    private void quitarControl(Perfil.Control k) { soltarCaptura(); nuevo = null; borrador.controles.remove(k); mapa.elegido = -1; pintarPanel(); mapa.invalidate(); }
    /** Un botón recién puesto al que no se le dio tecla no se queda estorbando. */
    private void quitarNuevo() {
        Perfil.Control k = nuevo;
        nuevo = null;
        if (k == null || k.tecla != 0 || k == elegido()) { if (k != null && k.tecla == 0) nuevo = k; return; }
        Perfil.Control sel = elegido();
        borrador.controles.remove(k);
        mapa.elegido = sel == null ? -1 : borrador.controles.indexOf(sel);
        mapa.invalidate();
    }

    private void anadir(int tipo, float x, float y) {
        if (borrador.controles.size() >= Perfil.MAX_CONTROLES) return;
        if (tipo == Perfil.MIRA && borrador.tieneMira()) { decir("Este perfil ya tiene una mira."); return; }
        Perfil.Control k = new Perfil.Control();
        k.tipo = tipo;
        k.x = x; k.y = y;
        if (tipo == Perfil.MACRO) k.puntos.add(new float[] { Perfil.entre(k.x + 0.07f, 0, 1), k.y });
        borrador.controles.add(k);
        mapa.elegido = borrador.controles.size() - 1; mapa.punto = 0;
        soltarCaptura();
        if (conTecla(k)) { nuevo = k; pedirTecla("Tecla", c -> { k.tecla = c; nuevo = null; }); } else { pintarPanel(); mapa.invalidate(); }
    }

    /**
     * La barra del editor, en dos renglones para que quepa también con el celular en vertical: arriba Cancelar y
     * Guardar, siempre a la vista (sin ellos no habría forma de salir del editor); abajo, lo que se puede añadir.
     */
    private TextView chico(String texto, boolean principal, View.OnClickListener al) {
        TextView b = Ui.boton(this, texto, principal);
        b.setTextSize(13); b.setMinHeight(Ui.dp(this, 36));
        b.setPadding(Ui.dp(this, 10), Ui.dp(this, 4), Ui.dp(this, 10), Ui.dp(this, 4));
        b.setOnClickListener(al);
        return b;
    }

    private View barraEditor() {
        int p = Ui.dp(this, 5);
        boolean uno = unRenglon();
        pista = Ui.texto(this, "", 13, Ui.SUAVE);
        pista.setGravity(Gravity.CENTER);
        String[] nombres = { "+ Palanca", "+ Mira", "+ Macro" };
        final int[] tipos = { Perfil.PALANCA, Perfil.MIRA, Perfil.MACRO };
        LinearLayout fila = Ui.fila(this);
        for (int i = 0; i < nombres.length; i++) {
            final int tipo = tipos[i];
            fila.addView(chico(nombres[i], false, v -> { if (tipo == Perfil.PALANCA) anadir(tipo, 0.18f, 0.68f); else anadir(tipo, tipo == Perfil.MIRA ? 0.62f : 0.45f, 0.45f); }), junto(i == 0 ? 0 : p));
        }
        fila.addView(chico("Cancelar", false, v -> cerrarEditor(false)), junto(p * 2));
        fila.addView(chico("Guardar", true, v -> cerrarEditor(true)), junto(p));
        LinearLayout b = uno ? Ui.fila(this) : Ui.columna(this);
        b.setPadding(p, p, p, p);
        b.setBackground(Ui.caja(0xE61A1D20, Ui.dp(this, 10), Ui.LINEA));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(uno ? Ui.dp(this, 170) : ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        if (!uno) lp.bottomMargin = p;
        b.addView(pista, lp);
        b.addView(fila, new LinearLayout.LayoutParams(uno ? ViewGroup.LayoutParams.WRAP_CONTENT : ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        // En vertical los botones se reparten el ancho: «Guardar» nunca puede quedar fuera, por angosta que sea la pantalla.
        if (!uno) for (int i = 0; i < fila.getChildCount(); i++) {
            TextView t = (TextView) fila.getChildAt(i);
            LinearLayout.LayoutParams l = (LinearLayout.LayoutParams) t.getLayoutParams();
            l.width = 0; l.weight = 1; l.leftMargin = i == 0 ? 0 : p;
            t.setPadding(2, t.getPaddingTop(), 2, t.getPaddingBottom()); t.setMinWidth(0); t.setMaxLines(1);
            t.setAutoSizeTextTypeUniformWithConfiguration(8, 13, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        }
        FrameLayout marco = new FrameLayout(this);
        marco.setPadding(p, Ui.dp(this, uno ? 4 : 28), p, 0); // en vertical, por debajo de la barra de estado y de la cámara
        marco.addView(b, new FrameLayout.LayoutParams(uno ? ViewGroup.LayoutParams.WRAP_CONTENT : Math.min(ancho, Ui.dp(this, 460)) - 2 * p, ViewGroup.LayoutParams.WRAP_CONTENT));
        return marco;
    }
    private static LinearLayout.LayoutParams junto(int izquierda) {
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        l.leftMargin = izquierda;
        return l;
    }

    /** Un botón que espera la siguiente tecla (o botón del mouse) y la entrega. */
    private View botonTecla(final String nombre, int codigo, final AlCapturar al) {
        boolean mia = esperando != null && esperandoQue.equals(nombre);
        TextView b = opcion(mia ? "Pulsa una tecla…" : nombre + ": " + (codigo > 0 ? Teclas.nombre(codigo) : "sin elegir"), v -> { if (mia) { soltarCaptura(); pintarPanel(); mapa.invalidate(); } else pedirTecla(nombre, al); });
        if (mia) b.setTextColor(Ui.ACENTO);
        return b;
    }

    private View conmutador(final String texto, final Runnable al) { return opcion(texto, v -> { al.run(); pintarPanel(); mapa.invalidate(); }); }

    private void pintarPanel() {
        if (borrador == null) return;
        panel.removeAllViews();
        final int i = mapa.elegido;
        final Perfil.Control k = i >= 0 && i < borrador.controles.size() ? borrador.controles.get(i) : null;
        pista.setText(!aviso.isEmpty() ? aviso : esperando != null ? "Pulsa la tecla" : "Doble toque: botón nuevo");
        pista.setTextColor(!aviso.isEmpty() ? Ui.ALERTA : esperando != null ? Ui.ACENTO : Ui.SUAVE);
        // Un botón normal no abre ningún panel: se quita con su ×. Palanca, mira y macro sí tienen ajustes.
        boolean conAjustes = k != null && k.tipo != Perfil.TOQUE;
        cajaPanel.setVisibility(conAjustes ? View.VISIBLE : View.GONE);
        if (!conAjustes) return;
        // El panel se aparta al lado contrario del control elegido, para no taparlo.
        boolean aLaIzquierda = k != null && k.x > 0.5f;
        FrameLayout.LayoutParams l = new FrameLayout.LayoutParams(Math.min(Ui.dp(this, 210), ancho - Ui.dp(this, 20)), ViewGroup.LayoutParams.WRAP_CONTENT, (aLaIzquierda ? Gravity.LEFT : Gravity.RIGHT) | Gravity.BOTTOM);
        l.leftMargin = l.rightMargin = Ui.dp(this, 10); l.topMargin = Ui.dp(this, unRenglon() ? 60 : 120); l.bottomMargin = Ui.dp(this, 16);
        cajaPanel.setLayoutParams(l);
        panel.addView(Ui.titulo(this, k.titulo()));
        if (k.tipo == Perfil.MACRO) panel.addView(botonTecla("Tecla", k.tecla, c -> k.tecla = c), Ui.ancho(this, 8));
        if (k.tipo == Perfil.PALANCA) {
            panel.addView(botonTecla("Arriba", k.arriba, c -> k.arriba = c), Ui.ancho(this, 8));
            panel.addView(botonTecla("Abajo", k.abajo, c -> k.abajo = c), Ui.ancho(this, 6));
            panel.addView(botonTecla("Izquierda", k.izquierda, c -> k.izquierda = c), Ui.ancho(this, 6));
            panel.addView(botonTecla("Derecha", k.derecha, c -> k.derecha = c), Ui.ancho(this, 6));
            panel.addView(Ui.barra(this, "Tamaño", 3, 40, Math.round(k.radio * 100), " %", v -> { k.radio = v / 100f; mapa.invalidate(); }), Ui.ancho(this, 10));
        }
        if (k.tipo == Perfil.MIRA) {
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
