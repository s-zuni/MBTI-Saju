const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const supabaseUrl = 'https://tffvsyarxfujmvbqlutr.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRmZnZzeWFyeGZ1am12YnFsdXRyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjczMzU0OTEsImV4cCI6MjA4MjkxMTQ5MX0.7ctb_C-BJN_WTNi_yqaQllFY0oVARqsvSjQkte_M-yo';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

const DOMAIN = 'https://www.mbtiju.com';

const WIKI_STEM_IDS = [
    'gapmok', 'eulmok', 'byeonghwa', 'jeonghwa', 'muto',
    'gito', 'gyeonggeum', 'singeum', 'imsu', 'gyesu'
];
const WIKI_ZODIAC_IDS = [
    'rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake',
    'horse', 'sheep', 'monkey', 'rooster', 'dog', 'pig'
];
const WIKI_MBTI_CODES = [
    'intj', 'intp', 'entj', 'entp', 'infj', 'infp', 'enfj', 'enfp',
    'istj', 'isfj', 'estj', 'esfj', 'istp', 'isfp', 'estp', 'esfp'
];

function buildWikiSlugs() {
    const slugs = [];
    for (const s of WIKI_STEM_IDS) slugs.push(`/wiki/2027-${s}`);
    for (const z of WIKI_ZODIAC_IDS) slugs.push(`/wiki/2027-zodiac-${z}`);
    for (const m of WIKI_MBTI_CODES) {
        for (const s of WIKI_STEM_IDS) slugs.push(`/wiki/mbti-${m}-${s}`);
    }
    for (let i = 0; i < WIKI_STEM_IDS.length; i++) {
        for (let j = i; j < WIKI_STEM_IDS.length; j++) {
            slugs.push(`/wiki/compat-${WIKI_STEM_IDS[i]}-${WIKI_STEM_IDS[j]}`);
        }
    }
    return slugs;
}

async function generateSitemap() {
    console.log('Generating dynamic sitemap...');
    const today = new Date().toISOString().split('T')[0];

    const staticPages = [
        { path: '', priority: '1.0', freq: 'daily' },
        { path: '/mate', priority: '0.9', freq: 'weekly' },
        { path: '/premium', priority: '0.9', freq: 'weekly' },
        { path: '/premium/apply', priority: '0.8', freq: 'weekly' },
        { path: '/wiki', priority: '0.9', freq: 'weekly' },
        { path: '/myluck', priority: '0.8', freq: 'daily' },
        { path: '/relationship', priority: '0.8', freq: 'weekly' },
        { path: '/gold', priority: '0.8', freq: 'weekly' },
        { path: '/pricing', priority: '0.8', freq: 'weekly' },
        { path: '/fortune', priority: '0.7', freq: 'weekly' },
        { path: '/reviews', priority: '0.7', freq: 'weekly' },
        { path: '/zh', priority: '0.8', freq: 'weekly' },
        { path: '/zh/premium', priority: '0.8', freq: 'weekly' },
        { path: '/support', priority: '0.6', freq: 'monthly' },
        { path: '/terms', priority: '0.4', freq: 'monthly' },
        { path: '/privacy', priority: '0.4', freq: 'monthly' }
    ];

    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
    xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';

    // Static core pages
    staticPages.forEach(({ path, priority, freq }) => {
        xml += `  <url>\n`;
        xml += `    <loc>${DOMAIN}${path}</loc>\n`;
        xml += `    <lastmod>${today}</lastmod>\n`;
        xml += `    <changefreq>${freq}</changefreq>\n`;
        xml += `    <priority>${priority}</priority>\n`;
        xml += `  </url>\n`;
    });

    // Programmatic SEO wiki pages (237 URLs)
    const wikiSlugs = buildWikiSlugs();
    wikiSlugs.forEach((slugPath) => {
        xml += `  <url>\n`;
        xml += `    <loc>${DOMAIN}${slugPath}</loc>\n`;
        xml += `    <lastmod>${today}</lastmod>\n`;
        xml += `    <changefreq>monthly</changefreq>\n`;
        xml += `    <priority>0.7</priority>\n`;
        xml += `  </url>\n`;
    });

    // Community posts
    let postCount = 0;
    try {
        const { data: posts, error } = await supabase
            .from('posts')
            .select('id, created_at')
            .order('created_at', { ascending: false });

        if (!error && Array.isArray(posts)) {
            postCount = posts.length;
            posts.forEach((post) => {
                xml += `  <url>\n`;
                xml += `    <loc>${DOMAIN}/community/post/${post.id}</loc>\n`;
                xml += `    <lastmod>${new Date(post.created_at).toISOString().split('T')[0]}</lastmod>\n`;
                xml += `    <changefreq>monthly</changefreq>\n`;
                xml += `    <priority>0.6</priority>\n`;
                xml += `  </url>\n`;
            });
        }
    } catch (err) {
        console.warn('Skipping posts fetch:', err.message);
    }

    xml += '</urlset>\n';

    fs.writeFileSync('./public/sitemap.xml', xml);
    console.log(
        `Sitemap generated: ${staticPages.length} static + ${wikiSlugs.length} wiki + ${postCount} posts = ${staticPages.length + wikiSlugs.length + postCount} URLs.`
    );
}

generateSitemap();
