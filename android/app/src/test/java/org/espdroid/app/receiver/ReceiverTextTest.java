package org.espdroid.app.receiver;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.List;
import org.junit.Test;

/** The lines follow the formats inside the published firmware. */
public final class ReceiverTextTest {
    private final ReceiverText text = new ReceiverText();

    @Test public void doesNotRecognizeOtherFirmware() {
        for (String line : new String[] {"", "ESP-ROM:esp32c3-api1-20210207", "I (24) boot: ESP-IDF v5.5", "READY 1"}) text.line(line);
        assertFalse(text.recognized());
        assertNull(text.video());
    }

    @Test public void recognizesTheHeartbeat() {
        text.line("HB t_s=15 stage=live gain=70 menu=0 startup=0 busy=0");
        assertTrue(text.recognized());
    }

    @Test public void followsTheChannel() {
        text.line("STATUS channel=R1 freq=5658 afc_locked=0 standard=AUTO");
        assertEquals("R1", text.channel());
        assertEquals(5658, text.mhz());
        text.line("[CHANNEL] F4 5800 MHz");
        assertEquals("F4", text.channel());
        text.line("[VIDEO] locked R8 5917 MHz NTSC offset_khz=12 gain=70");
        assertEquals("R8", text.channel());
        assertEquals(5917, text.mhz());
    }

    @Test public void followsTheVideoSwitch() {
        text.line("USBVIDEO on 320x288/240 8bit");
        assertEquals(ReceiverText.Video.ON, text.video());
        text.line("USBVIDEO off frames=3 packets=720 kB=238");
        assertEquals(ReceiverText.Video.OFF, text.video());
        text.line("USBVIDEO on std=NTSC depth=4bit frames=3");
        assertEquals(ReceiverText.Video.ON, text.video());
        text.line("USBVIDEO refused memory need=9000 free=100");
        assertEquals(ReceiverText.Video.OFF, text.video());
    }

    @Test public void scanLastsUntilItsResult() {
        text.scanStarted();
        text.line("SCAN candidate R3 5732 MHz video=1 offset_khz=0 quality=80 ok");
        assertTrue(text.scanning());
        text.line("SCAN result=found channel=R3");
        assertFalse(text.scanning());
    }

    @Test public void listsEachDroneOnceOnItsBestChannel() {
        text.scanStarted();
        for (String line : new String[] {
                "SCAN candidate R4 5769 MHz video=70 offset_khz=900 quality=60 NTSC",
                "SCAN candidate R5 5806 MHz video=40 offset_khz=7400 quality=90 NTSC", /* the same drone, off centre */
                "SCAN candidate A6 5765 MHz video=75 offset_khz=2900 quality=64 NTSC",
                "SCAN candidate F8 5880 MHz video=80 offset_khz=0 quality=95 PAL"}) text.line(line);
        assertEquals(List.of(new FoundDrone(Channel.named("F8"), 95), new FoundDrone(Channel.named("A6"), 64)), text.found());
        text.scanStarted();
        assertEquals(List.of(), text.found());
    }

    @Test public void readsTheSizeOfThePicture() {
        text.line("USBVIDEO on 160x144/120 4bit");
        assertEquals("", text.size());
        text.line("USBVIDEO on 160x144/120 4bit mode=fast auto=1 test=0");
        assertEquals("fast", text.size());
        assertEquals("auto", text.sizeStep());
        text.line("USBVIDEO_RATE mode=normal auto=0 test=0 rows=3000 pictures=16.6");
        assertEquals("normal", text.size());
        assertEquals("normal", text.sizeStep());
    }
}
