package android.hardware.input;
public class InputManager {
    public static InputManager getInstance() { return new InputManager(); }
    public boolean injectInputEvent(android.view.InputEvent e, int modo) { System.out.println(((android.view.MotionEvent) e).texto); return true; }
}
