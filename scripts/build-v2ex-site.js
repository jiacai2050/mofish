const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const moment = require('moment');

const TEMPLATE_DIR = path.join(__dirname, '..', 'templates', 'v2ex');
const DATA_DIR = path.join(__dirname, '..', 'data', 'v2ex');
const DIST_DIR = path.join(__dirname, '..', 'dist', 'v2ex');
const SITE_URL = 'https://news.liujiacai.net/v2ex';

// Non-technical / lifestyle / promotion V2EX node slugs
const LIFE_NODE_SLUGS = new Set([
  'life', 'career', 'random', 'libido', 'promotions', 'deals', 'all4all',
  'car', 'invest', 'games', 'lol', 'fit', 'photograph', 'travel', 'food',
  'movie', 'music', 'tv', 'sports', 'pet', 'love', 'chamber', 'water',
  'house', 'marriage', 'baby', 'beijing', 'shanghai', 'hangzhou',
  'shenzhen', 'guangzhou', 'chengdu', 'wuhan', 'nanjing', 'suzhou',
  'xian', 'chongqing', 'changsha', 'tianjin', 'overseas', 'immigration',
  'visa', 'creditcard', 'exchange', 'afterdark', 'flamewar', 'complaints',
]);

function classifyV2exPost(post) {
  const slug = post.node_url ? post.node_url.split('/').filter(Boolean).pop() : '';
  return LIFE_NODE_SLUGS.has(slug) ? 'life' : 'tech';
}

function enrichV2exPosts(posts) {
  return (posts || []).map((post) => {
    const category = classifyV2exPost(post);
    const plain = post.description
      ? post.description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      : '';
    const summaryPreview = plain
      ? (plain.length > 140 ? plain.slice(0, 140).trim() + '…' : plain)
      : null;
    return {
      ...post,
      category,
      summaryPreview,
      hasLongSummary: plain.length > 160,
    };
  });
}

function main() {
  write_site();
}

function write_site() {
  if (!fs.existsSync(DIST_DIR)) {
    fs.mkdirSync(DIST_DIR, { recursive: true });
  }

  const indexTemplate = fs.readFileSync(path.join(TEMPLATE_DIR, 'index.ejs'), 'utf-8');
  const dayTemplate = fs.readFileSync(path.join(TEMPLATE_DIR, 'day.ejs'), 'utf-8');
  const dates = get_dates();
  const dayMap = new Map(dates.map((date) => [date, read_day_posts(date)]));
  const format_time = (timestamp) => moment(timestamp * 1000).format('HH:mm:ss');
  const months = build_months(dates, dayMap);

  const yearMap = new Map();
  for (const m of months) {
    const year = m.label.slice(0, 4);
    if (!yearMap.has(year)) {
      yearMap.set(year, []);
    }
    yearMap.get(year).push(m);
  }
  const allYears = Array.from(yearMap.keys()).sort((a, b) => b.localeCompare(a));
  const latestYear = allYears[0] || String(new Date().getFullYear());

  fs.copyFileSync(path.join(__dirname, '..', 'templates', 'style.css'), path.join(DIST_DIR, 'style.css'));
  fs.copyFileSync(path.join(__dirname, '..', 'templates', 'search.js'), path.join(DIST_DIR, 'search.js'));

  const nonEmptyDates = dates.filter((d) => (dayMap.get(d) || []).length > 0);
  const latestDate = nonEmptyDates[nonEmptyDates.length - 1] || dates[dates.length - 1];

  let latestDayRenderData = null;
  for (let i = 0; i < dates.length; i++) {
    const date = dates[i];
    const prev = i > 0 ? dates[i - 1] : null;
    const next = i < dates.length - 1 ? dates[i + 1] : null;
    const enriched = enrichV2exPosts(dayMap.get(date));
    const techCount = enriched.filter((p) => p.category === 'tech').length;
    const lifeCount = enriched.length - techCount;

    const dayHtml = ejs.render(dayTemplate, {
      date,
      posts: enriched,
      techCount,
      lifeCount,
      format_time,
      prev,
      next,
      isHome: false,
      basePath: '../',
      siteUrl: SITE_URL,
    });
    const dayDir = path.join(DIST_DIR, date);
    if (!fs.existsSync(dayDir)) fs.mkdirSync(dayDir, { recursive: true });
    fs.writeFileSync(path.join(dayDir, 'index.html'), dayHtml);

    if (date === latestDate) {
      latestDayRenderData = { date, posts: enriched, techCount, lifeCount, prev, next };
    }
  }

  // Homepage directly renders the latest non-empty V2EX day
  if (latestDayRenderData) {
    const homeHtml = ejs.render(dayTemplate, {
      ...latestDayRenderData,
      format_time,
      isHome: true,
      basePath: '',
      siteUrl: SITE_URL,
    });
    fs.writeFileSync(path.join(DIST_DIR, 'index.html'), homeHtml);
    console.log(`Generated v2ex/index.html (latest day: ${latestDate})`);
  }

  // Render V2EX archives at v2ex/archives/index.html and v2ex/archives/{year}/index.html
  const archivesRootDir = path.join(DIST_DIR, 'archives');
  if (!fs.existsSync(archivesRootDir)) fs.mkdirSync(archivesRootDir, { recursive: true });

  const latestArchiveHtml = ejs.render(indexTemplate, {
    months: yearMap.get(latestYear) || [],
    currentYear: latestYear,
    latestYear,
    allYears,
    isArchive: true,
    basePath: '../',
    siteUrl: SITE_URL,
  });
  fs.writeFileSync(path.join(archivesRootDir, 'index.html'), latestArchiveHtml);
  console.log(`Generated v2ex/archives/index.html (${latestYear})`);

  for (const year of allYears) {
    const archiveHtml = ejs.render(indexTemplate, {
      months: yearMap.get(year) || [],
      currentYear: year,
      latestYear,
      allYears,
      isArchive: true,
      basePath: '../../',
      siteUrl: SITE_URL,
    });
    const archiveDir = path.join(DIST_DIR, 'archives', year);
    if (!fs.existsSync(archiveDir)) fs.mkdirSync(archiveDir, { recursive: true });
    fs.writeFileSync(path.join(archiveDir, 'index.html'), archiveHtml);
  }

  const searchIndex = [];
  for (const date of dates.slice().reverse()) {
    dayMap.get(date).forEach((post, idx) => {
      const entry = { t: post.title, d: date, i: idx };
      if (post.node) entry.h = post.node;
      searchIndex.push(entry);
    });
  }
  fs.writeFileSync(path.join(DIST_DIR, 'search-index.json'), JSON.stringify(searchIndex));
  console.log(`Generated v2ex search-index.json (${searchIndex.length} entries)`);

  const recentDates = nonEmptyDates.slice().reverse().slice(0, 60);
  const feedUpdated = recentDates.length > 0 ? recentDates[0] + 'T00:00:00Z' : new Date().toISOString();
  let feed = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Tech Digest · V2EX 每日热帖</title>
  <link href="${SITE_URL}/feed.xml" rel="self"/>
  <link href="${SITE_URL}"/>
  <id>${SITE_URL}/</id>
  <updated>${feedUpdated}</updated>
`;

  for (const date of recentDates) {
    const dayPosts = dayMap.get(date);
    const content = dayPosts.map((p, i) => {
      const href = p.url || `https://www.v2ex.com/t/${p.id}`;
      const title = `<h3>${i + 1}. <a href="${escapeXml(href)}">${escapeXml(p.title)}</a></h3>`;
      const meta = `<p><em>${p.replies || 0} replies${p.author ? ' | by ' + escapeXml(p.author) : ''}${p.node ? ' | in ' + escapeXml(p.node) : ''}</em></p>`;
      const description = p.description || '';
      return title + meta + description + '<hr>';
    }).join('\n');

    feed += `  <entry>
    <title>${escapeXml(date + ' - ' + dayPosts[0].title)}</title>
    <link href="${SITE_URL}/${date}"/>
    <id>${SITE_URL}/${date}</id>
    <updated>${date}T00:00:00Z</updated>
    <content type="html"><![CDATA[${content}]]></content>
  </entry>
`;
  }

  feed += '</feed>\n';
  fs.writeFileSync(path.join(DIST_DIR, 'feed.xml'), feed);
  console.log('Generated v2ex feed.xml');
  console.log(`Generated ${dates.length} V2EX daily pages`);
}

function get_dates() {
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs.readdirSync(DATA_DIR)
    .filter((file) => /^\d{4}-\d{2}-\d{2}\.json$/.test(file))
    .map((file) => file.replace('.json', ''))
    .sort((a, b) => a.localeCompare(b));
}

function read_day_posts(date) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, date + '.json'), 'utf-8'));
}

function build_months(dates, dayMap) {
  const monthMap = new Map();

  for (const date of dates) {
    const month = date.slice(0, 7);
    if (!monthMap.has(month)) {
      monthMap.set(month, []);
    }
    const dayPosts = dayMap.get(date) || [];
    const top1 = dayPosts.length > 0 ? dayPosts[0].title : '';
    monthMap.get(month).push({ date, count: dayPosts.length, top1 });
  }

  return Array.from(monthMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, days]) => ({ label: key, days: days.sort((a, b) => b.date.localeCompare(a.date)) }));
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

if (require.main === module) {
  main();
}

module.exports = { get_dates, read_day_posts, write_site };
