const ejs = require("ejs");
const fs = require("fs");
const { Console } = require("console");
const hn = require("./hacker-news/mail");
const v2ex = require("./v2ex/mail");
const { write_day_posts } = require("./v2ex/storage");
const juice = require("juice");
const moment = require("moment");
const { argv } = require("yargs");

const github_sha = process.env.GITHUB_SHA || "main";
const github_repo = process.env.GITHUB_REPOSITORY || "jiacai2050/tech-digest";
const file_opts = { encoding: "utf8", flags: "w" };

async function main() {
  const html_file = argv.htmloutput || "html-part.html";
  const text_file = argv.textoutput || "text-part.txt";
  const github_file = argv.issueoutput || "github-issue.md";
  const telegram_file = argv.telegramoutput || "telegram-bot.md";
  const telegraph_file = argv.telegraphoutput || "telegraph.md";
  let day = argv.day || moment().add(-1, "d").startOf("day");
  if (typeof day === "number") {
    day = moment(day + "").startOf("day");
  }
  // [start_ts, end_ts)
  const day_str = day.format("YYYY-MM-DD");
  const start_ts = day.unix();
  const end_ts = day.add(1, "d").unix();
  console.log(html_file, start_ts, end_ts);

  const html_writer = new Console(fs.createWriteStream(html_file, file_opts));
  const text_writer = new Console(fs.createWriteStream(text_file, file_opts));
  const github_writer = new Console(
    fs.createWriteStream(github_file, file_opts),
  );
  const telegram_writer = new Console(
    fs.createWriteStream(telegram_file, file_opts),
  );
  const telegraph_writer = new Console(
    fs.createWriteStream(telegraph_file, file_opts),
  );

  let hn_posts = [];
  let titles = [];
  const hn_local_file = getHNFilePath(day_str);
  const hn_file_exists = fs.existsSync(hn_local_file);
  try {
    if (hn_file_exists) {
      console.log(`Load hn posts from local file: ${hn_local_file}`);
      const data = fs.readFileSync(hn_local_file, { encoding: "utf8" });
      hn_posts = JSON.parse(data);
      for (let post of hn_posts) {
        hn.add_extra_fields(post);
      }
    } else {
      hn_posts = await hn.fetch_post(start_ts, end_ts);
    }
  } catch (e) {
    console.log(`fetch hn post failed: ${e}`);
  }
  for (let post of hn_posts.slice(0, 1)) {
    titles.push(post.title.replaceAll('"', ""));
  }

  let v2ex_posts = [];
  try {
    v2ex_posts = await v2ex.fetch_post(start_ts, end_ts);
    write_day_posts(day_str, v2ex_posts);
  } catch (e) {
    console.log(`fetch v2ex post failed: ${e}`);
  }

  for (let [tmpl_file, writer] of [
    ["html_mail.ejs", html_writer],
    ["text_mail.ejs", text_writer],
    ["issue.ejs", github_writer],
    ["telegram.ejs", telegram_writer],
    ["telegraph.ejs", telegraph_writer],
  ]) {
    let tmpl = fs.readFileSync(
      `${__dirname}/../public/${tmpl_file}`,
      file_opts,
    );
    let body = ejs.render(
      tmpl,
      {
        hn_posts: hn_posts,
        v2ex_posts: v2ex_posts,
        github_sha: github_sha,
        github_repo: github_repo,
        data_time: day_str,
        title: titles.join(" — "),
        format_time: (timestamp) => moment(timestamp * 1000).format("HH:mm:ss"),
      },
      { views: [`${__dirname}/../public`] },
    );
    writer.log(juice(body));
  }

  if (hn_file_exists) {
    console.log(
      `Skip save hn posts to local file, file exists: ${hn_local_file}`,
    );
    return;
  }
  try {
    const f = getHNFilePath(day_str);
    saveHNToFile(f, hn_posts);
  } catch (e) {
    console.error(`save hn post failed: ${e}`);
  }
}

if (require.main === module) {
  main();
}

function getHNFilePath(day_str) {
  return `${__dirname}/../data/${day_str}.json`;
}

function saveHNToFile(filepath, posts) {
  console.log(
    `Write hn post to local file: ${filepath}; total ${posts.length} posts`,
  );
  for (let post of posts) {
    for (const field of [
      "summary_html",
      "created",
      "hostname",
      "kids",
      "createdAt",
      "updatedAt",
      "objectId",
    ]) {
      delete post[field];
    }
  }
  fs.writeFileSync(filepath, JSON.stringify(posts));
}
