package org.espdroid.app.share;

import java.io.BufferedInputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;

/**
 * Serves a page that shows the video to the browsers of the same network. Every address starts with a code, so that
 * only those who receive the full address can watch.
 */
final class VideoServer implements Closeable {
    /** A file of the page. The one named "" is the page itself. */
    record File(String type, byte[] body) {}

    static final int USUAL_PORT = 8080;
    private static final int MOST_CONNECTIONS = 12;
    private static final int IDLE_MS = 15_000;
    private static final long WRONG_CODE_MS = 500;   /* makes guessing the code slow */
    private static final long WATCHING_MS = 4000;

    private final ServerSocket socket;
    private final String root;
    private final Map<String, File> files;
    private final ShotSource source;
    private final Semaphore room = new Semaphore(MOST_CONNECTIONS);
    private final Set<Socket> open = ConcurrentHashMap.newKeySet();
    private final Map<String, Long> watchers = new ConcurrentHashMap<>();

    VideoServer(String code, Map<String, File> files, ShotSource source) throws IOException {
        this.root = "/" + code + "/";
        this.files = files;
        this.source = source;
        this.socket = listen();
        new Thread(this::accept, "video server").start();
    }

    private static ServerSocket listen() throws IOException {
        try {
            return new ServerSocket(USUAL_PORT);
        } catch (IOException busy) {
            return new ServerSocket(0);
        }
    }

    int port() {
        return socket.getLocalPort();
    }

    /** The devices that have asked for a picture in the last seconds. */
    int watching() {
        long now = now();
        watchers.values().removeIf(last -> now - last > WATCHING_MS);
        return watchers.size();
    }

    private static long now() {
        return System.nanoTime() / 1_000_000;
    }

    private void accept() {
        while (!socket.isClosed()) {
            try {
                Socket client = socket.accept();
                if (!room.tryAcquire()) {
                    client.close();
                    continue;
                }
                open.add(client);
                new Thread(() -> serve(client), "video client").start();
            } catch (IOException e) {
                /* Closing the server ends the wait this way. Any other failure affects one client only. */
            }
        }
    }

    private void serve(Socket client) {
        try (client) {
            client.setSoTimeout(IDLE_MS);
            client.setTcpNoDelay(true);
            InputStream in = new BufferedInputStream(client.getInputStream());
            for (HttpRequest request; (request = HttpRequest.read(in)) != null;) {
                client.getOutputStream().write(answer(request, client.getInetAddress().getHostAddress()));
            }
        } catch (IOException | InterruptedException e) {
            /* The browser left, or sent something else. It opens a new connection if it needs one. */
        } finally {
            open.remove(client);
            room.release();
        }
    }

    private byte[] answer(HttpRequest request, String from) throws IOException, InterruptedException {
        if (!request.method().equals("GET")) return plain("405 Method Not Allowed");
        if (!request.path().startsWith(root)) {
            Thread.sleep(WRONG_CODE_MS);
            return plain("404 Not Found");
        }
        String name = request.path().substring(root.length());
        if (name.equals("picture")) {
            watchers.put(from, now());
            Shot shot = source.newerThan(number(request.query()));
            return shot == null ? plain("204 No Content")
                    : HttpRequest.response("200 OK", "image/jpeg", "X-Picture: " + shot.number() + "\r\n", shot.jpeg());
        }
        File file = files.get(name);
        return file == null ? plain("404 Not Found") : HttpRequest.response("200 OK", file.type(), "", file.body());
    }

    private static byte[] plain(String status) {
        return HttpRequest.response(status, "text/plain", "", new byte[0]);
    }

    private static long number(String query) {
        try {
            return query.startsWith("after=") ? Long.parseLong(query.substring(6)) : -1;
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    @Override public void close() throws IOException {
        socket.close();
        for (Socket client : open) client.close();
    }
}
