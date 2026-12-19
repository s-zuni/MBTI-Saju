/**
 * 중국어(/zh) 서비스 정의와 번역 데이터.
 * 문구는 번체(대만식)로 작성하며, 간체 모드에서는 ZhShell 이 자동 변환한다.
 * 가격·서비스 타입은 한국어 서비스와 동일한 단일 소스(SERVICE_COSTS)를 쓴다. (KBO 제외)
 */
import { getServicePrice, type ServiceType } from '../config/creditConfig';
import type { SajuMateId } from '../config/sajuMateConfig';

export type ZhField =
  | 'partner'
  | 'relationType'
  | 'question'
  | 'trip'
  | 'goldBusiness'
  | 'goldJob'
  | 'goldJobChange'
  | 'reunion'
  | 'tarot';

export type ZhCategory = 'daily' | 'saju' | 'love' | 'career' | 'fun';

export interface ZhProfileInput {
  name: string;
  gender: 'female' | 'male';
  birthDate: string;
  birthTime: string; // '' | 'HH:MM-HH:MM'
  mbti: string; // '' = 未填
}

export interface ZhPartnerInput {
  name: string;
  gender: 'female' | 'male';
  birthDate: string;
  birthTime: string;
  mbti: string;
}

export interface ZhExtraInput {
  partner: ZhPartnerInput;
  relationType: string;
  question: string;
  tripType: 'domestic' | 'international';
  region: string;
  duration: number;
  requirements: string;
  businessField: string;
  desiredCompany: string;
  desiredRole: string;
  currentJob: string;
  desiredJob: string;
  separationDate: string;
  separationReason: string;
  tarotSpread: 'daily' | 'love' | 'career';
  tarotCards: { id: number; name: string; name_ko: string; keywords: string[] }[];
}

export interface ZhService {
  key: string;
  serviceType: ServiceType | null; // null = 免費
  acceptTypes: ServiceType[];
  category: ZhCategory;
  emoji: string;
  title: string;
  subtitle: string;
  desc: string;
  fields: ZhField[];
  endpoint: string;
  buildBody: (p: ZhProfileInput, x: ZhExtraInput, sajuData: unknown) => Record<string, unknown>;
  renderer?: 'generic' | 'mate' | 'tarot';
}

const mbtiOr = (m: string) => (m ? m : '미입력');

const base = (p: ZhProfileInput, sajuData: unknown) => ({
  name: p.name,
  gender: p.gender,
  birthDate: p.birthDate,
  birthTime: p.birthTime,
  mbti: mbtiOr(p.mbti),
  sajuData,
});

const partnerFlat = (x: ZhExtraInput) => ({
  targetName: x.partner.name,
  targetGender: x.partner.gender,
  targetBirthDate: x.partner.birthDate,
  targetBirthTime: x.partner.birthTime,
  targetMbti: mbtiOr(x.partner.mbti),
});

const fortune = (scope: 'today' | 'tomorrow') => (p: ZhProfileInput, _x: ZhExtraInput, sajuData: unknown) => ({
  birthDate: p.birthDate,
  birthTime: p.birthTime || null,
  gender: p.gender,
  mbti: mbtiOr(p.mbti),
  sajuData,
  scope,
});

const gold = (type: string) => (p: ZhProfileInput, x: ZhExtraInput, sajuData: unknown) => ({
  type,
  ...base(p, sajuData),
  businessField: x.businessField,
  desiredCompany: x.desiredCompany,
  desiredRole: x.desiredRole,
  currentJob: x.currentJob,
  desiredJob: x.desiredJob,
});

const love = (type: string) => (p: ZhProfileInput, x: ZhExtraInput, sajuData: unknown) => ({
  type,
  ...base(p, sajuData),
  ...partnerFlat(x),
  separationDate: x.separationDate,
  separationReason: x.separationReason,
});

export const ZH_SERVICES: ZhService[] = [
  {
    key: 'today',
    serviceType: null,
    acceptTypes: [],
    category: 'daily',
    emoji: '☀️',
    title: '今日運勢',
    subtitle: '免費 · 每天更新',
    desc: '依你的八字與 MBTI，看看今天的整體運勢、幸運色、幸運數字與今日小任務。',
    fields: [],
    endpoint: '/api/fortune?scope=today',
    buildBody: fortune('today'),
  },
  {
    key: 'tomorrow',
    serviceType: 'FORTUNE_TOMORROW',
    acceptTypes: ['FORTUNE_TOMORROW'],
    category: 'daily',
    emoji: '🌙',
    title: '明日運勢',
    subtitle: '提前準備明天',
    desc: '明天有考試、面試或約會？提前看看明天的運勢與注意事項。',
    fields: [],
    endpoint: '/api/fortune?scope=tomorrow',
    buildBody: fortune('tomorrow'),
  },
  {
    key: 'mbti-saju',
    serviceType: 'MBTI_SAJU',
    acceptTypes: ['MBTI_SAJU', 'REGENERATE_MBTI_SAJU'],
    category: 'saju',
    emoji: '🔮',
    title: '八字 × MBTI 完整分析',
    subtitle: '最受歡迎',
    desc: '韓國人最熟悉的八字（사주）結合 MBTI：天生性格、五行平衡、今年與明年運勢、事業與感情策略一次看完。',
    fields: [],
    endpoint: '/api/analysis-main?part=full',
    buildBody: (p, _x, sajuData) => base(p, sajuData),
  },
  {
    key: 'jamidusu',
    serviceType: 'JAMIDUSU',
    acceptTypes: ['JAMIDUSU'],
    category: 'saju',
    emoji: '⭐',
    title: '紫微斗數',
    subtitle: '找出你的主星',
    desc: '以紫微斗數命盤找出你的主星，解讀命宮、官祿宮、財帛與感情風格。',
    fields: [],
    endpoint: '/api/analysis-special',
    buildBody: (p, _x, sajuData) => ({ type: 'jamidusu', ...base(p, sajuData) }),
  },
  {
    key: 'tarot',
    serviceType: 'TAROT',
    acceptTypes: ['TAROT'],
    category: 'daily',
    emoji: '🃏',
    title: '塔羅占卜',
    subtitle: '抽牌解答心中疑問',
    desc: '選擇牌陣、親手抽牌，AI 依你的問題與牌面給出解讀與建議。',
    fields: ['tarot'],
    endpoint: '/api/tarot',
    renderer: 'tarot',
    buildBody: (p, x) => ({
      question: x.question.trim() || '今天整體的運勢與建議',
      selectedCards: x.tarotCards,
      spreadType: x.tarotSpread,
      userContext: {
        name: p.name,
        mbti: mbtiOr(p.mbti),
        birthDate: p.birthDate,
        birthTime: p.birthTime,
        gender: p.gender,
      },
    }),
  },
  {
    key: 'compatibility',
    serviceType: 'COMPATIBILITY',
    acceptTypes: ['COMPATIBILITY'],
    category: 'love',
    emoji: '💞',
    title: '雙人合盤',
    subtitle: '戀人 · 朋友 · 家人 · 同事',
    desc: '輸入對方的生日與 MBTI，用八字與 MBTI 看兩人的契合度、相處重點與理想類型。',
    fields: ['relationType', 'partner'],
    endpoint: '/api/compatibility',
    buildBody: (p, x, sajuData) => ({
      isPartnerMode: true,
      relationshipType: x.relationType || 'lover',
      ...partnerFlat(x),
      userName: p.name,
      userBirthDate: p.birthDate,
      userBirthTime: p.birthTime,
      userMbti: mbtiOr(p.mbti),
      userGender: p.gender,
      sajuData,
    }),
  },
  {
    key: 'love-couple',
    serviceType: 'LOVE_COUPLE',
    acceptTypes: ['LOVE_COUPLE'],
    category: 'love',
    emoji: '💑',
    title: '戀人合盤',
    subtitle: '正在交往中',
    desc: '交往中的兩人：八字日主關係、五行互補、潛在衝突與未來 6 個月～3 年的感情走向。',
    fields: ['partner'],
    endpoint: '/api/love-saju?type=couple',
    buildBody: love('couple'),
  },
  {
    key: 'love-crush',
    serviceType: 'LOVE_CRUSH',
    acceptTypes: ['LOVE_CRUSH'],
    category: 'love',
    emoji: '💘',
    title: '暗戀運勢',
    subtitle: '他／她會喜歡我嗎？',
    desc: '暗戀中的對象與你的八字契合度、告白時機與接近策略。',
    fields: ['partner'],
    endpoint: '/api/love-saju?type=crush',
    buildBody: love('crush'),
  },
  {
    key: 'love-reunion',
    serviceType: 'LOVE_REUNION',
    acceptTypes: ['LOVE_REUNION'],
    category: 'love',
    emoji: '🔁',
    title: '復合運勢',
    subtitle: '還有機會嗎？',
    desc: '分手後的兩人是否還有緣分？分析復合可能性、時機與需要先調整的地方。',
    fields: ['partner', 'reunion'],
    endpoint: '/api/love-saju?type=reunion',
    buildBody: love('reunion'),
  },
  {
    key: 'love-marriage',
    serviceType: 'LOVE_MARRIAGE',
    acceptTypes: ['LOVE_MARRIAGE'],
    category: 'love',
    emoji: '💍',
    title: '結婚合盤',
    subtitle: '考慮結婚的兩人',
    desc: '韓國人結婚前常會看的「궁합（合盤）」：婚姻契合度、家庭與財務觀、適合的時機。',
    fields: ['partner'],
    endpoint: '/api/love-saju?type=marriage',
    buildBody: love('marriage'),
  },
  {
    key: 'love-married',
    serviceType: 'LOVE_MARRIED',
    acceptTypes: ['LOVE_MARRIED'],
    category: 'love',
    emoji: '🏡',
    title: '夫妻合盤',
    subtitle: '已婚夫妻',
    desc: '夫妻之間的相處模式、衝突原因與更圓滿的溝通方法。',
    fields: ['partner'],
    endpoint: '/api/love-saju?type=married',
    buildBody: love('married'),
  },
  {
    key: 'mate',
    serviceType: 'SAJU_MATE',
    acceptTypes: ['SAJU_MATE'],
    category: 'fun',
    emoji: '🧸',
    title: '八字夥伴配對',
    subtitle: '9 種療癒角色',
    desc: '在 9 種原創療癒角色中，找出和你最合拍的夥伴、最需要小心的角色，以及最像你的角色。',
    fields: [],
    endpoint: '/api/analysis-special',
    renderer: 'mate',
    buildBody: p => ({
      type: 'saju_mate',
      name: p.name.slice(0, 20),
      gender: p.gender,
      mbti: p.mbti,
      birthDate: p.birthDate,
      birthTime: p.birthTime,
    }),
  },
  {
    key: 'gold-wealth',
    serviceType: 'GOLD_WEALTH',
    acceptTypes: ['GOLD_WEALTH'],
    category: 'career',
    emoji: '💰',
    title: '財運分析',
    subtitle: '我的財富格局',
    desc: '天生的財富格局、賺錢方式、漏財點，以及今年與明年的理財時機。',
    fields: [],
    endpoint: '/api/gold?type=wealth',
    buildBody: gold('wealth'),
  },
  {
    key: 'gold-job',
    serviceType: 'GOLD_JOB',
    acceptTypes: ['GOLD_JOB'],
    category: 'career',
    emoji: '🎓',
    title: '求職運勢',
    subtitle: '畢業找工作',
    desc: '適合的產業與職務、求職的好時機，以及面試時能發揮的優勢。',
    fields: ['goldJob'],
    endpoint: '/api/gold?type=job',
    buildBody: gold('job'),
  },
  {
    key: 'gold-jobchange',
    serviceType: 'GOLD_JOBCHANGE',
    acceptTypes: ['GOLD_JOBCHANGE'],
    category: 'career',
    emoji: '🔄',
    title: '轉職運勢',
    subtitle: '該不該換工作？',
    desc: '現在換工作的時機好不好？適合的方向與需要注意的風險。',
    fields: ['goldJobChange'],
    endpoint: '/api/gold?type=jobchange',
    buildBody: gold('jobchange'),
  },
  {
    key: 'gold-business',
    serviceType: 'GOLD_BUSINESS',
    acceptTypes: ['GOLD_BUSINESS'],
    category: 'career',
    emoji: '🚀',
    title: '創業運勢',
    subtitle: '適合創業嗎？',
    desc: '你的八字適不適合創業、適合的領域、合夥與資金運的時機。',
    fields: ['goldBusiness'],
    endpoint: '/api/gold?type=business',
    buildBody: gold('business'),
  },
  {
    key: 'trip',
    serviceType: 'TRIP',
    acceptTypes: ['TRIP', 'COMPATIBILITY_TRIP'],
    category: 'fun',
    emoji: '✈️',
    title: '開運旅行',
    subtitle: '韓國國內 · 海外',
    desc: '依五行與 MBTI 推薦適合你的旅行地點、行程、拍照點與美食。',
    fields: ['trip'],
    endpoint: '/api/analysis-special?type=trip',
    buildBody: (p, x, sajuData) => ({
      type: 'trip',
      serviceType: 'trip',
      ...base(p, sajuData),
      tripType: x.tripType,
      selectedRegion: x.region.trim() || (x.tripType === 'domestic' ? '韓國全國' : '海外推薦地區'),
      duration: x.duration,
      requirements: x.requirements,
    }),
  },
];

/** AI 對話（獨立頁面 /zh/chat） */
export const ZH_CHAT = {
  serviceType: 'AI_CHAT_5' as ServiceType,
  emoji: '💬',
  title: 'AI 命理對話',
  subtitle: '5 次提問',
  desc: '把你的八字與 MBTI 交給 AI 命理師，用中文自由提問：學業、感情、工作、在韓生活都可以問。',
};

export const ZH_CATEGORIES: { key: ZhCategory; title: string }[] = [
  { key: 'daily', title: '每日運勢 · 塔羅' },
  { key: 'saju', title: '八字 · 紫微斗數' },
  { key: 'love', title: '感情 · 合盤' },
  { key: 'career', title: '財運 · 學業與事業' },
  { key: 'fun', title: '旅行 · 趣味' },
];

export function getZhService(key: string | undefined) {
  return ZH_SERVICES.find(s => s.key === key);
}

export function zhPriceLabel(serviceType: ServiceType | null): string {
  if (!serviceType) return '免費';
  return `${getServicePrice(serviceType).toLocaleString()} 韓元`;
}

/** 韓元 → 人民幣概算 (表示用，實際以發卡銀行匯率為準) */
export function approxCny(krw: number): string {
  return `約 ¥${Math.max(1, Math.round(krw / 190))}`;
}

export const ZH_BIRTH_TIMES = [
  { value: '', label: '不知道出生時間' },
  { value: '23:00-01:00', label: '子時 (23:00~01:00)' },
  { value: '01:00-03:00', label: '丑時 (01:00~03:00)' },
  { value: '03:00-05:00', label: '寅時 (03:00~05:00)' },
  { value: '05:00-07:00', label: '卯時 (05:00~07:00)' },
  { value: '07:00-09:00', label: '辰時 (07:00~09:00)' },
  { value: '09:00-11:00', label: '巳時 (09:00~11:00)' },
  { value: '11:00-13:00', label: '午時 (11:00~13:00)' },
  { value: '13:00-15:00', label: '未時 (13:00~15:00)' },
  { value: '15:00-17:00', label: '申時 (15:00~17:00)' },
  { value: '17:00-19:00', label: '酉時 (17:00~19:00)' },
  { value: '19:00-21:00', label: '戌時 (19:00~21:00)' },
  { value: '21:00-23:00', label: '亥時 (21:00~23:00)' },
];

export const ZH_RELATION_TYPES = [
  { value: 'lover', label: '戀人' },
  { value: 'friend', label: '朋友' },
  { value: 'family', label: '家人' },
  { value: 'colleague', label: '同事 · 同學' },
  { value: 'boss', label: '上司 · 教授' },
  { value: 'other', label: '其他' },
];

/* ---------------- 八字（免費命盤）用對照表 ---------------- */
export const STEM_HANJA: Record<string, string> = {
  갑: '甲', 을: '乙', 병: '丙', 정: '丁', 무: '戊', 기: '己', 경: '庚', 신: '辛', 임: '壬', 계: '癸',
};
export const BRANCH_HANJA: Record<string, string> = {
  자: '子', 축: '丑', 인: '寅', 묘: '卯', 진: '辰', 사: '巳', 오: '午', 미: '未', 신: '申', 유: '酉', 술: '戌', 해: '亥',
};
export const ELEMENT_ZH: Record<string, string> = {
  wood: '木', fire: '火', earth: '土', metal: '金', water: '水',
  목: '木', 화: '火', 토: '土', 금: '金', 수: '水',
};
export const SHISHEN_ZH: Record<string, string> = {
  비견: '比肩', 겁재: '劫財', 식신: '食神', 상관: '傷官', 편재: '偏財', 정재: '正財',
  편관: '七殺', 정관: '正官', 편인: '偏印', 정인: '正印', 일간: '日主', 본원: '日主',
};
export const DAY_MASTER_TRAITS: Record<string, string> = {
  甲: '像參天大樹，正直、有上進心，喜歡往前開拓。',
  乙: '像花草藤蔓，柔軟、有韌性，擅長適應與協調。',
  丙: '像太陽，熱情、開朗，走到哪裡都能照亮氣氛。',
  丁: '像燭光，細膩、溫暖，內心有堅定的信念。',
  戊: '像大山，穩重、可靠，給人安全感。',
  己: '像田園沃土，包容、務實，善於照顧他人。',
  庚: '像刀劍鋼鐵，果斷、講義氣，行動力強。',
  辛: '像珠寶，精緻、敏銳，重視質感與自尊。',
  壬: '像大江大海，聰明、靈活，視野開闊。',
  癸: '像雨露，安靜、直覺敏銳，富有想像力。',
};

/* ---------------- 結果欄位標題 ---------------- */
export const ZH_FIELD_LABELS: Record<string, string> = {
  fortune: '今日運勢', lucky: '幸運指南', color: '幸運色', number: '幸運數字', direction: '幸運方位',
  mission: '今日小任務', charm_stats: '魅力指數', lucky_ootd: '幸運穿搭',
  summary: '總結', overview: '概覽', verdict: '結論', advice: '建議', tip: '小提醒', keywords: '關鍵字',
  score: '分數', overallScore: '綜合分數', details: '詳細分析', ideal_mbti: '理想的 MBTI', ideal_saju: '理想的八字類型',
  overall_compatibility: '整體契合度', dimensions: '各項指數', description: '說明',
  main_character: '主星', destiny_palace: '命宮', career_palace: '官祿宮', wealth_style: '財運風格', love_style: '感情風格',
  lucky_items: '幸運物', name: '名稱', meaning: '意義',
  cardReadings: '牌面解讀', interpretation: '解讀', overallReading: '整體解讀',
  concept: '旅行主題', places: '推薦地點', reason: '推薦理由', activity: '推薦活動', photoSpot: '拍照點', food: '美食',
  itinerary: '行程建議', day: '天', schedule: '行程', companion: '推薦旅伴', luckyItem: '幸運小物', bestTime: '最佳時機',
  wealthType: '財富類型', sajuAnalysis: '八字分析', dayMasterWealth: '日主與財運', wealthStructure: '財富結構',
  elementBalance: '五行平衡', timingAnalysis: '時機分析', currentYear: '今年', nextYear: '明年', peakPeriod: '旺運期',
  cautionPeriod: '注意期', fieldAnalysis: '領域分析', comparison: '比較', mbtiAdvice: 'MBTI 建議', strength: '優勢',
  weakness: '弱點', actionPlan: '行動計畫', luckyElements: '幸運元素', mbtiSajuWealthReport: '八字 × MBTI 深度解析',
  sajuCompatibility: '八字契合度', dayMasterRelation: '日主關係', fiveElementHarmony: '五行互補', specialStars: '特殊神煞',
  hiddenConflicts: '潛在衝突', timingForecast: '時機預測', sixMonths: '未來 6 個月', oneYear: '未來 1 年', threeYears: '未來 3 年',
  mbtiStrategy: 'MBTI 相處策略', myApproach: '我的做法', partnerApproach: '對方的特質', conflictResolution: '化解衝突',
  specialSection: '特別分析', label: '項目', value: '數值',
  headline: '一句話總結', mirrorSummary: '最像你的角色', bestMatch: '最佳夥伴', worstMatch: '需要小心的角色',
  chemistryTitle: '化學反應', sajuReason: '八字理由', scenario: '相處情境', luckySynergyTip: '加分小技巧',
  realPersonSignals: '現實中的這種人', warningTitle: '警示', conflictReason: '衝突原因', clashScenario: '衝突情境',
  survivalGuide: '相處攻略', redFlagSignals: '危險訊號', realLifeAdvice: '生活建議', item: '物品', ritual: '開運小儀式',
  analysis: '分析', persona: '人格特質', mbtiNickname: 'MBTI 稱號', fusionNickname: '融合稱號', reportTitle: '標題',
  title: '標題', subtitle: '副標題', content: '內容', dayMasterAnalysis: '日主分析', dayPillarSummary: '日柱總結',
  dayBranchAnalysis: '日支分析', monthBranchAnalysis: '月支分析', sajuBaseAnalysis: '八字基本分析', fiveElements: '五行',
  elements: '五行分布', element: '五行', count: '數量', mbtiIntegration: 'MBTI 融合', deepIntegration: '深度融合',
  dominantFunction: '主導功能', auxiliaryFunction: '輔助功能', lightAndShadow: '光與影', light: '光明面', shadow: '陰影面',
  yearlyFortune: '年度運勢', monthlyFortune: '每月運勢', months: '月份', period: '期間', theme: '主題',
  fieldStrategies: '領域策略', career: '事業', wealth: '財運', love: '感情', energy: '能量', guide: '指南',
  lifeGuideline: '人生指引', luckyBooster: '開運加分', luckyColor: '幸運色', luckyFood: '幸運食物', luckyPlace: '幸運地點',
  dailyRoutine: '每日習慣', dailyMessage: '今日訊息', warnings: '注意事項', watchOut: '小心', avoid: '避免',
  solution: '解決方法', synergyPoints: '加分點', nature: '本質', results: '結果', msg: '訊息',
};

export const ZH_HIDDEN_KEYS = new Set([
  'id', 'date', 'today_date', 'tomorrow_date', 'analysisType', 'bestCharacterId', 'worstCharacterId',
  'mirrorCharacterId', 'bestScore', 'worstAlertScore', 'cardName',
]);

/* ---------------- 塔羅 (大阿爾克那 22 張) ---------------- */
export const TAROT_ZH: Record<number, string> = {
  0: '愚者', 1: '魔術師', 2: '女祭司', 3: '皇后', 4: '皇帝', 5: '教皇', 6: '戀人', 7: '戰車',
  8: '力量', 9: '隱士', 10: '命運之輪', 11: '正義', 12: '倒吊人', 13: '死神', 14: '節制', 15: '惡魔',
  16: '高塔', 17: '星星', 18: '月亮', 19: '太陽', 20: '審判', 21: '世界',
};

export const TAROT_SPREADS = [
  { value: 'daily' as const, label: '今日一張牌', count: 1, desc: '抽 1 張牌，看今天的整體流向。' },
  { value: 'love' as const, label: '感情三張牌', count: 3, desc: '過去 · 現在 · 未來，看感情的走向。' },
  { value: 'career' as const, label: '學業／工作三張牌', count: 3, desc: '現況 · 阻礙 · 建議，看學業或工作。' },
];

/* ---------------- 八字夥伴 (9 種角色) ---------------- */
export const MATE_ZH: Record<SajuMateId, { name: string; subtitle: string; tagline: string }> = {
  mochi: { name: '麻糬', subtitle: '小小勇敢的四葉草倉鼠熊', tagline: '有點愛哭，卻會為了重要的人堅持到最後的純真好夥伴' },
  bory: { name: '大麥', subtitle: '天藍色耳朵的溫柔話癆小貓', tagline: '一句暖心話就能融化尷尬氣氛的天生溝通王' },
  ttokki: { name: '兔兔鈴', subtitle: '能量爆棚的自由靈魂奶油兔', tagline: '用意想不到的魅力一下子翻轉僵局的天才行動派' },
  yuzu: { name: '柚子', subtitle: '懷抱星星鏡子的桃花色小狐狸', tagline: '閃亮魅力吸引所有目光，一不小心就會把你的情緒電量吸光的桃花精靈' },
  dori: { name: '多力', subtitle: '遞上一杯熱茶的傲嬌小熊貓', tagline: '話不多，卻會在你難過時默默遞上熱茶與麵包的可靠靠山' },
  horang: { name: '虎虎', subtitle: '手持黃金羅盤的小白虎守護者', tagline: '危機時比誰都可靠、率先開路的守護型領袖' },
  sori: { name: '小鈴', subtitle: '懷抱銀色星鈴的高冷小山雀', tagline: '外表冷靜高傲，對自己人卻細心到每個細節的反差魅力' },
  maru: { name: '瑪魯', subtitle: '懷抱星光燈籠的超認真小海豹', tagline: '連小約定都不馬虎、陪你一起成長的溫柔啦啦隊' },
  poni: { name: '波妮', subtitle: '抱著童話書的菩薩心粉紅松鼠', tagline: '默默撫慰疲憊的心、尊重你步調的溫和避風港' },
};
