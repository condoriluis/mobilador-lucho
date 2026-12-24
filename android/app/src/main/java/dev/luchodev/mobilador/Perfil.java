package dev.luchodev.mobilador;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Un perfil: los controles de un juego. Las posiciones van de 0 a 1 sobre la pantalla, así sirven en cualquier celular. */
final class Perfil {
    static final int TOQUE = 1, PALANCA = 2, MIRA = 3, MACRO = 4;
    static final int MAX_CONTROLES = 200, MAX_PUNTOS = 30;

    static final class Control {
        int tipo = TOQUE;
        String nombre = "";                          // «Disparar», «Saltar»…: para reconocerlo en la lista
        float x = 0.5f, y = 0.5f;
        int tecla;                                   // toque y macro
        int arriba = Teclas.W, abajo = Teclas.S, izquierda = Teclas.A, derecha = Teclas.D; // palanca
        float radio = 0.11f;                         // palanca: sobre el alto de la pantalla
        int sx = 50, sy = 45; boolean invertir;      // mira
        boolean secuencia, repetir; int pausa = 80;  // macro
        final List<float[]> puntos = new ArrayList<>();

        Control copia() { try { return de(json()); } catch (JSONException e) { return new Control(); } }

        JSONObject json() throws JSONException {
            JSONObject o = new JSONObject();
            o.put("tipo", tipo); o.put("nombre", nombre); o.put("x", x); o.put("y", y); o.put("tecla", tecla);
            o.put("arriba", arriba); o.put("abajo", abajo); o.put("izquierda", izquierda); o.put("derecha", derecha); o.put("radio", radio);
            o.put("sx", sx); o.put("sy", sy); o.put("invertir", invertir);
            o.put("secuencia", secuencia); o.put("repetir", repetir); o.put("pausa", pausa);
            JSONArray p = new JSONArray();
            for (float[] q : puntos) { p.put(q[0]); p.put(q[1]); }
            o.put("puntos", p);
            return o;
        }

        static Control de(JSONObject o) {
            Control c = new Control();
            int t = o.optInt("tipo", TOQUE);
            c.tipo = t >= TOQUE && t <= MACRO ? t : TOQUE;
            String n = o.optString("nombre", "").trim();
            c.nombre = n.length() > 24 ? n.substring(0, 24) : n;
            c.x = entre((float) o.optDouble("x", 0.5), 0, 1); c.y = entre((float) o.optDouble("y", 0.5), 0, 1);
            c.tecla = tecla(o.optInt("tecla", 0));
            c.arriba = tecla(o.optInt("arriba", Teclas.W)); c.abajo = tecla(o.optInt("abajo", Teclas.S));
            c.izquierda = tecla(o.optInt("izquierda", Teclas.A)); c.derecha = tecla(o.optInt("derecha", Teclas.D));
            c.radio = entre((float) o.optDouble("radio", 0.11), 0.03f, 0.4f);
            c.sx = (int) entre(o.optInt("sx", 50), 1, 200); c.sy = (int) entre(o.optInt("sy", 45), 1, 200);
            c.invertir = o.optBoolean("invertir", false);
            c.secuencia = o.optBoolean("secuencia", false); c.repetir = o.optBoolean("repetir", false);
            c.pausa = (int) entre(o.optInt("pausa", 80), 20, 2000);
            JSONArray p = o.optJSONArray("puntos");
            if (p != null) for (int i = 0; i + 1 < p.length() && c.puntos.size() < MAX_PUNTOS; i += 2)
                c.puntos.add(new float[] { entre((float) p.optDouble(i, 0.5), 0, 1), entre((float) p.optDouble(i + 1, 0.5), 0, 1) });
            return c;
        }

        /** La línea con la que se le explica este control al servicio. */
        String linea() {
            switch (tipo) {
                case PALANCA: return String.format(Locale.US, "P %.4f %.4f %.4f %d %d %d %d", x, y, radio, arriba, abajo, izquierda, derecha);
                case MIRA: return String.format(Locale.US, "M %.4f %.4f %d %d %d", x, y, sx, sy, invertir ? 1 : 0);
                case MACRO: {
                    StringBuilder s = new StringBuilder(String.format(Locale.US, "C %.4f %.4f %d %d %d %d %d", x, y, tecla, secuencia ? 1 : 0, pausa, repetir ? 1 : 0, puntos.size()));
                    for (float[] q : puntos) s.append(String.format(Locale.US, " %.4f %.4f", q[0], q[1]));
                    return s.toString();
                }
                default: return String.format(Locale.US, "T %.4f %.4f %d", x, y, tecla);
            }
        }

        String titulo() { return nombre.isEmpty() ? nombreTipo() : nombre; }
        String nombreTipo() { return tipo == PALANCA ? "Palanca" : tipo == MIRA ? "Mira" : tipo == MACRO ? "Macro" : "Botón"; }
    }

    String nombre = "Perfil";
    final List<Control> controles = new ArrayList<>();

    static float entre(float v, float a, float b) { return v != v ? a : Math.max(a, Math.min(b, v)); }
    private static int tecla(int v) { return v > 0 && v < 0x300 ? v : 0; }

    Perfil copia() { try { return de(json()); } catch (JSONException e) { return new Perfil(); } }

    JSONObject json() throws JSONException {
        JSONObject o = new JSONObject();
        o.put("nombre", nombre);
        JSONArray a = new JSONArray();
        for (Control c : controles) a.put(c.json());
        o.put("controles", a);
        return o;
    }

    static Perfil de(JSONObject o) {
        Perfil p = new Perfil();
        String n = o.optString("nombre", "Perfil").trim();
        p.nombre = n.isEmpty() ? "Perfil" : n.length() > 40 ? n.substring(0, 40) : n;
        JSONArray a = o.optJSONArray("controles");
        boolean hayMira = false;
        if (a != null) for (int i = 0; i < a.length() && p.controles.size() < MAX_CONTROLES; i++) {
            JSONObject c = a.optJSONObject(i);
            if (c == null) continue;
            Control k = Control.de(c);
            if (k.tipo == MIRA) { if (hayMira) continue; hayMira = true; } // una sola mira por perfil
            p.controles.add(k);
        }
        return p;
    }

    boolean tieneMira() { for (Control c : controles) if (c.tipo == MIRA) return true; return false; }

    /** Las órdenes con las que el servicio recibe el perfil entero. */
    String ordenes() {
        StringBuilder s = new StringBuilder("PERFIL ").append(controles.size()).append('\n');
        for (Control c : controles) s.append(c.linea()).append('\n');
        return s.toString();
    }

    private static Control toque(String nombre, float x, float y, int tecla) { Control c = new Control(); c.nombre = nombre; c.x = x; c.y = y; c.tecla = tecla; return c; }

    /** Un punto de partida para juegos de disparos en horizontal: cada quien lo acomoda sobre los botones de su juego. */
    static Perfil inicial() {
        Perfil p = new Perfil();
        p.nombre = "Disparos";
        Control palanca = new Control(); palanca.nombre = "Moverse"; palanca.tipo = PALANCA; palanca.x = 0.15f; palanca.y = 0.72f; p.controles.add(palanca);
        Control mira = new Control(); mira.nombre = "Cámara"; mira.tipo = MIRA; mira.x = 0.62f; mira.y = 0.42f; p.controles.add(mira);
        p.controles.add(toque("Disparar", 0.90f, 0.62f, Teclas.CLIC));
        p.controles.add(toque("Apuntar", 0.94f, 0.42f, Teclas.CLIC_DERECHO));
        p.controles.add(toque("Saltar", 0.94f, 0.84f, 57));
        p.controles.add(toque("Agacharse", 0.85f, 0.90f, 46));
        p.controles.add(toque("Recargar", 0.76f, 0.90f, 19));
        p.controles.add(toque("Recoger", 0.60f, 0.62f, 33));
        p.controles.add(toque("Arma 1", 0.45f, 0.92f, 2));
        p.controles.add(toque("Arma 2", 0.55f, 0.92f, 3));
        return p;
    }
}
