"""
먼작귀 상황극(2D 애니메이션) 실험 엔진 — 서비스 캐릭터 '말랑 사주 메이트' 일러스트를 그대로 움직인다.
- 상황 하나("퇴근 5분 전 회식 공지")에 캐릭터별 반응. 반응은 sajuMateConfig.ts 의 archetype/tagline 범위 안에서만 쓴다.
- 렌더: motion_reels MateSitcomReel (data/active_mate_sitcom.json). 게시는 하지 않는다(미리보기 전용).
사용: python -m pipeline.mate_sitcom_runner [--preview]
"""
import json
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List

from pipeline.mate_runner import load_mates
from pipeline.voxel_3d_runner import MOTION_ROOT, _npx_bin, _run_ffmpeg_qa, _synthesize_tts_and_timeline
from utils.ffmpeg_check import get_ffmpeg_path

TITLE_LINES = ["퇴근 5분 전", "회식 공지가 떴다"]
SITUATION = "퇴근 5분 전, 회식 공지"

SCENES: List[Dict[str, Any]] = [
    {"id": "hook", "kind": "hook", "text": "퇴근 5분 전, 갑자기 회식 공지가 떴어요. 먼작귀들은 어떻게 할까요?", "bubble": "오늘 회식, 전원 참석!"},
    {"id": "mochi", "kind": "react", "mate": "mochi", "mood": "cry", "text": "모찌는 눈물이 글썽해요. 그래도 \"갈게요\" 하고 끝까지 따라가요.", "bubble": "…갈게요", "tag": "소심하지만 의리파"},
    {"id": "ttokki", "kind": "react", "mate": "ttokki", "mood": "hype", "text": "토끼링은 신났어요. \"2차는 내가 정할게!\" 벌써 노래방을 찾아요.", "bubble": "2차는 내가 정할게!", "tag": "텐션 폭주 행동파"},
    {"id": "horang", "kind": "react", "mate": "horang", "mood": "lead", "text": "호랑은 바로 일어나요. \"내가 인원 정리할게.\" 예약까지 순식간에 끝내요.", "bubble": "내가 인원 정리할게", "tag": "결단력 있는 리더"},
    {"id": "dori", "kind": "react", "mate": "dori", "mood": "calm", "text": "도리는 말이 없어요. 대신 지친 동료 책상에 조용히 빵을 올려 둬요.", "bubble": "…먹어", "tag": "말은 적어도 챙겨주는 츤데레"},
    {"id": "sori", "kind": "react", "mate": "sori", "mood": "calm", "text": "소리는 도도하게 말해요. \"난 패스.\" 그런데 메뉴는 제일 꼼꼼하게 골라 줘요.", "bubble": "난 패스. 메뉴는 내가", "tag": "도도하지만 디테일 장인"},
    {"id": "poni", "kind": "react", "mate": "poni", "mood": "calm", "text": "포니는 구석에서 지친 사람 옆에 앉아요. 말없이 얘기를 들어 줘요.", "bubble": "…괜찮아요?", "tag": "조용히 품어주는 안식처"},
    {"id": "outro", "kind": "outro", "text": "여러분은 어느 먼작귀에 가까운가요? 댓글로 알려 주세요.", "bubble": "나는 누구?"},
]
GRID = ["mochi", "ttokki", "horang", "dori", "sori", "poni"]


def preview_timing(scenes):
    t, out = 0.0, []
    for s in scenes:
        words = s["text"].split()
        d = max(2.5, len(s["text"].replace(" ", "")) / 3.8)
        per = (d - 0.3) / max(1, len(words))
        wt, wl = t + 0.1, []
        for w in words:
            wl.append({"w": w, "s": round(wt, 3), "e": round(wt + per * 0.9, 3)}); wt += per
        out.append({**s, "start": round(t, 3), "end": round(t + d, 3), "words": wl}); t += d
    return out, round(t + 0.5, 3)


def run(preview: bool = False) -> Dict[str, Any]:
    ffmpeg_bin = get_ffmpeg_path() or "ffmpeg"
    mates = load_mates()
    if preview:
        timed, total = preview_timing(SCENES)
    else:
        print("[1/3] 🎙️ TTS...")
        _, total, tts = _synthesize_tts_and_timeline([{"id": s["id"], "text": s["text"]} for s in SCENES], ffmpeg_bin)
        by_id = {s["id"]: s for s in SCENES}
        timed = [{**by_id[t["id"]], "text": t["text"], "start": t["start"], "end": t["end"], "words": t["words"]} for t in tts]
    active = {"id": "mate_sitcom_v1", "titleLines": TITLE_LINES, "situation": SITUATION, "endCard": "내 먼작귀는 프로필 링크",
              "audioFile": "audio/voice_auto.wav", "duration": total, "grid": GRID,
              "mates": [mates[m] for m in GRID], "scenes": timed}
    (MOTION_ROOT / "data" / "active_mate_sitcom.json").write_text(json.dumps(active, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"  ✅ active_mate_sitcom.json ({total:.1f}s, {len(timed)}씬)")
    if preview:
        return {"preview": True, "total": total}
    out = MOTION_ROOT / "out"
    video, cover = out / "auto_mate_sitcom_reel.mp4", out / "auto_mate_sitcom_cover.jpg"
    npx = _npx_bin()
    print("[2/3] 🎨 렌더...")
    subprocess.run([npx, "remotion", "still", "src/index.ts", "MateSitcomCover", str(cover), "--image-format=jpeg", "--jpeg-quality=95", "--gl=angle"], cwd=str(MOTION_ROOT), check=True)
    subprocess.run([npx, "remotion", "render", "src/index.ts", "MateSitcomReel", str(video), "--gl=angle", "--concurrency=4"], cwd=str(MOTION_ROOT), check=True)
    qa = _run_ffmpeg_qa(ffmpeg_bin, video)
    print(f"[3/3] QA black={len(qa['black_segments'])}, mean={qa['mean_volume_db']}dB, max={qa['max_volume_db']}dB")
    return {"video": str(video), "cover": str(cover), "total": total, "qa": qa}


if __name__ == "__main__":
    r = run(preview="--preview" in sys.argv)
    print(json.dumps(r, ensure_ascii=False, indent=1, default=str))
