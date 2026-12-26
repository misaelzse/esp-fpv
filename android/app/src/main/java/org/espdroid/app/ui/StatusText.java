package org.espdroid.app.ui;

import android.content.res.Resources;
import org.espdroid.app.R;
import org.espdroid.app.receiver.ReceiverState;
import org.espdroid.app.usb.BoardFinder;

/** Puts the state of the receiver into words. */
final class StatusText {
    private StatusText() {}

    static String of(Resources text, ReceiverState state) {
        return switch (state.phase()) {
            case IDENTIFYING -> text.getString(R.string.identifying);
            case UNKNOWN_BOARD -> text.getString(R.string.unknown_board);
            case SCANNING -> text.getString(R.string.scanning);
            case NO_USB_VIDEO -> text.getString(R.string.no_usb_video);
            case NO_VIDEO -> text.getString(R.string.no_video, channel(text, state));
            case SHOWING -> text.getString(R.string.showing, channel(text, state), state.picturesPerSecond());
        };
    }

    static String of(Resources text, BoardFinder.Problem problem) {
        return text.getString(switch (problem) {
            case NO_BOARD -> R.string.no_board;
            case SEVERAL_BOARDS -> R.string.several_boards;
            case NO_PERMISSION -> R.string.no_permission;
            case OPEN_FAILED -> R.string.open_failed;
        });
    }

    private static String channel(Resources text, ReceiverState state) {
        return state.channel().isEmpty() ? text.getString(R.string.no_channel)
                : text.getString(R.string.channel, state.channel(), state.mhz());
    }
}
