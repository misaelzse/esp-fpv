package org.espdroid.app.receiver;

import java.util.ArrayList;
import java.util.List;

/** One of the 48 analog video channels, named by the letter of its band and its number, such as R1. */
public record Channel(char band, int number, int mhz) {
    public static final int PER_BAND = 8;

    /** The bands in the order in which the firmware goes through them. */
    public static final String BANDS = "RABEFL";

    /** Every channel, band by band, in the order of the firmware. */
    public static final List<Channel> ALL = all(new int[][] {
        {5658, 5695, 5732, 5769, 5806, 5843, 5880, 5917},
        {5865, 5845, 5825, 5805, 5785, 5765, 5745, 5725},
        {5733, 5752, 5771, 5790, 5809, 5828, 5847, 5866},
        {5705, 5685, 5665, 5645, 5885, 5905, 5925, 5945},
        {5740, 5760, 5780, 5800, 5820, 5840, 5860, 5880},
        {5362, 5399, 5436, 5473, 5510, 5547, 5584, 5621},
    });

    private static List<Channel> all(int[][] mhz) {
        List<Channel> channels = new ArrayList<>();
        for (int band = 0; band < mhz.length; band++) {
            for (int i = 0; i < PER_BAND; i++) channels.add(new Channel(BANDS.charAt(band), i + 1, mhz[band][i]));
        }
        return List.copyOf(channels);
    }

    /** The channel with this name, or null. */
    public static Channel named(String name) {
        for (Channel channel : ALL) if (channel.name().equals(name)) return channel;
        return null;
    }

    public String name() {
        return "" + band + number;
    }

    /** The same number in the band that follows. */
    public Channel nextBand() {
        return ALL.get((ALL.indexOf(this) + PER_BAND) % ALL.size());
    }

    /** The channel that follows in the same band. */
    public Channel nextInBand() {
        int index = ALL.indexOf(this);
        return ALL.get(index - index % PER_BAND + number % PER_BAND);
    }
}
