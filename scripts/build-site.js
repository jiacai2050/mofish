const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const { marked } = require('marked');

const DATA_DIR = path.join(__dirname, '..', 'data');
const TEMPLATE_DIR = path.join(__dirname, '..', 'templates');
const DIST_DIR = path.join(__dirname, '..', 'dist');
const SITE_URL = 'https://news.liujiacai.net';
const WEEKLY_LIMIT = 20;

function main() {
  if (!fs.existsSync(DIST_DIR)) {
    fs.mkdirSync(DIST_DIR, { recursive: true });
  }

  const files = fs.readdirSync(DATA_DIR)
    .filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort();

  const dates = files.map(f => f.replace('.json', ''));

  // Read each day's JSON once
  const dayDataMap = new Map();
  for (const date of dates) {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, date + '.json'), 'utf-8'));
    dayDataMap.set(date, raw);
  }

  const indexTemplate = fs.readFileSync(path.join(TEMPLATE_DIR, 'index.ejs'), 'utf-8');
  const dayTemplate = fs.readFileSync(path.join(TEMPLATE_DIR, 'day.ejs'), 'utf-8');
  const weeklyTemplate = fs.readFileSync(path.join(TEMPLATE_DIR, 'weekly.ejs'), 'utf-8');
  const aboutTemplate = fs.readFileSync(path.join(TEMPLATE_DIR, 'about.ejs'), 'utf-8');

  // Group dates by month for archive pages
  const monthMap = new Map();
  for (const date of dates) {
    const month = date.slice(0, 7); // YYYY-MM
    if (!monthMap.has(month)) {
      monthMap.set(month, []);
    }
    const data = dayDataMap.get(date);
    const top1 = data.length > 0 ? data[0].title : '';
    monthMap.get(month).push({ date, count: data.length, top1 });
  }

  const months = Array.from(monthMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, days]) => ({ label: key, days: days.sort((a, b) => b.date.localeCompare(a.date)) }));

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

  fs.copyFileSync(path.join(TEMPLATE_DIR, 'style.css'), path.join(DIST_DIR, 'style.css'));
  fs.copyFileSync(path.join(TEMPLATE_DIR, 'search.js'), path.join(DIST_DIR, 'search.js'));
  fs.writeFileSync(path.join(DIST_DIR, 'CNAME'), 'news.liujiacai.net\n');

  // Find latest non-empty date for homepage
  const nonEmptyDates = dates.filter(d => (dayDataMap.get(d) || []).length > 0);
  const latestDate = nonEmptyDates[nonEmptyDates.length - 1] || dates[dates.length - 1];

  // Generate daily pages
  let latestDayRenderData = null;
  for (let i = 0; i < dates.length; i++) {
    const date = dates[i];
    const prev = i > 0 ? dates[i - 1] : null;
    const next = i < dates.length - 1 ? dates[i + 1] : null;

    const postsWithHtml = enrichPosts(dayDataMap.get(date));

    const dayHtml = ejs.render(dayTemplate, {
      date,
      posts: postsWithHtml,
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
      latestDayRenderData = { date, posts: postsWithHtml, prev, next };
    }
  }

  // Homepage directly renders the latest non-empty day
  if (latestDayRenderData) {
    const homeHtml = ejs.render(dayTemplate, {
      ...latestDayRenderData,
      isHome: true,
      basePath: '',
      siteUrl: SITE_URL,
    });
    fs.writeFileSync(path.join(DIST_DIR, 'index.html'), homeHtml);
    console.log(`Generated index.html (latest day: ${latestDate})`);
  }

  // Render archive index at archives/index.html (latest year) and archives/{year}/index.html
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
  console.log(`Generated archives/index.html (${latestYear})`);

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
  console.log(`Generated ${allYears.length} year archive pages`);

  // Generate Weekly Digest pages & weekly Atom feed
  const weeks = buildWeeks(dates, dayDataMap);
  const weeklyRootDir = path.join(DIST_DIR, 'weekly');
  if (!fs.existsSync(weeklyRootDir)) fs.mkdirSync(weeklyRootDir, { recursive: true });

  for (let i = 0; i < weeks.length; i++) {
    const week = weeks[i];
    const prev = i < weeks.length - 1 ? weeks[i + 1].key : null;
    const next = i > 0 ? weeks[i - 1].key : null;
    const enriched = enrichPosts(week.posts);

    const weekHtml = ejs.render(weeklyTemplate, {
      week,
      posts: enriched,
      prev,
      next,
      recentWeeks: weeks.slice(0, 16),
      isLatest: i === 0,
      basePath: '../../',
      siteUrl: SITE_URL,
    });
    const weekDir = path.join(weeklyRootDir, week.key);
    if (!fs.existsSync(weekDir)) fs.mkdirSync(weekDir, { recursive: true });
    fs.writeFileSync(path.join(weekDir, 'index.html'), weekHtml);

    if (i === 0) {
      const latestWeekHtml = ejs.render(weeklyTemplate, {
        week,
        posts: enriched,
        prev,
        next,
        recentWeeks: weeks.slice(0, 16),
        isLatest: true,
        basePath: '../',
        siteUrl: SITE_URL,
      });
      fs.writeFileSync(path.join(weeklyRootDir, 'index.html'), latestWeekHtml);
    }
  }
  writeWeeklyFeed(weeks.slice(0, 26), weeklyRootDir);
  console.log(`Generated ${weeks.length} weekly digest pages + weekly/feed.xml`);

  // Generate search index (newest dates first, popularity order within each day)
  const searchIndex = [];
  for (const date of dates.slice().reverse()) {
    const posts = dayDataMap.get(date);
    posts.forEach((post, idx) => {
      const hostname = safeHostname(post.url);
      const entry = { t: post.title, d: date, i: idx };
      if (hostname) entry.h = hostname;
      searchIndex.push(entry);
    });
  }
  fs.writeFileSync(path.join(DIST_DIR, 'search-index.json'), JSON.stringify(searchIndex));
  console.log(`Generated search-index.json (${searchIndex.length} entries)`);

  // Generate About page at about/index.html
  const aboutDir = path.join(DIST_DIR, 'about');
  if (!fs.existsSync(aboutDir)) fs.mkdirSync(aboutDir, { recursive: true });
  const aboutHtml = ejs.render(aboutTemplate, {
    siteUrl: SITE_URL,
    stats: {
      days: nonEmptyDates.length,
      weeks: weeks.length,
      posts: searchIndex.length,
      firstDate: nonEmptyDates[0] || latestDate || '2024-01-01',
      latestDate: latestDate || '2026-12-31',
    },
  });
  fs.writeFileSync(path.join(aboutDir, 'index.html'), aboutHtml);
  console.log('Generated about/index.html');

  // Generate daily Atom feed (last 60 non-empty days)
  const recentDates = nonEmptyDates.slice().reverse().slice(0, 60);
  const feedUpdated = recentDates.length > 0 ? recentDates[0] + 'T00:00:00Z' : new Date().toISOString();
  let feed = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Tech Digest · 每日精选 Hacker News 热帖摘要</title>
  <link href="${SITE_URL}/feed.xml" rel="self"/>
  <link href="${SITE_URL}"/>
  <id>${SITE_URL}/</id>
  <updated>${feedUpdated}</updated>
`;

  for (const date of recentDates) {
    const posts = dayDataMap.get(date);
    const content = posts.map((p, i) => {
      const postUrl = p.url || `https://news.ycombinator.com/item?id=${p.id}`;
      const title = `<h3>${i + 1}. <a href="${escapeXml(postUrl)}">${escapeXml(p.title)}</a></h3>`;
      const meta = `<p><em>${p.score || 0} points | <a href="https://news.ycombinator.com/item?id=${p.id}">${p.descendants || 0} comments</a>${p.by ? ' | by ' + escapeXml(p.by) : ''}</em></p>`;
      const cleanSummary = getCleanSummary(p.summary, postUrl);
      const summary = cleanSummary ? marked(cleanSummary) : '';
      return title + meta + summary + '<hr>';
    }).join('\n');

    feed += `  <entry>
    <title>${escapeXml(date + ' - ' + posts[0].title)}</title>
    <link href="${SITE_URL}/${date}"/>
    <id>${SITE_URL}/${date}</id>
    <updated>${date}T00:00:00Z</updated>
    <content type="html"><![CDATA[${content}]]></content>
  </entry>
`;
  }

  feed += '</feed>\n';
  fs.writeFileSync(path.join(DIST_DIR, 'feed.xml'), feed);
  console.log('Generated feed.xml');
  console.log(`Generated ${dates.length} daily pages`);
}

function enrichPosts(posts) {
  return (posts || []).map(post => {
    const postUrl = post.url || `https://news.ycombinator.com/item?id=${post.id}`;
    const cleanSummary = getCleanSummary(post.summary, postUrl);
    const summaryHtml = cleanSummary ? marked(cleanSummary) : null;
    const summaryPreview = cleanSummary ? extractPreview(cleanSummary, 140) : null;
    return {
      ...post,
      hostname: safeHostname(post.url),
      summaryHtml,
      summaryPreview,
      hasLongSummary: Boolean(cleanSummary && cleanSummary.length > 160),
    };
  });
}

function getCleanSummary(summary, postUrl) {
  if (!summary || typeof summary !== 'string') return null;
  const trimmed = summary.trim();
  if (!trimmed || trimmed === postUrl) return null;
  return trimmed;
}

function extractPreview(markdown, maxLen) {
  const lines = markdown
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !/^#+\s/.test(l) && !/^\|/.test(l) && !/^```/.test(l) && !/^---+$/.test(l));
  const plain = lines
    .join(' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~>]/g, '')
    .replace(/^[-*+]\s+/g, '')
    .replace(/^\d+\.\s+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return null;
  return plain.length > maxLen ? plain.slice(0, maxLen).trim() + '…' : plain;
}

function safeHostname(url) {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (_) {
    return null;
  }
}

function getIsoWeekKey(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function buildWeeks(dates, dayDataMap) {
  const weekMap = new Map();
  for (const date of dates) {
    const posts = dayDataMap.get(date) || [];
    if (!posts.length) continue;
    const key = getIsoWeekKey(date);
    if (!weekMap.has(key)) {
      weekMap.set(key, { key, startDate: date, endDate: date, totalCount: 0, postById: new Map() });
    }
    const w = weekMap.get(key);
    if (date < w.startDate) w.startDate = date;
    if (date > w.endDate) w.endDate = date;
    w.totalCount += posts.length;
    for (const p of posts) {
      const existing = w.postById.get(p.id);
      if (!existing || (p.score || 0) > (existing.score || 0)) {
        w.postById.set(p.id, { ...p, sourceDate: date });
      }
    }
  }

  return Array.from(weekMap.values())
    .sort((a, b) => b.key.localeCompare(a.key))
    .map(w => ({
      key: w.key,
      startDate: w.startDate,
      endDate: w.endDate,
      totalCount: w.totalCount,
      posts: Array.from(w.postById.values())
        .sort((a, b) => (b.score || 0) - (a.score || 0))
        .slice(0, WEEKLY_LIMIT),
    }));
}

function writeWeeklyFeed(weeks, weeklyRootDir) {
  const feedUpdated = weeks.length > 0 ? weeks[0].endDate + 'T00:00:00Z' : new Date().toISOString();
  let feed = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Tech Digest Weekly · Hacker News 每周精选</title>
  <link href="${SITE_URL}/weekly/feed.xml" rel="self"/>
  <link href="${SITE_URL}/weekly/"/>
  <id>${SITE_URL}/weekly/</id>
  <updated>${feedUpdated}</updated>
`;

  for (const w of weeks) {
    if (!w.posts.length) continue;
    const content = w.posts.map((p, i) => {
      const postUrl = p.url || `https://news.ycombinator.com/item?id=${p.id}`;
      const title = `<h3>${i + 1}. <a href="${escapeXml(postUrl)}">${escapeXml(p.title)}</a></h3>`;
      const meta = `<p><em>▲ ${p.score || 0} | <a href="https://news.ycombinator.com/item?id=${p.id}">${p.descendants || 0} comments</a> | ${w.startDate} ~ ${w.endDate}</em></p>`;
      const cleanSummary = getCleanSummary(p.summary, postUrl);
      const summary = cleanSummary ? marked(cleanSummary) : '';
      return title + meta + summary + '<hr>';
    }).join('\n');

    feed += `  <entry>
    <title>${escapeXml(`${w.key} (${w.startDate} ~ ${w.endDate}) · ${w.posts[0].title}`)}</title>
    <link href="${SITE_URL}/weekly/${w.key}/"/>
    <id>${SITE_URL}/weekly/${w.key}/</id>
    <updated>${w.endDate}T00:00:00Z</updated>
    <content type="html"><![CDATA[${content}]]></content>
  </entry>
`;
  }

  feed += '</feed>\n';
  fs.writeFileSync(path.join(weeklyRootDir, 'feed.xml'), feed);
}

function escapeXml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

main();
