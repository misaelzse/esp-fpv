import unittest

import context  # noqa: F401
from source.receiver import NO_BOARD, NO_PICTURE, PICTURE, SEARCHING, Receiver

STATUS = "STATUS channel=R3 freq=5732 afc_locked=1 video=1 signal=62 menu=0 fw=5.0.0-usbvideo14"


class ReceiverTest(unittest.TestCase):
    def setUp(self):
        self.keys = ""
        self.receiver = Receiver(self.press)
        self.receiver.plugged(0)

    def press(self, keys):
        self.keys += keys

    def hear(self, *lines, at=0):
        for line in lines:
            self.receiver.line(line, at)
        self.receiver.step(at)

    def test_another_board_gets_no_key(self):
        self.hear("ets Jun  8 2016", "I (30) boot: ESP-IDF", at=1)
        self.receiver.search(2)
        self.hear("CSI_DATA,1,2,3", at=13)
        self.assertEqual(self.keys, "")
        self.assertEqual([self.receiver.state(13), self.receiver.problem(13)], [NO_BOARD, "unknown_board"])
        self.receiver.turn_off()
        self.assertEqual(self.keys, "")

    def test_the_video_is_switched_on_once(self):
        self.hear("HB t_s=5 stage=ready gain=38", at=1)
        self.assertEqual(self.keys, "T")
        self.hear("USBVIDEO off depth=4bit size=auto test=0", "USBVIDEO on 160x144/120 4bit mode=fast auto=1 test=0", at=2)
        self.assertEqual(self.keys, "TV")
        self.receiver.row(3)
        self.assertEqual(self.receiver.state(3), PICTURE)
        self.hear("USBVIDEO off frames=1 packets=2 kB=3", at=3)
        self.assertEqual(self.keys, "TV", "this line ends a change of the size")

    def test_a_video_that_runs_already_is_left_on_and_ended(self):
        self.receiver.row(1)
        self.receiver.step(1)
        self.assertEqual(self.keys, "")
        self.receiver.turn_off()
        self.assertEqual(self.keys, "V")
        self.receiver.row(1.1)
        self.assertTrue(self.receiver.video, "until the board says so")
        self.receiver.line("USBVIDEO off frames=1 packets=2 kB=3", 1.2)
        self.receiver.row(1.3)
        self.assertFalse(self.receiver.video)

    def test_without_a_drone_it_asks_now_and_then(self):
        for second in range(1, 12):
            self.hear(STATUS, "USBVIDEO on std=? depth=4bit frames=0", at=second)
        self.assertEqual(self.keys, "TTT"[:len(self.keys)])
        self.assertEqual([self.receiver.state(11), self.receiver.problem(11)], [NO_PICTURE, None])

    def test_channel_and_signal(self):
        self.hear(STATUS, at=1)
        self.assertEqual([self.receiver.channel, self.receiver.mhz, self.receiver.signal(4)], ["R3", 5732, 62])
        self.assertIsNone(self.receiver.signal(4.1))
        self.hear("[CHANNEL] F4 5800 MHz", at=5)
        self.assertEqual([self.receiver.channel, self.receiver.mhz], ["F4", 5800])

    def test_a_search_ends_with_its_result_or_after_a_while(self):
        self.hear(STATUS, at=1)
        self.receiver.search(2)
        self.receiver.search(2)
        self.hear("STATUS channel=E1 freq=5705 signal=3", at=3)
        self.receiver.row(3)
        self.assertEqual([self.receiver.state(3), self.receiver.channel, self.keys], [SEARCHING, "R3", "Ts"])
        self.hear("SCAN result=found channel=F4", at=4)
        self.assertEqual([self.receiver.state(4), self.keys], [NO_PICTURE, "TsT"])
        self.receiver.search(5)
        self.receiver.step(34.9)
        self.assertEqual(self.receiver.state(34.9), SEARCHING)
        self.receiver.step(35)
        self.assertEqual(self.receiver.state(35), NO_PICTURE)

    def test_firmware_without_video_by_cable(self):
        for second in range(1, 20):
            self.hear("HB t_s=5 stage=ready gain=38", at=second)
        self.assertEqual(self.receiver.problem(19), "no_usb_video")

    def test_a_refused_video(self):
        self.hear("C5VRX5 version=5", "USBVIDEO off depth=4bit size=auto test=0", "USBVIDEO refused memory need=1 free=0 dump=0", at=1)
        self.assertEqual(self.receiver.problem(1), "video_refused")
        self.assertFalse(self.receiver.video)

    def test_pictures_a_second(self):
        self.hear(STATUS)
        for step in range(1, 401):
            for _ in range(12):
                self.receiver.row(step / 100)
            self.receiver.step(step / 100)
        self.assertAlmostEqual(self.receiver.pictures(4, 120), 10, delta=0.5)
        self.assertEqual(self.receiver.pictures(4, 0), 0)


if __name__ == "__main__":
    unittest.main()
