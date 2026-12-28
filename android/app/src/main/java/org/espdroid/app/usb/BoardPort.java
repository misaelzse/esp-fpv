package org.espdroid.app.usb;

import static android.hardware.usb.UsbConstants.USB_CLASS_CDC_DATA;
import static android.hardware.usb.UsbConstants.USB_DIR_IN;
import static android.hardware.usb.UsbConstants.USB_DIR_OUT;
import static android.hardware.usb.UsbConstants.USB_ENDPOINT_XFER_BULK;

import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.hardware.usb.UsbRequest;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.concurrent.TimeoutException;
import org.espdroid.app.receiver.Link;

/**
 * The USB serial port of an Espressif chip. It never sets DTR or RTS, because their sequences restart the board.
 * Several reads wait at the same time, so that the board can send without pauses.
 */
final class BoardPort implements Link {
    static final int VENDOR = 0x303a;
    static final int PRODUCT = 0x1001;
    private static final int READS = 4;
    private static final int READ_BYTES = 2048; /* 7 ms at 300 kB/s */
    private static final int READ_WAIT_MS = 100;
    private static final int WRITE_WAIT_MS = 350;

    private final UsbManager manager;
    private final UsbDevice device;
    private final UsbDeviceConnection connection;
    private final UsbInterface data;
    private final UsbEndpoint out;
    private final UsbRequest[] reads = new UsbRequest[READS];
    private volatile boolean closed;

    static boolean bridge(UsbDevice device) {
        return device.getVendorId() == 0x1a86 && device.getProductId() == 0x7523;
    }

    @Override public boolean serialBridge() { return bridge(device); }

    static boolean accepts(UsbDevice device) {
        return bridge(device) || (device.getVendorId() == VENDOR && device.getProductId() == PRODUCT);
    }

    static BoardPort open(UsbManager manager, UsbDevice device) throws IOException {
        UsbDeviceConnection connection = manager.openDevice(device);
        if (connection == null) throw new IOException("open failed");
        try {
            return new BoardPort(manager, device, connection);
        } catch (IOException | RuntimeException e) {
            connection.close();
            throw e;
        }
    }

    private BoardPort(UsbManager manager, UsbDevice device, UsbDeviceConnection connection) throws IOException {
        this.manager = manager;
        this.device = device;
        this.connection = connection;
        this.data = dataInterface(device);
        UsbEndpoint in = endpoint(data, USB_DIR_IN);
        this.out = endpoint(data, USB_DIR_OUT);
        if (!connection.claimInterface(data, true)) throw new IOException("interface busy");
        if (serialBridge()) Ch340.setup((request, value, index) ->
                connection.controlTransfer(0x40, request, value, index, null, 0, WRITE_WAIT_MS));
        for (int i = 0; i < READS; i++) {
            UsbRequest read = reads[i] = new UsbRequest();
            if (!read.initialize(connection, in)) throw new IOException("request refused");
            ByteBuffer buffer = ByteBuffer.allocate(serialBridge() ? in.getMaxPacketSize() : READ_BYTES);
            read.setClientData(buffer);
            if (!read.queue(buffer)) throw new IOException("read refused");
        }
    }

    boolean closed() {
        return closed;
    }

    private static UsbInterface dataInterface(UsbDevice device) throws IOException {
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface candidate = device.getInterface(i);
            if (candidate.getInterfaceClass() == USB_CLASS_CDC_DATA
                    || (bridge(device) && candidate.getInterfaceClass() == 0xff)) return candidate;
        }
        throw new IOException("no serial interface");
    }

    private static UsbEndpoint endpoint(UsbInterface data, int direction) throws IOException {
        for (int i = 0; i < data.getEndpointCount(); i++) {
            UsbEndpoint endpoint = data.getEndpoint(i);
            if (endpoint.getType() == USB_ENDPOINT_XFER_BULK && endpoint.getDirection() == direction) return endpoint;
        }
        throw new IOException("no bulk endpoint");
    }

    @Override public int read(byte[] target) throws IOException {
        UsbRequest done;
        try {
            done = connection.requestWait(READ_WAIT_MS);
        } catch (TimeoutException quiet) {
            checkAttached();
            return 0;
        }
        if (done == null) throw new IOException("read failed");
        ByteBuffer buffer = (ByteBuffer) done.getClientData();
        buffer.flip();
        int count = Math.min(buffer.remaining(), target.length);
        buffer.get(target, 0, count);
        buffer.clear();
        if (count == 0) checkAttached(); /* an unplugged board completes every read at once, empty */
        if (!done.queue(buffer)) throw new IOException("read refused");
        return count;
    }

    private void checkAttached() throws IOException {
        UsbDevice current = manager.getDeviceList().get(device.getDeviceName());
        if (current == null || current.getDeviceId() != device.getDeviceId()) throw new IOException("unplugged");
    }

    @Override public void write(byte[] bytes) throws IOException {
        if (connection.bulkTransfer(out, bytes, bytes.length, WRITE_WAIT_MS) != bytes.length) {
            throw new IOException("write failed");
        }
    }

    @Override public void close() {
        if (closed) return;
        closed = true;
        for (UsbRequest read : reads) {
            read.cancel();
            read.close();
        }
        connection.releaseInterface(data);
        connection.close();
    }
}
