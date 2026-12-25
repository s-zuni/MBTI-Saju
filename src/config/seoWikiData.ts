// 100% 결정론적 사주명리 × MBTI 프로그래매틱 SEO 도감 데이터 엔진 (AI 호출 비용 0원)
// 총 237개 고유 슬러그:
//   - 2027 정미년 × 10일간 운세 (10개)
//   - 2027 정미년 × 12띠 흐름 (12개)
//   - 16 MBTI × 10일간 성향·연애·재물 (160개)
//   - 10일간 × 10일간 궁합 도감 (55개)

export type WikiCategory = 'year2027_stem' | 'year2027_zodiac' | 'mbti_stem' | 'compat_stem';

export interface WikiArticle {
  slug: string;
  category: WikiCategory;
  categoryLabel: string;
  title: string;
  shortTitle: string;
  metaDescription: string;
  summary: string;
  badge: string;
  sections: Array<{ heading: string; body: string }>;
  faqs: Array<{ q: string; a: string }>;
  recommendedService: {
    label: string;
    path: string;
    priceLabel: string;
  };
  relatedSlugs: string[];
}

export interface StemMeta {
  id: string;
  ko: string;
  charKo: string;
  hanja: string;
  element: '목' | '화' | '토' | '금' | '수';
  polarity: '양' | '음';
  symbol: string;
  coreTrait: string;
  strength: string;
  shadow: string;
  loveStyle: string;
  workStyle: string;
  // 2027 정미년(丁火 천간) 기준 십신 관계
  tenGod2027Stem: string;
  tenGod2027Theme: string;
  tenGod2027Advice: string;
  // 2027 미토(未土 지지) 기준 십신 관계
  tenGod2027Branch: string;
}

export const WIKI_STEMS: StemMeta[] = [
  {
    id: 'gapmok', ko: '갑목', charKo: '갑', hanja: '甲木', element: '목', polarity: '양',
    symbol: '곧게 뻗는 큰 나무',
    coreTrait: '명확한 목표와 추진력으로 판을 여는 개척가 기질',
    strength: '책임감과 결단력이 강해 주변의 중심이 되며 한 번 정한 방향을 끝까지 밀고 갑니다.',
    shadow: '융통성이 떨어지거나 자존심 때문에 먼저 도움을 청하지 못해 혼자 지치기 쉽습니다.',
    loveStyle: '직진형 보호자에 가깝고, 상대에게 솔직한 표현과 존중을 중요하게 여깁니다.',
    workStyle: '주도권이 있는 기획, 리더십, 장기 프로젝트를 맡았을 때 성과가 크게 납니다.',
    tenGod2027Stem: '상관', tenGod2027Theme: '표현과 돌파가 커지는 해',
    tenGod2027Advice: '아이디어와 실적을 세상에 드러내기 좋지만, 윗사람이나 가까운 사람에게 직설적으로 말하지 않도록 한 박자 멈추는 기준이 필요합니다.',
    tenGod2027Branch: '정재',
  },
  {
    id: 'eulmok', ko: '을목', charKo: '을', hanja: '乙木', element: '목', polarity: '음',
    symbol: '유연하게 피어나는 풀과 덩굴',
    coreTrait: '환경 변화에 강하게 적응하며 관계를 부드럽게 이어가는 조율형 기질',
    strength: '상대의 기분과 분위기를 빠르게 읽고 현실적인 대안을 찾아내어 끝까지 살아남는 회복력이 뛰어납니다.',
    shadow: '주변을 너무 배려하다 속으로 피로가 쌓이며, 한계에 닿으면 단번에 마음을 닫기도 합니다.',
    loveStyle: '섬세하게 챙겨주면서도 은근한 주관이 있어, 정서적 안정과 다정한 대화를 오래 기억합니다.',
    workStyle: '협업, 브랜딩, 고객 소통, 콘텐츠처럼 사람과 흐름을 엮는 영역에서 강점을 보입니다.',
    tenGod2027Stem: '식신', tenGod2027Theme: '재능이 수익과 결과로 연결되는 해',
    tenGod2027Advice: '작은 습관이나 꾸준히 쌓아온 취미·기술이 실질적 결과로 이어지기 좋은 흐름입니다. 체력을 먼저 챙기며 페이스를 지키세요.',
    tenGod2027Branch: '편재',
  },
  {
    id: 'byeonghwa', ko: '병화', charKo: '병', hanja: '丙火', element: '화', polarity: '양',
    symbol: '세상을 밝히는 태양',
    coreTrait: '밝은 존재감과 열정으로 주변 분위기를 단번에 살리는 발산형 기질',
    strength: '솔직하고 뒤끝이 적으며, 위기 상황에서도 긍정적인 시야로 사람들을 이끌어 냅니다.',
    shadow: '초반 추진력에 비해 마무리가 느슨해지거나 감정 기복이 표정에 그대로 드러나기 쉽습니다.',
    loveStyle: '좋아하는 마음이 생기면 숨기지 않고 적극적으로 표현하며 설레는 경험을 중시합니다.',
    workStyle: '마케팅, 발표, 세일즈, 교육처럼 시선이 모이고 에너지를 전하는 무대에 잘 맞습니다.',
    tenGod2027Stem: '겁재', tenGod2027Theme: '경쟁과 협업의 균형이 핵심인 해',
    tenGod2027Advice: '동료나 경쟁자 덕분에 자극을 받지만, 충동적인 지출과 자존심 싸움은 경계해야 합니다. 정산과 역할 분담을 문서로 분명히 두세요.',
    tenGod2027Branch: '상관',
  },
  {
    id: 'jeonghwa', ko: '정화', charKo: '정', hanja: '丁火', element: '화', polarity: '음',
    symbol: '깊은 밤을 비추는 촛불과 달빛',
    coreTrait: '조용한 집중력과 섬세한 통찰로 한 우물을 깊게 파는 몰입형 기질',
    strength: '겉은 차분하지만 속은 뜨겁고 의리가 깊어, 본인이 의미 있다고 믿는 일에 엄청난 집중력을 발휘합니다.',
    shadow: '속마음을 쉽게 털어놓지 않아 혼자 상상을 키우거나 서운함을 오래 간직하는 경향이 있습니다.',
    loveStyle: '깊고 진지한 유대를 선호하며 사소한 약속과 배려에서 사랑의 진심을 확인합니다.',
    workStyle: '전문 기술, 연구, 디자인, 상담처럼 디테일과 완성도가 결과를 좌우하는 일에 강합니다.',
    tenGod2027Stem: '비견', tenGod2027Theme: '내 기준과 자존이 단단해지는 해',
    tenGod2027Advice: '나다운 속도와 방향을 다시 세우기 좋습니다. 주변과의 비교를 줄이고 내 전문 영역을 명확히 다져 두세요.',
    tenGod2027Branch: '식신',
  },
  {
    id: 'muto', ko: '무토', charKo: '무', hanja: '戊土', element: '토', polarity: '양',
    symbol: '묵직하게 버티는 큰 산',
    coreTrait: '흔들리지 않는 중심과 넓은 포용력으로 신뢰를 쌓는 안정형 기질',
    strength: '갑작스러운 변수에도 쉽게 동요하지 않고 큰 그림을 보며 묵직하게 버텨내는 힘이 큽니다.',
    shadow: '변화를 미루거나 고집이 세져 새로운 기회를 한발 늦게 잡는 경우가 있습니다.',
    loveStyle: '화려한 이벤트보다 변함없는 태도와 신뢰로 곁을 지키는 든든한 연애를 합니다.',
    workStyle: '운영, 관리, 부동산, 전략 수립처럼 규모와 신뢰가 중요한 환경에서 오래갑니다.',
    tenGod2027Stem: '정인', tenGod2027Theme: '배움과 문서·자격이 힘이 되는 해',
    tenGod2027Advice: '공부, 자격, 계약, 시스템 정비처럼 장기적으로 내 자산을 보호할 기반을 쌓기에 유리한 흐름입니다. 서류 조건은 꼼꼼히 확인하세요.',
    tenGod2027Branch: '겁재',
  },
  {
    id: 'gito', ko: '기토', charKo: '기', hanja: '己土', element: '토', polarity: '음',
    symbol: '생명을 품은 비옥한 밭과 정원',
    coreTrait: '현실 감각과 세심한 돌봄으로 실속을 챙기는 조화형 기질',
    strength: '타인의 요구를 잘 받아들이고 실질적인 해결책을 차근차근 만들어내는 능력이 뛰어납니다.',
    shadow: '걱정이 많고 타인의 시선을 의식해 결정이 늦어지거나 손해를 감수하기 쉽습니다.',
    loveStyle: '편안한 일상과 세심한 챙김으로 관계를 다지며, 안정감 있는 파트너와 오래 갑니다.',
    workStyle: '실무 운영, 교육, 복지, 기획 지원, 회계처럼 꼼꼼한 관리와 조율이 빛나는 분야에 강합니다.',
    tenGod2027Stem: '편인', tenGod2027Theme: '관점을 바꾸고 내면을 깊게 점검하는 해',
    tenGod2027Advice: '기존의 방식만 고집하지 말고 새로운 공부나 관점을 받아들이면 돌파구가 열립니다. 혼자만의 생각에 갇히지 않도록 산책과 기록을 병행하세요.',
    tenGod2027Branch: '비견',
  },
  {
    id: 'gyeonggeum', ko: '경금', charKo: '경', hanja: '庚金', element: '금', polarity: '양',
    symbol: '단단한 바위와 제련 전의 원석',
    coreTrait: '분명한 기준과 결단력으로 문제를 정리하는 돌파형 기질',
    strength: '옳고 그름이 명확하고 실행 속도가 빨라, 복잡한 상황을 과감하게 정리하고 결실을 냅니다.',
    shadow: '말이 직설적으로 들려 오해를 사거나 타인에게도 자신만큼 높은 기준을 요구하기 쉽습니다.',
    loveStyle: '애매한 관계를 싫어하고 의리와 신뢰를 기반으로 명확하게 마음을 확인하려 합니다.',
    workStyle: '법무, 금융, 엔지니어링, 관리직, 프로젝트 턴어라운드처럼 명확한 판단이 필요한 곳에 강합니다.',
    tenGod2027Stem: '정관', tenGod2027Theme: '원석이 다듬어지며 역할과 평가가 올라가는 해',
    tenGod2027Advice: '정화의 불기운이 경금을 제련하는 해로, 책임과 기준이 커지는 만큼 사회적 신뢰와 공식 직함이 따르기 쉽습니다.',
    tenGod2027Branch: '정인',
  },
  {
    id: 'singeum', ko: '신금', charKo: '신', hanja: '辛金', element: '금', polarity: '음',
    symbol: '섬세하게 빛나는 보석과 세공품',
    coreTrait: '날카로운 미적 감각과 완벽주의로 품격을 만드는 정교형 기질',
    strength: '남들이 놓치는 작은 오차와 취향의 차이를 정확히 짚어내며 높은 완성도를 만들어 냅니다.',
    shadow: '스스로에게도 타인에게도 예민해지기 쉬워, 작은 실수에 스트레스를 크게 받습니다.',
    loveStyle: '감정보다 품격과 배려의 디테일을 중시하며, 선을 넘는 무례함에는 단호하게 거리를 둡니다.',
    workStyle: '디자인, 뷰티, 품질관리, 분석, 전문직처럼 섬세함과 정확성이 경쟁력인 일에 최적화됩니다.',
    tenGod2027Stem: '편관', tenGod2027Theme: '압박을 실력으로 바꾸며 단단해지는 해',
    tenGod2027Advice: '일정이 빡빡하거나 기대치가 높아질 수 있는 흐름입니다. 완벽하려는 마음을 조금 덜어내고 우선순위를 세 개 이내로 좁혀 관리하세요.',
    tenGod2027Branch: '편인',
  },
  {
    id: 'imsu', ko: '임수', charKo: '임', hanja: '壬水', element: '수', polarity: '양',
    symbol: '넓게 흐르는 큰 강과 바다',
    coreTrait: '유연한 사고와 큰 스케일로 흐름을 읽는 지혜형 기질',
    strength: '정보를 빠르게 흡수하고 판을 넓게 보는 통찰력이 있어, 막힌 상황에서도 우회로를 찾아냅니다.',
    shadow: '흥미가 금방 옮겨가 마무리가 흐려지거나 속마음을 숨겨 주변에서 알기 어렵다는 말을 듣습니다.',
    loveStyle: '구속하지 않는 편안한 대화를 좋아하며, 서로의 독립성과 세계를 존중할 때 깊어집니다.',
    workStyle: '무역, IT, 전략, 데이터, 미디어처럼 변화가 빠르고 정보 흐름이 핵심인 영역에 강합니다.',
    tenGod2027Stem: '정재', tenGod2027Theme: '실질적 수입과 안정적 결실을 챙기는 해',
    tenGod2027Advice: '펼쳐 놓았던 아이디어를 현금 흐름과 구조로 정리하기 좋은 시기입니다. 작은 수익이라도 꾸준히 기록하며 기반을 다지세요.',
    tenGod2027Branch: '정관',
  },
  {
    id: 'gyesu', ko: '계수', charKo: '계', hanja: '癸水', element: '수', polarity: '음',
    symbol: '스며드는 봄비와 맑은 이슬',
    coreTrait: '예민한 직관과 공감 능력으로 사람의 결을 읽는 감수형 기질',
    strength: '보이지 않는 분위기와 감정선을 빠르게 감지하며, 조용하지만 꾸준히 상황을 변화시키는 힘이 있습니다.',
    shadow: '타인의 감정에 지나치게 휘말리거나 생각이 많아져 실행 시기를 놓칠 수 있습니다.',
    loveStyle: '말하지 않은 마음을 알아주길 바라는 편이며, 정서적 안전이 확보되면 깊은 다정함을 보여줍니다.',
    workStyle: '심리, 기획, 글쓰기, 연구, 서비스 설계처럼 섬세한 관찰력과 공감이 필요한 분야에 잘 맞습니다.',
    tenGod2027Stem: '편재', tenGod2027Theme: '활동 반경과 기회의 폭이 넓어지는 해',
    tenGod2027Advice: '새로운 인연과 부수입, 외부 프로젝트 기회가 늘어날 수 있습니다. 다만 충동적 투자나 무리한 일정은 피하고 검증된 선택에 집중하세요.',
    tenGod2027Branch: '편관',
  },
];

interface ZodiacMeta {
  id: string;
  ko: string;
  branchKo: string;
  branchHanja: string;
  relationToMi: string;
  relationLabel: string;
  theme: string;
  advice: string;
}

const WIKI_ZODIACS: ZodiacMeta[] = [
  { id: 'rat', ko: '쥐띠', branchKo: '자', branchHanja: '子', relationToMi: '자미 원진·해', relationLabel: '감정 온도 조율이 중요한 해', theme: '작은 오해가 커지기 쉬우니 속마음을 짧고 명확하게 표현하는 것이 핵심입니다.', advice: '연락이나 약속에서 짐작으로 판단하지 말고 한 번 더 확인하는 습관을 두세요.' },
  { id: 'ox', ko: '소띠', branchKo: '축', branchHanja: '丑', relationToMi: '축미충(丑未沖)', relationLabel: '환경과 루틴이 재배치되는 전환의 해', theme: '익숙한 직장·주거·인간관계에서 변화가 생기기 쉬우나 묵은 구조를 정리할 기회가 됩니다.', advice: '급격한 선택보다 준비 기간을 두고, 재물과 계약 조건을 보수적으로 점검하세요.' },
  { id: 'tiger', ko: '호랑이띠', branchKo: '인', branchHanja: '寅', relationToMi: '인미 귀문 기운', relationLabel: '집중력과 예민함이 함께 높아지는 해', theme: '창의성과 몰입도가 커지는 대신 수면과 컨디션 관리가 성과를 좌우합니다.', advice: '일과 휴식의 경계를 정하고, 밤늦은 시간의 감정적 결정을 피하세요.' },
  { id: 'rabbit', ko: '토끼띠', branchKo: '묘', branchHanja: '卯', relationToMi: '해묘미 삼합(三合)', relationLabel: '협업과 인연의 결이 확장되는 해', theme: '함께하는 프로젝트나 새로운 인간관계에서 도움과 기회가 들어오기 좋은 흐름입니다.', advice: '혼자 떠안지 말고 역할에 맞는 파트너와 손잡아 속도를 올려 보세요.' },
  { id: 'dragon', ko: '용띠', branchKo: '진', branchHanja: '辰', relationToMi: '토(土) 기운 중첩', relationLabel: '책임과 기반을 다지는 실속의 해', theme: '기대보다 손이 많이 가는 일들이 쌓이지만, 지나고 나면 단단한 경력이 됩니다.', advice: '무리하게 판을 키우기보다 지금 진행 중인 핵심 과제의 완성도를 높이세요.' },
  { id: 'snake', ko: '뱀띠', branchKo: '사', branchHanja: '巳', relationToMi: '사미(巳未) 방합 기운', relationLabel: '추진력과 활동성이 강해지는 해', theme: '머릿속 구상을 현실로 옮기는 힘이 강해지고 이동·발표 기회가 늘어납니다.', advice: '열정이 과열될 수 있으니 지출 한도와 휴식일을 미리 캘린더에 고정하세요.' },
  { id: 'horse', ko: '말띠', branchKo: '오', branchHanja: '午', relationToMi: '오미육합(午未六合)', relationLabel: '귀인과 안정된 파트너십이 빛나는 해', theme: '서로 부족한 부분을 채워주는 조력자나 좋은 협업 제안이 다가오기 쉬운 흐름입니다.', advice: '새로운 제안이 왔을 때 나만의 기준 세 가지를 확인하고 과감히 연결해 보세요.' },
  { id: 'sheep', ko: '양띠', branchKo: '미', branchHanja: '未', relationToMi: '자신의 띠 해(본명년)', relationLabel: '나를 재정비하고 새 기준을 세우는 해', theme: '주변의 시선이 모이는 만큼 부담도 크지만, 자기 색깔을 가장 분명하게 드러낼 수 있습니다.', advice: '완벽주의로 스스로를 몰아붙이지 말고, 장기적으로 지킬 수 있는 루틴을 만드세요.' },
  { id: 'monkey', ko: '원숭이띠', branchKo: '신', branchHanja: '申', relationToMi: '화생토·토생금 순환', relationLabel: '준비한 실력이 평가로 이어지는 해', theme: '조용히 쌓아 온 노하우와 자격이 조직 안팎에서 인정받기 좋은 흐름입니다.', advice: '결과물을 정리해 포트폴리오나 성과 기록으로 남겨 기회를 잡으세요.' },
  { id: 'rooster', ko: '닭띠', branchKo: '유', branchHanja: '酉', relationToMi: '토생금(土生金) 생조', relationLabel: '배움과 지원이 뒷받침되는 해', theme: '조언자나 시스템의 도움을 받아 실무 능력을 한 단계 끌어올리기 유리합니다.', advice: '자잘한 걱정보다 실제로 손에 남는 기술·자격·자산에 시간을 쓰세요.' },
  { id: 'dog', ko: '개띠', branchKo: '술', branchHanja: '戌', relationToMi: '술미형(戌未刑)', relationLabel: '관계와 원칙을 점검해야 하는 해', theme: '가까운 사이일수록 당연하게 넘겼던 기준이 갈등으로 드러날 수 있습니다.', advice: '금전 거래와 보증은 삼가고, 문서와 약속을 명확히 정리해 신뢰를 지키세요.' },
  { id: 'pig', ko: '돼지띠', branchKo: '해', branchHanja: '亥', relationToMi: '해묘미 삼합(三合)', relationLabel: '새 판을 준비하며 성장하는 해', theme: '학업, 이직 준비, 새로운 인연 등 다음 단계를 설계하는 데 유리한 기운이 들어옵니다.', advice: '당장의 결과만 재촉하기보다 앞으로 2~3년을 내다보는 씨앗을 심으세요.' },
];

interface MbtiMeta {
  code: string;
  nickname: string;
  axisTrait: string;
  lovePattern: string;
  workPattern: string;
}

const WIKI_MBTIS: MbtiMeta[] = [
  { code: 'INTJ', nickname: '전략적 설계자', axisTrait: '혼자 사고하며 장기 구조와 효율을 설계합니다', lovePattern: '말보다 예측 가능한 행동과 지적인 대화를 중시합니다', workPattern: '복잡한 문제를 단순화해 시스템을 구축할 때 몰입합니다' },
  { code: 'INTP', nickname: '논리적 탐구자', axisTrait: '원리와 개념을 파고들며 독립적인 사고를 선호합니다', lovePattern: '감정 강요 없이 서로의 자유를 지켜주는 관계가 오래갑니다', workPattern: '분석과 연구, 자율성이 보장된 환경에서 역량이 극대화됩니다' },
  { code: 'ENTJ', nickname: '실행형 지휘관', axisTrait: '목표를 빠르게 설정하고 자원을 모아 성과를 냅니다', lovePattern: '솔직한 피드백과 함께 성장하는 파트너십을 선호합니다', workPattern: '의사결정 권한과 명확한 지표가 있는 프로젝트에 강합니다' },
  { code: 'ENTP', nickname: '아이디어 돌파가', axisTrait: '기존 틀에 질문을 던지며 새로운 대안을 찾습니다', lovePattern: '유머와 지적 티키타카가 살아 있는 관계에서 매력을 느낍니다', workPattern: '초기 기획, 신사업, 문제 해결처럼 변수가 많은 무대가 잘 맞습니다' },
  { code: 'INFJ', nickname: '조용한 통찰가', axisTrait: '사람의 의도와 큰 흐름을 깊게 읽고 의미를 찾습니다', lovePattern: '진심 어린 깊은 교감을 원하며, 신뢰가 깨지면 조용히 거리를 둡니다', workPattern: '상담, 기획, 글쓰기처럼 사람의 마음을 다루는 가치 중심 일에 강합니다' },
  { code: 'INFP', nickname: '감성 이상주의자', axisTrait: '자신만의 가치관과 감정의 진정성을 무엇보다 아낍니다', lovePattern: '다정한 공감과 존중 속에서 조용히 깊게 헌신하는 편입니다', workPattern: '창작, 디자인, 교육처럼 의미가 느껴지는 일에서 집중력이 빛납니다' },
  { code: 'ENFJ', nickname: '따뜻한 조율가', axisTrait: '타인의 잠재력을 끌어내고 공동체의 온도를 높입니다', lovePattern: '상대를 정성껏 챙기지만 때로는 내 마음을 표현할 여유가 필요합니다', workPattern: '리더십, 교육, 인사, 브랜드 커뮤니티 운영에 강점이 있습니다' },
  { code: 'ENFP', nickname: '열정적 탐험가', axisTrait: '가능성과 영감을 빠르게 발견해 주변을 환기시킵니다', lovePattern: '설렘과 대화가 풍성한 연애를 추구하며 진정성 있는 칭찬에 약합니다', workPattern: '콘텐츠, 마케팅, 기획처럼 새로움을 만드는 역동적인 환경에 잘 맞습니다' },
  { code: 'ISTJ', nickname: '원칙적 실천가', axisTrait: '검증된 기준과 성실한 루틴으로 신뢰를 쌓습니다', lovePattern: '시간과 약속을 지키는 꾸준함으로 사랑을 증명합니다', workPattern: '운영, 재무, 품질관리처럼 정확도와 책임이 요구되는 일에 강합니다' },
  { code: 'ISFJ', nickname: '세심한 수호자', axisTrait: '조용히 주변을 살피며 실질적인 안정을 지켜냅니다', lovePattern: '티 나지 않게 배려하며 오래갈 수 있는 따뜻한 관계를 만듭니다', workPattern: '지원, 관리, 의료, 교육처럼 사람을 꾸준히 돕는 역할이 잘 맞습니다' },
  { code: 'ESTJ', nickname: '체계적 관리자', axisTrait: '명확한 기준과 실행력으로 일을 제시간에 완수합니다', lovePattern: '책임감 있는 태도와 현실적인 소통을 신뢰의 기준으로 삼습니다', workPattern: '조직 관리, 운영 총괄, 사업 실행에서 높은 성과를 냅니다' },
  { code: 'ESFJ', nickname: '다정한 연결자', axisTrait: '주변 사람들의 편안함을 세심히 챙기며 조화를 만듭니다', lovePattern: '적극적인 애정 표현과 함께하는 일상을 소중히 여깁니다', workPattern: '고객 경험, 커뮤니티, 교육, 협업 프로젝트에 강점이 있습니다' },
  { code: 'ISTP', nickname: '유연한 해결사', axisTrait: '불필요한 감정 소모 없이 현실적 문제 해결에 집중합니다', lovePattern: '과한 간섭 없이 편안하게 머물 수 있는 개인 공간을 중요시합니다', workPattern: '기술, 엔지니어링, 위기 대응처럼 즉각적인 판단이 빛나는 일에 강합니다' },
  { code: 'ISFP', nickname: '감각적 중재자', axisTrait: '현재의 감각과 편안함을 중시하며 부드럽게 소통합니다', lovePattern: '강요 없이 자연스럽게 스며드는 다정한 속도의 연애를 선호합니다', workPattern: '아트, 디자인, 라이프스타일, 1:1 서비스 영역에서 강점을 보입니다' },
  { code: 'ESTP', nickname: '현장형 행동파', axisTrait: '기회를 빠르게 포착하고 직접 부딪혀 결과를 확인합니다', lovePattern: '솔직하고 에너지 넘치는 데이트와 유쾌한 케미를 좋아합니다', workPattern: '세일즈, 협상, 이벤트, 창업처럼 현장감이 큰 일에서 빛납니다' },
  { code: 'ESFP', nickname: '생기 있는 분위기메이커', axisTrait: '사람과 순간의 에너지를 살려 일상을 즐겁게 만듭니다', lovePattern: '아낌없는 표현과 함께 웃는 시간을 사랑의 핵심으로 봅니다', workPattern: '브랜딩, 방송, 서비스, 마케팅처럼 사람을 만나는 일에 최적화됩니다' },
];

const STEM_GENERATES: Record<StemMeta['element'], StemMeta['element']> = {
  목: '화', 화: '토', 토: '금', 금: '수', 수: '목',
};

const STEM_CONTROLS: Record<StemMeta['element'], StemMeta['element']> = {
  목: '토', 토: '수', 수: '화', 화: '금', 금: '목',
};

const HEAVENLY_COMBINES: Record<string, string> = {
  '갑:기': '갑기합(甲己合) · 서로의 빈틈을 현실적으로 채워주는 신뢰의 결합',
  '을:경': '을경합(乙庚合) · 부드러움과 결단력이 맞물려 강한 시너지를 내는 결합',
  '병:신': '병신합(丙辛合) · 밝은 에너지와 섬세한 품격이 서로를 빛내는 결합',
  '정:임': '정임합(丁壬合) · 깊은 감성과 넓은 시야가 맞닿아 끌림이 강한 결합',
  '무:계': '무계합(戊癸合) · 묵직한 안정과 세심한 직관이 조화를 이루는 결합',
};

const HEAVENLY_CLASHES: Record<string, string> = {
  '갑:경': '갑경충(甲庚沖) · 주도권과 기준이 정면으로 부딪히기 쉬운 긴장 관계',
  '을:신': '을신충(乙辛沖) · 예민한 감수성과 날카로운 기준이 마찰하기 쉬운 관계',
  '병:임': '병임충(丙壬沖) · 표현 속도와 감정 온도의 차이가 크게 드러나는 관계',
  '정:계': '정계충(丁癸沖) · 섬세한 감정선이 엇갈리며 서운함이 쌓이기 쉬운 관계',
};

function getPairRelation(a: StemMeta, b: StemMeta): { title: string; detail: string; tip: string } {
  const sorted = [a.charKo, b.charKo].sort().join(':');
  // Preserve lookup order
  const keyDirect = `${a.charKo}:${b.charKo}`;
  const keyReverse = `${b.charKo}:${a.charKo}`;
  const combine = HEAVENLY_COMBINES[keyDirect] || HEAVENLY_COMBINES[keyReverse];
  if (combine) {
    return {
      title: '천간합(天干合) · 강한 끌림과 보완 궁합',
      detail: `${combine}입니다. ${a.ko}(${a.hanja})와 ${b.ko}(${b.hanja})는 처음 만났을 때부터 묘한 익숙함과 매력을 느끼기 쉽습니다.`,
      tip: '기운이 강하게 묶이는 만큼 서로에 대한 기대치가 커질 수 있습니다. 각자의 생활 리듬과 경계를 존중해 주면 오래가는 파트너가 됩니다.',
    };
  }
  const clash = HEAVENLY_CLASHES[keyDirect] || HEAVENLY_CLASHES[keyReverse];
  if (clash) {
    return {
      title: '천간충(天干沖) · 스파크가 크지만 성장을 자극하는 궁합',
      detail: `${clash}입니다. ${a.ko}(${a.hanja})의 ${a.element} 기운과 ${b.ko}(${b.hanja})의 ${b.element} 기운이 반대 방향에서 만나 솔직한 갈등이 생기기 쉽습니다.`,
      tip: '갈등을 피하려고 침묵하지 말고 결론부터 짧게 확인하는 대화 습관을 두면, 서로의 맹점을 정확히 보완해 주는 단단한 관계로 발전할 수 있습니다.',
    };
  }
  if (a.element === b.element) {
    return {
      title: '비견 · 겁재 — 결이 닮은 동료형 궁합',
      detail: `${a.ko}(${a.hanja})와 ${b.ko}(${b.hanja})는 같은 ${a.element}(${a.polarity === b.polarity ? '동일 음양' : '교차 음양'}) 기운을 공유합니다. 말하지 않아도 이해하는 속도가 빠른 편입니다.`,
      tip: `서로 비슷해서 편하지만, 고집이 부딪히는 지점도 비슷합니다. 역할과 주도권을 미리 나누어 두면 불필요한 자존심 싸움을 줄일 수 있습니다. (${sorted.length > 0 ? '상호 존중 핵심' : ''})`,
    };
  }
  if (STEM_GENERATES[a.element] === b.element || STEM_GENERATES[b.element] === a.element) {
    const giver = STEM_GENERATES[a.element] === b.element ? a : b;
    const receiver = giver.id === a.id ? b : a;
    return {
      title: '오행 상생(相生) · 자연스럽게 힘을 실어주는 궁합',
      detail: `${giver.ko}(${giver.hanja})의 기운이 ${receiver.ko}(${receiver.hanja})를 자연스럽게 북돋우는 상생 구조입니다. 함께 있을수록 안정감과 성장의 리듬이 부드럽게 이어집니다.`,
      tip: `${giver.ko} 쪽만 일방적으로 에너지를 쓰지 않도록 ${receiver.ko} 쪽에서 고마움과 실질적 보답을 자주 표현하면 균형이 오래 유지됩니다.`,
    };
  }
  const controller = STEM_CONTROLS[a.element] === b.element ? a : b;
  const controlled = controller.id === a.id ? b : a;
  return {
    title: '오행 상극(相克) · 현실적 균형을 잡는 자극 궁합',
    detail: `${controller.ko}(${controller.hanja})의 기준이 ${controlled.ko}(${controlled.hanja})의 에너지를 절제하고 조율하는 관계입니다. 서로 다른 시각 덕분에 현실 감각이 살아납니다.`,
    tip: `충고나 지시가 잔소리로 들리지 않도록 시점과 말투를 부드럽게 조율하세요. 장점 하나를 먼저 인정한 뒤 의견을 전하면 갈등이 크게 줄어듭니다.`,
  };
}

let cachedArticles: WikiArticle[] | null = null;
let cachedMap: Map<string, WikiArticle> | null = null;

export function getAllWikiArticles(): WikiArticle[] {
  if (cachedArticles) return cachedArticles;
  const articles: WikiArticle[] = [];

  // 1. 2027 정미년 × 10일간 (10개)
  for (const s of WIKI_STEMS) {
    const related = WIKI_STEMS.filter((other) => other.id !== s.id)
      .slice(0, 3)
      .map((o) => `2027-${o.id}`);
    related.push(`mbti-infp-${s.id}`, `compat-${s.id}-${s.id}`);

    articles.push({
      slug: `2027-${s.id}`,
      category: 'year2027_stem',
      categoryLabel: '2027 정미년 일간 운세',
      badge: `2027 · ${s.ko}(${s.hanja})`,
      title: `2027년 정미년 ${s.ko}(${s.hanja}) 일간 운세 · 재물 · 연애 · 이직 흐름`,
      shortTitle: `2027 ${s.ko}(${s.hanja}) 운세`,
      metaDescription: `2027년 정미년(丁未年) ${s.ko}(${s.hanja}) 일간의 핵심 십신(${s.tenGod2027Stem}·${s.tenGod2027Branch}) 흐름과 재물, 커리어, 인간관계 전략을 만세력 원리로 쉽게 정리했습니다.`,
      summary: `${s.ko}(${s.hanja}) 일간에게 2027년 정미년(丁未年)은 천간 정화(丁火)가 ${s.tenGod2027Stem}, 지지 미토(未土)가 ${s.tenGod2027Branch}으로 들어오는 '${s.tenGod2027Theme}'입니다.`,
      sections: [
        {
          heading: `${s.ko}(${s.hanja}) 본래 기질과 2027년의 만남`,
          body: `${s.ko}은 '${s.symbol}'에 비유되며, ${s.coreTrait}을 지닙니다. ${s.strength} 반대로 ${s.shadow}\n\n2027년 정미년은 따뜻한 불기운(丁火)과 마른 대지(未土)가 만나는 해로, ${s.ko} 입장에서는 표면에서 ${s.tenGod2027Stem}의 움직임이, 현실 기반에서는 ${s.tenGod2027Branch}의 변화가 동시에 작동합니다.`,
        },
        {
          heading: '일과 재물에서 챙겨야 할 핵심 기준',
          body: `${s.workStyle}\n\n2027년에는 ${s.tenGod2027Advice} 큰 승부를 한 번에 걸기보다 상반기(입춘 이후 2~6월)에 기반과 조건을 점검하고, 하반기에 결과를 정리하는 흐름이 유리합니다.`,
        },
        {
          heading: '연애와 인간관계 조언',
          body: `${s.loveStyle}\n\n정미년의 화·토 기운은 감정이 솔직하게 드러나고 현실적인 조건이 중요해지는 분위기를 만듭니다. 내 사주 전체의 월지·대운까지 함께 보면 가장 좋은 시기와 조심할 달을 더 정확히 가늠할 수 있습니다.`,
        },
      ],
      faqs: [
        {
          q: `${s.ko} 일간인지 정확히 아는 방법은 무엇인가요?`,
          a: '생년월일시(진태양시 보정 만세력 기준)에서 일주(태어난 날의 기둥)의 앞 글자가 일간입니다. 아래 무료 일간 판별 위젯에 생년월일만 입력하면 바로 확인할 수 있습니다.',
        },
        {
          q: '2027년 운세는 언제부터 적용되나요?',
          a: '전통 사주명리학에서는 양력 1월 1일이 아닌 입춘(2027년 2월 4일경)을 새해의 시작으로 봅니다. 실제 월별 흐름은 절입일 기준으로 계산하는 것이 정확합니다.',
        },
      ],
      recommendedService: {
        label: '2027 신년 사주 5회 올인원 패스로 내 원국 분석하기',
        path: '/pricing',
        priceLabel: '3,900원 (5회)',
      },
      relatedSlugs: related,
    });
  }

  // 2. 2027 정미년 × 12띠 (12개)
  for (const z of WIKI_ZODIACS) {
    const related = WIKI_ZODIACS.filter((o) => o.id !== z.id)
      .slice(0, 3)
      .map((o) => `2027-zodiac-${o.id}`);
    related.push('2027-gapmok', '2027-gyeonggeum');

    articles.push({
      slug: `2027-zodiac-${z.id}`,
      category: 'year2027_zodiac',
      categoryLabel: '2027 정미년 띠별 운세',
      badge: `2027 · ${z.ko}(${z.branchHanja})`,
      title: `2027년 정미년 ${z.ko}(${z.branchKo}·${z.branchHanja}) 운세 — ${z.relationLabel}`,
      shortTitle: `2027 ${z.ko} 운세`,
      metaDescription: `2027년 정미년(양띠 해) ${z.ko}(${z.branchHanja})와 미토(未土)의 지지 관계(${z.relationToMi})를 쉽게 정리하고, 일·연애·재물 조언을 제공합니다.`,
      summary: `2027년 정미년 지지 미토(未土)와 ${z.ko}(${z.branchKo}·${z.branchHanja})는 '${z.relationToMi}' 구조로 만나며, 큰 주제는 '${z.relationLabel}'입니다.`,
      sections: [
        {
          heading: `정미년 미토(未土)와 ${z.ko}의 관계`,
          body: `띠별 운세는 태어난 해의 지지(${z.branchKo}·${z.branchHanja})가 그해의 지지(未)와 합·충·형 중 어떤 관계를 맺는지로 큰 분위기를 읽습니다. ${z.ko}의 경우 '${z.relationToMi}' 흐름에 해당합니다.\n\n${z.theme}`,
        },
        {
          heading: '2027년 현실 실천 포인트',
          body: `${z.advice}\n\n다만 같은 ${z.ko}라도 태어난 달(월지)과 날(일간), 그리고 현재 지나고 있는 10년 대운에 따라 실제 체감은 크게 달라집니다. 정확한 개인별 흐름은 생년월일시 전체 만세력을 기준으로 확인하는 것이 바람직합니다.`,
        },
      ],
      faqs: [
        {
          q: '1월이나 2월 초 출생자도 같은 띠인가요?',
          a: '사주명리학에서는 입춘(매년 2월 4일 전후)을 기준으로 해가 바뀝니다. 입춘 이전 출생이라면 전년도 띠에 해당합니다.',
        },
        {
          q: '띠별 운세와 3년 심층 사주 리포트는 무엇이 다른가요?',
          a: '띠별 운세는 연지(1글자)만 보는 대중적 흐름 요약이며, 3년 심층 리포트는 4주 8자·일간 강약·용신·대운·절기월 36개월 점수를 모두 계산해 제공합니다.',
        },
      ],
      recommendedService: {
        label: '내 생년월일시로 2027~2029년 무료 점수표 확인하기',
        path: '/premium',
        priceLabel: '무료 점수표 → 29,000원',
      },
      relatedSlugs: related,
    });
  }

  // 3. 16 MBTI × 10일간 (160개)
  for (const m of WIKI_MBTIS) {
    for (const s of WIKI_STEMS) {
      const mLower = m.code.toLowerCase();
      const related = [
        `2027-${s.id}`,
        `mbti-${mLower}-${WIKI_STEMS[(WIKI_STEMS.indexOf(s) + 1) % WIKI_STEMS.length]!.id}`,
        `mbti-${WIKI_MBTIS[(WIKI_MBTIS.indexOf(m) + 1) % WIKI_MBTIS.length]!.code.toLowerCase()}-${s.id}`,
        `compat-${s.id}-${WIKI_STEMS[(WIKI_STEMS.indexOf(s) + 5) % WIKI_STEMS.length]!.id}`.replace(
          /compat-([a-z]+)-([a-z]+)/,
          (_, a, b) => {
            const ia = WIKI_STEMS.findIndex((x) => x.id === a);
            const ib = WIKI_STEMS.findIndex((x) => x.id === b);
            return ia <= ib ? `compat-${a}-${b}` : `compat-${b}-${a}`;
          }
        ),
      ];

      articles.push({
        slug: `mbti-${mLower}-${s.id}`,
        category: 'mbti_stem',
        categoryLabel: 'MBTI × 사주 일간 도감',
        badge: `${m.code} × ${s.ko}(${s.hanja})`,
        title: `${m.code} ${s.ko}(${s.hanja}) 사주 특징 · 연애 스타일 · 직업 적성`,
        shortTitle: `${m.code} × ${s.ko}`,
        metaDescription: `${m.code}(${m.nickname}) 성향과 ${s.ko}(${s.hanja}) 일간이 만났을 때 나타나는 기질, 연애 패턴, 일하는 방식, 2027년 흐름을 쉽게 정리했습니다.`,
        summary: `${m.code}의 '${m.nickname}' 성향에 ${s.ko}(${s.hanja}) 일간의 '${s.symbol}' 기운이 더해지면, ${s.coreTrait}이 ${m.code} 특유의 판단 방식과 맞물려 작동합니다.`,
        sections: [
          {
            heading: `${m.code}와 ${s.ko}(${s.hanja})가 만드는 기질 조합`,
            body: `${m.code}는 기본적으로 ${m.axisTrait}. 여기에 ${s.ko}(${s.hanja}) 일간의 강점이 겹치면서 다음과 같은 모습이 두드러집니다.\n\n- 강점: ${s.strength}\n- 주의할 이면: ${s.shadow}`,
          },
          {
            heading: '연애와 인간관계에서 반복되는 패턴',
            body: `${m.code} 관점에서는 ${m.lovePattern}. 동시에 사주 일간(${s.ko})으로는 ${s.loveStyle}\n\n겉으로 보이는 ${m.code} 이미지와 속으로 원하는 ${s.ko}의 정서 속도가 다를 때 오해가 생기기 쉽습니다. 상대와 잘 맞는 대화 템포를 미리 맞춰 두면 관계 피로가 크게 줄어듭니다.`,
          },
          {
            heading: '일과 재물, 그리고 2027 정미년 포인트',
            body: `업무 환경에서는 ${m.workPattern}. 사주 적성으로는 ${s.workStyle}\n\n2027년 정미년에는 ${s.ko} 기준 '${s.tenGod2027Stem}'의 흐름이 들어와 '${s.tenGod2027Theme}'가 됩니다. ${s.tenGod2027Advice}`,
          },
        ],
        faqs: [
          {
            q: `같은 ${m.code}인데 왜 사람마다 연애가 다른가요?`,
            a: 'MBTI는 현재의 인지·행동 습관을, 사주팔자는 타고난 오행 분포와 시기별 대운·세운을 보여줍니다. 일간과 나머지 7글자가 다르면 같은 MBTI라도 감정 속도와 선택 기준이 크게 달라집니다.',
          },
          {
            q: `내 실제 일간과 ${m.code} 교차 풀이는 어디서 보나요?`,
            a: 'MBTIJU 메인 화면에서 생년월일시와 MBTI만 입력하면 회원가입 없이 무료 만세력 원국표를 확인할 수 있고, 990원 정밀 분석으로 오행·십신까지 반영한 맞춤 풀이를 볼 수 있습니다.',
          },
        ],
        recommendedService: {
          label: `${m.code} × 내 사주 8자 정밀 통합 분석 보기`,
          path: '/?openService=freePreview',
          priceLabel: '무료 프리뷰 → 990원',
        },
        relatedSlugs: related,
      });
    }
  }

  // 4. 10일간 × 10일간 궁합 도감 (55개 조합: i <= j)
  for (let i = 0; i < WIKI_STEMS.length; i++) {
    for (let j = i; j < WIKI_STEMS.length; j++) {
      const a = WIKI_STEMS[i]!;
      const b = WIKI_STEMS[j]!;
      const rel = getPairRelation(a, b);
      const related = [`2027-${a.id}`, `2027-${b.id}`, `mbti-enfp-${a.id}`, `mbti-istj-${b.id}`];

      articles.push({
        slug: `compat-${a.id}-${b.id}`,
        category: 'compat_stem',
        categoryLabel: '사주 일간 궁합 도감',
        badge: `${a.ko} × ${b.ko}`,
        title: `${a.ko}(${a.hanja}) × ${b.ko}(${b.hanja}) 사주 궁합 — ${rel.title.split('·')[0]?.trim() || '관계 해석'}`,
        shortTitle: `${a.ko} × ${b.ko} 궁합`,
        metaDescription: `${a.ko}(${a.hanja})과 ${b.ko}(${b.hanja}) 두 사람의 사주 천간 합·충·상생 관계와 연애 스타일 차이, 현실 갈등 조율 팁을 정리했습니다.`,
        summary: `${a.ko}(${a.hanja})와 ${b.ko}(${b.hanja})의 만남은 '${rel.title}'에 해당합니다. ${rel.detail}`,
        sections: [
          {
            heading: '두 일간의 기운 역학',
            body: `${rel.detail}\n\n- ${a.ko}(${a.hanja}): ${a.coreTrait}\n- ${b.ko}(${b.hanja}): ${b.coreTrait}`,
          },
          {
            heading: '연애 스타일 차이와 소통 공식',
            body: `- ${a.ko}의 연애 방식: ${a.loveStyle}\n- ${b.ko}의 연애 방식: ${b.loveStyle}\n\n${rel.tip}`,
          },
          {
            heading: '더 정확한 궁합을 보려면',
            body: '일간 궁합은 두 사람의 핵심 기질 비교입니다. 실제 연애·결혼·재회 흐름은 두 사람의 일지(속마음·생활), 월지(환경), 그리고 2027~2029년 세운이 어떻게 겹치는지 함께 봐야 정확합니다.',
          },
        ],
        faqs: [
          {
            q: '천간충 궁합이면 무조건 안 맞나요?',
            a: '아닙니다. 충은 정반대의 시각을 가진 관계여서 초반 긴장은 있지만, 서로의 역할과 대화 규칙을 맞추면 오히려 상호 보완적인 파트너가 되는 경우도 많습니다.',
        },
          {
            q: '상대방과 캐릭터 궁합도 가볍게 볼 수 있나요?',
            a: '네. MBTIJU 말랑 사주 메이트(/mate)에서 친구나 연인을 초대하면 두 사람의 오행 케미 점수와 9:16 스토리 카드를 무료로 확인할 수 있습니다.',
          },
        ],
        recommendedService: {
          label: '말랑 사주 메이트 2인 케미 무료 확인하기',
          path: '/mate',
          priceLabel: '무료 2인 케미',
        },
        relatedSlugs: related,
      });
    }
  }

  cachedArticles = articles;
  cachedMap = new Map(articles.map((a) => [a.slug, a]));
  return articles;
}

export function getWikiArticleBySlug(slug?: string | null): WikiArticle | null {
  if (!slug) return null;
  if (!cachedMap) getAllWikiArticles();
  return cachedMap?.get(slug) ?? null;
}

export function getWikiSlugByDayMasterKorean(korean?: string | null): string | null {
  if (!korean) return null;
  const first = String(korean).trim().charAt(0);
  const found = WIKI_STEMS.find((s) => s.charKo === first || s.ko === korean);
  return found ? `2027-${found.id}` : null;
}
