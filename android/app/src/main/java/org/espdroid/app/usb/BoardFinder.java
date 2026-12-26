package org.espdroid.app.usb;

import android.content.Context;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbManager;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.espdroid.app.receiver.Link;

/** Finds the board and asks for permission to use it. For the main thread. */
public final class BoardFinder {
    public enum Problem { NO_BOARD, SEVERAL_BOARDS, NO_PERMISSION, OPEN_FAILED }

    public interface Listener {
        void opened(Link link);
        void failed(Problem problem);
    }

    private final Context context;
    private final Listener listener;
    private final UsbManager manager;
    private boolean active;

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
    }

    /** Opens the board. Without permission it asks for it if `ask`, and otherwise reports the problem. */
    public void find(boolean ask) {
        if (!active) return;
        List<UsbDevice> boards = new ArrayList<>();
        for (UsbDevice device : manager.getDeviceList().values()) if (BoardPort.accepts(device)) boards.add(device);
        if (boards.size() != 1) {
            listener.failed(boards.isEmpty() ? Problem.NO_BOARD : Problem.SEVERAL_BOARDS);
        } else if (manager.hasPermission(boards.get(0))) {
            open(boards.get(0));
        } else if (ask) {
            manager.requestPermission(boards.get(0), PermissionAnswer.then(context, () -> find(false)));
        } else {
            listener.failed(Problem.NO_PERMISSION);
        }
    }

    private void open(UsbDevice board) {
        try {
            listener.opened(BoardPort.open(manager, board));
        } catch (IOException | RuntimeException e) {
            listener.failed(Problem.OPEN_FAILED);
        }
    }
}
