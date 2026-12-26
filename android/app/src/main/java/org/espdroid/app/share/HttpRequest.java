package org.espdroid.app.share;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** The part of an HTTP request that this server needs. */
record HttpRequest(String method, String path, String query) {
    private static final int MOST_BYTES = 8192;

    /** Reads the next request of a connection, or returns null when the other side has closed it. */
    static HttpRequest read(InputStream in) throws IOException {
        StringBuilder head = new StringBuilder();
        while (head.length() < 4 || !head.substring(head.length() - 4).equals("\r\n\r\n")) {
            int value = in.read();
            if (value < 0) {
                if (head.length() == 0) return null;
                throw new IOException("the request is cut");
            }
            if (head.length() == MOST_BYTES) throw new IOException("the request is too long");
            head.append((char) value);
        }
        String[] parts = head.substring(0, head.indexOf("\r\n")).split(" ");
        if (parts.length != 3 || !parts[2].startsWith("HTTP/1.")) throw new IOException("not an HTTP request");
        int mark = parts[1].indexOf('?');
        return mark < 0 ? new HttpRequest(parts[0], parts[1], "")
                : new HttpRequest(parts[0], parts[1].substring(0, mark), parts[1].substring(mark + 1));
    }

    static byte[] response(String status, String type, String moreHeaders, byte[] body) {
        byte[] head = ("HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length
                + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n"
                + "Content-Security-Policy: default-src 'none'; img-src blob:; style-src 'self'; script-src 'self'; "
                + "connect-src 'self'\r\n" + moreHeaders + "\r\n").getBytes(StandardCharsets.US_ASCII);
        byte[] all = java.util.Arrays.copyOf(head, head.length + body.length);
        System.arraycopy(body, 0, all, head.length, body.length);
        return all;
    }
}
