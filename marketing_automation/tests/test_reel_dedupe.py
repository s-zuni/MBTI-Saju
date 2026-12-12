import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from pipeline import reel_dedupe as rd


def _row(ep="EP47", topic="ENFJ와 ISTP가 결혼한다면?"):
    return SimpleNamespace(episode_id=ep, topic_input=topic, hook_title="", thumb_lines=[])


class ReelDedupeTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.p = mock.patch.object(rd, "LOG_PATH", Path(self.tmp.name) / "log.json")
        self.p.start()

    def tearDown(self):
        self.p.stop()
        self.tmp.cleanup()

    def test_log_hit(self):
        rd.record_published(_row(), "1개월_플랜", "https://www.instagram.com/reel/X/")
        with mock.patch.object(rd, "_recent_instagram_captions", return_value=[]):
            hit = rd.find_existing_post(_row(), "1개월_플랜")
            self.assertEqual(hit["source"], "게시 기록")
            self.assertIsNone(rd.find_existing_post(_row(), "롱폼_로컬"))

    def test_instagram_caption_first_line(self):
        media = [{"caption": "ENFJ와 ISTP가 결혼한다면?\n본문", "permalink": "https://ig/1"},
                 {"caption": "다른 글\nENFJ와 ISTP가 결혼한다면?", "permalink": "https://ig/2"}]
        with mock.patch.object(rd, "_recent_instagram_captions", return_value=media):
            self.assertEqual(rd.find_existing_post(_row(), "t")["link"], "https://ig/1")
        with mock.patch.object(rd, "_recent_instagram_captions", return_value=media[1:]):
            self.assertIsNone(rd.find_existing_post(_row(), "t"))

    def test_instagram_failure_does_not_block(self):
        with mock.patch.object(rd, "_recent_instagram_captions", side_effect=RuntimeError("boom")):
            self.assertIsNone(rd.find_existing_post(_row(), "t"))


if __name__ == "__main__":
    unittest.main()
