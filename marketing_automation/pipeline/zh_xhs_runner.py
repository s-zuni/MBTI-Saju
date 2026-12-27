"""샤오홍슈(小红书)용 중국어 '만약에' 상황극 영상 생성기 (수동 게시용).

기존 whatif 엔진(Remotion `WhatIfReel`)을 그대로 쓰고, 대본·음성·자막만 중국어(간체)로 만든다.
- 게시는 하지 않는다. 샤오홍슈는 AI·자동 대행 발행 계정을 제재하므로(2026-03 공지) 사람이 앱에서 직접 올린다.
- 결과물(영상, 9:16 커버, 3:4 커버, 게시 문구)은 Google Drive 의 별도 폴더에 올린다.
- 한국어 자동화가 쓰는 data/active_whatif_reel.json, public/audio/voice_auto.wav 는 렌더 동안만 바꿨다가 원래대로 되돌린다.

사용법:
    python -m pipeline.zh_xhs_runner --list
    python -m pipeline.zh_xhs_runner --topics roommate_ie,seoul_dingren --upload
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, List

from pipeline.voxel_3d_runner import MOTION_ROOT, _ffprobe_bin, _npx_bin, _probe_dur, _run_ffmpeg_qa
from pipeline.whatif_runner import ACTIONS, BACKDROPS, CAM_CYCLE, EFFECTS, PALETTE_COLOR, PROPS, _gen_with_gemini_chain
from utils.ffmpeg_check import get_ffmpeg_path

OUT_ROOT = MOTION_ROOT / "out" / "zh_xhs"
DRIVE_FOLDER_NAME = os.getenv("ZH_XHS_DRIVE_FOLDER", "小红书_중국어영상")
ZH_VOICE = os.getenv("ZH_NARRATOR_VOICE", "coral")
DISCLAIMER = "仅供娱乐参考 :)"
END_CARD = "主页简介 · 看你的八字×MBTI"
LENS_FACTS_NOTE = "（以下事实由程序给出，不要编造范围外的八字/MBTI结论）"

# 샤오홍슈 노출 제한·점술 단속을 피하는 금지어 (문구 규칙: ZH_XHS_WECHAT_PLAN.md §3)
BANNED = ["算命", "改运", "化解", "保证", "一定会", "大师", "灵验", "准到吓人", "转运", "预言", "百万", "必定", "破财", "血光"]
HANGUL = re.compile(r"[가-힣]")

# 천간 사실은 코드가 정한다 (五合: 甲己 乙庚 丙辛 丁壬 戊癸 / 冲: 甲庚 乙辛 丙壬 丁癸)
TOPICS: Dict[str, Dict[str, Any]] = {
    "roommate_ie": {
        "lines": ["如果I人和E人", "在首尔合租会怎样？"],
        "hero": "I人", "partner": "E人", "heroPalette": "water", "partnerPalette": "fire",
        "heroSub": "充电靠独处", "partnerSub": "充电靠见人",
        "facts": "I（内向）：独处时恢复能量，社交后需要安静充电。E（外向）：和人在一起时恢复能量，越热闹越有精神。"
                 "两人不同的只有这一个字母，所以生活节奏会天天碰撞，但也正好互补。",
        "milestones": "搬进首尔的合租房（第一天）→ 第一次一起逛韩国超市/便利店 → 定合租规矩 → 危机（合租第n天）→ 和好",
        "lens": "用MBTI来看，",
        "setting": "首尔（新村/弘大一带）的留学生合租房，两人都是在韩国读语学堂或大学的中国留学生",
    },
    "seoul_dingren": {
        "lines": ["如果丁火和壬水的人", "在首尔谈恋爱？"],
        "hero": "丁火", "partner": "壬水", "heroPalette": "fire", "partnerPalette": "water",
        "heroSub": "像烛火的人", "partnerSub": "像大海的人",
        "facts": "丁火：像烛火，温暖、细腻、会照顾人，但容易想太多。壬水：像大海，心胸大、爱自由、行动快，但不太会表达细节。"
                 "丁和壬是天干'五合'里的一对（丁壬合）：互相吸引、越走越近、容易被对方绑住的组合。"
                 "这是韩国人常看的'四柱八字'里的说法，在韩国情侣之间很流行。",
        "milestones": "在弘大第一次见面 → 第一次约会（汉江边炸鸡啤酒）→ 准备纪念日 → 危机（恋爱第n天）→ 和好",
        "lens": "用韩国人爱看的八字来看，",
        "setting": "首尔，两人都是在韩国留学或工作的中国年轻人",
    },
    "topik_infp_estj": {
        "lines": ["如果INFP和ESTJ", "一起备考TOPIK？"],
        "hero": "INFP", "partner": "ESTJ", "heroPalette": "wood", "partnerPalette": "metal",
        "heroSub": "灵感型选手", "partnerSub": "计划表狂人",
        "facts": "INFP：重感受、靠灵感、讨厌死板计划，但真正投入时很专注。ESTJ：重效率、爱计划表和截止日期，执行力强但容易把别人逼太紧。"
                 "两人四个字母全部不同：I↔E、N↔S、F↔T、P↔J，所以每天都在碰撞，但正好补上对方缺的那一半。",
        "milestones": "报名TOPIK → 第一次一起去自习室 → 定学习计划表 → 危机（考前D-n）→ 考试当天",
        "lens": "用MBTI来看，",
        "setting": "首尔，两人是同一个语学堂班里的中国留学生，准备韩语能力考试TOPIK",
    },
    "seoul_bingren_job": {
        "lines": ["如果丙火和壬水的人", "一起在韩国找工作？"],
        "hero": "丙火", "partner": "壬水", "heroPalette": "fire", "partnerPalette": "water",
        "heroSub": "像太阳的人", "partnerSub": "像大海的人",
        "facts": "丙火：像太阳，热情、直接、想到就做，但容易急。壬水：像大海，点子多、灵活、看得远，但容易拖到最后。"
                 "丙和壬在天干里是'相冲'的一对（丙壬冲）：正面碰撞、意见常常相反，但碰撞时也会互相照亮、逼出对方的潜力。"
                 "这是韩国人常看的'四柱八字'里的说法。",
        "milestones": "毕业前决定留在韩国 → 一起写韩语简历 → 第一次面试 → 危机（截止D-n）→ 拿到结果那天",
        "lens": "用韩国人爱看的八字来看，",
        "setting": "首尔，两人是韩国大学即将毕业的中国留学生，想在韩国就业",
    },
}


def _prompt(key: str, t: Dict[str, Any]) -> str:
    hook = "".join(t["lines"])
    return f"""你是小红书短视频情景剧编剧，观众是在韩国生活的中国留学生和年轻上班族（以20~30岁女生为主）。
请为 MBTIJU 账号写一条约30秒的"如果……会怎样？"情景剧旁白，输出 JSON。

[开头（第一场旁白，原样使用）] {hook}
[主角] {t['hero']}（左边角色）  [对方] {t['partner']}（右边角色）
[场景设定] {t['setting']}
[可以使用的事实]{LENS_FACTS_NOTE}
{t['facts']}
[故事节点——按这个顺序] {t['milestones']}

[语气——最重要]
- 简体中文，口语化，像跟闺蜜讲身边八卦。不要说教、不要像科普课。
- 只写画面和动作，结论留给观众笑。可以自然地出现韩国生活细节（便利店、外卖、地铁、语学堂、汉江等）。
- 每一场＝一句完整的话。数字最多出现1~2个。整条只引用一次角色的短台词（用中文引号“”），台词前写清楚是谁说的。
- 角色只叫 '{t['hero']}' 和 '{t['partner']}'。
- 禁止出现：{"、".join(BANNED)}；不要出现韩文字母；不要出现网址、价格、"点链接"。

[结构——共7~9场，旁白总字数110~160个汉字]
1. role="hook"：开头原样。
2. role="beat" 3~4场：按节点写两人性格碰撞的具体画面（这里不要出现八字/五行/MBTI术语）。
3. role="crisis" 1场：节点里的危机，写成完整句子，带"第n天"或"D-n"，加上一方的一句短台词。
4. role="move" 1场：一个人做出和平时性格完全相反的笨拙举动＋一个具体物品（暖心点）。
5. role="reveal" 1场：以"{t['lens']}"开头，用上面事实里的通俗说法解释为什么会这样，并和前面的危机/举动连起来。
6. role="verdict" 1场：以"结论："开头，一句话给这对下判定（俏皮、有画面感）。
7. role="tag" 1场：邀请观众在评论区@那个像{t['partner']}的朋友/室友/对象，自然一句话。

[字段规则]
- text：每场 6~24 个汉字（可含 MBTI 英文字母）。
- backdrop：从 {", ".join(BACKDROPS)} 里选，只有地点真的变了才换（全片2~3处）。
- focus："both" | "hero" | "partner"。action/partnerAction：从 {", ".join(ACTIONS)} 里选。effect：从 {", ".join(EFFECTS)} 里选，不需要就 "none"。
- prop：只有台词里真的出现这个物品时才填，全片最多2个，从 {", ".join(PROPS)} 里选，否则留空。
- chip（带#，2~6字）只给 crisis、move 场。chapter（2~6字）只给 crisis 场和 reveal 场。
- hero/partner 的 sub：8个字以内的性格一句话；traits：3个两字词。

[小红书笔记文案 xhs]
- title：20个字以内，带一个emoji，制造好奇（不剧透结局）。
- body：250~400字，口语化，讲清楚这条视频的梗＋"韩国人谈恋爱、找工作前常看'四柱八字'，这次用它和MBTI看了看"的背景，
  最后一句提问引导评论（如"你和室友是哪一种？"），并在末尾单独一行写"内容仅供娱乐与自我探索参考"。不要写网址、价格、"私信我"。
- tags：6个话题标签（不带#），如 韩国留学、在韩生活、MBTI、八字 等。

[输出 JSON]
{{"story": "从开头到结尾的完整故事", "hero": {{"sub": "...", "traits": ["..","..",".."]}}, "partner": {{"sub": "...", "traits": ["..","..",".."]}},
 "xhs": {{"title": "...", "body": "...", "tags": ["..."]}},
 "scenes": [{{"role": "hook", "text": "{hook}", "backdrop": "cafe", "focus": "both", "action": "idle", "partnerAction": "idle", "effect": "none"}},
            {{"role": "beat", "text": "...", "backdrop": "cafe", "focus": "both", "action": "point", "partnerAction": "surprise", "effect": "none"}}]}}"""


def _problems(data: Any, t: Dict[str, Any]) -> List[str]:
    if not isinstance(data, dict) or not isinstance(data.get("scenes"), list):
        return ["JSON 형식 오류"]
    probs: List[str] = []
    scenes = [s for s in data["scenes"] if isinstance(s, dict)]
    roles = [s.get("role") for s in scenes]
    if not 7 <= len(scenes) <= 10:
        probs.append(f"씬 수 {len(scenes)}")
    for r in ("crisis", "reveal", "verdict", "tag"):
        if r not in roles:
            probs.append(f"{r} 없음")
    texts = [str(s.get("text") or "") for s in scenes]
    xhs = data.get("xhs") or {}
    allt = " ".join(texts) + str(xhs.get("title", "")) + str(xhs.get("body", ""))
    if HANGUL.search(allt):
        probs.append("한글 포함")
    bad = [w for w in BANNED if w in allt]
    if bad:
        probs.append("금지어 " + ",".join(bad))
    if any(len(re.sub(r"\s", "", x)) > 30 for x in texts[1:]):
        probs.append("긴 씬")
    reveal = next((x for s, x in zip(scenes, texts) if s.get("role") == "reveal"), "")
    if reveal and not reveal.startswith(t["lens"].rstrip("，")):
        probs.append("reveal 시작 문구")
    if len(str(xhs.get("title", ""))) > 22 or not xhs.get("body"):
        probs.append("xhs 문안")
    return probs


def plan_script(key: str) -> Dict[str, Any]:
    t = TOPICS[key]
    best, best_n = None, 99
    for attempt in range(3):
        try:
            data = _gen_with_gemini_chain(_prompt(key, t))
        except Exception as e:  # noqa: BLE001
            print(f"  [WARN] 대본 생성 실패 ({attempt + 1}/3): {e}")
            continue
        probs = _problems(data, t)
        if not probs:
            return data
        print(f"  [WARN] 대본 검사 미통과 ({attempt + 1}/3): {', '.join(probs)}")
        if isinstance(data, dict) and isinstance(data.get("scenes"), list) and len(probs) < best_n:
            best, best_n = data, len(probs)
    if best is None:
        raise RuntimeError("중국어 대본 생성 실패")
    return best


def _clean(text: str) -> str:
    text = re.sub(r"[()（）\[\]【】]", "", str(text or ""))
    text = HANGUL.sub("", text)
    return re.sub(r"\s+", "", text).strip()


def normalize(t: Dict[str, Any], plan: Dict[str, Any]) -> List[Dict[str, Any]]:
    hook = "".join(t["lines"])
    out: List[Dict[str, Any]] = []
    used_props: set = set()
    cam_i = beat_n = 0
    for i, s in enumerate([x for x in plan["scenes"] if isinstance(x, dict)][:10]):
        role = "hook" if i == 0 else (s.get("role") if s.get("role") in ("beat", "crisis", "move", "reveal", "verdict", "tag") else "beat")
        text = hook if role == "hook" else _clean(s.get("text"))
        if not text:
            continue
        if role == "beat":
            beat_n += 1
            sid = f"beat{beat_n}"
        else:
            sid = role if role not in [x["id"] for x in out] else f"{role}{i}"
        prop = s.get("prop") if s.get("prop") in PROPS and s.get("prop") not in used_props else None
        if prop and (role not in ("beat", "crisis", "move") or len(used_props) >= 2 or (out and out[-1].get("prop"))):
            prop = None
        if prop:
            used_props.add(prop)
        chip = _clean(s.get("chip")) if role in ("crisis", "move") else ""
        if chip and not chip.startswith("#"):
            chip = "#" + chip
        want_bg = s.get("backdrop") if s.get("backdrop") in BACKDROPS else None
        prev_bg = out[-1]["backdrop"] if out else None
        if not prev_bg:
            backdrop = want_bg or "cafe"
        elif want_bg and want_bg != prev_bg and (role in ("crisis", "reveal") or sum(1 for x in out if x["backdrop"] == prev_bg) >= 2):
            backdrop = want_bg
        else:
            backdrop = prev_bg
        focus = s.get("focus")
        solo = t["heroPalette"] if focus == "hero" else t["partnerPalette"] if focus == "partner" else None
        if role == "hook":
            cams = ["front"]
        else:
            cams = [CAM_CYCLE[cam_i % len(CAM_CYCLE)]]
            cam_i += 1
        chapter = _clean(s.get("chapter"))[:6] or None if role in ("crisis", "reveal") else None
        if role == "reveal" and not chapter:
            chapter = "八字揭晓" if "八字" in t["lens"] else "MBTI揭晓"
        out.append({
            "id": sid, "text": text, "chapter": chapter, "chip": chip[:8] or None,
            "prop": prop if role != "hook" else None, "gauge": 36.5, "gaugeLabel": None,
            "backdrop": backdrop, "cams": cams, "solo": solo,
            "action": s.get("action") if s.get("action") in ACTIONS else None,
            "partnerAction": s.get("partnerAction") if s.get("partnerAction") in ACTIONS else None,
            "effect": s.get("effect") if s.get("effect") in EFFECTS else None,
        })
    if not out or out[-1]["id"] != "tag":
        out.append({"id": "tag", "text": f"评论区@你身边的{t['partner']}", "chapter": None, "chip": None, "prop": None,
                    "gauge": 36.5, "gaugeLabel": None, "backdrop": out[-1]["backdrop"] if out else "garden",
                    "cams": ["front"], "solo": None, "action": "cheer", "partnerAction": "nod", "effect": "heart"})
    return out


_TOKEN = re.compile(r"[A-Za-z0-9+\-]+|[\u3400-\u9fff]|[^\s]")
_PUNCT = set("，。！？、…,.!?：:；;“”\"'）)")


def _tokens(text: str) -> List[str]:
    """자막용 토큰: 영문/숫자 묶음은 통째로, 한자는 2자씩, 문장부호는 앞 토큰에 붙인다."""
    toks: List[str] = []
    buf = ""
    for m in _TOKEN.finditer(text):
        ch = m.group(0)
        if ch in _PUNCT:
            if buf:
                toks.append(buf)
                buf = ""
            if toks:
                toks[-1] += ch
            continue
        if re.match(r"[\u3400-\u9fff]", ch):
            buf += ch
            if len(buf) >= 2:
                toks.append(buf)
                buf = ""
        else:
            if buf:
                toks.append(buf)
                buf = ""
            toks.append(ch)
    if buf:
        toks.append(buf)
    return toks


def synthesize(scenes: List[Dict[str, Any]], ffmpeg_bin: str) -> tuple[float, List[Dict[str, Any]]]:
    from openai import OpenAI

    client = OpenAI(api_key=os.environ["OPENAI_API_KEY"])
    ffprobe = _ffprobe_bin(ffmpeg_bin)
    tmp = OUT_ROOT / "tts"
    tmp.mkdir(parents=True, exist_ok=True)
    gap = 0.20
    t = 0.0
    parts: List[Path] = []
    out: List[Dict[str, Any]] = []
    for i, sc in enumerate(scenes):
        raw, wav = tmp / f"{i:02d}_raw.mp3", tmp / f"{i:02d}.wav"
        with client.audio.speech.with_streaming_response.create(
            model="gpt-4o-mini-tts", voice=ZH_VOICE, input=sc["text"],
            instructions=("Speak natural Mandarin Chinese (Putonghua) as a young woman in her twenties telling a funny story "
                          "to a close friend in a short video. Warm, lively, clear, slightly fast. Keep the same voice throughout."),
        ) as resp:
            resp.stream_to_file(str(raw))
        subprocess.run([ffmpeg_bin, "-v", "error", "-y", "-i", str(raw), "-af",
                        "atempo=1.05,silenceremove=start_periods=1:start_threshold=-40dB,areverse,"
                        f"silenceremove=start_periods=1:start_threshold=-40dB,areverse,loudnorm=I=-17:TP=-1.5:LRA=9,apad=pad_dur={gap:.2f}",
                        "-ar", "48000", "-ac", "1", str(wav)], check=True)
        d = _probe_dur(ffprobe, wav)
        toks = _tokens(sc["text"])
        weights = [max(1, len(re.sub(r"[^\u3400-\u9fffA-Za-z0-9]", "", x))) for x in toks]
        speech = max(0.3, d - gap)
        acc, words = 0.0, []
        for w, wt in zip(toks, weights):
            s = t + speech * acc / sum(weights)
            acc += wt
            words.append({"w": w, "s": round(s, 3), "e": round(t + speech * acc / sum(weights), 3)})
        out.append({**sc, "start": round(t, 3), "end": round(t + d, 3), "words": words})
        parts.append(wav)
        print(f"  [TTS] {i:02d} {sc['id']:8s} {t:5.2f}..{t + d:5.2f}  {sc['text']}")
        t += d
    lst = tmp / "list.txt"
    lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts), encoding="utf-8")
    out_wav = MOTION_ROOT / "public" / "audio" / "voice_auto.wav"
    subprocess.run([ffmpeg_bin, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(out_wav)], check=True)
    return round(t + 0.5, 3), out


def _cast(t: Dict[str, Any], plan: Dict[str, Any], key: str, gender: str) -> Dict[str, Any]:
    p = plan.get(key) or {}
    pal = t["heroPalette"] if key == "hero" else t["partnerPalette"]
    traits = [_clean(x)[:3] for x in (p.get("traits") or []) if _clean(x)][:3] or ["?", "?", "?"]
    return {"name": t[key], "gender": gender, "sub": (_clean(p.get("sub")) or t[f"{key}Sub"])[:8],
            "traits": traits, "palette": pal, "color": PALETTE_COLOR.get(pal, "#ffe066")}


def render_one(key: str, index: int, ffmpeg_bin: str) -> Dict[str, Any]:
    t = TOPICS[key]
    out_dir = OUT_ROOT / f"{index:02d}_{key}"
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"\n=== [{index:02d}] {''.join(t['lines'])} ===")
    plan = plan_script(key)
    (out_dir / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    scenes = normalize(t, plan)
    total, timed = synthesize(scenes, ffmpeg_bin)
    hero_g, partner_g = ("♀", "♂") if index % 2 else ("♂", "♀")
    active = {
        "id": f"zh_xhs_{key}", "title": "".join(t["lines"]), "titleLines": t["lines"], "endCard": END_CARD,
        "hero": _cast(t, plan, "hero", hero_g), "partner": _cast(t, plan, "partner", partner_g),
        "showGauge": False, "series": "couple", "gaugeTitle": "", "startGauge": 36.5,
        "audioFile": "audio/voice_auto.wav", "duration": total, "scenes": timed,
        "lang": "zh", "disclaimer": DISCLAIMER,
    }
    (MOTION_ROOT / "data" / "active_whatif_reel.json").write_text(json.dumps(active, ensure_ascii=False, indent=1), encoding="utf-8")
    shutil.copy(MOTION_ROOT / "data" / "active_whatif_reel.json", out_dir / "reel_data.json")

    video, cover = out_dir / f"{index:02d}_video.mp4", out_dir / f"{index:02d}_cover_9x16.jpg"
    npx = _npx_bin()
    gl = os.getenv("REMOTION_GL", "").strip() or "angle"
    subprocess.run([npx, "remotion", "still", "src/index.ts", "WhatIfCover", str(cover), "--image-format=jpeg",
                    "--jpeg-quality=95", f"--gl={gl}"], cwd=str(MOTION_ROOT), check=True)
    subprocess.run([npx, "remotion", "render", "src/index.ts", "WhatIfReel", str(video), f"--gl={gl}", "--concurrency=4"],
                   cwd=str(MOTION_ROOT), check=True)
    cover34 = out_dir / f"{index:02d}_cover_3x4.jpg"  # 샤오홍슈 피드 비율
    subprocess.run([ffmpeg_bin, "-v", "error", "-y", "-i", str(cover), "-vf", "crop=1080:1440:0:180", "-q:v", "2", str(cover34)], check=True)
    contact = out_dir / "contact_sheet.jpg"
    fps = max(0.1, 12 / max(total, 1.0))
    subprocess.run([ffmpeg_bin, "-v", "error", "-y", "-i", str(video), "-vf", f"fps={fps:.4f},scale=270:-2,tile=4x3",
                    "-frames:v", "1", str(contact)], check=True)
    qa = _run_ffmpeg_qa(ffmpeg_bin, video)

    xhs = plan.get("xhs") or {}
    tags = " ".join("#" + re.sub(r"^#", "", str(x)).strip() for x in (xhs.get("tags") or []) if str(x).strip())
    note = out_dir / f"{index:02d}_小红书文案.txt"
    note.write_text(
        f"【标题】\n{xhs.get('title', '')}\n\n【正文】\n{xhs.get('body', '')}\n\n【话题】\n{tags}\n\n"
        "------\n[게시 메모] 앱에서 직접 올리기 · 커버는 3x4 이미지 선택 · 본문에 링크/QR 넣지 않기 · "
        "AI 생성 콘텐츠 표시(作品含AI生成内容) 체크 · 하루 1개 이하\n",
        encoding="utf-8",
    )
    print(f"  ✅ {video.name} {total:.1f}s · black={len(qa['black_segments'])} mean={qa['mean_volume_db']}dB")
    return {"key": key, "dir": out_dir, "files": [video, cover34, cover, note], "contact": contact, "duration": total, "qa": qa}


def upload(results: List[Dict[str, Any]]) -> Dict[str, Any]:
    from pipeline.gdrive_uploader import find_or_create_folder, get_drive_service, upload_file_to_drive

    service = get_drive_service()
    root = (os.getenv("GDRIVE_FOLDER_ID", "").split("?")[0].strip().rstrip("/").split("/")[-1]) or None
    folder_id = find_or_create_folder(service, DRIVE_FOLDER_NAME, root)
    links = []
    for r in results:
        for f in r["files"]:
            links.append(upload_file_to_drive(f, folder_id=folder_id, make_public=False))
            print(f"  ☁️ {f.name}")
    return {"folder_id": folder_id, "folder_link": f"https://drive.google.com/drive/folders/{folder_id}", "files": links}


def main() -> None:
    ap = argparse.ArgumentParser(description="샤오홍슈용 중국어 상황극 영상 생성 (게시 안 함)")
    ap.add_argument("--topics", default=",".join(TOPICS))
    ap.add_argument("--upload", action="store_true", help="Google Drive 별도 폴더에 업로드")
    ap.add_argument("--list", action="store_true")
    args = ap.parse_args()
    if args.list:
        for k, v in TOPICS.items():
            print(k, "".join(v["lines"]))
        return
    ffmpeg_bin = get_ffmpeg_path() or "ffmpeg"
    data_json = MOTION_ROOT / "data" / "active_whatif_reel.json"
    voice = MOTION_ROOT / "public" / "audio" / "voice_auto.wav"
    backup = OUT_ROOT / "_backup"
    backup.mkdir(parents=True, exist_ok=True)
    shutil.copy(data_json, backup / data_json.name)
    shutil.copy(voice, backup / voice.name)
    results = []
    try:
        for i, key in enumerate([k.strip() for k in args.topics.split(",") if k.strip()], start=1):
            results.append(render_one(key, i, ffmpeg_bin))
    finally:  # 한국어 자동화 입력 파일 원복
        shutil.copy(backup / data_json.name, data_json)
        shutil.copy(backup / voice.name, voice)
        print("\n↩️ active_whatif_reel.json / voice_auto.wav 원복")
    if args.upload and results:
        res = upload(results)
        print(f"\n📁 Drive 폴더: {res['folder_link']}")


if __name__ == "__main__":
    main()
