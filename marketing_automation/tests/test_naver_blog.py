import datetime
import tempfile
import unittest
from pathlib import Path

from pipeline import naver_blog_runner as nb


def _post(keyword="을목 여자 특징", filler=420):
    para = "을목은 바위틈에서도 자라는 풀처럼 적응력이 좋은 편이에요. " * (filler // 40)
    return {
        "title": f"{keyword}, 겉은 순한데 속은 단단한 이유",
        "intro": f"{keyword}을 한 줄로 말하면 부드럽게 휘어도 꺾이지 않는 사람이에요. {para}",
        "sections": [{"heading": f"소제목 {i}", "paragraphs": [para], "bullets": []} for i in range(5)],
        "faq": [{"q": f"{keyword} 맞나요?", "a": "경향일 뿐이에요."}, {"q": "궁합은?", "a": "병화와 잘 맞아요."}],
        "outro": f"{keyword}, 내 이야기 같았나요?",
        "tags": ["#을목", "사주"], "thumbnail_text": "을목 여자",
    }


class KeywordBankTest(unittest.TestCase):
    def test_season_and_ganzhi(self):
        self.assertEqual(nb._ganzhi_year(2027), "정미")
        self.assertEqual(nb._ganzhi_year(2026), "병오")
        dec = [k["keyword"] for k in nb.keyword_bank(datetime.date(2026, 12, 19))]
        self.assertEqual(dec[0], "2027 정미년 운세")
        jun = [k["keyword"] for k in nb.keyword_bank(datetime.date(2026, 6, 1))]
        self.assertFalse(any("년 운세" in k for k in jun))
        self.assertEqual(len(dec), len(set(dec)))

    def test_pick_skips_used(self):
        first = nb.pick_keywords(1, [])[0]["keyword"]
        nxt = nb.pick_keywords(1, [{"keyword": first}])[0]["keyword"]
        self.assertNotEqual(first, nxt)


class ProblemsTest(unittest.TestCase):
    def test_good_post_passes(self):
        self.assertEqual(nb.problems(_post(), "을목 여자 특징"), [])

    def test_flags(self):
        p = _post()
        p["intro"] += " 100% 맞아요 https://x.com"
        probs = nb.problems(p, "을목 여자 특징")
        self.assertTrue(any("금지어" in x for x in probs))
        self.assertIn("URL 포함", probs)
        self.assertIn("제목에 키워드 없음", nb.problems({**_post(), "title": "을목 이야기 정리해 봤어요 여러분"}, "을목 여자 특징"))

    def test_scrub_removes_urls_and_banned(self):
        p = _post()
        p["intro"] = "무조건 보세요 www.abc.com"
        out = nb.scrub(p)
        self.assertNotIn("무조건", out["intro"])
        self.assertNotIn("www", out["intro"])
        self.assertEqual(out["tags"], ["을목", "사주"])


class RenderTest(unittest.TestCase):
    def test_links_and_escape(self):
        self.assertIn("utm_source=naver_blog", nb.blog_url("couple"))
        self.assertIn("type=couple", nb.blog_url("couple"))
        p = _post()
        p["intro"] = "<script>alert(1)</script>"
        page = nb.render_html(p, "couple", "thumbnail.jpg")
        self.assertNotIn("<script>", page)
        self.assertIn(nb.DISCLAIMER, page)
        self.assertIn("utm_campaign=blog_couple", nb.render_text(p, "couple"))

    def test_thumbnail(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "t.jpg"
            nb.render_thumbnail("을목 여자", "을목 여자 특징", path)
            self.assertTrue(path.stat().st_size > 1000)


if __name__ == "__main__":
    unittest.main()
