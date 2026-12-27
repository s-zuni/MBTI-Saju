@echo off
chcp 65001 > nul
title MBTIJU 네이버 블로그 30일 자동 작성기 (즉시 1 + 예약 1)
cd /d "%~dp0"
echo ================================================================
echo  📝 MBTIJU 네이버 블로그 자동 작성 시작 (시트: 30일_블로그계획)
echo  - 오늘 순서: 즉시 1편 + 예약(19:30) 1편 (주제 무중복)
echo  - 각 글: 원고 생성 → 주제별 그림 생성 → 에디터 임시저장
echo  - 최종 '발행' 버튼만 직접 확인 후 눌러 주세요.
echo ================================================================
echo.
set PYTHONIOENCODING=utf-8
.venv\Scripts\python.exe -m pipeline.naver_blog_start --keep-open --open-publish-drawer %*
echo.
pause
