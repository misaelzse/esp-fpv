package org.espdroid.app.control;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.espdroid.app.control.DroneReading.Status;
import org.junit.Test;

public final class DroneReportsTest {
    private final DroneReports reports = new DroneReports();

    private void hear(long now, String... lines) {
        for (String line : lines) reports.line(line, now);
    }

    @Test public void readsWhatTheDroneSays() {
        hear(0, "BL 1 57 0 93 28 1", "BF ANGL*", "BV 1 387 22 40", "BI 1745 -873 0");
        DroneReading drone = reports.read(100);
        assertTrue(drone.connected());
        assertEquals(93, drone.linkQuality());
        assertEquals(-57, drone.signalDbm());
        assertEquals(Status.READY, drone.status());
        assertEquals("ANGL", drone.mode());
        assertEquals(new DroneReading.Battery(3.87, .22, 1), drone.battery());
        assertEquals(new DroneReading.Attitude(10, -5, 0), drone.attitude());
        assertEquals(ArmBlock.NONE, reports.block(100, false));
    }

    @Test public void eachValueExpiresByItself() {
        hear(0, "BL 1 57 0 93 28 1", "BF ANGL*", "BB 39 3 10 80", "BI 0 0 0");
        hear(1100, "BR 2");
        assertNull(reports.read(1300).attitude());
        assertEquals(Status.READY, reports.read(1300).status());
        hear(1600, "BL 3 57 0 93 28 1");
        assertEquals(Status.UNKNOWN, reports.read(1700).status());
        assertNotNull(reports.read(1700).battery());
        assertNull(reports.read(2500).battery());
        assertEquals(DroneReading.NONE, reports.read(3000));
    }

    @Test public void anotherModelOrARepeatedCounterIsNoLink() {
        hear(0, "BL 1 57 0 93 28 0");
        assertFalse(reports.read(0).connected());
        hear(0, "BL 5 57 0 93 28 1");
        hear(1300, "BL 5 57 0 93 28 1", "BR 4");
        assertFalse(reports.read(1300).connected());
    }

    @Test public void onlyTheMarkOfBetaflightMeansDisarmed() {
        hear(0, "BL 1 57 0 93 28 1", "BB 39 3 10 80");
        String[] lines = {"BF ANGL*", "BF ANGL!", "BF ANGL?", "BF ANGL", "BF !FS!"};
        Status[] meanings = {Status.READY, Status.BLOCKED, Status.WAITING_FOR_GPS, Status.ARMED, Status.FAILSAFE};
        for (int i = 0; i < lines.length; i++) {
            hear(0, lines[i]);
            assertEquals(lines[i], meanings[i], reports.read(0).status());
        }
    }

    @Test public void theReasonsNotToArmComeFromTheDrone() {
        assertEquals(ArmBlock.NO_LINK, reports.block(0, false));
        hear(0, "BL 1 57 0 40 28 1");
        assertEquals(ArmBlock.WEAK_LINK, reports.block(0, false));
        hear(0, "BL 2 57 0 90 28 1");
        assertEquals(ArmBlock.NO_STATUS, reports.block(0, false));
        hear(0, "BF ANGL!");
        assertEquals(ArmBlock.DRONE_REFUSES, reports.block(0, false));
        hear(0, "BF HOR*");
        assertEquals(ArmBlock.NOT_IN_ANGLE, reports.block(0, false));
        hear(0, "BF ANGL*");
        assertEquals(ArmBlock.NO_VOLTAGE, reports.block(0, false));
        hear(0, "BB 74 3 10 80");
        assertEquals(ArmBlock.WRONG_VOLTAGE, reports.block(0, false));
        hear(0, "BB 39 3 10 80");
        assertEquals(ArmBlock.NONE, reports.block(0, false));
        hear(0, "BS 26 4");
        assertEquals(ArmBlock.DRONE_REFUSES, reports.block(0, false));
        hear(0, "BF ANGL");
        assertEquals(ArmBlock.WAITING_FOR_DISARM, reports.block(0, false));
        assertEquals(ArmBlock.NONE, reports.block(0, true));
        assertEquals(ArmBlock.NO_LINK, reports.block(400, true));
    }

    @Test public void damagedLinesChangeNothing() {
        hear(0, "BL 1 57 0 93 28 1", "BL 2 57 0 193 28 1", "BL", "BL 3", "BB 1", "BF ANGL#", "BX 1 2", "", "BI 1 2 3 4");
        assertEquals(93, reports.read(0).linkQuality());
        assertEquals(Status.UNKNOWN, reports.read(0).status());
        assertNull(reports.read(0).battery());
    }
}
