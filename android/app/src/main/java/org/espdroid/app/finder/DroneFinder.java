package org.espdroid.app.finder;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;

/** Plays the sound of the finder while it runs. Its methods belong to one thread. */
public final class DroneFinder {
    private static final int PIECE = FinderSound.RATE / 50; /* a new strength is heard within a few hundredths of a second */

    private volatile int strength = -1;
    private volatile boolean silent;
    private Player player;

    /** The strength of the signal, from 0 to 100, or negative while unknown. */
    public void hear(int strength) {
        this.strength = strength;
    }

    public boolean running() {
        return player != null;
    }

    /** True if the phone refused to play. The strength on the screen is still right. */
    public boolean silent() {
        return silent;
    }

    public void start() {
        if (player != null) return;
        silent = false;
        player = new Player();
        player.start();
    }

    public void stop() {
        if (player == null) return;
        player.stopped = true;
        player = null;
    }

    private final class Player extends Thread {
        volatile boolean stopped;

        Player() {
            super("finder");
        }

        @Override public void run() {
            AudioTrack track = null;
            try {
                track = open();
                track.play();
                FinderSound sound = new FinderSound();
                short[] piece = new short[PIECE];
                while (!stopped) {
                    sound.next(piece, strength);
                    if (track.write(piece, 0, piece.length) < 0) throw new IllegalStateException("write failed");
                }
            } catch (UnsupportedOperationException | IllegalStateException | IllegalArgumentException e) {
                if (!stopped) silent = true; /* another app may hold the audio, or the phone may have none */
            } finally {
                if (track != null) track.release();
            }
        }

        private AudioTrack open() {
            AudioFormat format = new AudioFormat.Builder().setSampleRate(FinderSound.RATE)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build();
            int smallest = AudioTrack.getMinBufferSize(FinderSound.RATE, AudioFormat.CHANNEL_OUT_MONO,
                    AudioFormat.ENCODING_PCM_16BIT); /* negative on failure, and the builder then decides */
            return new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                    .setAudioFormat(format).setBufferSizeInBytes(Math.max(smallest, 2 * PIECE)).build();
        }
    }
}
