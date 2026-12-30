package android.net;
public class LocalServerSocket {
    private final java.net.ServerSocket s;
    public LocalServerSocket(String puerto) throws java.io.IOException { s = new java.net.ServerSocket(Integer.parseInt(puerto)); }
    public LocalSocket accept() throws java.io.IOException { LocalSocket l = new LocalSocket(); l.s = s.accept(); return l; }
    public void close() throws java.io.IOException { s.close(); }
}
