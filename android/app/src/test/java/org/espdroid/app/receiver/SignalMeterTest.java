package org.espdroid.app.receiver;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class SignalMeterTest {
    private final SignalMeter meter = new SignalMeter();

    private int strength(int gain) {
        meter.line("FIELD_DIAG t=103 t_ms=103567 sync_valid_pct=62 measurement_coverage_pct=80 gain=" + gain
                + " max=83 rf_stage=8 rf_code=231 p50=21 p95=31 coherence=97 fw=1", 0);
        return meter.strength(0);
    }

    @Test public void lessGainMeansMoreSignal() {
        assertEquals(100, strength(20));
        assertEquals(50, strength(50));
        assertEquals(0, strength(80));
        assertEquals(0, strength(83));
        assertEquals(100, strength(12));
    }

    @Test public void forgetsAnOldReport() {
        assertEquals(SignalMeter.UNKNOWN, meter.strength(0));
        strength(30);
        assertEquals(83, meter.strength(2999));
        assertEquals(SignalMeter.UNKNOWN, meter.strength(3000));
    }

    @Test public void turnsTheReportsOnOnlyOnce() {
        assertEquals(ReceiverKey.SIGNAL_REPORTS, meter.next(0));
        assertNull(meter.next(3999));
        meter.line("FIELD_DIAG stream=1 (one line per second; R toggles)", 0);
        assertNull(meter.next(60_000));
        assertTrue(meter.on());
        meter.line("FIELD_DIAG stream=0 (one line per second; R toggles)", 0);
        assertFalse(meter.on());
    }
}
