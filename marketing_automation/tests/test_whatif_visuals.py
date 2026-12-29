"""whatif_mg 및 whatif_runner 시각 연출·모션그래픽(2026-12-29 확정 스타일) 검증 테스트."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from pipeline.whatif_mg import assign_mg, dday_info, dday_of  # noqa: E402
from pipeline.whatif_runner import _normalize  # noqa: E402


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


if __name__ == "__main__":
    unittest.main()
