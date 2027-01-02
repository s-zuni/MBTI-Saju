import datetime
import re
import sys
import unittest
from collections import Counter
from unittest import mock

from pipeline import cta
from pipeline import threads_content as tc
from pipeline import threads_insights as ti
from pipeline import threads_publisher as tp
from pipeline import threads_reply_responder as trr
from pipeline import threads_runner as tr
from pipeline import threads_sheet as ts
from pipeline import threads_sheet_refill as tsr


SAMPLE_VALUES = [
    ["Day", "예정일", "슬롯", "카테고리", "토픽태그", "상태", "본문 (첫 쓰레드/훅)", "답글 1", "답글 2", "답글 3 (CTA)", "CTA 유형", "게시일시", "스레드 링크", "이미지 URL", "이미지 위치"],
    ["Day 1", "2026-11-23", "morning", "사주", "사주", "발행완료", "<이미 올라간 제목>\n\n본문 내용임", "", "", "", "없음", "2026-11-23 08:25 KST", "https://threads.net/@mbti_ju/1", "", ""],
    ["Day 1", "2026-11-23", "afternoon", "사주", "사주", "대기", "<말랑 사주 메이트 본캐 찾기>\n\n모찌랑 보리 차이", "", "", "프로필에서 무료 만세력 분석이랑 메이트 미리보기 찍고 가", "간접-사주메이트무료", "", "", "https://www.mbtiju.com/images/saju-mates/mochi.jpg, https://www.mbtiju.com/images/saju-mates/bory.jpg", "본문"],
    ["Day 1", "2026-11-23", "evening", "사주", "사주", "대기", "<헤어지고 연락 오는 사주>\n\n이유가 따로 있음", "", "", "카톡 채널로 물어봐\nhttps://pf.kakao.com/_xcdXJX/chat", "직접-카톡1:1무료", "", "", "https://www.mbtiju.com/og-image.png", "CTA"],
]


class BracketTitleAndCtaPolicyTest(unittest.TestCase):
    def test_ensure_bracket_title_adds_and_normalizes_angle_brackets(self):
        self.assertEqual(
            tc._ensure_bracket_title("내년에 대박나는 사주 3가지\n\n첫째로 이럼"),
            "<내년에 대박나는 사주 3가지>\n\n첫째로 이럼",
        )
        self.assertEqual(
            tc._ensure_bracket_title("<<중복 꺽새 제목>>\n본문"),
            "<중복 꺽새 제목>\n\n본문",
        )
        self.assertEqual(
            tc._ensure_bracket_title("<이미 꺽새 제목>\n\n본문"),
            "<이미 꺽새 제목>\n\n본문",
        )

    def test_format_threads_readability_splits_dense_list_and_sentences(self):
        dense = (
            "<테스트 제목>\n\n"
            "요즘 이런 사람 진짜 많지? 사주 보면 다 이유가 있음. "
            "1. 첫 번째 특징임 2. 두 번째 특징임 3. 세 번째 특징임. "
            "이거 진짜 맞지 않냐? 너는 몇 개 해당됨?"
        )
        out = tc.format_threads_readability(dense, is_main=True)
        self.assertIn("\n\n1. 첫 번째 특징임\n2. 두 번째 특징임\n3. 세 번째 특징임.\n\n", out)
        self.assertTrue(out.endswith("\n\n너는 몇 개 해당됨?"))
        # 이미 깔끔한 글은 원형 그대로 보존
        clean = "<제목>\n\n첫 줄임\n둘째 줄임\n\n너는 어떰?"
        self.assertEqual(tc.format_threads_readability(clean, is_main=True), clean)
        # 본문 품질 검사: 줄바꿈 부족 차단
        long_single_line = "<제목>\n\n" + ("가" * 140)
        self.assertIn("줄바꿈 부족", tsr._body_quality_issue(long_single_line))

    def test_threads_ctas_have_no_price_and_no_legacy_credit_words(self):
        for kind, plans in cta.CTA_PLANS.items():
            for _, _, th_tpl in plans:
                self.assertNotRegex(th_tpl, r"\d[\d,]*\s*원")
                self.assertNotIn("크레딧", th_tpl)
                self.assertNotIn("첫 분석 무료", th_tpl)
                self.assertNotIn("AI 분석", th_tpl)
        for v in tc.CTA_VARIANTS:
            self.assertNotRegex(v, r"\d[\d,]*\s*원")
            self.assertNotIn("크레딧", v)
            self.assertNotIn("첫 분석 무료", v)
            self.assertNotIn("AI 분석", v)


class ThreadsSheetSelectionAndImagesTest(unittest.TestCase):
    @mock.patch.dict("os.environ", {"THREADS_IMAGES_ENABLED": "1", "THREADS_DIRECT_LINK": "0"})
    def test_parse_and_select_with_image_positions(self):
        rows = ts.parse_scheduled_posts(SAMPLE_VALUES)
        self.assertEqual(len(rows), 3)
        self.assertEqual(ts.count_pending_posts(rows), 2)

        picked_aft = ts.select_post_from_sheet(rows, slot="afternoon", today_kst="2026-11-23")
        self.assertIsNotNone(picked_aft)
        self.assertEqual(picked_aft.image_target, "main")
        self.assertEqual(len(picked_aft.image_urls), 2)
        self.assertEqual(
            ts.resolve_post_images(picked_aft, len(picked_aft.posts)),
            {0: picked_aft.image_urls},
        )

        picked_eve = ts.select_post_from_sheet(rows, slot="evening", today_kst="2026-11-23")
        self.assertIsNotNone(picked_eve)
        self.assertEqual(picked_eve.image_target, "cta")
        self.assertEqual(
            ts.resolve_post_images(picked_eve, len(picked_eve.posts)),
            {1: ["https://www.mbtiju.com/og-image.png"]},
        )

    def test_skips_published_status_and_recent_threads_duplicate(self):
        rows = ts.parse_scheduled_posts(SAMPLE_VALUES)
        picked_morn = ts.select_post_from_sheet(rows, slot="morning", today_kst="2026-11-23")
        self.assertIsNone(picked_morn)

        picked_dup = ts.select_post_from_sheet(
            rows,
            slot="afternoon",
            today_kst="2026-11-23",
            recent_published_texts=["<말랑 사주 메이트 본캐 찾기>\n\n어쩌고"],
        )
        self.assertIsNone(picked_dup)


class ThreadsPublisherImagePayloadTest(unittest.TestCase):
    def test_publish_single_image_on_cta_reply(self):
        fake_post_resp_text = mock.Mock(ok=True, json=lambda: {"id": "c_text"})
        fake_pub_resp_text = mock.Mock(ok=True, json=lambda: {"id": "p_main"})
        fake_post_resp_img = mock.Mock(ok=True, json=lambda: {"id": "c_img"})
        fake_pub_resp_img = mock.Mock(ok=True, json=lambda: {"id": "p_reply"})
        fake_get_ready = mock.Mock(ok=True, json=lambda: {"status": "FINISHED", "permalink": "https://threads.com/p/main"})

        with mock.patch("pipeline.threads_publisher.requests.post", side_effect=[
            fake_post_resp_text, fake_pub_resp_text, fake_post_resp_img, fake_pub_resp_img,
        ]) as mock_post, \
             mock.patch("pipeline.threads_publisher.requests.get", return_value=fake_get_ready), \
             mock.patch("pipeline.threads_publisher.time.sleep"):
            res = tp.publish_thread(
                ["<본문>\n\n내용", "CTA 답글"],
                topic_tag="사주",
                user_id="u1",
                access_token="tok1",
                post_images={1: ["https://www.mbtiju.com/assets/premium/report-natal.jpg"]},
            )
            self.assertNotIn("error", res)
            self.assertEqual(res["ids"], ["p_main", "p_reply"])
            # 첫 글은 TEXT, 두 번째(CTA 답글)는 IMAGE + reply_to_id
            first_data = mock_post.call_args_list[0].kwargs["data"]
            second_data = mock_post.call_args_list[2].kwargs["data"]
            self.assertEqual(first_data["media_type"], "TEXT")
            self.assertEqual(second_data["media_type"], "IMAGE")
            self.assertEqual(second_data["reply_to_id"], "p_main")
            self.assertEqual(second_data["image_url"], "https://www.mbtiju.com/assets/premium/report-natal.jpg")

    def test_publish_carousel_on_main_post(self):
        responses = [
            mock.Mock(ok=True, json=lambda: {"id": "child_1"}),
            mock.Mock(ok=True, json=lambda: {"id": "child_2"}),
            mock.Mock(ok=True, json=lambda: {"id": "parent_car"}),
            mock.Mock(ok=True, json=lambda: {"id": "p_car"}),
        ]
        fake_get = mock.Mock(ok=True, json=lambda: {"status": "FINISHED", "permalink": "https://threads.com/p/car"})

        with mock.patch("pipeline.threads_publisher.requests.post", side_effect=responses) as mock_post, \
             mock.patch("pipeline.threads_publisher.requests.get", return_value=fake_get), \
             mock.patch("pipeline.threads_publisher.time.sleep"):
            res = tp.publish_thread(
                ["<말랑 사주 메이트>\n\n내용"],
                topic_tag="사주",
                user_id="u1",
                access_token="tok1",
                post_images={0: [
                    "https://www.mbtiju.com/images/saju-mates/mochi.jpg",
                    "https://www.mbtiju.com/images/saju-mates/bory.jpg",
                ]},
            )
            self.assertNotIn("error", res)
            self.assertEqual(mock_post.call_args_list[0].kwargs["data"]["is_carousel_item"], "true")
            self.assertEqual(mock_post.call_args_list[2].kwargs["data"]["media_type"], "CAROUSEL")
            self.assertEqual(mock_post.call_args_list[2].kwargs["data"]["children"], "child_1,child_2")


FILLER = "카톡 알림 떠도 미리보기로만 읽고 세 시간 뒤에 답장함 " * 4


class ThreadsSheetRefillTest(unittest.TestCase):
    def test_compute_next_plan_anchor(self):
        rows = ts.parse_scheduled_posts([
            SAMPLE_VALUES[0],
            ["Day 30", "2026-12-22", "evening", "사주", "사주", "발행완료", "<마지막 글>\n\n내용", "", "", "", "없음", "", "", "", ""],
        ])
        next_day, next_date = tsr.compute_next_plan_anchor(rows, today_kst="2026-12-22")
        self.assertEqual(next_day, 31)
        self.assertEqual(next_date, datetime.date(2026, 12, 23))

        next_day2, next_date2 = tsr.compute_next_plan_anchor(rows, today_kst="2027-01-05")
        self.assertEqual(next_day2, 31)
        self.assertEqual(next_date2, datetime.date(2027, 1, 5))

    def test_30day_blueprint_ratios_and_muse_format_mix(self):
        bp = tsr.build_30day_blueprint(start_day=31, start_date=datetime.date(2026, 12, 23), days=30)
        self.assertEqual(len(bp), 90)
        self.assertEqual(
            Counter(x.format_type for x in bp),
            Counter({"분류형": 36, "서사형": 27, "신호확인": 18, "사주심화": 9}),
        )
        self.assertEqual(Counter(x.category for x in bp), Counter({"MBTI": 81, "사주": 9}))
        # 링크 CTA = 27/90 (30.0%) — 오직 신호확인(18) + 사주심화(9)에만 배치
        direct_rows = [x for x in bp if x.cta_mode == "direct"]
        self.assertEqual(len(direct_rows), 27)
        self.assertTrue(all(x.format_type in ("신호확인", "사주심화") for x in direct_rows))
        self.assertTrue(all(x.cta_mode == "none" for x in bp if x.format_type in ("분류형", "서사형")))
        self.assertTrue(all(not x.attach_image for x in bp))

    def test_14day_experiment_blueprint_mix(self):
        bp = tsr.build_14day_experiment_blueprint(
            start_day=91,
            start_date=datetime.date(2027, 1, 2),
            start_slot="afternoon",
        )
        self.assertEqual(len(bp), 42)
        self.assertEqual(bp[0].slot, "afternoon")
        self.assertEqual(bp[0].scheduled_date, "2027-01-02")
        self.assertEqual(bp[-1].scheduled_date, "2027-01-16")
        self.assertEqual(bp[-1].slot, "morning")
        self.assertEqual(
            Counter(x.format_type for x in bp),
            Counter({"분류형": 18, "서사형": 12, "신호확인": 9, "사주심화": 3}),
        )
        direct_rows = [x for x in bp if x.cta_mode == "direct"]
        self.assertEqual(len(direct_rows), 12)
        self.assertTrue(all(x.format_type in ("신호확인", "사주심화") for x in direct_rows))

    def test_muse_cta_rules_block_link_on_classification_and_narrative(self):
        for fmt in ("분류형", "서사형"):
            ctype, text = tsr.build_v2_custom_cta(
                "<착한 INFP가 갑자기 손절하는 이유>\n\n본문",
                "MBTI", "MBTI", "direct", day_num=10, format_type=fmt,
            )
            self.assertEqual((ctype, text), ("없음", ""))

        ctype_sig, text_sig = tsr.build_v2_custom_cta(
            "<짝사랑 3일 안에 확인하는 법>\n\n본문",
            "MBTI", "MBTI", "direct", day_num=10, format_type="신호확인",
        )
        self.assertIn("신호확인", ctype_sig)
        self.assertIn("http", text_sig)
        self.assertIn("무료 만세력", text_sig)
        self.assertNotRegex(text_sig, r"\d[\d,]*\s*원")
        self.assertFalse(tc._has_polite_ending([text_sig]))

        ctype_sj, text_sj = tsr.build_v2_custom_cta(
            "<처음엔 끌리다 반년 만에 싸우는 연애>\n\n본문",
            "사주", "사주", "direct", day_num=10, format_type="사주심화",
        )
        self.assertIn("사주심화", ctype_sj)
        self.assertIn("http", text_sj)
        self.assertIn("미리보기", text_sj)
        self.assertNotRegex(text_sj, r"\d[\d,]*\s*원")
        self.assertFalse(tc._has_polite_ending([text_sj]))

    def test_free_focus_cta_has_no_price_and_proper_image_target(self):
        cases = [
            ("<내년에 대박나는 3년 대운 흐름>\n\n전환기", "사주", "사주", "direct", 32, False, "/premium", "CTA"),
            ("<재회 연락 올지 고민되는 사주>\n\n이별", "사주", "사주", "direct", 33, False, "/relationship?type=reunion", "CTA"),
            ("<도화살 일상 증거>\n\n사람 꼬임", "사주", "사주", "indirect", 36, False, "", "CTA"),
            ("<말랑 사주 메이트 모찌 vs 보리>\n\n오행", "사주", "사주", "indirect", 37, True, "", "본문"),
        ]
        for body, cat, tag, mode, dnum, is_mate, expected_url, expected_pos in cases:
            ctype, text = tsr.build_v2_custom_cta(body, cat, tag, mode, day_num=dnum, is_mate=is_mate)
            self.assertNotRegex(text, r"\d[\d,]*\s*원")
            self.assertNotIn("AI 분석", text)
            if "reunion" not in expected_url:
                self.assertIn("무료", text)
            self.assertFalse(tc._has_polite_ending([text]))
            if expected_url:
                self.assertIn(expected_url, text)
            else:
                self.assertNotIn("http", text)
            img_urls, img_pos = tsr.pick_service_images_for_row(ctype, text, is_mate=is_mate, day_num=dnum)
            self.assertTrue(bool(img_urls))
            self.assertEqual(img_pos, expected_pos)

    def test_body_quality_rejects_title_only_hanja_and_polite(self):
        self.assertIn("본문 부족", tsr._body_quality_issue("<제목만 있는 글>"))
        multi_line_filler = "첫 번째 특징임.\n두 번째 특징임.\n세 번째 특징임.\n" + FILLER[:40] + "\n" + FILLER[:40] + "\n" + FILLER[:40]
        self.assertEqual(tsr._body_quality_issue("<제목>\n\n" + multi_line_filler), "")
        self.assertEqual(tsr._body_quality_issue("<제목>\n\n" + multi_line_filler + " 丙"), "한자 포함")
        cleaned = tsr._sanitize_generated_body("<제목>\n\n정미(丁未)년은 목(木) 기운 얘기임\n" + multi_line_filler)
        self.assertNotRegex(cleaned, r"[一-鿿]")

    def test_generate_30day_sheet_rows_with_mock_llm(self):
        existing = ts.parse_scheduled_posts(SAMPLE_VALUES)

        def fake_llm(system_prompt, user_prompt, schema, temperature=0.9, model_name=None):
            uniq_a = ["가을", "겨울", "봄밤", "새벽", "점심", "퇴근", "주말", "월초", "연말", "폭우"]
            uniq_b = ["회의", "승강기", "단톡", "소개팅", "기념일", "이사", "월급", "야근", "동창", "공항"]
            uniq_c = ["침묵", "단답", "질투", "잠수", "차단", "사과", "밀당", "약속", "선물"]
            items = []
            for m in re.finditer(r"- Day (\d+) \([^)]+\) \| slot=(morning|afternoon|evening) \|(?: 포맷=[^|]+ \|)? 카테고리=([^|]+) \| 태그=([^|]+)", user_prompt):
                d = int(m.group(1))
                sl = m.group(2)
                k = d * 3 + {"morning": 0, "afternoon": 1, "evening": 2}[sl]
                syll = "".join(chr(0xAC00 + ((k * p + q) % 9000)) for p, q in ((137, 11), (251, 37), (389, 53)))
                title = f"{uniq_a[k % len(uniq_a)]} {uniq_b[(k // 10) % len(uniq_b)]} {uniq_c[(k // 3) % len(uniq_c)]} {syll}"
                items.append(
                    tsr.GeneratedSlotItem(
                        day_num=d,
                        slot=sl,
                        main_post=f"<{title}>\n\n일상 특징 3가지임\n1. 첫째 특징\n2. 둘째 특징\n3. 셋째 특징\n" + FILLER[:50] + "\n" + FILLER[:50] + "\n" + FILLER[:50] + "\n너는 몇 번임?",
                        reply1=f"추가 사례{k}: 먼저 연락 안 오면 보류로 보면 됨",
                        reply2="",
                    )
                )
            return tsr.GeneratedBatchPlan(items=items)

        rows_values, s_day, e_day = tsr.generate_30day_sheet_rows(
            existing_rows=existing,
            days=30,
            today_kst="2026-11-24",
            llm_caller=fake_llm,
        )
        self.assertEqual(len(rows_values), 90)
        self.assertEqual((s_day, e_day), (2, 31))
        self.assertTrue(all(len(r) == 16 for r in rows_values))
        # 가격 언급 및 AI 분석 0건
        self.assertFalse(any(re.search(r"\d[\d,]*\s*원", r[9]) for r in rows_values))
        self.assertFalse(any("AI 분석" in r[9] for r in rows_values))
        # 링크 또는 사진 포함 글 <= 30% (27/90 = 30.0%), 오직 신호확인+사주심화에만 링크
        link_or_img = sum(1 for r in rows_values if ("http" in r[9]) or bool(r[13]))
        self.assertLessEqual(link_or_img, 27)
        self.assertEqual(link_or_img, 27)
        self.assertEqual(sum(1 for r in rows_values if r[10].startswith("직접-신호확인")), 18)
        self.assertEqual(sum(1 for r in rows_values if r[10].startswith("직접-사주심화")), 9)
        self.assertEqual(sum(1 for r in rows_values if r[10] == "없음"), 63)
        self.assertTrue(all(r[8] == "" for r in rows_values))
        reparsed = ts.parse_scheduled_posts([SAMPLE_VALUES[0]] + rows_values)
        self.assertEqual(len(reparsed), 90)

    def test_tone_issue_rejects_explain_label_bait_and_accepts_winning_post(self):
        winning = (
            "<MBTI 16유형이 진짜 좋아할 때만 무의식적으로 나오는 1초 습관>\n\n"
            "말로는 숨기려 해도 호감 있는 사람 앞에선 딱 이 행동 1초 만에 티 남\n\n"
            "1. INTJ·ISTJ·ISTP·INTP — 사소한 지나가는 말 기억했다가 며칠 뒤 챙겨서 건넴\n"
            "2. ENFP·ENFJ·ESFP·ESFJ — 단체 자리에서도 시선 3초마다 그 사람 반응부터 확인함\n"
            "3. INFJ·INFP·ISFJ·ISFP — 평소 먼저 말 안 거는데 괜히 근처 맴돌거나 답장 길이 2배 됨\n"
            "4. ENTJ·ESTJ·ENTP·ESTP — 자꾸 시비 걸듯 장난 치면서 자기 존재감 각인시킴\n\n"
            "너는 좋아하는 사람 앞에서 이 중 딱 뭐부터 튀어나옴?"
        )
        self.assertEqual(tsr._tone_issue(winning), "")
        self.assertEqual(tsr._body_quality_issue(winning), "")

        explain = (
            "<썸 탈 때 연락 늦는 이유>\n\n"
            "좋아하는 사람한테 연락이 늦으면 진짜 신경 쓰이지.\n"
            "사실 상대는 바쁜 게 아니라 생각을 정리하는 거야.\n"
            "너무 조급하게 재촉하지 않는 게 좋아.\n\n"
            "너는 어떻게 생각해?"
        )
        self.assertIn("설명체", tsr._tone_issue(explain))
        self.assertIn("라벨형", tsr._tone_issue("<MBTI, 짝사랑 심리 해부하기>\n\n첫 줄임\n둘째 줄임"))
        self.assertIn("라벨형", tsr._tone_issue("<질투 상황 MBTI 비교>\n\n첫 줄임\n둘째 줄임"))
        self.assertIn("라벨형", tsr._tone_issue("<말랑 캐릭터 사주 매칭>\n\n첫 줄임\n둘째 줄임"))
        self.assertIn("낚시성", tsr._tone_issue("<연애 심리>\n\n첫 줄임\n해석은 아래에!"))
        self.assertIn("사주 전문용어", tsr._tone_issue("<병화 사주와 계수 사주가 연애한다면?>\n\n첫 줄임\n둘째 줄임"))
        self.assertIn("순위형", tsr._tone_issue("<손절 잘하는 사주 TOP 3>\n\n첫 줄임\n둘째 줄임"))
        self.assertIn("순위형", tsr._tone_issue("<궁합 잘 맞는 MBTI 순위>\n\n첫 줄임\n둘째 줄임"))
        self.assertEqual(tsr._title_muse_issue("<썸 상대 1순위인지 어장인지 약속 2번이면 갈리는 기준>"), "")
        self.assertIn("고유명사", tsr._tone_issue("<화났을 때 먼저 터지는 말랑이>\n\n첫 줄임\n둘째 줄임"))
        # 합법적인 시리즈 예고는 허용
        teaser_ok = (
            "<착한 INFP가 갑자기 손절하는 진짜 이유>\n\n"
            "겉으론 다 받아주면서 속으로 점수 하나씩 깎고 있음\n"
            "1. 선 넘는 말 한마디에 3일 동안 답장 속도 절반 됨\n"
            "2. 서운한 거 말 안 해서 상대가 먼저 지침\n"
            "3. 한계 오면 싸우지도 않고 조용히 차단 끝냄\n\n"
            "너는 손절당한 쪽임, 조용히 끊는 쪽임?\n"
            "내일은 INTJ 편으로 이어감"
        )
        self.assertEqual(tsr._tone_issue(teaser_ok), "")

    def test_near_duplicate_title_detection(self):
        existing = ["착해서 다 받아주는 게 아니라 사실 남한테 관심이 없는 사주 특징"]
        self.assertTrue(
            tsr._is_near_duplicate_title(
                "착해서 다 참는 게 아니라 사실 남한테 관심 없는 사주",
                existing,
            )
        )
        self.assertFalse(
            tsr._is_near_duplicate_title(
                "겨울생이 크리스마스 밤에 전 애인한테 연락 흔들리는 징조",
                existing,
            )
        )

    def test_christmas_special_blueprint_and_cap(self):
        bp = tsr.build_30day_blueprint(
            start_day=62,
            start_date=datetime.date(2026, 12, 25),
            days=30,
            christmas_special=True,
        )
        self.assertEqual(len(bp), 90)
        xmas = {x.slot: x for x in bp if x.scheduled_date == "2026-12-25"}
        self.assertEqual(set(xmas.keys()), {"morning", "afternoon", "evening"})
        for slot, item in xmas.items():
            self.assertIn("크리스마스", item.format_hint)
            self.assertFalse(item.attach_image, f"{slot} should not attach image")
        self.assertEqual(xmas["morning"].cta_mode, "none")
        self.assertEqual(xmas["afternoon"].cta_mode, "indirect")
        self.assertEqual(xmas["evening"].cta_mode, "direct")
        link_or_img = sum(1 for x in bp if x.cta_mode == "direct" or x.attach_image)
        self.assertLessEqual(link_or_img, 27)


class ThreadsRunnerNoFallbackTest(unittest.TestCase):
    def test_generate_mode_is_blocked(self):
        with mock.patch.object(sys, "argv", ["threads_runner", "--mode", "generate"]), \
             mock.patch.object(tr, "tg_notify") as mock_tg:
            with self.assertRaises(SystemExit) as ctx:
                tr.main()
            self.assertEqual(ctx.exception.code, 1)
            mock_tg.assert_called_once()
            self.assertIn("금지", mock_tg.call_args[0][0])

    @mock.patch.dict("os.environ", {"THREADS_IMAGES_ENABLED": "1", "THREADS_DIRECT_LINK": "0"})
    def test_exhausted_sheet_triggers_30day_refill_instead_of_ai_fallback(self):
        new_post = ts.ScheduledSheetPost(
            row_number=92,
            day_label="Day 31",
            scheduled_date="2026-12-23",
            slot="morning",
            category="사주",
            topic_tag="사주",
            status="대기",
            posts=["<Day 31 새 시트 글>\n\n본문 내용임", "프로필에서 무료 만세력 분석 하고 가"],
            cta_kind="간접-무료만세력",
            has_cta=True,
            col_map={"status": 5, "published_at": 11, "permalink": 12},
            image_urls=["https://www.mbtiju.com/assets/premium/report-natal.jpg"],
            image_target="cta",
        )
        with mock.patch.object(sys, "argv", ["threads_runner", "--slot", "morning"]), \
             mock.patch("pipeline.threads_publisher.get_recent_threads", return_value=[]), \
             mock.patch("pipeline.threads_sheet.load_and_pick_scheduled_post", side_effect=[None, new_post]) as mock_pick, \
             mock.patch("pipeline.threads_sheet_refill.replenish_sheet_if_exhausted", return_value={
                 "refilled": True, "added_rows": 90, "start_day": 31, "end_day": 60,
                 "start_date": "2026-12-23", "end_date": "2027-01-21",
             }) as mock_refill, \
             mock.patch("pipeline.threads_content.generate_threads_thread") as mock_ai_fallback, \
             mock.patch("pipeline.threads_publisher.publish_thread", return_value={"permalink": "https://threads.com/p/1"}) as mock_pub, \
             mock.patch("pipeline.threads_sheet.mark_sheet_row_published") as mock_mark, \
             mock.patch("pipeline.threads_sheet.load_sheet_rows", return_value=[new_post]), \
             mock.patch("pipeline.threads_sheet.count_pending_posts", return_value=89), \
             mock.patch("pipeline.threads_publisher.refresh_long_lived_token", return_value={}), \
             mock.patch.object(tr, "tg_notify"):
            tr.main()
            mock_ai_fallback.assert_not_called()
            mock_refill.assert_called_once()
            self.assertEqual(mock_pick.call_count, 2)
            mock_pub.assert_called_once()
            self.assertEqual(
                mock_pub.call_args.kwargs["post_images"],
                {1: ["https://www.mbtiju.com/assets/premium/report-natal.jpg"]},
            )
            mock_mark.assert_called_once()

    def test_post_publish_refills_next_30days_when_last_row_consumed(self):
        last_post = ts.ScheduledSheetPost(
            row_number=91,
            day_label="Day 30",
            scheduled_date="2026-12-22",
            slot="evening",
            category="사주",
            topic_tag="사주",
            status="대기",
            posts=["<Day 30 마지막 글>\n\n본문 내용임"],
            cta_kind="직접-카톡1:1무료",
            has_cta=True,
            col_map={"status": 5, "published_at": 11, "permalink": 12},
        )
        with mock.patch.object(sys, "argv", ["threads_runner", "--slot", "evening"]), \
             mock.patch("pipeline.threads_publisher.get_recent_threads", return_value=[]), \
             mock.patch("pipeline.threads_sheet.load_and_pick_scheduled_post", return_value=last_post), \
             mock.patch("pipeline.threads_sheet_refill.replenish_sheet_if_exhausted", return_value={
                 "refilled": True, "added_rows": 90, "start_day": 31, "end_day": 60,
                 "start_date": "2026-12-23", "end_date": "2027-01-21",
             }) as mock_refill, \
             mock.patch("pipeline.threads_publisher.publish_thread", return_value={"permalink": "https://threads.com/p/91"}), \
             mock.patch("pipeline.threads_sheet.mark_sheet_row_published"), \
             mock.patch("pipeline.threads_sheet.load_sheet_rows", return_value=[]), \
             mock.patch("pipeline.threads_sheet.count_pending_posts", return_value=0), \
             mock.patch("pipeline.threads_publisher.refresh_long_lived_token", return_value={}), \
             mock.patch.object(tr, "tg_notify"):
            tr.main()
            mock_refill.assert_called_once()


if __name__ == "__main__":
    unittest.main()


class ThreadsImagePauseTest(unittest.TestCase):
    def test_images_paused_by_default(self):
        post = mock.Mock(image_urls=["https://x/a.jpg"], image_target="main")
        with mock.patch.dict("os.environ", {}, clear=False):
            import os as _os
            _os.environ.pop("THREADS_IMAGES_ENABLED", None)
            self.assertEqual(ts.resolve_post_images(post, 2), {})
        with mock.patch.dict("os.environ", {"THREADS_IMAGES_ENABLED": "1"}):
            self.assertEqual(ts.resolve_post_images(post, 2), {0: ["https://x/a.jpg"]})


class ThreadsReplyAndNoCtaSafetyTest(unittest.TestCase):
    def test_author_reply_only_post_never_calls_retarget_cta(self):
        post = ts.ScheduledSheetPost(
            row_number=300,
            day_label="Day 91",
            scheduled_date="2027-01-02",
            slot="afternoon",
            category="MBTI",
            topic_tag="MBTI",
            status="대기",
            posts=["<읽씹 2시간째 MBTI 반응>\n\n본문 내용임", "참고로 I유형은 숫자 사라져도 답장 초안 쓰는 중일 때 많음"],
            cta_kind="없음",
            has_cta=False,
            col_map={"status": 5, "published_at": 11, "permalink": 12},
        )
        with mock.patch.object(sys, "argv", ["threads_runner", "--slot", "afternoon", "--no-publish"]), \
             mock.patch("pipeline.threads_publisher.get_recent_threads", return_value=[]), \
             mock.patch("pipeline.threads_sheet.load_and_pick_scheduled_post", return_value=post), \
             mock.patch("pipeline.cta.retarget_threads_cta") as mock_retarget, \
             mock.patch.object(tr, "tg_notify"):
            tr.main()
            mock_retarget.assert_not_called()

    def test_find_unanswered_replies_filters_owned_hidden_spam_and_replied(self):
        now = datetime.datetime(2027, 1, 2, 12, 0, tzinfo=datetime.timezone.utc)
        recent = [
            {"id": "p1", "text": "<읽씹 반응>", "timestamp": "2027-01-02T04:00:00+0000", "permalink": "https://t/p1"},
            {"id": "p_old", "text": "<오래된 글>", "timestamp": "2026-12-01T04:00:00+0000", "permalink": "https://t/old"},
        ]

        def fake_replies(pid):
            if pid == "p1":
                return [
                    {"id": "r_me", "text": "작성자 첫 답글", "is_reply_owned_by_me": True, "hide_status": "NOT_HUSHED"},
                    {"id": "r_hid", "text": "숨긴 댓글", "is_reply_owned_by_me": False, "hide_status": "HIDDEN"},
                    {"id": "r_spam", "text": "무료리딩 https://spam.example", "is_reply_owned_by_me": False, "hide_status": "NOT_HUSHED"},
                    {"id": "r_done", "text": "ISTP인데 맞음", "is_reply_owned_by_me": False, "hide_status": "NOT_HUSHED", "has_replies": True},
                    {"id": "r_seen", "text": "이미 상태저장됨", "is_reply_owned_by_me": False, "hide_status": "NOT_HUSHED", "has_replies": False},
                    {"id": "r_new", "text": "INFP인데 2시간 읽씹이면 바로 식음", "username": "user_a", "is_reply_owned_by_me": False, "hide_status": "NOT_HUSHED", "has_replies": False},
                ]
            if pid == "r_done":
                return [{"id": "sub_me", "text": "ISTP는 말보다 행동으로 보여줌", "is_reply_owned_by_me": True}]
            return []

        targets = trr.find_unanswered_replies(
            days=7,
            max_replies=10,
            replied_ids={"r_seen"},
            now_utc=now,
            recent_posts_fn=lambda limit=25: recent,
            replies_fn=fake_replies,
        )
        self.assertEqual([t["reply_id"] for t in targets], ["r_new"])

    def test_reply_responder_sanitize_and_validate(self):
        cleaned = trr.sanitize_generated_reply("🔥 INFP는 원래 말 아끼다 한 번에 식어요 https://mbtiju.com #MBTI")
        self.assertNotIn("🔥", cleaned)
        self.assertNotIn("https://", cleaned)
        self.assertNotIn("#MBTI", cleaned)
        self.assertEqual(trr.validate_generated_reply(cleaned), "")
        self.assertIn("단순 감사", trr.validate_generated_reply("맞아"))
        self.assertIn("금지어", trr.validate_generated_reply("자세한 건 프로필 링크에서 봐"))
        self.assertIn("가격", trr.validate_generated_reply("990원 내고 확인하면 됨"))

    def test_insights_muse_density_and_48h_followup(self):
        now = datetime.datetime(2027, 1, 2, 18, 0, tzinfo=ti.KST)
        rows = [
            {
                "id": "1", "ts": now - datetime.timedelta(hours=10),
                "title": "ISTP가 짝사랑하면 나오는 행동", "category": "MBTI", "format": "서사형",
                "views": 10000, "likes": 120, "replies": 25, "reposts": 5, "x_median": 5.0,
            },
            {
                "id": "2", "ts": now - datetime.timedelta(days=5),
                "title": "정 떨어진 MBTI별 컷 방식", "category": "MBTI", "format": "분류형",
                "views": 2000, "likes": 10, "replies": 2, "reposts": 1, "x_median": 1.0,
            },
        ]
        summary = ti.summarize(rows, now=now)
        self.assertIn("Likes/10K", summary)
        self.assertIn("Replies/10K", summary)
        self.assertIn("108.33", summary)  # (130 / 12000) * 10000
        self.assertIn("22.50", summary)   # (27 / 12000) * 10000
        self.assertIn("[48시간 내 후속글 추천]", summary)
        self.assertIn("ISTP가 짝사랑하면 나오는 행동", summary)
