(function () {
  // 1. Theme toggle (persisted in localStorage)
  const root = document.documentElement;
  const savedTheme = localStorage.getItem('tech-digest-theme');
  if (savedTheme === 'light' || savedTheme === 'dark') {
    root.setAttribute('data-theme', savedTheme);
  }

  const toggleBtn = document.getElementById('theme-toggle');
  function isDark() {
    const explicit = root.getAttribute('data-theme');
    if (explicit) return explicit === 'dark';
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  function syncToggleLabel() {
    if (!toggleBtn) return;
    const dark = isDark();
    toggleBtn.textContent = dark ? '浅色' : '深色';
    toggleBtn.setAttribute('aria-label', dark ? '切换到浅色模式' : '切换到深色模式');
  }
  syncToggleLabel();
  if (toggleBtn) {
    toggleBtn.addEventListener('click', function () {
      const next = isDark() ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      localStorage.setItem('tech-digest-theme', next);
      syncToggleLabel();
    });
  }

  // 2. Search (index pages)
  const input = document.getElementById('search-input');
  const results = document.getElementById('search-results');

  if (input && results) {
    const basePath = input.getAttribute('data-base') || '';
    let index = null;
    let loading = null;
    let activeIdx = -1;

    function ensureIndex() {
      if (index) return Promise.resolve(index);
      if (!loading) {
        loading = fetch(basePath + 'search-index.json')
          .then((resp) => resp.json())
          .then((data) => {
            index = data;
            return index;
          });
      }
      return loading;
    }

    input.addEventListener('focus', function () {
      ensureIndex();
    });

    function updateActive() {
      const items = results.querySelectorAll('li:not(.search-empty)');
      items.forEach((li, i) => li.classList.toggle('active', i === activeIdx));
      if (activeIdx >= 0 && items[activeIdx]) {
        items[activeIdx].scrollIntoView({ block: 'nearest' });
      }
    }

    function closeResults() {
      results.style.display = 'none';
      activeIdx = -1;
    }

    // "/" shortcut to focus search
    document.addEventListener('keydown', function (e) {
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        document.activeElement !== input &&
        !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)
      ) {
        e.preventDefault();
        input.focus();
      }
    });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeResults();
        input.blur();
        return;
      }
      const items = results.querySelectorAll('li:not(.search-empty)');
      if (!items.length) return;

      if (e.key === 'ArrowDown' || (e.ctrlKey && e.code === 'KeyN')) {
        e.preventDefault();
        activeIdx = (activeIdx + 1) % items.length;
        updateActive();
      } else if (e.key === 'ArrowUp' || (e.ctrlKey && e.code === 'KeyP')) {
        e.preventDefault();
        activeIdx = (activeIdx - 1 + items.length) % items.length;
        updateActive();
      } else if (e.key === 'Enter' && activeIdx >= 0) {
        e.preventDefault();
        const link = items[activeIdx].querySelector('a');
        if (link) link.click();
      }
    });

    input.addEventListener('input', async function () {
      activeIdx = -1;
      const query = this.value.trim().toLowerCase();
      if (!query) {
        results.innerHTML = '';
        closeResults();
        return;
      }

      const data = await ensureIndex();
      // Check if input changed while awaiting fetch
      if (this.value.trim().toLowerCase() !== query) return;

      const keywords = query.split(/\s+/).filter(Boolean);
      const matches = data
        .filter((item) => {
          const title = item.t.toLowerCase();
          return keywords.every((kw) => title.includes(kw));
        })
        .slice(0, 20);

      if (matches.length === 0) {
        results.innerHTML = '<li class="search-empty">未找到匹配帖子</li>';
      } else {
        results.innerHTML = matches
          .map(
            (m) =>
              '<li><a href="' +
              basePath +
              m.d +
              '#post-' +
              m.i +
              '"><span>' +
              highlightText(m.t, keywords) +
              '</span><span class="search-date">' +
              m.d +
              '</span></a></li>'
          )
          .join('');
      }
      results.style.display = 'block';
    });

    document.addEventListener('click', function (e) {
      if (!e.target.closest('.search-box')) {
        closeResults();
      }
    });
  }

  // 3. TOC scroll spy (day pages)
  const tocLinks = document.querySelectorAll('.toc a[href^="#post-"]');
  if (tocLinks.length > 0 && 'IntersectionObserver' in window) {
    const linkMap = new Map();
    tocLinks.forEach((a) => linkMap.set(a.getAttribute('href').slice(1), a));

    let currentId = null;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            if (id !== currentId) {
              if (currentId && linkMap.has(currentId)) {
                linkMap.get(currentId).classList.remove('active');
              }
              currentId = id;
              const activeLink = linkMap.get(id);
              if (activeLink) {
                activeLink.classList.add('active');
                activeLink.scrollIntoView({ block: 'nearest' });
              }
            }
          }
        }
      },
      { rootMargin: '-80px 0px -70% 0px', threshold: 0 }
    );

    document.querySelectorAll('article.post[id^="post-"]').forEach((el) => {
      observer.observe(el);
    });
  }

  // 4. Reading progress bar (day pages)
  const progressBar = document.querySelector('.read-progress');
  if (progressBar) {
    let ticking = false;
    function updateProgress() {
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      const ratio = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;
      progressBar.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
      ticking = false;
    }
    window.addEventListener(
      'scroll',
      function () {
        if (!ticking) {
          window.requestAnimationFrame(updateProgress);
          ticking = true;
        }
      },
      { passive: true }
    );
    updateProgress();
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function highlightText(text, keywords) {
    let safe = escapeHtml(text);
    for (const kw of keywords) {
      const escapedKw = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      safe = safe.replace(new RegExp('(' + escapedKw + ')', 'gi'), '<mark>$1</mark>');
    }
    return safe;
  }
})();
