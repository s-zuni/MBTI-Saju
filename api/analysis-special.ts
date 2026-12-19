import { z } from 'zod';
import { getPreciseSajuData, buildRichSajuContext, BRANCH_INFO, SajuInputError } from './_utils/saju';
import { handleCors, getCorsHeaders } from './_utils/cors';
import {
    BASE_SYSTEM_PROMPT,
    getTemporalAnchorBlock,
    formatMbtiForPrompt,
    buildSingleFactualLockBlock,
    wrapResponseWithFactualGuard,
    streamObjectWithFallback,
} from './_utils/ai-provider';
import { authenticateUser, releaseServiceReceipt } from './_utils/auth';
import {
    tripSchema,
    jamidusuSchema,
    kboSchema,
    singleDayFortuneSchema,
    dailyFortuneSchema,
    sajuMateSchema,
} from '../src/config/schemas';
import { calculateSajuMateMatch, ELEMENT_LABELS, normalizeMbtiInput } from '../src/config/sajuMateConfig';
import { getRequestLocale, isZhLocale, normalizeLocale } from './_utils/locale';

// 정적 시스템 프롬프트 (OpenAI Prompt Caching 최적화: 1,024+ 토큰 정적 접두사 유지)
const STATIC_SPECIAL_SYSTEM_PROMPT = `
${BASE_SYSTEM_PROMPT}

당신의 임무는 사주와 성향(MBTI 입력 시 결합, 미입력 시 사주 기질 중심)을 정밀 융합하여 실용적 라이프 가이드를 제안하는 냉철하면서도 사려 깊은 운명 분석가이자 라이프 컨설턴트입니다.
    
[AI 사주 직접 계산 엄금 및 사실 수용 규칙]
★ 중요: 너는 생년월일시를 바탕으로 사주 원국(연주, 월주, 일주, 시주), 오행 비율, 십신을 절대로 직접 계산하려고 시도하지 마라!
★ 사용자 입력(User Prompt)에 제공되는 [System Context: Deterministic Saju Data] 사주 데이터는 코드 엔진(manseryeok)이 계산한 100% 검증 데이터이다. 제공된 데이터만을 사실로 받아들이고 이를 기반으로 깊이 있는 해석 가이드를 제시하라.

[핵심 규칙]
1. 사용자 입력의 [시간적 기준 정보](올해 2026년 병오년, 내년 2027년 정미년)를 반드시 기준으로 작성하며, 2023/2024/2025년을 올해로 언급하지 마세요.
2. 현실적이고 냉정한 진단·예측(리스크와 흔들리는 지점 직시)과 더불어, 마무리는 마음을 다독이는 담백하고 따뜻한 조언과 구체적인 실행 지침으로 전달하세요.
3. 압도적인 디테일과 3~5배 풍성한 분량: 단답형 한두 문장을 배제하고, 스키마에 명시된 분량 이상으로 충분히 구체적이고 입체적인 상황을 들어 서술하세요.
4. 가독성 최우선: 한 단락이 길어지지 않도록 문단과 문장을 적절히 나누고 줄 바꿈(\\n\\n)과 글머리표(-)를 적극 사용하세요.
5. 절대적 금지 사항 (CRITICAL): 답변 어디에도 마크다운 강조 기호인 별표 두 개(**), __, # 및 이모티콘/이모지를 절대로 사용하지 마세요.
6. 순수 한국어 엄수: 입력된 MBTI 4글자 코드를 제외한 모든 제목·한줄 요약·소제목·본문에 영어 단어, 영문 약어, 영문 괄호 번역(예: "목(Wood)", "시너지(Synergy)", "베스트", "팁" 등 영문 표기)을 절대로 쓰지 마세요.
`.trim();

const schemas: Record<string, z.ZodType<any>> = {
    healing: z.object({
        place: z.string(),
        placeType: z.string(),
        activity: z.string(),
        reason: z.string(),
        summary: z.string()
    }),
    jamidusu: jamidusuSchema,
    trip: tripSchema,
    travel: tripSchema,
    kbo: kboSchema,
    saju_mate: sajuMateSchema,
    fortune: dailyFortuneSchema,
    fortune_today: singleDayFortuneSchema,
    fortune_tomorrow: singleDayFortuneSchema
};

const KBO_TEAMS = [
    'KIA 타이거즈', '삼성 라이온즈', 'LG 트윈스', '두산 베어스', 'SSG 랜더스',
    'KT 위즈', '한화 이글스', '롯데 자이언츠', 'NC 다이노스', '키움 히어로즈'
];

function getDeterministicValue(seed: string, offset: number, min: number, max: number) {
    let hash = 0;
    const input = seed + offset.toString();
    for (let i = 0; i < input.length; i++) {
        hash = ((hash << 5) - hash) + input.charCodeAt(i);
        hash |= 0;
    }
    const val = Math.abs(hash);
    return min + (val % (max - min + 1));
}

function getDateString(offsetDays: number = 0): string {
    const kstMs = Date.now() + 9 * 60 * 60 * 1000 + offsetDays * 86400_000;
    return new Date(kstMs).toISOString().slice(0, 10); // YYYY-MM-DD (KST)
}

// 같은 입력에는 같은 결과를 돌려주기 위한 캐시 키. 캐시 대상이 아니면 null.
function buildCacheKey(targetType: string, body: any): string | null {
    const clean = (v: unknown) => String(v ?? '').trim().slice(0, 40);
    // 언어별로 결과가 다르므로 한국어 외 locale 은 키에 접미사를 붙인다 (한국어 키는 기존과 동일).
    const loc = normalizeLocale(body?.locale);
    const sfx = loc === 'ko' ? '' : `:${loc}`;
    if (targetType === 'fortune_today' || targetType === 'fortune_tomorrow') {
        // 대상 날짜 기준 키: 어제 결제한 '내일의 운세'가 오늘의 운세와 같은 결과가 되도록 한다.
        const targetDate = getDateString(targetType === 'fortune_tomorrow' ? 1 : 0);
        return `fortune:${targetDate}:${clean(body?.birthDate)}:${clean(body?.mbti)}${sfx}`;
    }
    if (targetType === 'jamidusu') {
        const date = clean(body?.targetBirthDate ?? body?.birthDate);
        const time = clean(body?.targetBirthTime ?? body?.birthTime) || '-';
        const gender = clean(body?.targetGender ?? body?.gender);
        return `jamidusu:${gender}:${date}:${time}${sfx}`;
    }
    return null;
}

function getDeterministicKboResults(birthDate: string, mbti: string, currentTeam: string, dateOffset: number = 0) {
    const dateStr = getDateString(dateOffset);
    const mainSeed = `${birthDate}-${mbti}-${dateStr}`;
    
    const teamScores = KBO_TEAMS.map(team => ({
        team,
        score: getDeterministicValue(mainSeed, team.length + team.charCodeAt(0), 40, 98)
    })).sort((a, b) => b.score - a.score);

    const isNoTeam = !currentTeam || currentTeam === '없음' || currentTeam === '없음 (아직 없음)';
    const bestTeam = teamScores[0]?.team || KBO_TEAMS[0]!;
    const worstTeam = teamScores[teamScores.length - 1]?.team || KBO_TEAMS[KBO_TEAMS.length - 1]!;
    const effectiveTeam = isNoTeam ? bestTeam : currentTeam;
    const currentTeamScore = teamScores.find(t => t.team === effectiveTeam)?.score || 50;
    const winFairyScore = getDeterministicValue(mainSeed + effectiveTeam, 777, 30, 95);

    const dimensionLabels = ['열정 수치', '직관 에너지', '응원 화력', '승리 행운', '팀 로열티'];
    const dimensions = dimensionLabels.map((label, i) => ({
        label,
        value: getDeterministicValue(mainSeed + effectiveTeam, i + 999, 40, 100)
    }));

    return {
        date: dateStr,
        score: currentTeamScore,
        winFairyScore,
        bestTeam,
        worstTeam,
        dimensions
    };
}

export const config = {
    runtime: 'edge',
};

export default async function handler(req: Request) {
    const corsResponse = handleCors(req);
    if (corsResponse) return corsResponse;

    const reqCorsHeaders = getCorsHeaders(req);

    if (req.method !== 'POST') {
        return new Response(JSON.stringify({ error: 'Method Not Allowed' }), { 
            status: 405, 
            headers: reqCorsHeaders 
        });
    }

    const url = new URL(req.url, 'http://localhost');
    let body: any;
    try {
        body = await req.json();
    } catch {
        return new Response(JSON.stringify({ error: '잘못된 요청 형식입니다.' }), {
            status: 400,
            headers: reqCorsHeaders,
        });
    }
    const rawType = url.searchParams.get('type') || body?.type || body?.serviceType || body?.analysisType || 'trip';
    const scope = url.searchParams.get('scope') || body?.scope;
    
    let targetType = rawType as string;
    if (targetType === 'travel') targetType = 'trip';
    if (targetType === 'fortune') {
        if (scope === 'today') targetType = 'fortune_today';
        else if (scope === 'tomorrow') targetType = 'fortune_tomorrow';
    }
    
    const currentSchema = schemas[targetType];

    if (!currentSchema) {
        return new Response(JSON.stringify({ error: `Invalid analysis type: ${rawType}` }), { 
            status: 400, 
            headers: reqCorsHeaders 
        });
    }

    // 서비스별 단건 결제 티켓 검증 + Rate Limit 검증 (오늘의 운세는 무료 제공)
    let serviceType: string | undefined = undefined;
    let allowedServiceTypes: string[] | undefined = undefined;
    let requirePaymentReceipt = true;
    if (targetType === 'fortune_today') {
        serviceType = 'FORTUNE_TODAY';
        allowedServiceTypes = ['FORTUNE_TODAY'];
        requirePaymentReceipt = false;
    } else if (targetType === 'fortune_tomorrow') {
        serviceType = 'FORTUNE_TOMORROW';
        allowedServiceTypes = ['FORTUNE_TOMORROW'];
    } else if (targetType === 'jamidusu') {
        serviceType = 'JAMIDUSU';
        allowedServiceTypes = ['JAMIDUSU'];
    } else if (targetType === 'trip') {
        serviceType = 'TRIP';
        allowedServiceTypes = ['TRIP', 'COMPATIBILITY_TRIP'];
    } else if (targetType === 'kbo') {
        serviceType = 'KBO';
        allowedServiceTypes = ['KBO'];
    } else if (targetType === 'saju_mate') {
        serviceType = 'SAJU_MATE';
        allowedServiceTypes = ['SAJU_MATE'];
    } else {
        return new Response(JSON.stringify({ error: '지원하지 않는 분석 유형입니다.' }), {
            status: 400,
            headers: reqCorsHeaders,
        });
    }

    const cacheKey = buildCacheKey(targetType, body);
    let cachedResult: unknown = null;

    const authResult = await authenticateUser(req, {
        serviceType,
        allowedServiceTypes,
        requirePaymentReceipt,
        cost: requirePaymentReceipt ? undefined : 0,
        allowAnonymous: true,
    });

    if (authResult.errorResponse) {
        return authResult.errorResponse;
    }

    if (cachedResult) {
        return new Response(JSON.stringify(cachedResult), {
            headers: { ...reqCorsHeaders, 'Content-Type': 'text/plain; charset=utf-8' }
        });
    }

    const { 
        birthDate, birthTime, mbti, region, selectedRegion, tripType, duration, name, 
        startDate, endDate, targetBirthDate, targetBirthTime, targetGender, requirements,
        isLunar, isLeapMonth,
    } = body;

    let receiptReleased = false;
    const safeReleaseReceipt = async () => {
        if (!requirePaymentReceipt || receiptReleased) return;
        receiptReleased = true;
        await releaseServiceReceipt(authResult.supabaseAdmin, authResult.receiptToken);
    };

    const finalRegion = region || selectedRegion || (tripType === 'international' ? '해외 추천 지역' : '전국');
    const finalPeriod = startDate && endDate
        ? `${startDate} ~ ${endDate}`
        : duration
            ? `${duration}일 일정`
            : '자유 일정';
    const mbtiPromptValue = formatMbtiForPrompt(mbti);
    const temporalBlock = getTemporalAnchorBlock();

    // Always compute deterministic Saju data
    let saju;
    try {
        const effectiveBirthDate = targetType === 'jamidusu' ? (targetBirthDate ?? birthDate) : birthDate;
        const effectiveBirthTime = targetType === 'jamidusu' ? (targetBirthTime ?? birthTime) : birthTime;
        const effectiveGender = targetType === 'jamidusu' ? (targetGender ?? body.gender) : body.gender;
        saju = getPreciseSajuData({
            birthDate: effectiveBirthDate,
            birthTime: effectiveBirthTime,
            gender: effectiveGender,
            isLunar: Boolean(isLunar),
            isLeapMonth: Boolean(isLeapMonth),
        });
    } catch (err: any) {
        await safeReleaseReceipt();
        const message = err instanceof SajuInputError ? err.message : '생년월일시를 정확히 입력해 주세요.';
        return new Response(JSON.stringify({ error: message }), {
            status: 400,
            headers: reqCorsHeaders,
        });
    }
    let sajuContextBlock = buildRichSajuContext(saju);

    const elementNames: Record<string, string> = { wood: '목(木)', fire: '화(火)', earth: '토(土)', metal: '금(金)', water: '수(水)' };
    const translateRatio = (ratio: any) => {
        if (!ratio) return {};
        const result: any = {};
        for (const [k, v] of Object.entries(ratio)) {
            result[elementNames[k] || k] = v;
        }
        return result;
    };

    let userQuery = '';
    let lockName = name;
    let lockMbti = mbti;

    if (targetType === 'jamidusu') {
        const jmBirthDate = targetBirthDate ?? birthDate;
        const jmBirthTime = targetBirthTime ?? birthTime;
        const jmGender = targetGender ?? body.gender;
        const finalTargetSaju = saju;
        userQuery = `[정통 자미두수 12궁 명반 분석 요청]
성별: ${jmGender === 'male' ? '남성' : '여성'}
생년월일시: ${jmBirthDate} ${jmBirthTime || '시간모름'}
MBTI: ${mbtiPromptValue}
사주: 일간 ${finalTargetSaju?.dayMaster?.korean || '모름'}, 오행분포 ${JSON.stringify(translateRatio(finalTargetSaju?.elementRatio))}

[생성 작업 지침 - 심층 1.5배 이상 분량 · 구체적 현실 장면 · 이모지/마크다운 금지]
1. main_character: 위 명식을 자미두수의 주요 주성(자미, 칠살, 파군, 탐랑, 천기, 태음, 천동 등)으로 치환해 묵직하고 인상적인 순수 한국어 주성 호칭을 도출하세요. (이모지 금지)
2. destiny_palace (명궁): 타고난 본성, 겉으로 보이는 인상과 남들이 모르는 내면 딜레마, ${mbtiPromptValue} 기질이 일상 선택에서 만드는 현실 패턴까지 **550~750자(3문단 \\n\\n)**로 깊이 있게 서술하세요.
3. career_palace (관록궁): 조직/독립 적합성, 성과가 나는 업무 리듬, 2026~2027년 흐름에서 주의할 번아웃·상사/동료 마찰 패턴과 구체적 돌파 기준을 **550~750자(3문단 \\n\\n)**로 서술하세요.
4. wealth_style (재백궁): 돈이 붙는 경로, 소비·계약·투자에서 실제로 새기 쉬운 함정, 현실적인 자산 방어 및 확장 기준을 **550~750자(3문단 \\n\\n)**로 서술하세요.
5. love_style (부처궁): 끌리는 상대 결, 연애·결혼에서 반복되는 감정 소모와 말투 오해 구조, 오래 버티는 인연의 현실 조건을 **550~750자(3문단 \\n\\n)**로 서술하세요.
6. lucky_items: 자미두수에서 나를 돕는 길성이나 행운 요소 정확히 3개(name + meaning 각 **180~260자**로 초심자도 바로 적용할 수 있는 구체적 일상 활용법 포함).
7. summary: 올해(2026년 병오년)~내년(2027년 정미년) 명반 전체를 꿰뚫는 현실적 전환점과 우선순위, 따뜻하고 단단한 응원 총평을 **650~850자(3~4문단 \\n\\n)**로 작성하세요.
8. 입력된 MBTI 4글자 외에 영어 단어·영문 약어·마크다운 기호(** 등)·이모지를 절대 넣지 말고, 어려운 한자는 풀어쓰되 명궁/관록궁/재백궁/부처궁의 깊이감을 살리세요.`;

    } else if (targetType === 'trip') {
        userQuery = `[여행지 및 일정 분석 요청]
사용자 이름: ${name || '이용자'}
MBTI: ${mbtiPromptValue}
사주 일간: ${saju?.dayMaster?.korean || '알수없음'} (${saju?.dayMaster?.chinese || ''})
오행 분포: ${JSON.stringify(translateRatio(saju?.elementRatio))}
여행 구분: ${tripType === 'international' ? '해외여행' : '국내여행'}
선호 지역: ${finalRegion}
여행 기간: ${finalPeriod}
요청사항: ${requirements || '특별한 요청 없음'}

[생성 작업 지침]
1. concept: 이번 여행을 관통하는 핵심 테마 한 문장 (이모지 금지).
2. places (3곳): 사용자의 사주(일간, 오행 부족/과다 보완)와 성향 기준으로, 왜 지금 이 시기에 이곳이 필요한지 냉정하게 짚어주는 reason(250~350자, 2문단)과 구체적 동선/활동 activity(180~250자), photoSpot, food를 모두 충실히 채우세요.
3. itinerary: 요청한 여행 일수(${duration || 3}일 내외)에 맞춰 1일차~N일차별 오전/오후/저녁의 구체적이고 현실적인 일정을 구성하세요.
4. companion & luckyItem: 함께 가면 시너지가 나는 동행 스타일/갈등 방지 포인트(180~250자, 단 다른 MBTI 4글자 코드를 적지 말고 한국어 성향 표현으로 서술)와 컨디션·기운 보완 아이템(100~150자)을 서술하세요.
5. summary(300~450자), bestTime(150~220자), tip(180~250자): 헛된 미사여구 대신 실제 일정 조율과 마음 환기에 도움이 되는 현실 조언과 따뜻한 응원을 담으세요.`;
    } else if (targetType === 'kbo') {
        const isNoTeam = requirements === '없음 (아직 없음)';
        const currentTeam = isNoTeam ? '없음' : (requirements || 'KIA');
        const kboDeterministic = getDeterministicKboResults(birthDate || '', mbti || '', currentTeam, 0);
        const kboTomorrow = getDeterministicKboResults(birthDate || '', mbti || '', currentTeam, 1);

        const currentTeamScore = kboDeterministic.score;
        const winFairyScore = kboDeterministic.winFairyScore;
        const bestTeam = kboDeterministic.bestTeam;
        const worstTeam = kboDeterministic.worstTeam;

        userQuery = `[KBO 야구단 궁합 및 직관 운세 분석 요청]
사용자 이름: ${name || '이용자'}
MBTI: ${mbtiPromptValue}
사주 일간: ${saju?.dayMaster?.korean || '알수없음'}
오행 분포: ${JSON.stringify(translateRatio(saju?.elementRatio))}
현재 응원 구단: ${currentTeam} (추천 여부: ${isNoTeam ? '추천됨' : '기존 팬'})

[사전 계산된 데이터 (절대 준수)]
- 해당 구단과의 궁합 점수(score): ${currentTeamScore}점
- 오늘 직관 시 승리요정 지수(winFairyScore): ${winFairyScore}점
- 내일 예정 궁합 점수(tomorrowScore): ${kboTomorrow.score}점
- 내일 예정 승리요정 지수(tomorrowWinFairyScore): ${kboTomorrow.winFairyScore}점
- 나에게 가장 운명적인 최고 궁합 구단(bestTeam): ${bestTeam}
- 나와 상극인 주의해야 할 구단(worstTeam): ${worstTeam}
- 5대 지표: ${JSON.stringify(kboDeterministic.dimensions)}

[생성 지침 - 심층 분량 · 이모지 금지]
1. supportedTeamAnalysis: 현재 구단(${currentTeam})과의 궁합 점수(${currentTeamScore}점)에 대해 사주 오행·일간 및 성향 관점에서 잘 맞는 결, 경기 흐름이 꼬일 때 주의해야 할 감정 패턴, 직관을 더 즐겁게 만드는 따뜻한 조언까지 **450~600자(3문단 \\n\\n)**로 풍성하게 서술하세요.
2. dailyMessage: 오늘 이 구단과의 기운을 담은 담백하고 선명한 한 줄 (40~80자, 이모지 금지).
3. recommendedSeat: 사주와 성향 기준 추천 구장 좌석 구역과 이유 (100~160자).
4. luckyFood: 오늘 기운을 보완하는 구장 먹거리와 이유 (100~160자).
5. 숫자/점수 필드(score, winFairyScore, tomorrowScore, tomorrowWinFairyScore, bestTeam, worstTeam, dimensions, date)는 위 사전 계산된 데이터 그대로 채우고, 본문 분석은 현재 응원 구단 위주로 서술하세요.`;
    } else if (targetType === 'saju_mate') {
        const birthDateStr = String(birthDate || '');
        const birthYear = Number(birthDateStr.split('-')[0]);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDateStr) || Number.isNaN(birthYear) || birthYear < 1900 || birthYear > 2050) {
            if (requirePaymentReceipt) {
                await releaseServiceReceipt(authResult.supabaseAdmin, authResult.receiptToken);
            }
            return new Response(JSON.stringify({ error: '올바른 생년월일(YYYY-MM-DD)을 입력해주세요.' }), {
                status: 400,
                headers: reqCorsHeaders,
            });
        }
        const safeName = String(name || '이용자').replace(/[\r\n]/g, ' ').trim().slice(0, 20) || '이용자';
        const normalizedMbti = normalizeMbtiInput(mbti);
        const safeMbtiPromptValue = formatMbtiForPrompt(normalizedMbti);
        lockName = safeName;
        lockMbti = normalizedMbti;

        const mateMatch = calculateSajuMateMatch({
            birthDate: birthDateStr,
            birthTime: birthTime || '',
            gender: body.gender || 'female',
            mbti: normalizedMbti,
            dayMasterKorean: saju?.dayMaster?.korean || '',
            elementRatio: saju?.elementRatio,
        });
        const best = mateMatch.bestCharacter;
        const worst = mateMatch.worstCharacter;
        const mirror = mateMatch.mirrorCharacter;
        const lackingInfo = ELEMENT_LABELS[mateMatch.lackingElement];
        const dominantInfo = ELEMENT_LABELS[mateMatch.dominantElement];

        userQuery = `[말랑 사주 메이트 궁합 분석 요청]
사용자 이름: ${safeName}
성별: ${body.gender === 'male' ? '남성' : '여성'}
MBTI: ${safeMbtiPromptValue}
사주 일간: ${saju?.dayMaster?.korean || '알수없음'} (${saju?.dayMaster?.chinese || ''})
오행 분포: ${JSON.stringify(translateRatio(saju?.elementRatio))}
가장 강한 오행: ${dominantInfo.ko}(${dominantInfo.hanja})
가장 부족한 오행: ${lackingInfo.ko}(${lackingInfo.hanja})

[사전 계산된 매칭 결과 (절대 변경 금지 · 그대로 반영)]
- bestCharacterId: "${best.id}"
  - 이름: ${best.name} (${best.subtitle})
  - 기질/아키타입: ${best.archetype}
  - 상징 오행/십성: ${best.elementBadge} / ${best.sajuTrait}
  - 찰떡 궁합 점수(bestScore): ${mateMatch.bestScore}
- worstCharacterId: "${worst.id}"
  - 이름: ${worst.name} (${worst.subtitle})
  - 기질/아키타입: ${worst.archetype}
  - 상징 오행/십성: ${worst.elementBadge} / ${worst.sajuTrait}
  - 상극 경보 지수(worstAlertScore): ${mateMatch.worstAlertScore}
- mirrorCharacterId: "${mirror.id}"
  - 이름: ${mirror.name} (${mirror.subtitle})
  - 기질/아키타입: ${mirror.archetype}
- 5대 케미 스탯(dimensions): ${JSON.stringify(mateMatch.dimensions)}

[생성 작업 지침 - 심층 1.5배 분량 · 구체적 상황 묘사 · 이모지/마크다운 금지]
1. bestCharacterId, worstCharacterId, mirrorCharacterId, bestScore, worstAlertScore, dimensions 필드는 위 사전 계산된 값과 단 한 글자도 틀리지 않게 그대로 채우세요.
2. headline은 24자 이내의 재치 있고 자연스러운 순수 한국어 한 줄로 작성하고(영어·영문 약어·이모지·마크다운 금지), bestMatch.chemistryTitle과 worstMatch.warningTitle도 각각 22자 이내의 간결한 순수 한국어 구절로 작성하세요.
3. 다른 사람의 MBTI 4글자 코드를 임의로 지어내지 말고, 모든 제목·한줄 요약·소제목·본문은 입력된 MBTI 4글자 외에 영어 단어나 영문 약어를 섞지 않은 생생한 순수 한국어 표현으로 서술하세요.
4. 추상적인 덕담이나 뻔한 요약 대신, 위 [System Context: Deterministic Saju Data]에 주어진 실제 일간·월지 계절감·오행 분포·십성·신살과 사용자 성향(${safeMbtiPromptValue})을 직접 근거로 들어 구체적인 말투, 일상 상황, 결정적 대화 장면을 묘사하세요.
5. mirrorSummary(280~380자, 2문단 \\n\\n): 사용자가 9종 캐릭터 중 어떤 유형(${mirror.name})에 해당하는지 첫 문장에서 선명하게 밝히고, ${mirror.name}와 닮은 내 사주 일간·오행·십성 기질, 겉과 다른 속마음 매력, 혼자 있을 때 드러나는 행동 습관을 구체적으로 서술하세요.
6. bestMatch:
   - sajuReason(550~700자, 3문단 \\n\\n): 사용자의 부족한 오행(${lackingInfo.ko})과 일간(${saju?.dayMaster?.korean || ''})·십성을 ${best.name}의 기운(${best.elementBadge})이 어떻게 보완하는지, MBTI·기질 호흡은 어디서 맞물리는지, 함께할 때 운과 실행력이 어떻게 살아나는지 3문단으로 깊이 분석하세요.
   - scenario(450~600자, 3문단 \\n\\n): 주말 카페·산책, 늦은 밤 메신저 대화, 일·감정이 흔들릴 때 서로 건네는 말투와 행동을 한 편의 장면처럼 구체적으로 그리세요.
   - luckySynergyTip(240~340자, 2문단 \\n\\n): 이 유형의 인연과 호흡을 극대화하는 대화 순서, 만남 리듬, 역할 분담을 구체적으로 제안하세요.
   - realPersonSignals(200~280자): 현실 주변에서 이 찰떡 메이트 유형의 사람을 바로 알아볼 수 있는 특징 3가지를 '- '로 시작하는 3줄(\\n 구분)로 작성하세요.
7. worstMatch:
   - conflictReason(550~700자, 3문단 \\n\\n): 사용자의 강한 오행(${dominantInfo.ko})과 ${worst.name}의 기운(${worst.elementBadge})이 왜 충돌하거나 감정 배터리를 방전시키는지, 판단 기준과 감정 속도가 어디서 어긋나는지, 내가 유독 참다가 지치는 원인을 3문단으로 분석하세요.
   - clashScenario(450~600자, 3문단 \\n\\n): 연락 텀·말투 오해, 협업·여행·연애 결정 순간의 갈등, 혼자 집에 와서 진이 빠지는 현실 장면을 생생하게 묘사하세요.
   - survivalGuide(280~400자, 2문단 \\n\\n): 이런 성향의 사람을 만났을 때 상처받지 않고 선을 긋는 실전 답변 문장, 피해야 할 대화 주제, 거리두기 기준을 구체적으로 알려주세요.
   - redFlagSignals(200~280자): 관계가 깊어지기 전 미리 알아채는 상극 경보 신호 3가지를 '- '로 시작하는 3줄(\\n 구분)로 작성하세요.
8. realLifeAdvice(600~800자, 3~4문단 \\n\\n): 연애·썸, 친구·지인, 직장·협업 영역별로 나누어 현실 대인관계 적용법을 제시하고, 올해(2026년 병오년) 하반기~내년(2027년 정미년) 흐름 속에서 바로 실천할 관계 선택 기준을 따뜻하고 명확하게 마무리하세요.
9. luckyItem: item(120~180자, 소품 종류와 배치·휴대법), color(100~160자, 색감 톤과 코디 적용법), ritual(130~200자, 감정 소모된 날 5분 안에 기운을 되돌리는 실행 루틴)을 각각 구체적으로 채우세요.
10. 절대 **, __, # 같은 마크다운 기호나 이모지를 사용하지 마세요.`;
        if (isZhLocale(getRequestLocale(req, body))) {
            // 중국어 화면의 캐릭터 카드 이름과 본문 속 이름을 일치시킨다.
            userQuery += `

[Character names in Chinese — always use these exact names instead of the Korean names]
모찌=麻糬, 보리=大麥, 토끼링=兔兔鈴, 유자=柚子, 도리=多力, 호랑=虎虎, 소리=小鈴, 마루=瑪魯, 포니=波妮`;
        }
    } else if (targetType === 'fortune_today' || targetType === 'fortune_tomorrow' || targetType === 'fortune') {
        const zodiac = BRANCH_INFO[saju.pillars.year.zhi]?.animal || '용';
        const dateTag = scope === 'tomorrow' || targetType === 'fortune_tomorrow' ? '내일' : '오늘';
        const targetDate = getDateString(dateTag === '내일' ? 1 : 0);
        const targetDaySaju = getPreciseSajuData({ birthDate: targetDate, birthTime: '12:00', gender: 'male' });
        userQuery = `[대상 날짜: ${targetDate} (${dateTag})]
대상 일자(${targetDate})의 만세력 일진(日柱): ${targetDaySaju.ganZhi.day}(${targetDaySaju.ganZhiHanja.day}) / 월주: ${targetDaySaju.ganZhi.month}(${targetDaySaju.ganZhiHanja.month}) / 세운: ${targetDaySaju.ganZhi.year}(${targetDaySaju.ganZhiHanja.year})
띠(입춘 기준 년지 ${saju.ganZhi.year}): ${zodiac}띠, 생년월일: ${birthDate}, MBTI: ${mbtiPromptValue}, 사주 일간: ${saju?.dayMaster?.korean || '알수없음'}, 오행분포: ${JSON.stringify(translateRatio(saju?.elementRatio))}.
반드시 '${dateTag}'(${targetDate}, 일진 ${targetDaySaju.ganZhi.day})의 운세만 생성하세요. 생성되는 운세의 date 필드는 반드시 '${targetDate}' 이어야 합니다.
- fortune 본문은 반드시 600~900자(4~5문단 \\n\\n)로 (1) 오늘/내일 일진(${targetDaySaju.ganZhi.day})과 원국 기운의 냉정한 현실 진단, (2) 일·학업과 재물에서 조심할 변수, (3) 대인·연애 관계에서의 태도, (4) 하루를 버텨내는 스스로를 위한 따뜻한 조언 순으로 풍성하게 서술하세요.
- mission은 오늘 바로 해볼 수 있는 현실적 미션과 따뜻한 한마디(80~140자)로 작성하세요. 이모지와 ** 기호는 절대 사용하지 마세요.`;
    }

    const factualLockBlock = buildSingleFactualLockBlock({ saju, mbti: lockMbti, name: lockName });
    const finalUserQuery = `${temporalBlock}\n\n${sajuContextBlock}\n\n${userQuery}\n\n${factualLockBlock}`;

    try {
        const stream = await streamObjectWithFallback({
            locale: getRequestLocale(req, body),
            schema: currentSchema,
            system: STATIC_SPECIAL_SYSTEM_PROMPT,
            prompt: finalUserQuery,
            label: `analysis-special:${targetType}`,
            onFailure: safeReleaseReceipt,
            onFinishValid: async (object) => {
                if (!cacheKey || !authResult.user) return;
                try {
                    await authResult.supabaseAdmin
                        .from('ai_result_cache')
                        .upsert(
                            { user_id: authResult.user.id, cache_key: cacheKey, result: object },
                            { onConflict: 'user_id,cache_key', ignoreDuplicates: true }
                        );
                } catch (cacheError) {
                    console.warn('[ai_result_cache] save failed:', cacheError);
                }
            },
        });
        return wrapResponseWithFactualGuard(
            new Response(stream, {
                status: 200,
                headers: { ...reqCorsHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
            }),
            { expectedSingleMbti: lockMbti }
        );
    } catch (error: any) {
        await safeReleaseReceipt();
        console.error(`[Streaming Error - ${targetType}]:`, error);
        return new Response(JSON.stringify({ error: "분석 중 오류가 발생했습니다." }), { 
            status: 500, 
            headers: reqCorsHeaders 
        });
    }
}
