package android.net;
public class LocalSocket {
    java.net.Socket s;
    public java.io.InputStream getInputStream() throws java.io.IOException { return s.getInputStream(); }
    public java.io.OutputStream getOutputStream() throws java.io.IOException { return s.getOutputStream(); }
    public void close() throws java.io.IOException { s.close(); }
}
