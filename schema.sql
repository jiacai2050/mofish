CREATE TABLE IF NOT EXISTS hn_links (
  id integer PRIMARY KEY AUTOINCREMENT,
  post_date integer UNIQUE,
  github string,
  telegraph string,
  telegraph_v2ex string
);


-- https://github.com/HackerNews/API#items
CREATE TABLE if NOT EXISTS hn_posts (
  auto_id integer PRIMARY KEY AUTOINCREMENT,
  id integer UNIQUE,  -- hn post id
  time integer,
  type string,
  descendants integer,
  title string,
  score integer,
  url string,
  by string,
  text string, -- The comment, story or poll text. HTML.
  summary string
);

CREATE INDEX IF NOT EXISTS idx_hn_posts_time ON hn_posts(time);

CREATE TABLE IF NOT EXISTS v2ex_posts (
  auto_id integer PRIMARY KEY AUTOINCREMENT,
  id integer UNIQUE,
  url string,
  title string,
  description string,
  replies integer,
  created integer,
  node string,
  node_url string,
  node_image string,
  author string,
  author_url string,
  author_image string
);

CREATE INDEX IF NOT EXISTS idx_v2ex_posts_created ON v2ex_posts(created);
