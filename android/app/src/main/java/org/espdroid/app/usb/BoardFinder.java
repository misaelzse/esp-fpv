package org.espdroid.app.usb;

import android.content.Context;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.espdroid.app.boards.Boards;
import org.espdroid.app.receiver.Link;

/** Finds the boards that are not in use yet, asks for permission, and learns what each one is for. For the main thread. */
public final class BoardFinder {
    public enum Problem { NO_BOARD, TOO_MANY_BOARDS, NO_PERMISSION, OPEN_FAILED, UNKNOWN_BOARD }

    public interface Listener {
        /** Asking the boards what they are takes up to some seconds. The answer is one of the other calls. */
        void identifying();
        void opened(Boards boards);
        void failed(Problem problem);
    }

    private static final int MOST_BOARDS = 4;

    private final Context context;
    private final Listener listener;
    private final UsbManager manager;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, BoardPort> open = new HashMap<>();
    private final Set<String> asked = new HashSet<>();
    private boolean active;
    private boolean busy;
    private boolean again;

    public BoardFinder(Context context, Listener listener) {
        this.context = context;
        this.listener = listener;
        this.manager = context.getSystemService(UsbManager.class);
    }

    public void start() {
        active = true;
    }

    /** An answer that arrives later opens nothing. */
    public void stop() {
        active = false;
        again = false;
    }

    /** Opens the boards. It asks for the permissions that are missing if `ask`, and otherwise does without those boards. */
    public void find(boolean ask) {
        asked.clear();
        next(ask);
    }

    private void next(boolean ask) {
        if (!active) return;
        if (busy) {
            again = true; /* a board that was plugged in while the others were identified */
            return;
        }
        List<UsbDevice> boards = unused();
        // A plain serial adapter is only probed on an explicit connection request.
        if (!ask) boards.removeIf(BoardPort::bridge);
        if (boards.isEmpty() || boards.size() > MOST_BOARDS) {
            listener.failed(boards.isEmpty() ? Problem.NO_BOARD : Problem.TOO_MANY_BOARDS);
            return;
        }
        for (UsbDevice board : boards) {
            if (!ask || manager.hasPermission(board) || !asked.add(board.getDeviceName())) continue;
            manager.requestPermission(board, PermissionAnswer.then(context, () -> next(true)));
            return;
        }
        boards.removeIf(board -> !manager.hasPermission(board));
        if (boards.isEmpty()) listener.failed(Problem.NO_PERMISSION);
        else identify(boards);
    }

    private List<UsbDevice> unused() {
        open.values().removeIf(BoardPort::closed);
        List<UsbDevice> boards = new ArrayList<>();
        for (UsbDevice device : manager.getDeviceList().values()) {
            if (BoardPort.accepts(device) && !open.containsKey(device.getDeviceName())) boards.add(device);
        }
        return boards;
    }

    private void identify(List<UsbDevice> boards) {
        List<Link> links = new ArrayList<>();
        for (UsbDevice board : boards) {
            try {
                BoardPort port = BoardPort.open(manager, board);
                open.put(board.getDeviceName(), port);
                links.add(port);
            } catch (IOException | RuntimeException e) {
                /* Another app may hold this board. The other one can still be used. */
            }
        }
        if (links.isEmpty()) {
            listener.failed(Problem.OPEN_FAILED);
            return;
        }
        busy = true;
        listener.identifying();
        new Thread(() -> {
            Boards found = Boards.identify(links, SystemClock::elapsedRealtime);
            main.post(() -> identified(found));
        }, "boards").start();
    }

    private void identified(Boards found) {
        busy = false;
        if (!active) found.close();
        else if (found.none()) listener.failed(Problem.UNKNOWN_BOARD);
        else listener.opened(found);
        if (again) {
            again = false;
            if (!unused().isEmpty()) find(false);
        }
    }
}
