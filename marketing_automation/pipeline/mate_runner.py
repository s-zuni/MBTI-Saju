"""
'나와 비슷한 먼작귀 찾기' 롱폼 엔진 (서비스 캐릭터 '말랑 사주 메이트' 9종 홍보, 2026-12-14).

- 캐릭터 정보(이름·소개·MBTI·오행·색)는 src/config/sajuMateConfig.ts 에서 그대로 읽는다(복사 X, 단일 소스).
- 대본은 코드가 만든다(LLM 없음): 훅 → 9종 소개(각 한 줄 + MBTI 2개) → 댓글 유도. 사실(MBTI/오행)은 설정값 그대로.
- 렌더는 motion_reels 의 MateQuizReel / MateQuizCover (data/active_mate_reel.json 단일 입력).
- 나레이션은 남자 목소리 고정(voxel_3d_runner.NARRATOR_VOICE). 확대 없음, 캐릭터는 작게.

사용:
  python -m pipeline.mate_runner --preview      # TTS 없이 균등 타이밍 JSON만 만든다(비주얼 확인용)
  python -m pipeline.mate_runner --no-publish   # TTS+렌더+콘택트 시트까지 (게시 X)
  python -m pipeline.mate_runner                # 게시까지
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List

from pipeline.voxel_3d_runner import MOTION_ROOT, _npx_bin, _run_ffmpeg_qa, _synthesize_tts_and_timeline
from utils.ffmpeg_check import get_ffmpeg_path

REPO_ROOT = Path(__file__).resolve().parents[2]
CONFIG_TS = REPO_ROOT / "src" / "config" / "sajuMateConfig.ts"

TITLE_LINES = ["나와 비슷한", "먼작귀 찾기"]
HOOK = "나와 비슷한 먼작귀 찾기"

# 캐릭터별 한 줄 성격 (사실은 설정의 archetype/keywords 에서 가져온 말만 풀어 씀)
PITCH = {
    "mochi": "눈물은 많아도 끝까지 버티는 모찌",
    "bory": "어색한 공기를 녹이는 수다쟁이 보리",
    "ttokki": "예측 불가 텐션 폭발 토끼링",
    "yuzu": "솔직한 애교로 시선 뺏는 유자",
    "dori": "말은 적어도 차를 건네주는 도리",
    "horang": "결단력 있는 든든한 리더 호랑",
    "sori": "도도하지만 직관이 예리한 소리",
    "maru": "성실함이 만렙인 노력파 마루",
    "poni": "어떤 성격도 품어주는 포니",
}
ORDER = ["mochi", "bory", "ttokki", "yuzu", "dori", "horang", "sori", "maru", "poni"]


def load_mates() -> Dict[str, Dict[str, Any]]:
    src = CONFIG_TS.read_text(encoding="utf-8")
    start = src.index("export const SAJU_MATE_CHARACTERS")
    body = src[start:]
    out: Dict[str, Dict[str, Any]] = {}
    for blk in re.split(r"\n  \{\n", body)[1:]:
        def f(key: str) -> str:
            m = re.search(rf"{key}: '([^']*)'", blk)
            return m.group(1) if m else ""

        def arr(key: str) -> List[str]:
            m = re.search(rf"{key}: \[([^\]]*)\]", blk)
            return re.findall(r"'([^']*)'", m.group(1)) if m else []

        mid = f("id")
        if not mid:
            continue
        out[mid] = {
            "id": mid, "name": f("name"), "subtitle": f("subtitle"), "archetype": f("archetype"),
            "element": f("primaryElement"), "elementBadge": f("elementBadge").split(" · ")[0],
            "mbti": arr("affinityMbti")[:2], "accent": f("accentColor"), "keywords": arr("keywords"),
        }
    missing = [m for m in ORDER if m not in out]
    if missing:
        raise RuntimeError(f"sajuMateConfig.ts 에서 캐릭터를 못 읽음: {missing}")
    return out


def build_scenes(mates: Dict[str, Dict[str, Any]]) -> List[Dict[str, Any]]:
    sc: List[Dict[str, Any]] = [
        {"id": "hook", "kind": "hook", "text": "나와 비슷한 먼작귀는 누구일까요?"},
        {"id": "intro", "kind": "intro", "text": "내 MBTI랑 닮은 친구를 찾아봐요."},
    ]
    for i, mid in enumerate(ORDER):
        m = mates[mid]
        sc.append({
            "id": f"mate_{mid}", "kind": "mate", "mate": mid, "index": i + 1,
            "text": f"{PITCH[mid]}. {', '.join(m['mbti'])}예요.",
        })
    sc.append({"id": "outro", "kind": "outro", "text": "나는 누굴까요? 댓글에 내 MBTI를 남겨 주세요."})
    return sc


def _caption(mates: Dict[str, Dict[str, Any]]) -> str:
    lines = [f"{HOOK}", "", "모찌, 보리, 토끼링, 유자, 도리, 호랑, 소리, 마루, 포니까지 아홉 친구 중에 나는 누구일까요?",
             "내 MBTI를 댓글로 남겨 주세요. 어울리는 친구를 알려 드려요!", "",
             "내 말랑 메이트는 프로필 링크에서 회원가입 없이 바로 무료 확인할 수 있어요.", "",
             "#먼작귀 #MBTI #말랑사주"]
    return "\n".join(lines)


def build_active(scenes: List[Dict[str, Any]], mates: Dict[str, Dict[str, Any]], total: float) -> Dict[str, Any]:
    return {
        "id": "mate_quiz_v1", "title": HOOK, "titleLines": TITLE_LINES,
        "endCard": "내 먼작귀 찾기는 프로필 링크", "audioFile": "audio/voice_auto.wav",
        "duration": total, "mates": [mates[m] for m in ORDER], "scenes": scenes,
    }


def preview_timing(scenes: List[Dict[str, Any]]) -> tuple:
    """TTS 없이 글자 수 비례 타이밍(비주얼 확인용)."""
    t = 0.0
    out = []
    for s in scenes:
        words = s["text"].split()
        d = max(2.0, len(s["text"].replace(" ", "")) / 3.8)
        wt = t + 0.1
        wl = []
        per = (d - 0.3) / max(1, len(words))
        for w in words:
            wl.append({"w": w, "s": round(wt, 3), "e": round(wt + per * 0.9, 3)})
            wt += per
        out.append({**s, "start": round(t, 3), "end": round(t + d, 3), "words": wl})
        t += d
    return out, round(t + 0.5, 3)


def run(preview: bool = False, publish: bool = True, hold: bool = False) -> Dict[str, Any]:
    ffmpeg_bin = get_ffmpeg_path() or "ffmpeg"
    mates = load_mates()
    scenes = build_scenes(mates)
    if preview:
        timed, total = preview_timing(scenes)
    else:
        print("[2/5] 🎙️ TTS(남자 목소리) + 단어 싱크...")
        _, total, tts = _synthesize_tts_and_timeline([{"id": s["id"], "text": s["text"]} for s in scenes], ffmpeg_bin)
        by_id = {s["id"]: s for s in scenes}
        timed = [{**by_id[t["id"]], "text": t["text"], "start": t["start"], "end": t["end"], "words": t["words"]} for t in tts]
    active = build_active(timed, mates, total)
    active_json = MOTION_ROOT / "data" / "active_mate_reel.json"
    active_json.write_text(json.dumps(active, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"  ✅ {active_json.name} ({total:.1f}s, {len(timed)}씬)")
    if preview:
        return {"preview": True, "total": total}

    out_dir = MOTION_ROOT / "out"
    out_dir.mkdir(parents=True, exist_ok=True)
    anim = os.getenv("MATE_ANIM") == "1"  # 실험: 복셀 대신 2D 애니메이션 컴포지션
    cover_path = out_dir / ("auto_mate_anim_cover.jpg" if anim else "auto_mate_cover.jpg")
    video_path = out_dir / ("auto_mate_anim_reel.mp4" if anim else "auto_mate_reel.mp4")
    gl = os.getenv("REMOTION_GL", "").strip() or ("swiftshader" if (sys.platform != "win32" or os.getenv("GITHUB_ACTIONS") == "true") else "angle")
    conc = os.getenv("REMOTION_CONCURRENCY", "").strip() or ("2" if os.getenv("GITHUB_ACTIONS") == "true" else "4")
    npx = _npx_bin()
    print("[3/5] 🎨 커버 + 본 영상 렌더...")
    subprocess.run([npx, "remotion", "still", "src/index.ts", "MateAnimCover" if anim else "MateQuizCover", str(cover_path),
                    "--image-format=jpeg", "--jpeg-quality=95", f"--gl={gl}"], cwd=str(MOTION_ROOT), check=True)
    subprocess.run([npx, "remotion", "render", "src/index.ts", "MateAnimReel" if anim else "MateQuizReel", str(video_path),
                    f"--gl={gl}", f"--concurrency={conc}"], cwd=str(MOTION_ROOT), check=True)
    print("[4/5] 🔍 QA...")
    qa = _run_ffmpeg_qa(ffmpeg_bin, video_path)
    print(f"  📊 black={len(qa['black_segments'])}, mean={qa['mean_volume_db']}dB, max={qa['max_volume_db']}dB")
    contact = out_dir / ("auto_mate_anim_contact.jpg" if anim else "auto_mate_contact.jpg")
    fps = max(0.1, 12 / max(total, 1.0))
    subprocess.run([ffmpeg_bin, "-v", "error", "-y", "-i", str(video_path), "-vf", f"fps={fps:.4f},scale=270:-2,tile=4x3",
                    "-frames:v", "1", str(contact)], check=True)
    caption = _caption(mates)
    (out_dir / "auto_mate_caption.txt").write_text(caption, encoding="utf-8")
    result: Dict[str, Any] = {"engine": "mate_quiz", "title": HOOK, "video_path": str(video_path), "cover_path": str(cover_path),
                              "contact_sheet": str(contact), "total_duration": total, "qa": qa}
    if hold or not publish:
        print("  ⏸️ 미리보기 모드: 게시하지 않습니다.")
        return result
    result.update(publish_existing())
    return result


def publish_existing() -> Dict[str, Any]:
    """이미 렌더된 out/auto_mate_reel.mp4 + 커버를 게시한다(미리보기 승인 후 재렌더 없이 올릴 때)."""
    from pipeline import media_host
    from pipeline.cta import adapt_caption_for_youtube
    from pipeline.insta_publisher import publish_reel_to_instagram
    from pipeline.youtube_publisher import upload_shorts_to_youtube

    out_dir = MOTION_ROOT / "out"
    video_path, cover_path = out_dir / "auto_mate_reel.mp4", out_dir / "auto_mate_cover.jpg"
    caption = _caption(load_mates())
    res: Dict[str, Any] = {}
    print("[5/5] 📸 Instagram / ▶️ YouTube 게시...")
    vid = media_host.upload_public(video_path, kind="video", folder="reels_mate")
    cov = media_host.upload_public(cover_path, kind="image", folder="reels_mate_cover")
    if vid.get("url"):
        res["instagram"] = publish_reel_to_instagram(video_url=vid["url"], caption=caption, cover_url=cov.get("url"))
    else:
        res["instagram"] = {"error": vid.get("error", "업로드 실패")}
    if os.getenv("YOUTUBE_REFRESH_TOKEN"):
        res["youtube"] = upload_shorts_to_youtube(
            video_path=video_path, title=f"{HOOK} #Shorts", description=adapt_caption_for_youtube(caption),
            tags=["Shorts", "먼작귀", "MBTI", "사주"], scheduled_time_kst=None)
    return res


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description="나와 비슷한 먼작귀 찾기 롱폼")
    ap.add_argument("--preview", action="store_true", help="TTS 없이 JSON만 생성")
    ap.add_argument("--no-publish", action="store_true", help="렌더·QA·콘택트 시트까지만")
    ap.add_argument("--publish-existing", action="store_true", help="이미 렌더된 영상(out/auto_mate_reel.mp4)만 게시")
    args = ap.parse_args()
    if args.publish_existing:
        print(json.dumps(publish_existing(), ensure_ascii=False, indent=1, default=str))
        sys.exit(0)
    r = run(preview=args.preview, publish=not args.no_publish, hold=args.no_publish)
    print(json.dumps(r, ensure_ascii=False, indent=1, default=str))
