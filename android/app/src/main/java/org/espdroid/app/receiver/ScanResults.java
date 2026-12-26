package org.espdroid.app.receiver;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Collects the drones of a scan. The firmware names one line per channel, and one drone shows up on several. */
final class ScanResults {
    private static final Pattern CANDIDATE = Pattern.compile(
            "^SCAN candidate (\\S+) \\d+ MHz video=-?\\d+ offset_khz=(-?\\d+) quality=(-?\\d+).*");
    private static final int CENTRED_KHZ = 3000;  /* the limit of the firmware for a drone that is on the channel */
    private static final int SAME_DRONE_MHZ = 10; /* two analog videos this close cannot be told apart */

    private final List<FoundDrone> found = new ArrayList<>();
    private List<FoundDrone> sorted = List.of();

    void clear() {
        found.clear();
        sorted = List.of();
    }

    void line(String text) {
        Matcher candidate = CANDIDATE.matcher(text);
        if (!candidate.matches()) return;
        Channel channel = Channel.named(candidate.group(1));
        if (channel == null || Math.abs(Integer.parseInt(candidate.group(2))) > CENTRED_KHZ) return;
        FoundDrone drone = new FoundDrone(channel, Math.max(0, Math.min(100, Integer.parseInt(candidate.group(3)))));
        for (FoundDrone other : List.copyOf(found)) {
            if (Math.abs(other.channel().mhz() - channel.mhz()) >= SAME_DRONE_MHZ) continue;
            if (other.quality() >= drone.quality()) return;
            found.remove(other);
        }
        found.add(drone);
        found.sort(Comparator.comparingInt(FoundDrone::quality).reversed());
        sorted = List.copyOf(found);
    }

    /** The strongest first. */
    List<FoundDrone> found() {
        return sorted;
    }
}
