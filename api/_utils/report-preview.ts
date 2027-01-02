import { getPreciseSajuData, parseBirthInfo } from './saju';
import { getRoadmapYears, getCurrentYear, getCurrentTermIndex } from './report-years';
import { buildFortuneCtx, computeYearFortune, computeRemainingScores, sumScores, type Scores } from './report-score';

/**
 * 결제 전 무료 미리보기: '올해 남은 기간 + 앞으로 3개년' 분야별 점수표.
 * 점수는 AI 가 아니라 코드가 계산하므로 호출 비용이 없고 결과가 항상 같다.
 * 총평·월별 지도·근거·본문은 유료 리포트에서만 제공하므로 여기서는 절대 반환하지 않는다.
 */

export interface ScorePreviewRow {
    year: number;
    ganji: string;
    /** 올해 남은 기간 행 */
    partial: boolean;
    scores: Scores;
    total: number;
}

export interface ScorePreviewMeta {
    dayMasterKo: string;
    dayMasterHanja: string;
    yongshinKo: '목' | '화' | '토' | '금' | '수';
    yongshinKey: 'wood' | 'fire' | 'earth' | 'metal' | 'water';
    bestYear: number;
    peakCategory: keyof Scores;
}

export interface ScorePreview {
    rows: ScorePreviewRow[];
    meta: ScorePreviewMeta;
}

export class PreviewInputError extends Error {}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ELEMENT_KEY_TO_KO: Record<'wood' | 'fire' | 'earth' | 'metal' | 'water', '목' | '화' | '토' | '금' | '수'> = {
    wood: '목',
    fire: '화',
    earth: '토',
    metal: '금',
    water: '수',
};

const HANJA_STEM_TO_FULL_KO: Record<string, string> = {
    甲: '갑목', 乙: '을목', 丙: '병화', 丁: '정화', 戊: '무토',
    己: '기토', 庚: '경금', 辛: '신금', 壬: '임수', 癸: '계수',
};

export function buildScorePreview(input: { birthInfo?: unknown; gender?: unknown; longitude?: unknown }, now: Date = new Date()): ScorePreview {
    const birthInfo = typeof input.birthInfo === 'string' ? input.birthInfo.trim().slice(0, 80) : '';
    const gender = typeof input.gender === 'string' ? input.gender : '';
    if (gender !== 'female' && gender !== 'male') throw new PreviewInputError('성별을 선택해 주세요.');

    const longitude = typeof input.longitude === 'number' && !isNaN(input.longitude) ? input.longitude : undefined;

    const { birthDate, birthTime } = parseBirthInfo(birthInfo);
    const m = DATE_RE.exec(birthDate);
    if (!m) throw new PreviewInputError('생년월일 형식이 올바르지 않습니다.');
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const probe = new Date(Date.UTC(y, mo - 1, d));
    const kstNowYear = new Date(now.getTime() + 9 * 60 * 60 * 1000).getUTCFullYear();
    if (y < 1900 || y > kstNowYear || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) {
        throw new PreviewInputError('생년월일을 다시 확인해 주세요.');
    }

    const saju = getPreciseSajuData({ birthDate, ...(birthTime ? { birthTime } : {}), gender, ...(longitude ? { longitude } : {}) });
    const ctx = buildFortuneCtx(saju, y, gender);

    const cur = getCurrentYear(now);
    const curF = computeYearFortune(ctx, cur.year);
    const curScores: Scores = computeRemainingScores(curF, getCurrentTermIndex(now));

    const futureRows: ScorePreviewRow[] = getRoadmapYears(now).map(ry => {
        const f = computeYearFortune(ctx, ry.year);
        return { year: ry.year, ganji: ry.ganji, partial: false, scores: f.scores, total: sumScores(f.scores) };
    });

    const rows: ScorePreviewRow[] = [
        { year: cur.year, ganji: cur.ganji, partial: true, scores: curScores, total: sumScores(curScores) },
        ...futureRows,
    ];

    const bestFuture = futureRows.reduce<ScorePreviewRow | null>(
        (best, row) => (!best || row.total > best.total ? row : best),
        null
    );
    const targetForPeak = bestFuture ?? rows[0]!;
    const categories: Array<keyof Scores> = ['wealth', 'career', 'love', 'health'];
    const peakCategory = categories.reduce<keyof Scores>(
        (best, key) => (targetForPeak.scores[key] > targetForPeak.scores[best] ? key : best),
        'wealth'
    );

    // ctx.strength.yongshin은 영문 키('wood'|'fire'|'earth'|'metal'|'water') 배열이다.
    // 중화 사주(yongshin이 빈 배열)는 원국 오행 중 가장 적은 오행을 보완 오행으로 선택한다.
    const elementOrder: Array<'wood' | 'fire' | 'earth' | 'metal' | 'water'> = ['wood', 'fire', 'earth', 'metal', 'water'];
    const firstYongshin = ctx.strength?.yongshin?.[0];
    const yongshinKey: 'wood' | 'fire' | 'earth' | 'metal' | 'water' =
        firstYongshin && firstYongshin in ELEMENT_KEY_TO_KO
            ? firstYongshin
            : elementOrder.reduce((minKey, key) =>
                (saju.elementRatio[key] ?? 0) < (saju.elementRatio[minKey] ?? 0) ? key : minKey,
            'wood');
    const yongshinKo = ELEMENT_KEY_TO_KO[yongshinKey];
    const dmHanjaStem = String(saju?.dayMaster?.chinese || '').charAt(0);
    const dmFullKo = HANJA_STEM_TO_FULL_KO[dmHanjaStem] || String(saju?.dayMaster?.korean || '갑목');
    const dmFullHanja = String(saju?.dayMaster?.chinese || dmHanjaStem || '甲木');

    return {
        rows,
        meta: {
            dayMasterKo: dmFullKo,
            dayMasterHanja: dmFullHanja,
            yongshinKo,
            yongshinKey,
            bestYear: bestFuture ? bestFuture.year : cur.year,
            peakCategory,
        },
    };
}
