package lcz;

/**
 * Pasa la hora de la PC a la del celular. El cable entrega cada toque con una demora distinta: el que menos tardó dice cuánto
 * se llevan los dos relojes. Se mira solo lo de los últimos segundos, porque dos relojes nunca van exactamente igual.
 */
final class Reloj {
    private static final long TRAMO = 2000000; // microsegundos
    private long antes = Long.MAX_VALUE, ahora = Long.MAX_VALUE, desde, ultima;

    /** `pc`: cuándo se movió el mouse; `llegada`: cuándo llegó aquí. En microsegundos. Nunca vuelve atrás ni se adelanta. */
    long pasar(long pc, long llegada) {
        if (llegada - desde > TRAMO) {
            antes = llegada - desde > 2 * TRAMO ? Long.MAX_VALUE : ahora;
            ahora = Long.MAX_VALUE;
            desde = llegada;
        }
        ahora = Math.min(ahora, llegada - pc);
        long hora = Math.min(llegada, pc + Math.min(antes, ahora));
        return ultima = Math.max(ultima, hora);
    }
}
