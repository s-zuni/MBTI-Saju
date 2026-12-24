import datetime
import re
import sys
import unittest
from collections import Counter
from unittest import mock

from pipeline import cta
from pipeline import threads_content as tc
from pipeline import threads_publisher as tp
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

    def test_30day_blueprint_ratios_and_mate_slots(self):
        bp = tsr.build_30day_blueprint(start_day=31, start_date=datetime.date(2026, 12, 23), days=30)
        self.assertEqual(len(bp), 90)
        self.assertEqual(Counter(x.category for x in bp), Counter({"사주": 54, "MBTI": 18, "운세": 18}))
        # 링크 또는 사진 포함 글 = 27/90 (30.0% 이하 엄수)
        link_or_img = sum(1 for x in bp if x.cta_mode == "direct" or x.attach_image)
        self.assertLessEqual(link_or_img, 27)
        self.assertEqual(link_or_img, 27)
        self.assertEqual(sum(1 for x in bp if x.is_mate), 6)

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
            uniq_a = ["가을", "겨울", "봄밤", "새벽", "점심", "퇴근", "주말", "월초", "연말", "비오는"]
            uniq_b = ["회의실", "지하철", "단톡방", "소개팅", "기념일", "이사날", "월급날", "야근길", "동창회", "휴가철"]
            items = []
            idx_counter = 0
            for m in re.finditer(r"- Day (\d+) \([^)]+\) \| slot=(morning|afternoon|evening) \| 카테고리=([^|]+) \| 태그=([^|]+)", user_prompt):
                d = int(m.group(1))
                sl = m.group(2)
                tag = m.group(4).strip()
                k = d * 3 + {"morning": 0, "afternoon": 1, "evening": 2}[sl]
                a = uniq_a[k % len(uniq_a)]
                b = uniq_b[(k // len(uniq_a)) % len(uniq_b)]
                uniq_label = f"{a}{k} {b}{idx_counter}"
                idx_counter += 1
                if tag == "타로":
                    items.append(
                        tsr.GeneratedSlotItem(
                            day_num=d,
                            slot=sl,
                            main_post=f"<{uniq_label} 타로 3택>\n\n첫 번째 상황 설명임.\n두 번째 상황 설명임.\n" + FILLER[:50] + "\n" + FILLER[:50] + "\n" + FILLER[:50] + "\n\n1번 / 2번 / 3번 중 하나 골라봐",
                            reply1="1번 고른 사람\n\n좋은 소식 올 흐름임",
                            reply2="2번 고른 사람\n\n조금 기다려라\n\n3번 고른 사람\n\n먼저 연락해봐",
                        )
                    )
                else:
                    items.append(
                        tsr.GeneratedSlotItem(
                            day_num=d,
                            slot=sl,
                            main_post=f"<{uniq_label} {tag} 팩폭>\n\n일상 특징 3가지임\n1. 첫째 특징\n2. 둘째 특징\n3. 셋째 특징\n" + FILLER[:50] + "\n" + FILLER[:50] + "\n" + FILLER[:50] + "\n너도 해당됨?",
                            reply1="",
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
        # 링크 또는 사진 포함 글 <= 30% (27/90 = 30.0%)
        link_or_img = sum(1 for r in rows_values if ("http" in r[9]) or bool(r[13]))
        self.assertLessEqual(link_or_img, 27)
        self.assertEqual(link_or_img, 27)
        self.assertEqual(sum(1 for r in rows_values if r[14] == "본문"), 6)
        self.assertEqual(sum(1 for r in rows_values if r[14] == "CTA"), 21)
        self.assertEqual(sum(1 for r in rows_values if r[14] == ""), 63)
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
