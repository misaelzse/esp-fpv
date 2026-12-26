package org.espdroid.app.receiver;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** What the firmware says in its lines of text. */
public final class ReceiverText {
    /** Null means that the firmware has not said. */
    public enum Video { ON, OFF }

    private static final Pattern FIRMWARE = Pattern.compile("^(HB t_s=\\d+ stage=|C5VRX5 |USBVIDEO |STATUS channel=|\\[CHANNEL\\] ).*");
    private static final Pattern TUNED = Pattern.compile("^(?:\\[CHANNEL\\]|\\[VIDEO\\] locked) (\\S+) (\\d+) MHz.*");
    private static final Pattern STATUS = Pattern.compile("^(?:STATUS|CONTROL) channel=(\\S+) freq=(\\d+).*");

    private boolean recognized;
    private final ScanResults results = new ScanResults();
    private boolean scanning;
    private Video video;
    private String channel = "";
    private int mhz;

    public void line(String text) {
        recognized |= FIRMWARE.matcher(text).matches();
        if (text.startsWith("USBVIDEO on")) video = Video.ON;
        if (text.startsWith("USBVIDEO off") || text.startsWith("USBVIDEO refused")) video = Video.OFF;
        Matcher tuned = TUNED.matcher(text);
        if (!tuned.matches()) tuned = STATUS.matcher(text);
        if (tuned.matches()) {
            channel = tuned.group(1);
            mhz = Integer.parseInt(tuned.group(2));
        }
        if (text.startsWith("SCAN result=")) scanning = false;
        results.line(text);
    }

    /** The firmware announces only the end of a scan. */
    void scanStarted() {
        scanning = true;
        results.clear();
    }

    /** For a board that did not scan, or whose announcement was lost. */
    void scanAbandoned() {
        scanning = false;
    }

    /** True once a line proves that the board runs this receiver. Other ESP32 boards look the same over USB. */
    public boolean recognized() {
        return recognized;
    }

    public Video video() {
        return video;
    }

    public boolean scanning() {
        return scanning;
    }

    /** The drones of the last scan, the strongest first. */
    public List<FoundDrone> found() {
        return results.found();
    }

    /** The name of the channel, such as R1, or an empty text. */
    public String channel() {
        return channel;
    }

    public int mhz() {
        return mhz;
    }
}
