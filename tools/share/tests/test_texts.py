import json
import re
import unittest

from context import SHARE
from source import helpers, local_address, texts
from source.pages import Pages
from source.recording import MOST_BYTES_PER_SECOND, Recording
from context import FIXTURES


class TextsTest(unittest.TestCase):
    def test_both_languages_have_the_same_texts(self):
        spanish, english = (texts.load(language) for language in texts.LANGUAGES)
        for part in english:
            self.assertEqual(spanish[part].keys(), english[part].keys())
            for name in english[part]:
                places = [sorted(re.findall(r"\{\w+\}", language[part][name])) for language in (spanish, english)]
                self.assertEqual(*places, name)

    def test_the_pages_use_every_text_and_have_none_of_their_own(self):
        for name in ("page", "panel", "refusal"):
            template = (SHARE / name / f"{name}.html").read_text(encoding="utf-8")
            self.assertEqual({*texts.PLACE.findall(template)} - {"language"}, {*texts.load("en")[name]})
            words = re.sub(r"<[^>]*>|\{\{\w+\}\}", "", template).split()
            self.assertEqual(words, ["esp-fpv", *[":"] * words.count(":")])
            self.assertIn(b'<html lang="es">', Pages(name).get("", "es").body)

    def test_the_language_of_a_browser(self):
        for header, language in (("es-AR,es;q=0.9,en;q=0.8", "es"), ("en-US", "en"), ("de,es;q=0.5", "es"), ("", "en")):
            self.assertEqual(texts.of_browser(header), language)

    def test_every_state_of_the_contract_has_its_text(self):
        page = texts.load("en")["page"]
        document = (SHARE.parents[1] / "docs" / "shared-pictures.md").read_text(encoding="utf-8")
        for name in ("waiting", "no_picture", "searching", "no_board", "lost", "ended"):
            for language in texts.LANGUAGES:
                self.assertIn(f"| {texts.load(language)['page'][name]} |", document)
        self.assertIn(page["warning"], document)


class SurroundingsTest(unittest.TestCase):
    def test_only_addresses_of_a_local_network_count(self):
        for address, local in (("192.168.1.23", True), ("172.20.10.2", True), ("10.0.0.4", True), ("8.8.8.8", False),
                               ("169.254.3.4", False), ("100.90.1.2", False), ("0.0.0.0", False), ("name", False)):
            self.assertEqual(local_address.is_local(address), local, address)

    def test_the_address_has_to_be_of_this_computer(self):
        self.assertTrue(local_address.is_own("127.0.0.1"))
        self.assertFalse(local_address.is_own("192.0.2.1"))

    def test_the_announcement_never_leaves_this_computer_for_a_test(self):
        self.assertIsNone(helpers.announcement("esp-fpv 47", "127.0.0.1", 8080))

    def test_a_recording_plays_at_the_speed_of_a_drone(self):
        recording = Recording(FIXTURES / "board-fast.stream", pictures_per_second=10)
        self.assertEqual(len(recording.take(0)), 1)
        size = sum(len(piece) for step in range(1, 51) for piece in recording.take(step / 10))
        self.assertAlmostEqual(size, 5 * 10 * 120 * 92, delta=200)

    def test_a_recording_is_no_faster_than_the_port_of_the_board(self):
        recording = Recording(FIXTURES / "board-detail.stream")
        recording.take(0)
        size = sum(len(piece) for step in range(1, 51) for piece in recording.take(step / 10))
        self.assertAlmostEqual(size, 5 * MOST_BYTES_PER_SECOND, delta=200)

    def test_a_file_without_a_picture(self):
        with self.assertRaises(ValueError):
            Recording(FIXTURES / "sizes.json")


if __name__ == "__main__":
    unittest.main()
