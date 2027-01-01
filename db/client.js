const { createClient } = require("@libsql/client");
const fs = require("fs");
const path = require("path");

const client = createClient({
  url: process.env.TURSO_DB_URL || "file:./tech-digest.db",
  authToken: process.env.TURSO_TOKEN,
});

let initPromise = null;

function initDatabase() {
  if (!initPromise) {
    initPromise = (async () => {
      const schemaPath = path.join(__dirname, "..", "schema.sql");
      const sqls = fs
        .readFileSync(schemaPath, "utf8")
        .split(";")
        .map((sql) => sql.trim())
        .filter((sql) => sql.length > 0);
      await client.batch(sqls, "write");
    })();
  }
  return initPromise;
}

async function upsertHNPosts(posts) {
  await initDatabase();
  const sql = `
    INSERT INTO hn_posts (id, time, type, descendants, title, score, url, by, text, summary)
    VALUES               (?,  ?,    ?,    ?,           ?,     ?,     ?,   ?,  ?,    ?)
    ON CONFLICT(id) DO UPDATE SET
      time = excluded.time,
      type = excluded.type,
      descendants = excluded.descendants,
      title = excluded.title,
      score = excluded.score,
      url = excluded.url,
      by = excluded.by,
      text = excluded.text,
      summary = COALESCE(NULLIF(excluded.summary, ''), hn_posts.summary)
  `;
  for (const post of posts) {
    try {
      const params = [
        post.id,
        post.time || 0,
        post.type || "",
        post.descendants || 0,
        post.title || "",
        post.score || 0,
        post.url || "",
        post.by || "",
        post.text || "",
        post.summary || "",
      ];
      await client.execute({ sql, args: params });
      console.log(`id=${post.id}, title=${post.title}`);
    } catch (e) {
      console.error(`Failed to save hn post id=${post.id}: ${e.message}`);
    }
  }
}

async function queryHNPosts(startTs, endTs, limit = 50) {
  await initDatabase();
  const sql = `
    SELECT id, time, type, descendants, title, score, url, by, text, summary
    FROM hn_posts
    WHERE time >= ? AND time < ?
    ORDER BY score DESC
    LIMIT ?
  `;
  const result = await client.execute({
    sql,
    args: [startTs, endTs, limit],
  });
  return result.rows.map((row) => {
    const post = {
      id: row.id,
      time: row.time,
      type: row.type,
      descendants: row.descendants,
      title: row.title,
      score: row.score,
      url: row.url,
      by: row.by,
    };
    if (row.text) {
      post.text = row.text;
    }
    if (row.summary) {
      post.summary = row.summary;
    }
    return post;
  });
}

async function upsertV2exPosts(posts) {
  await initDatabase();
  const sql = `
    INSERT INTO v2ex_posts (id, url, title, description, replies, created, node, node_url, node_image, author, author_url, author_image)
    VALUES                 (?,  ?,   ?,     ?,           ?,       ?,       ?,    ?,        ?,          ?,      ?,          ?)
    ON CONFLICT(id) DO UPDATE SET
      url = excluded.url,
      title = excluded.title,
      description = excluded.description,
      replies = excluded.replies,
      created = excluded.created,
      node = excluded.node,
      node_url = excluded.node_url,
      node_image = excluded.node_image,
      author = excluded.author,
      author_url = excluded.author_url,
      author_image = excluded.author_image
  `;
  for (const post of posts) {
    try {
      console.log(`begin save ${post.id}-${post.title}`);
      const node = post.node || {};
      const member = post.member || {};
      const params = [
        post.id,
        post.url || "",
        post.title || "",
        post.content_rendered || "",
        post.replies || 0,
        post.created || 0,
        node.title || "",
        node.url || "",
        node.avatar_mini || "",
        member.username || "",
        member.url || "",
        member.avatar_mini || "",
      ];
      await client.execute({ sql, args: params });
      console.log(`done save ${post.id}-${post.title}`);
    } catch (e) {
      console.error(`Failed to save v2ex post id=${post.id}: ${e.message}`);
    }
  }
}

async function queryV2exPosts(startTs, endTs, limit = 1000) {
  await initDatabase();
  const sql = `
    SELECT id, url, title, description, replies, created, node, node_url, node_image, author, author_url, author_image
    FROM v2ex_posts
    WHERE created >= ? AND created < ?
    ORDER BY replies DESC
    LIMIT ?
  `;
  const result = await client.execute({
    sql,
    args: [startTs, endTs, limit],
  });
  return result.rows.map((row) => ({
    id: row.id,
    node: row.node,
    node_url: row.node_url,
    node_image: row.node_image,
    description: row.description,
    url: row.url,
    replies: row.replies,
    // created_ts is used for date grouping, sorting, and display formatting.
    created_ts: row.created,
    title: row.title,
    author: row.author,
    author_url: row.author_url,
    author_image: row.author_image,
  }));
}

module.exports = {
  client,
  initDatabase,
  upsertHNPosts,
  queryHNPosts,
  upsertV2exPosts,
  queryV2exPosts,
};
