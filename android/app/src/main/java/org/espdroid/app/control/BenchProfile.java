package org.espdroid.app.control;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.function.LongSupplier;
import org.espdroid.app.boards.BoardProbe;
import org.espdroid.app.boards.BoardKind;
import org.espdroid.app.receiver.Link;

/** USB-only setup after discovery. Recheck the exact firmware and empty storage before any write. */
public final class BenchProfile {
    public enum Result { EMPTY, EXISTS, SAVED, DENIED, ERROR }
    private final Link link;
    private final BoardKind kind;
    private final LongSupplier clock;

    BenchProfile(Link link, LongSupplier clock) {
        this(link, clock, BoardKind.TX8266);
    }

    public BenchProfile(Link link, LongSupplier clock, BoardKind kind) {
        this.kind = kind;
        this.link = link;
        this.clock = clock;
    }

    private String ask(byte[] request) throws IOException {
        link.write(request);
        byte[] data = new byte[128];
        long start = clock.getAsLong();
        StringBuilder answer = new StringBuilder();
        while (clock.getAsLong() - start < 1800) {
            int count = link.read(data);
            if (count < 0 || count > data.length) throw new IOException("USB");
            for (int i = 0; i < count; i++) {
                int value = data[i] & 255;
                if (value == '\r') continue;
                if (value == '\n') {
                    if (answer.length() == 0) continue;
                    if (i + 1 != count) throw new IOException("Unexpected reply");
                    return answer.toString();
                }
                if (value < 32 || value > 126 || answer.length() > 64) throw new IOException("USB");
                answer.append((char)value);
            }
        }
        throw new IOException("USB timeout");
    }

    private String ask(String command) throws IOException {
        return ask(command.getBytes(StandardCharsets.US_ASCII));
    }

    public static boolean valid(char[] phrase) {
        if (phrase == null || phrase.length < 1 || phrase.length > 96) return false;
        boolean content = false;
        for (char c : phrase) {
            if (c < 32 || c > 126) return false;
            if (c != ' ') content = true;
        }
        return content;
    }

    /** The optional phrase is consumed once and erased, even on failure. */
    public Result setup(char[] phrase) {
        byte[] command = null;
        try {
            boolean match = switch (kind) {
                case TX8266 -> link.serialBridge() && BoardProbe.ESP8266_ID.equals(ask("ID?\n"));
                case CONTROL -> !link.serialBridge() && "CONTROLS 1".equals(ask("CONTROLS?\n"));
                case MONITOR -> !link.serialBridge() && BoardProbe.C6_ID.equals(ask("ID?\n"));
                default -> false;
            };
            if (!match) return Result.ERROR;
            String profile = ask("ELRSUID?\n");
            if (profile.equals("ELRSUID SET")) return Result.EXISTS;
            if (!profile.equals("ELRSUID NONE")) return Result.ERROR;
            if (phrase == null) return Result.EMPTY;
            if (!valid(phrase)) return Result.DENIED;
            byte[] header = "ELRSPHRASE ".getBytes(StandardCharsets.US_ASCII);
            command = Arrays.copyOf(header, header.length + phrase.length + 1);
            for (int i=0; i<phrase.length; i++) {
                command[header.length+i] = (byte)phrase[i];
            }
            command[command.length-1] = '\n';
            if (!ask(command).equals("OK")) return Result.DENIED;
            return ask("ELRSUID?\n").equals("ELRSUID SET") ? Result.SAVED : Result.ERROR;
        } catch (IOException | RuntimeException e) {
            return Result.ERROR;
        } finally {
            if (phrase != null) Arrays.fill(phrase, '\0');
            if (command != null) Arrays.fill(command, (byte)0);
        }
    }
}
