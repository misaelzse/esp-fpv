package org.espdroid.app.share;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.util.Collections;

/** Finds the address of this phone in its Wi-Fi network, or in the one it creates as a hotspot. */
final class LocalAddress {
    private LocalAddress() {}

    /** Null without Wi-Fi. The address in the mobile network is of no use to a phone nearby. */
    static String find() throws SocketException {
        String other = null;
        for (NetworkInterface network : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!network.isUp() || network.isLoopback() || network.isPointToPoint()) continue;
            for (InetAddress address : Collections.list(network.getInetAddresses())) {
                if (!(address instanceof Inet4Address) || !address.isSiteLocalAddress()) continue;
                String name = network.getName();
                if (name.startsWith("wlan") || name.startsWith("ap") || name.startsWith("swlan")) {
                    return address.getHostAddress();
                }
                if (!name.startsWith("rmnet") && !name.startsWith("ccmni")) other = address.getHostAddress();
            }
        }
        return other;
    }
}
