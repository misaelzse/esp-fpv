package org.espdroid.app.ui;

import android.content.res.Resources;
import org.espdroid.app.R;
import org.espdroid.app.receiver.Channel;
import org.espdroid.app.receiver.ReceiverState;
import org.espdroid.app.usb.BoardFinder;

/** The receiver reports scan activity, not a percentage or a list of tried channels. */
record StatusText(String title, String detail, int icon, boolean waiting) {
    static StatusText of(Resources text, ReceiverState state) {
        if (state.target() != null) {
            return new StatusText(text.getString(R.string.tuning, state.target().name()),
                    text.getString(R.string.tune_help), R.drawable.ic_radio, true);
        }
        return switch (state.phase()) {
            case IDENTIFYING -> new StatusText(text.getString(R.string.identifying),
                    text.getString(R.string.identify_help), R.drawable.ic_board, true);
            case UNKNOWN_BOARD -> new StatusText(text.getString(R.string.unknown_board),
                    text.getString(R.string.unsupported_help), R.drawable.ic_board, false);
            case SCANNING -> new StatusText(text.getString(R.string.scanning),
                    text.getQuantityString(R.plurals.scan_help, Channel.ALL.size(), Channel.ALL.size()), R.drawable.ic_radio, true);
            case NO_USB_VIDEO -> new StatusText(text.getString(R.string.no_usb_video),
                    text.getString(R.string.firmware_help), R.drawable.ic_board, false);
            case NO_VIDEO -> new StatusText(text.getString(R.string.no_video),
                    text.getString(R.string.no_video_help), R.drawable.ic_no_video, false);
            case SHOWING -> null;
        };
    }

    static int error(BoardFinder.Problem problem) {
        return switch (problem) {
            case NO_BOARD -> R.string.no_board;
            case TOO_MANY_BOARDS -> R.string.too_many_boards;
            case NO_PERMISSION -> R.string.no_permission;
            case OPEN_FAILED -> R.string.open_failed;
            case UNKNOWN_BOARD -> R.string.unknown_boards;
        };
    }

    static String channel(Resources text, ReceiverState state) {
        return state.channel().isEmpty() ? text.getString(R.string.no_channel)
                : text.getString(R.string.channel, state.channel(), state.mhz());
    }
}
