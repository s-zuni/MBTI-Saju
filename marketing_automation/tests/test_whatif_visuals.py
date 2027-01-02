"""whatif_mg 및 whatif_runner 시각 연출·모션그래픽(2026-12-29 확정 스타일) 검증 테스트."""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from pipeline import reel_dedupe  # noqa: E402
from pipeline.cta import reel_cta_strategy  # noqa: E402
from pipeline.voxel_3d_runner import _clean_caption_ig  # noqa: E402
from pipeline.whatif_mg import assign_mg, dday_info, dday_of  # noqa: E402
from pipeline.whatif_runner import (  # noqa: E402
    DEFAULT_5311_TOPICS,
    _candidates,
    _normalize,
    _parse_free_topic,
    _series_today,
    is_whatif_topic,
)


class TestWhatIfVisuals(unittest.TestCase):
    def test_dday_info_natural_korean(self) -> None:
        self.assertEqual(dday_info("읽씹 3일째 밤, 연락해도 될까?"), (3, "읽씹한 지"))
        self.assertEqual(dday_info("헤어진 지 42일째, 밤에 카톡이 왔어요."), (42, "헤어진 지"))
        self.assertEqual(dday_info("고백하고 이틀째 답장이 없어요."), (2, "읽씹한 지"))
        self.assertEqual(dday_info("D+7 기념일에 갑자기 싸웠어요."), (7, "만난 지"))
        self.assertEqual(dday_info("냉전 4일째, 아무도 먼저 말을 안 걸어요."), (4, "냉전"))
        self.assertEqual(dday_info("마감 D-3, 아직 시작도 안 했어요."), (3, "마감까지"))
        self.assertEqual(dday_of("사흘째 연락 두절이에요."), 3)
        self.assertIsNone(dday_info("오늘 카페에 갔어요."))

    def test_dday_then_chat_allowed_and_long_quote(self) -> None:
        scenes = [
            {"id": "hook", "text": "읽씹 3일째, 연락해도 될까?", "prop": "phone"},
            {"id": "crisis", "text": "근데 보낸 지 3일째 밤, 답장이 와요.", "prop": "clock", "chip": "위기"},
            {"id": "beat2", "text": '그 사람: "미안, 요 며칠 정신없었어. 밥 먹었어?"', "prop": "phone", "chip": "답장"},
            {"id": "tag", "text": "댓글로 알려주세요."},
        ]
        assign_mg(
            scenes,
            speaker_them="그 사람",
            extra={"crisis": {"type": "dday", "n": 3, "label": "읽씹한 지"}},
            names=["나", "그 사람"],
        )
        self.assertNotIn("mg", scenes[0])
        self.assertEqual(scenes[1]["mg"], {"type": "dday", "n": 3, "label": "읽씹한 지"})
        self.assertIsNone(scenes[1]["prop"])
        self.assertIsNone(scenes[1]["chip"])
        self.assertEqual(
            scenes[2]["mg"],
            {"type": "chat", "who": "그 사람", "text": "미안, 요 며칠 정신없었어. 밥 먹었어?", "side": "left"},
        )
        self.assertIsNone(scenes[2]["prop"])
        self.assertIsNone(scenes[2]["chip"])

    def test_normalize_preserves_story_visuals_and_guards_hook(self) -> None:
        c = {
            "kind": "solo",
            "lines": ["읽씹 3일째,", "연락해도 될까?"],
            "heroName": "나",
            "partnerName": "그 사람",
            "heroPalette": "fire",
            "partnerPalette": "water",
            "pairLabel": "우리",
            "lens": "사주로 보면",
            "service_key": "consult",
            "length": "long",
        }
        plan = {
            "scenes": [
                {"role": "hook", "text": "읽씹 3일째, 연락해도 될까?", "prop": "phone", "chip": "훅칩", "backdrop": "cafe", "action": "surprise", "partnerAction": "idle", "effect": "question"},
                {"role": "beat", "text": "밤마다 썼다 지웠다 해요.", "prop": "phone", "backdrop": "mint", "action": "think", "partnerAction": "idle", "effect": "dots"},
                {"role": "crisis", "text": "근데 보낸 지 딱 3일째 밤, 답장이 와요.", "chapter": "3일째 밤", "ddayLabel": "읽씹한 지", "prop": "clock", "backdrop": "cafe", "action": "surprise", "partnerAction": "idle", "effect": "exclaim"},
                {"role": "beat", "text": '그 사람 "미안, 요 며칠 정신없었어. 밥 먹었어?"', "backdrop": "cafe", "action": "lean", "partnerAction": "nod", "effect": "none"},
                {"role": "reveal", "text": "사주로 보면, 연락 텀이 달라요.", "chapter": "진짜 이유", "chip": "#MBTI x 사주", "backdrop": "ocean", "action": "point", "partnerAction": "nod", "effect": "spark"},
                {"role": "verdict", "text": "판정, 혼자 넘겨짚기엔 아까움.", "prop": "clock", "backdrop": "sunset", "action": "nod", "partnerAction": "idle", "effect": "heart"},
                {"role": "tag", "text": "댓글로 알려주세요.", "chip": "1:1 질문", "backdrop": "cafe", "action": "cheer", "partnerAction": "cheer", "effect": "heart"},
            ]
        }
        res = _normalize(c, plan)
        sc = res["scenes"]
        # hook must never have prop or chip (prevents nameplate overlap)
        self.assertIsNone(sc[0]["prop"])
        self.assertIsNone(sc[0]["chip"])
        # backdrop transition allowed immediately from hook -> beat1
        self.assertEqual(sc[1]["backdrop"], "mint")
        self.assertEqual(sc[1]["prop"], "phone")
        # crisis gets dday with custom label; next beat gets chat bubble
        self.assertEqual(sc[2]["mg"], {"type": "dday", "n": 3, "label": "읽씹한 지"})
        self.assertEqual(sc[3]["mg"]["type"], "chat")
        self.assertEqual(sc[3]["mg"]["text"], "미안, 요 며칠 정신없었어. 밥 먹었어?")
        # chip strips leading '#'
        self.assertEqual(sc[4]["chip"], "MBTI x 사주")
        # closing tag gets consult chapter header automatically
        self.assertEqual(sc[-1]["chapter"], "1:1 상담")
        self.assertEqual(sc[-1]["chip"], "1:1 질문")

    def test_reel_cta_strategy_single_goal(self) -> None:
        f_with = reel_cta_strategy("crush", "solo", "ISTJ가 짝사랑하면?", next_title="ENTP가 짝사랑하면?")
        self.assertEqual(f_with["goal"], "follow")
        self.assertIn("ENTP가 짝사랑하면?", f_with["tag_fallback"])
        self.assertIn("팔로우", f_with["tag_fallback"])
        self.assertEqual(f_with["chapter"], "다음 편")

        f_without = reel_cta_strategy("crush", "solo", "ISTJ가 짝사랑하면?", next_title="")
        self.assertEqual(f_without["goal"], "follow")
        self.assertIn("팔로우", f_without["tag_fallback"])
        self.assertNotIn("ENTP", f_without["tag_fallback"])

        sh = reel_cta_strategy("couple", "mbti4", "INTJ와 ENFP가 커플이라면?")
        self.assertEqual(sh["goal"], "shares")
        self.assertIn("보내", sh["tag_fallback"])
        self.assertEqual(sh["chapter"], "같이 보기")

        sv = reel_cta_strategy("reunion", "solo", "INTJ가 새해 첫날 전 애인 연락을 받는다면?")
        self.assertEqual(sv["goal"], "saves")
        self.assertIn("저장", sv["tag_fallback"])
        self.assertEqual(sv["chapter"], "저장 추천")

        bl = reel_cta_strategy("saju", "solo", "ISTP가 유독 한 사람한테만 약해지는 연애라면?")
        self.assertEqual(bl["goal"], "bio_link")
        self.assertIn("무료 만세력", bl["endcard"])

    def test_normalize_enforces_real_next_title_and_no_forced_comment(self) -> None:
        c = {
            "kind": "solo",
            "lines": ["ISTJ가", "짝사랑하면?"],
            "heroName": "ISTJ",
            "partnerName": "그 사람",
            "heroPalette": "earth",
            "partnerPalette": "fire",
            "pairLabel": "ISTJ",
            "lens": "MBTI로 보면",
            "service_key": "crush",
            "next_title": "ENTP가 짝사랑하면?",
            "length": "short",
        }
        plan = {
            "scenes": [
                {"role": "hook", "text": "ISTJ가 짝사랑하면?", "backdrop": "cafe"},
                {"role": "beat", "text": "일정표를 만들어요.", "backdrop": "office"},
                {"role": "crisis", "text": "읽씹 3일째 밤이에요.", "backdrop": "cafe"},
                {"role": "move", "text": "먼저 연락해요.", "backdrop": "garden"},
                {"role": "reveal", "text": "MBTI로 보면 계획형이에요.", "backdrop": "mint"},
                {"role": "verdict", "text": "판정, 진심이었음.", "backdrop": "cafe"},
                # Hallucinated wrong MBTI next episode -> must be replaced by tag_fallback with ENTP!
                {"role": "tag", "text": "내일은 ESFJ 편이에요. 댓글 남겨주세요!", "backdrop": "cafe"},
            ]
        }
        sc = _normalize(c, plan)["scenes"]
        self.assertIn("ENTP", sc[-1]["text"])
        self.assertIn("팔로우", sc[-1]["text"])
        self.assertNotIn("ESFJ", sc[-1]["text"])
        self.assertEqual(sc[-1]["chapter"], "다음 편")

    def test_clean_caption_ig_uses_accurate_free_preview_copy(self) -> None:
        cap = _clean_caption_ig("ISTJ가 짝사랑하면?\n#ISTJ #짝사랑", "ISTJ가 짝사랑하면?")
        self.assertIn("무료 만세력 원국표와 사주·MBTI 미리보기", cap)
        self.assertNotIn("타이밍은 프로필 링크에서 회원가입 없이 바로 무료", cap)

    def test_default_candidates_5311_and_series_today_couple(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertEqual(_series_today(), "couple")
        with mock.patch.dict(os.environ, {"WHATIF_SERIES": "world"}):
            self.assertEqual(_series_today(), "world")
        cands = _candidates(0)
        self.assertEqual(len(cands), 10)
        counts = {}
        for x in cands:
            counts[x["topic_group"]] = counts.get(x["topic_group"], 0) + 1
        self.assertEqual(counts, {"짝사랑": 5, "커플궁합": 3, "시의성": 1, "사주연결": 1})
        for t, *_ in DEFAULT_5311_TOPICS:
            self.assertTrue(is_whatif_topic(t) and _parse_free_topic(t) is not None, t)

    def test_reel_dedupe_event_key_summary(self) -> None:
        class DummyRow:
            episode_id = "EP99"
            topic_input = "ENTP가 짝사랑하면?"
            hook_title = "ENTP가 짝사랑하면?"
            thumb_lines = ["ENTP가", "짝사랑하면?"]

        with tempfile.TemporaryDirectory() as td:
            fake_log = Path(td) / "log.json"
            with mock.patch.object(reel_dedupe, "LOG_PATH", fake_log):
                reel_dedupe.record_published(
                    DummyRow(),
                    "1개월_플랜",
                    insta_link="https://www.instagram.com/reel/test/",
                    when="2027-01-02 19:00 KST",
                    event_key="ENTP가 짝사랑하면? (우산 빌려주기)",
                )
                summary = reel_dedupe.recent_events_summary(5)
                self.assertIn("우산 빌려주기", summary)


if __name__ == "__main__":
    unittest.main()
