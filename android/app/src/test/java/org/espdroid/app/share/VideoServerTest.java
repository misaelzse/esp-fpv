package org.espdroid.app.share;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

public final class VideoServerTest {
    private static final byte[] PAGE = "page".getBytes(StandardCharsets.US_ASCII);

    private VideoServer server;

    @Before public void open() throws IOException {
        server = new VideoServer("abc234", Map.of("", new VideoServer.File("text/html", PAGE)),
                number -> number == 7 ? null : new Shot(7, new byte[] {1, 2, 3}));
    }

    @After public void close() throws IOException {
        server.close();
    }

    private HttpURLConnection get(String path) throws IOException {
        return (HttpURLConnection) new URL("http://127.0.0.1:" + server.port() + path).openConnection();
    }

    @Test public void servesThePageAndThePictures() throws IOException {
        assertArrayEquals(PAGE, get("/abc234/").getInputStream().readAllBytes());
        assertEquals(0, server.watching());
        HttpURLConnection picture = get("/abc234/picture?after=0");
        assertArrayEquals(new byte[] {1, 2, 3}, picture.getInputStream().readAllBytes());
        assertEquals("7", picture.getHeaderField("X-Picture"));
        assertEquals("image/jpeg", picture.getContentType());
        assertEquals(204, get("/abc234/picture?after=7").getResponseCode());
        assertEquals(200, get("/abc234/picture?after=nonsense").getResponseCode());
        assertEquals(1, server.watching());
    }

    @Test public void hidesEverythingWithoutTheCode() throws IOException {
        for (String path : new String[] {"/", "/picture", "/abc235/", "/abc234", "/abc234/other"}) {
            assertEquals(path, 404, get(path).getResponseCode());
        }
    }

    @Test public void survivesClientsThatSpeakNonsense() throws IOException {
        for (String text : new String[] {"nonsense\r\n\r\n", "GET /abc234/", "x".repeat(20_000)}) {
            try (Socket client = new Socket("127.0.0.1", server.port())) {
                client.getOutputStream().write(text.getBytes(StandardCharsets.US_ASCII));
                client.shutdownOutput();
                assertEquals(-1, client.getInputStream().read());
            } catch (IOException e) {
                assertTrue("only the long text may be cut off: " + e, text.length() > 8192);
            }
        }
        assertEquals(200, get("/abc234/").getResponseCode());
    }
}
