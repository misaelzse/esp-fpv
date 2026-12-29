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

    private static final Pattern SIZE = Pattern.compile("^USBVIDEO(?:_RATE| on \\S+ [48]bit) mode=(fast|normal|sharp) auto=([01])\\b.*");
    static final String AUTOMATIC = "auto";

    private boolean recognized;
    private final ScanResults results = new ScanResults();
    private boolean scanning;
    private Video video;
    private String size = "";
    private boolean automaticSize;
    private String channel = "";
    private int mhz;

    public void line(String text) {
        recognized |= FIRMWARE.matcher(text).matches();
        if (text.startsWith("USBVIDEO on")) video = Video.ON;
        if (text.startsWith("USBVIDEO off") || text.startsWith("USBVIDEO refused")) video = Video.OFF;
        Matcher sized = SIZE.matcher(text);
        if (sized.matches()) {
            size = sized.group(1);
            automaticSize = sized.group(2).equals("1");
        }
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

    /** The size of the picture: fast, normal or sharp, or an empty text for firmware without a choice. */
    public String size() {
        return size;
    }

    /** The place among the sizes that the key steps through, where automatic is one of its own. */
    String sizeStep() {
        return automaticSize ? AUTOMATIC : size;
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
