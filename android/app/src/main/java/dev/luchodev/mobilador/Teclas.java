package dev.luchodev.mobilador;

import android.util.SparseArray;

/** Nombres de las teclas y botones tal como los numera Linux (los mismos números que usa el servicio). */
final class Teclas {
    static final int RUEDA_ARRIBA = 0x2f0, RUEDA_ABAJO = 0x2f1;
    static final int W = 17, A = 30, S = 31, D = 32, ACENTO_GRAVE = 41, CLIC = 272, CLIC_DERECHO = 273, F9 = 67, F10 = 68;
    private static final SparseArray<String> N = new SparseArray<>();

    private Teclas() {}

    private static void fila(int desde, String letras) { for (int i = 0; i < letras.length(); i++) N.put(desde + i, String.valueOf(letras.charAt(i))); }

    static {
        N.put(1, "Esc"); fila(2, "1234567890"); N.put(12, "-"); N.put(13, "="); N.put(14, "Borrar"); N.put(15, "Tab");
        fila(16, "QWERTYUIOP"); N.put(26, "["); N.put(27, "]"); N.put(28, "Enter"); N.put(29, "Ctrl");
        fila(30, "ASDFGHJKL"); N.put(39, ";"); N.put(40, "'"); N.put(41, "` (izq. del 1)"); N.put(42, "Shift"); N.put(43, "\\");
        fila(44, "ZXCVBNM"); N.put(51, ","); N.put(52, "."); N.put(53, "/"); N.put(54, "Shift der."); N.put(55, "Num *");
        N.put(56, "Alt"); N.put(57, "Espacio"); N.put(58, "Bloq Mayús");
        for (int i = 0; i < 10; i++) N.put(59 + i, "F" + (i + 1));
        N.put(87, "F11"); N.put(88, "F12"); N.put(86, "<");
        N.put(71, "Num 7"); N.put(72, "Num 8"); N.put(73, "Num 9"); N.put(74, "Num -"); N.put(75, "Num 4"); N.put(76, "Num 5"); N.put(77, "Num 6");
        N.put(78, "Num +"); N.put(79, "Num 1"); N.put(80, "Num 2"); N.put(81, "Num 3"); N.put(82, "Num 0"); N.put(83, "Num ."); N.put(96, "Num Enter"); N.put(98, "Num /");
        N.put(97, "Ctrl der."); N.put(100, "Alt der."); N.put(102, "Inicio"); N.put(103, "↑"); N.put(104, "Re Pág"); N.put(105, "←"); N.put(106, "→");
        N.put(107, "Fin"); N.put(108, "↓"); N.put(109, "Av Pág"); N.put(110, "Insert"); N.put(111, "Supr"); N.put(125, "Win"); N.put(127, "Menú");
        N.put(272, "Clic izq."); N.put(273, "Clic der."); N.put(274, "Rueda (clic)"); N.put(275, "Mouse 4"); N.put(276, "Mouse 5"); N.put(277, "Mouse 6"); N.put(278, "Mouse 7"); N.put(279, "Mouse 8");
        N.put(RUEDA_ARRIBA, "Rueda ↑"); N.put(RUEDA_ABAJO, "Rueda ↓");
    }

    static String nombre(int codigo) {
        if (codigo <= 0) return "—";
        String n = N.get(codigo);
        return n != null ? n : "Tecla " + codigo;
    }

    static boolean esDelMouse(int codigo) { return (codigo >= 272 && codigo <= 279) || codigo == RUEDA_ARRIBA || codigo == RUEDA_ABAJO; }
}
