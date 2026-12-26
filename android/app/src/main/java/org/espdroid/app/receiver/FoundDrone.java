package org.espdroid.app.receiver;

/** A drone that the last scan found, on the channel that fits it best. The quality goes from 0 to 100. */
public record FoundDrone(Channel channel, int quality) {}
