"""로컬에 쌓인 생성 영상을 Google Drive(GDRIVE_FOLDER_ID)로 올리고, 크기 검증 후 로컬 파일을 삭제한다.

대상: git 추적 중이 아닌 *.mp4 (assets/, motion_reels/out/). 추적 중인 소스 영상(motion_reels/public 등)은 건드리지 않는다.
사용: python -m pipeline.archive_local_videos [--dry-run] [--keep-local] [--folder-id ID]
"""
from __future__ import annotations

import argparse
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCAN_DIRS = ("assets", "motion_reels/out")


def _is_tracked(path: Path) -> bool:
    r = subprocess.run(["git", "ls-files", "--error-unmatch", str(path)], cwd=ROOT, capture_output=True)
    return r.returncode == 0


def find_local_videos() -> list[Path]:
    found: list[Path] = []
    for d in SCAN_DIRS:
        base = ROOT / d
        if not base.is_dir():
            continue
        for p in base.rglob("*.mp4"):
            if "chrome_flow_profile" in p.parts or "node_modules" in p.parts:
                continue
            if not _is_tracked(p):
                found.append(p)
    return sorted(found)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--keep-local", action="store_true", help="업로드만 하고 로컬 파일은 지우지 않음")
    ap.add_argument("--folder-id", default=None)
    args = ap.parse_args()

    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env")
    videos = find_local_videos()
    for v in videos:
        print(f"  - {v.relative_to(ROOT)} ({v.stat().st_size / 1e6:.1f}MB)")
    if args.dry_run or not videos:
        print(f"[DRY] 대상 {len(videos)}개")
        return 0

    from pipeline.gdrive_uploader import get_drive_service, upload_file_to_drive

    folder = (args.folder_id or os.getenv("GDRIVE_FOLDER_ID", "")).split("?")[0].strip()
    svc = get_drive_service()
    caps = svc.files().get(fileId=folder, fields="name,capabilities(canAddChildren)", supportsAllDrives=True).execute()
    if not caps.get("capabilities", {}).get("canAddChildren"):
        print(f"[중단] 폴더 '{caps.get('name')}'에 파일을 추가할 권한이 없습니다. 편집 권한을 주거나 --folder-id 로 다른 폴더를 지정하세요. (삭제 없음)")
        return 2

    deleted = 0
    for v in videos:
        res = upload_file_to_drive(v, folder_id=folder)
        remote = int(svc.files().get(fileId=res["id"], fields="size", supportsAllDrives=True).execute().get("size", -1))
        if remote != v.stat().st_size:
            print(f"[불일치] {v.name}: 로컬 삭제 안 함")
            continue
        print(f"[OK] {v.name} -> {res['link']}")
        if not args.keep_local:
            v.unlink()
            deleted += 1
    print(f"완료: 로컬 삭제 {deleted}개")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
