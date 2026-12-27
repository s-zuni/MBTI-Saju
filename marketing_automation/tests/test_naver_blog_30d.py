import csv
import unittest
from pathlib import Path
from unittest.mock import patch

from pipeline import naver_blog_images as nbi
from pipeline import naver_blog_runner as nbr
from pipeline import naver_blog_sheet as nbs


class BlogPlanSheetTest(unittest.TestCase):
    def test_30d_csv_has_60_unique_pairs_and_no_published_overlap(self):
        csv_path = Path(__file__).resolve().parent.parent / "data" / "naver_blog_plan_30d.csv"
        self.assertTrue(csv_path.exists())
        rows = nbs.load_blog_plan(offline=True)
        self.assertEqual(len(rows), 60)

        kws = [r.keyword for r in rows]
        self.assertEqual(len(kws), len(set(kws)), "중복 키워드가 있으면 안 됨")
        self.assertNotIn("을목 여자 특징", kws)

        dates = {}
        for r in rows:
            dates.setdefault(r.scheduled_date, []).append(r.publish_type)
        self.assertEqual(len(dates), 30)
        for d, types in dates.items():
            self.assertEqual(sorted(types), sorted(["즉시", "예약"]), f"{d} 슬롯 구성 오류")

    def test_pick_batch_skips_used_and_filters_slot(self):
        rows = nbs.load_blog_plan(offline=True)
        pair = nbs.pick_batch_rows(rows, target_date="2026-12-20")
        self.assertEqual(len(pair), 2)
        self.assertEqual([r.publish_type for r in pair], ["즉시", "예약"])

        only_res = nbs.pick_batch_rows(rows, target_date="2026-12-20", slot="예약")
        self.assertEqual(len(only_res), 1)
        self.assertTrue(only_res[0].is_reserved)

        after_skip = nbs.pick_batch_rows(rows, target_date="2026-12-20", used_keywords={pair[0].keyword})
        self.assertEqual(len(after_skip), 1)
        self.assertEqual(after_skip[0].keyword, pair[1].keyword)


class BlogImagesTest(unittest.TestCase):
    def test_prompt_strips_korean_and_forbids_text(self):
        p = nbi.derive_illustration_prompt("병화 남자 특징", heading="직진형 에너지", llm_prompt="한글 섞임 warm sunrise over ocean waves and lighthouse")
        self.assertNotIn("한글", p)
        self.assertIn("no text", p)
        self.assertIn("lighthouse", p)

    def test_render_html_includes_section_images(self):
        post = {
            "title": "갑목 여자 특징 정리",
            "intro": "도입",
            "sections": [{"heading": "소제목1", "paragraphs": ["본문"], "bullets": []}],
            "faq": [],
            "outro": "끝",
            "tags": ["갑목"],
        }
        out = nbr.render_html(post, "saju", "thumbnail.jpg", section_images=["section_1.jpg"])
        self.assertIn('src="thumbnail.jpg"', out)
        self.assertIn('src="section_1.jpg"', out)

    def test_fallback_creates_valid_image(self):
        import tempfile

        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / "fb.jpg"
            with patch.object(nbi, "_gen_pollinations", return_value=False):
                eng = nbi.generate_blog_illustration("정화 여자 특징", out)
            self.assertEqual(eng, "fallback")
            self.assertTrue(out.exists())
            self.assertGreater(out.stat().st_size, 5000)


if __name__ == "__main__":
    unittest.main()
