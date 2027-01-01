const { upsertV2exPosts } = require('../../db/client');

const fetch_opts = {
  'timeout': 10 * 1000, // 10s
};

async function save_posts() {
  let posts = await fetch_posts();
  await upsertV2exPosts(posts);
}

async function fetch_posts() {
  let body = await fetch('https://www.v2ex.com/api/topics/hot.json', fetch_opts);
  return await body.json();
}

module.exports = { save_posts, fetch_posts };

if (require.main === module) {
  (async function() {
    try {
      await save_posts();
    } catch (e) {
      console.log(e);
    }
  })();
}
