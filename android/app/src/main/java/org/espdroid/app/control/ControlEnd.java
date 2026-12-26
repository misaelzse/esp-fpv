package org.espdroid.app.control;

/** Why a control session ended. In every case the board stops sending and the drone sees the radio go away. */
public enum ControlEnd {
    STOPPED,
    /** The board did not answer as the control firmware does. */
    WRONG_FIRMWARE,
    /** The board does not know any drone yet. */
    NOT_PAIRED,
    /** No drone answered in time. */
    DRONE_NOT_FOUND,
    /** The board ended it: the link was lost, the drone reported failsafe, or its button was pressed. */
    ENDED_BY_BOARD,
    /** The screen stopped responding, so nobody was in control. */
    SCREEN_STALLED,
    /** The drone reports that it is armed without having been asked, or that it is still armed after the release. */
    ARMED_UNEXPECTEDLY,
    /** A late or wrong answer, or the cable came off. */
    CONNECTION_LOST
}
