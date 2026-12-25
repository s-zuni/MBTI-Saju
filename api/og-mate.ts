import { getSajuMateById, isValidSajuMateId } from '../src/config/sajuMateConfig';
import { getWikiArticleBySlug } from '../src/config/seoWikiData';

export const config = { runtime: 'edge' };

const DEFAULT_OG_IMAGE = 'https://www.mbtiju.com/og-image.png';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildMetaForRoute(url: URL): {
  title: string;
  description: string;
  image: string;
  canonicalUrl: string;
  imageWidth: number;
  imageHeight: number;
} {
  const rawPathParam = (url.searchParams.get('__p') || '').trim();
  const pathname = rawPathParam
    ? (rawPathParam.startsWith('/') ? rawPathParam : `/${rawPathParam}`)
    : url.pathname;

  const cleanParams = new URLSearchParams(url.search);
  cleanParams.delete('__p');
  const qs = cleanParams.toString();
  const canonicalUrl = `https://www.mbtiju.com${pathname}${qs ? `?${qs}` : ''}`;

  // 1. /mate (친구 초대 맞춤 미리보기)
  if (pathname === '/mate' || pathname.startsWith('/mate/')) {
    const safeFromName = (cleanParams.get('fromName') || '').trim().slice(0, 12);
    const mirror = (cleanParams.get('mirror') || '').trim();
    if (safeFromName && isValidSajuMateId(mirror)) {
      const char = getSajuMateById(mirror);
      return {
        title: `${safeFromName}님의 말랑 사주 메이트는 '${char.name}'! 나랑 케미는 몇 점일까?`,
        description:
          '회원가입 없이 생년월일만 입력하면 두 사람의 오행 케미 점수와 9:16 인스타 스토리 카드를 무료로 저장할 수 있어요.',
        image: `https://www.mbtiju.com${char.imagePath}`,
        canonicalUrl,
        imageWidth: 512,
        imageHeight: 512,
      };
    }
    return {
      title: '말랑 사주 메이트 궁합 | 내 찰떡 단짝 & 상극 캐릭터 찾기 · MBTIJU',
      description:
        '생년월일시(만세력 4주 8자)와 MBTI로 9종 오리지널 사주 메이트 중 내 찰떡 단짝과 상극 경보 캐릭터를 찾아보세요.',
      image: 'https://www.mbtiju.com/images/saju-mates/yuzu.jpg',
      canonicalUrl,
      imageWidth: 512,
      imageHeight: 512,
    };
  }

  // 2. /wiki/:slug 및 /wiki (프로그래매틱 SEO 237편 동적 메타)
  if (pathname.startsWith('/wiki/')) {
    const slug = decodeURIComponent(pathname.replace(/^\/wiki\//, '').replace(/\/+$/, ''));
    const article = getWikiArticleBySlug(slug);
    if (article) {
      return {
        title: `${article.title} | MBTIJU`,
        description: article.metaDescription,
        image: DEFAULT_OG_IMAGE,
        canonicalUrl,
        imageWidth: 1200,
        imageHeight: 630,
      };
    }
  }
  if (pathname === '/wiki' || pathname.startsWith('/wiki/')) {
    return {
      title: '2027 정미년 사주 · MBTI · 궁합 도감 (237편) | MBTIJU',
      description:
        '2027년 정미년 10일간·12띠 운세부터 16 MBTI × 사주 일간 성향, 55가지 천간 궁합까지 만세력 원리로 정리한 MBTIJU 무료 도감입니다.',
      image: DEFAULT_OG_IMAGE,
      canonicalUrl,
      imageWidth: 1200,
      imageHeight: 630,
    };
  }

  // 3. /premium, /premium/apply
  if (pathname.startsWith('/premium')) {
    return {
      title: '2027 정미년 + 향후 3년 심층 사주 · MBTI 리포트 (A4 20장 PDF) | MBTIJU',
      description:
        '생년월일과 성별만 입력하면 올해 남은 기간과 3개년 분야별 점수표 및 2027 수호 오행 카드를 무료로 확인할 수 있습니다.',
      image: DEFAULT_OG_IMAGE,
      canonicalUrl,
      imageWidth: 1200,
      imageHeight: 630,
    };
  }

  // 4. /pricing
  if (pathname.startsWith('/pricing') || pathname.startsWith('/store')) {
    return {
      title: '회원가입 없이 490원·990원 & 2027 신년 5회 올인원 패스 | MBTIJU',
      description:
        '번거로운 가입이나 선충전 없이 오늘의 운세 무료, 테마 사주 990원, 2027 신년 5회 올인원 패스 3,900원으로 바로 확인하세요.',
      image: DEFAULT_OG_IMAGE,
      canonicalUrl,
      imageWidth: 1200,
      imageHeight: 630,
    };
  }

  // 5. /relationship
  if (pathname.startsWith('/relationship')) {
    return {
      title: '연애 · 궁합 · 재회 · 짝사랑 사주 정밀 분석 | MBTIJU',
      description:
        '두 사람의 사주 합충과 MBTI 성향을 교차 분석해 관계 흐름과 현실 소통 전략을 회원가입 없이 990원으로 확인하세요.',
      image: DEFAULT_OG_IMAGE,
      canonicalUrl,
      imageWidth: 1200,
      imageHeight: 630,
    };
  }

  // 6. /gold
  if (pathname.startsWith('/gold')) {
    return {
      title: '재물 · 창업 · 취직 · 이직 사주 타이밍 분석 | MBTIJU',
      description:
        '내 사주의 재성·관성 흐름과 2027 정미년 기회를 바탕으로 돈과 커리어 전략을 회원가입 없이 990원으로 확인하세요.',
      image: DEFAULT_OG_IMAGE,
      canonicalUrl,
      imageWidth: 1200,
      imageHeight: 630,
    };
  }

  // 7. /myluck
  if (pathname.startsWith('/myluck')) {
    return {
      title: '오늘의 운세 무료 · 타로 · 자미두수 · 여행지 추천 | MBTIJU',
      description:
        '회원가입 없이 만세력 기준 오늘의 운세 0원부터 신비타로 490원, 자미두수 990원까지 즉시 확인하세요.',
      image: DEFAULT_OG_IMAGE,
      canonicalUrl,
      imageWidth: 1200,
      imageHeight: 630,
    };
  }

  return {
    title: 'MBTIJU - 심층 사주 & MBTI 분석',
    description:
      '회원가입 없이 만세력 4주 8자와 MBTI를 결합해 무료 운세·궁합·2027 신년 흐름을 확인하세요.',
    image: DEFAULT_OG_IMAGE,
    canonicalUrl,
    imageWidth: 1200,
    imageHeight: 630,
  };
}

export default function handler(req: Request): Response {
  const url = new URL(req.url);
  const meta = buildMetaForRoute(url);

  const escapedTitle = escapeHtml(meta.title);
  const escapedDescription = escapeHtml(meta.description);
  const escapedImage = escapeHtml(meta.image);
  const escapedUrl = escapeHtml(meta.canonicalUrl);

  const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapedTitle}</title>
  <meta name="description" content="${escapedDescription}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="MBTIJU" />
  <meta property="og:locale" content="ko_KR" />
  <meta property="og:url" content="${escapedUrl}" />
  <meta property="og:title" content="${escapedTitle}" />
  <meta property="og:description" content="${escapedDescription}" />
  <meta property="og:image" content="${escapedImage}" />
  <meta property="og:image:width" content="${meta.imageWidth}" />
  <meta property="og:image:height" content="${meta.imageHeight}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapedTitle}" />
  <meta name="twitter:description" content="${escapedDescription}" />
  <meta name="twitter:image" content="${escapedImage}" />
</head>
<body>
  <h1>${escapedTitle}</h1>
  <p>${escapedDescription}</p>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
