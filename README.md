# Tech Digest

[![newsletter](https://github.com/jiacai2050/tech-digest/actions/workflows/newsletter.yml/badge.svg)](https://github.com/jiacai2050/tech-digest/actions/workflows/newsletter.yml) [![v2ex-fetch](https://github.com/jiacai2050/tech-digest/actions/workflows/v2ex-fetch.yml/badge.svg)](https://github.com/jiacai2050/tech-digest/actions/workflows/v2ex-fetch.yml)
[![hackernews-fetch](https://github.com/jiacai2050/tech-digest/actions/workflows/hackernews-fetch.yml/badge.svg)](https://github.com/jiacai2050/tech-digest/actions/workflows/hackernews-fetch.yml)
[![pages](https://github.com/jiacai2050/tech-digest/actions/workflows/pages.yml/badge.svg)](https://github.com/jiacai2050/tech-digest/actions/workflows/pages.yml)

> 每日精选技术社区热帖与 AI 摘要，高效追踪前沿动态。

## 介绍

Tech Digest 是一个收集和整理互联网社区热门帖子的项目，旨在帮助用户快速了解各大社区的最新动态和热门话题。通过自动化脚本定期抓取 V2EX 和 Hacker News 等社区的热门帖子，并将其整理成易于阅读的格式，方便用户浏览和获取信息。

## 功能

- 定期抓取 V2EX 和 Hacker News 的热门帖子。
- 热帖支持 AI 总结，帮助用户快速了解帖子的核心内容。
- 支持多种订阅方式，包括 [GitHub issues](https://github.com/jiacai2050/tech-digest/labels/posts)、[Telegram](https://t.me/+XVM4rZ_fH5xkZjhl)、[Discord](https://discord.gg/AuvBvp5zgJ) 和 [Google Groups](https://groups.google.com/g/mo-fish)。

## 网站

在线浏览：http://news.liujiacai.net

- 首页默认展示当年按月归档，每天显示 Top1 热帖标题与篇数，往年归档位于 `/archives/{year}`
- 支持全站历史标题搜索（按日期倒序）、深色/浅色主题切换
- 点击日期查看当天所有热帖及 AI 摘要，支持右侧目录跳转与滚动高亮
- 支持 [RSS 订阅](http://news.liujiacai.net/feed.xml)
- V2EX 站点同步生成，路径为 http://news.liujiacai.net/v2ex

## 数据源

- https://hacker-news.firebaseio.com/v0/topstories.json
- https://hacker-news.firebaseio.com/v0/beststories.json
- https://www.v2ex.com/api/topics/hot.json

## 工作流程

整体采用 **Turso（libSQL / SQLite）+ Git 仓库 JSON 归档** 的数据链路：

```text
[定时抓取]
  HN API (每 12h)  ──► actions/hacker-news/fetch.js ──► Turso (hn_posts)
  V2EX API (每 4h) ──► actions/v2ex/fetch.js        ──► Turso (v2ex_posts)
                                                             │
[每日汇总：00:02 UTC]                                         ▼
  newsletter.yml ──► actions/newsletter.js ◄── 读取昨日数据 + 调 AI 生成 HN 摘要
                         │
                         ├─► 落盘 data/YYYY-MM-DD.json & data/v2ex/YYYY-MM-DD.json ──► git push
                         ├─► 渲染并分发：GitHub Issue / Telegraph + Telegram / 邮件
                         └─► db/turso.js ──► 回写 Turso (hn_links + 带 summary 的 hn_posts)
                                                             │
[静态站部署：newsletter 完成后自动触发]                        ▼
  pages.yml ──► build-site.js & build-v2ex-site.js (只读 data/) ──► dist/ ──► GitHub Pages
```

1. **定时抓取**：`hackernews-fetch.yml`（每 12 小时）与 `v2ex-fetch.yml`（每 4 小时）抓取最新热帖，通过 `db/client.js` upsert 到 Turso 的 `hn_posts` 和 `v2ex_posts` 表（未配置 `TURSO_DB_URL` 时默认使用本地 `tech-digest.db`）。
2. **每日汇总与分发**：`newsletter.yml` 每天 `00:02 UTC` 运行 `actions/newsletter.js`，从 Turso 查询昨日数据并生成 HN 的 AI 摘要，写入 `data/` 并推送回仓库；随后发布 GitHub Issue、Telegraph / Telegram、邮件，最后运行 `db/turso.js` 将链接和带摘要的帖子回写 Turso。
3. **静态站构建**：`pages.yml` 在 `newsletter` 完成后自动触发，仅读取 `data/` 目录构建 HN 和 V2EX 静态站并部署到 GitHub Pages。
4. **历史补跑**：可通过手动触发 `update-news.yml`（`actions/update-news.js`）为指定日期补拉数据或重新生成摘要。

## License

[MIT](./LICENSE)
