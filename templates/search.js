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

  // 2. Shared Search Index Loader
  const indexCache = new Map();
  function loadSearchIndex(basePath) {
    if (!indexCache.has(basePath)) {
      indexCache.set(
        basePath,
        fetch(basePath + 'search-index.json').then((resp) => resp.json())
      );
    }
    return indexCache.get(basePath);
  }

  function escapeHtml(str) {
    return String(str)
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

  function bindSearchWidget(input, results, options) {
    const basePath = input.getAttribute('data-base') || '';
    let activeIdx = -1;

    function updateActive() {
      const items = results.querySelectorAll('li:not(.search-empty)');
      items.forEach((li, i) => li.classList.toggle('active', i === activeIdx));
      if (activeIdx >= 0 && items[activeIdx]) {
        items[activeIdx].scrollIntoView({ block: 'nearest' });
      }
    }

    function closeResults() {
      if (options && options.isModal) {
        results.innerHTML = '';
      } else {
        results.style.display = 'none';
      }
      activeIdx = -1;
    }

    input.addEventListener('focus', function () {
      loadSearchIndex(basePath);
    });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeResults();
        input.blur();
        if (options && options.onEscape) options.onEscape();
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
        if (!options || !options.isModal) results.style.display = 'none';
        return;
      }

      const data = await loadSearchIndex(basePath);
      if (this.value.trim().toLowerCase() !== query) return;

      const keywords = query.split(/\s+/).filter(Boolean);
      const matches = data
        .filter((item) => {
          const hay = (item.t + ' ' + (item.h || '')).toLowerCase();
          return keywords.every((kw) => hay.includes(kw));
        })
        .slice(0, 25);

      if (matches.length === 0) {
        results.innerHTML = '<li class="search-empty">未找到匹配帖子</li>';
      } else {
        const metaClass = options && options.isModal ? 'search-meta' : 'search-date';
        results.innerHTML = matches
          .map((m) => {
            const hostPart = m.h ? escapeHtml(m.h) + ' · ' : '';
            return (
              '<li><a href="' +
              basePath +
              m.d +
              '/#post-' +
              m.i +
              '"><span>' +
              highlightText(m.t, keywords) +
              '</span><span class="' +
              metaClass +
              '">' +
              hostPart +
              m.d +
              '</span></a></li>'
            );
          })
          .join('');
      }
      if (!options || !options.isModal) results.style.display = 'block';
    });

    return { closeResults };
  }

  // Inline archive search
  const inlineSearchInput = document.getElementById('search-input');
  const inlineSearchResults = document.getElementById('search-results');
  if (inlineSearchInput && inlineSearchResults) {
    const ctrl = bindSearchWidget(inlineSearchInput, inlineSearchResults, { isModal: false });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.search-box')) {
        ctrl.closeResults();
      }
    });
  }

  // 3. Modals (Search, Subscribe, Shortcuts)
  const searchModal = document.getElementById('search-modal');
  const modalSearchInput = document.getElementById('modal-search-input');
  const modalSearchResults = document.getElementById('modal-search-results');
  const subscribeModal = document.getElementById('subscribe-modal');
  const shortcutsModal = document.getElementById('shortcuts-modal');

  function openModal(modal) {
    if (!modal) return;
    closeAllModals();
    modal.hidden = false;
  }

  function closeAllModals() {
    [searchModal, subscribeModal, shortcutsModal].forEach((m) => {
      if (m) m.hidden = true;
    });
  }

  function isAnyModalOpen() {
    return [searchModal, subscribeModal, shortcutsModal].some((m) => m && !m.hidden);
  }

  if (modalSearchInput && modalSearchResults) {
    bindSearchWidget(modalSearchInput, modalSearchResults, {
      isModal: true,
      onEscape: closeAllModals,
    });
  }

  const searchTrigger = document.getElementById('search-trigger');
  if (searchTrigger && searchModal) {
    searchTrigger.addEventListener('click', function () {
      openModal(searchModal);
      if (modalSearchInput) {
        modalSearchInput.focus();
        modalSearchInput.select();
      }
    });
  }

  const subscribeTrigger = document.getElementById('subscribe-trigger');
  if (subscribeTrigger && subscribeModal) {
    subscribeTrigger.addEventListener('click', function () {
      openModal(subscribeModal);
    });
  }

  const shortcutsTrigger = document.getElementById('shortcuts-trigger');
  if (shortcutsTrigger && shortcutsModal) {
    shortcutsTrigger.addEventListener('click', function () {
      openModal(shortcutsModal);
    });
  }

  document.addEventListener('click', function (e) {
    if (e.target.matches('[data-close-modal]') || e.target.classList.contains('modal-backdrop')) {
      closeAllModals();
    }
  });

  // 4. Day / Weekly Page Reader UX (Fold/Expand, V2EX Category Tabs, Keyboard Nav)
  const articles = Array.from(document.querySelectorAll('article.post[id^="post-"]'));
  if (articles.length > 0) {
    let activeCategory = document.body.getAttribute('data-default-category') || 'all';
    let focusedIdx = -1;

    const emptyStateEl = document.getElementById('empty-filter-state');
    const toggleAllBtn = document.getElementById('toggle-all-summaries');
    const resetFiltersBtn = document.getElementById('reset-filters');
    const catTabs = Array.from(document.querySelectorAll('[data-category-tab]'));

    function applyFilters() {
      let visibleCount = 0;
      articles.forEach((article) => {
        const cat = article.dataset.category || 'all';
        const visible = activeCategory === 'all' || cat === activeCategory;
        article.hidden = !visible;
        if (visible) visibleCount += 1;

        const tocItem = document.querySelector('[data-toc-for="' + article.id + '"]');
        if (tocItem) tocItem.hidden = !visible;
      });
      if (emptyStateEl) emptyStateEl.hidden = visibleCount > 0;
    }

    function setSummaryExpanded(article, expanded) {
      const btn = article.querySelector('[data-action="toggle-summary"]');
      if (!btn) return;
      article.classList.toggle('is-collapsed', !expanded);
      btn.setAttribute('aria-expanded', String(expanded));
      const isV2ex = document.documentElement.getAttribute('data-channel') === 'v2ex';
      btn.textContent = expanded
        ? (isV2ex ? '收起正文' : '收起摘要')
        : (isV2ex ? '展开全文' : '展开完整摘要');
    }

    applyFilters();

    document.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-action="toggle-summary"]');
      if (!btn) return;
      const article = btn.closest('article.post');
      if (article) {
        setSummaryExpanded(article, article.classList.contains('is-collapsed'));
      }
    });

    if (toggleAllBtn) {
      toggleAllBtn.addEventListener('click', function () {
        const nextExpanded = toggleAllBtn.dataset.expanded !== 'true';
        articles.forEach((a) => setSummaryExpanded(a, nextExpanded));
        toggleAllBtn.dataset.expanded = String(nextExpanded);
        toggleAllBtn.textContent = nextExpanded ? '全部收起' : '全部展开';
      });
    }

    if (resetFiltersBtn) {
      resetFiltersBtn.addEventListener('click', function () {
        activeCategory = 'all';
        catTabs.forEach((t) => {
          const active = t.dataset.categoryTab === 'all';
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        applyFilters();
      });
    }

    catTabs.forEach((tab) => {
      tab.addEventListener('click', function () {
        activeCategory = tab.dataset.categoryTab;
        catTabs.forEach((t) => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        focusedIdx = -1;
        articles.forEach((a) => a.classList.remove('is-kb-focus'));
        applyFilters();
      });
    });

    function getVisibleArticles() {
      return articles.filter((a) => !a.hidden);
    }

    function focusArticleAt(idx) {
      const visible = getVisibleArticles();
      if (!visible.length) return;
      const clamped = Math.max(0, Math.min(visible.length - 1, idx));
      articles.forEach((a) => a.classList.remove('is-kb-focus'));
      focusedIdx = clamped;
      const target = visible[clamped];
      target.classList.add('is-kb-focus');
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    // Keyboard shortcuts
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isAnyModalOpen()) {
        closeAllModals();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;

      if (e.key === '/') {
        e.preventDefault();
        if (inlineSearchInput) {
          inlineSearchInput.focus();
        } else if (searchModal) {
          openModal(searchModal);
          if (modalSearchInput) modalSearchInput.focus();
        }
        return;
      }

      if (isAnyModalOpen()) return;

      if (e.key === '?' && shortcutsModal) {
        e.preventDefault();
        openModal(shortcutsModal);
      } else if (e.key === 'j') {
        e.preventDefault();
        focusArticleAt(focusedIdx < 0 ? 0 : focusedIdx + 1);
      } else if (e.key === 'k') {
        e.preventDefault();
        focusArticleAt(focusedIdx <= 0 ? 0 : focusedIdx - 1);
      } else if (focusedIdx >= 0) {
        const visible = getVisibleArticles();
        const cur = visible[focusedIdx];
        if (!cur) return;
        if (e.key === 'e' || e.key === 'Enter') {
          if (document.activeElement && document.activeElement.tagName === 'A') return;
          e.preventDefault();
          setSummaryExpanded(cur, cur.classList.contains('is-collapsed'));
        } else if (e.key === 'o') {
          e.preventDefault();
          window.open(cur.dataset.postUrl, '_blank', 'noopener');
        } else if (e.key === 'c') {
          e.preventDefault();
          window.open(cur.dataset.discussUrl, '_blank', 'noopener');
        }
      }
    });
  } else {
    // Archive pages still support "/" and Escape
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isAnyModalOpen()) {
        closeAllModals();
        return;
      }
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        inlineSearchInput &&
        document.activeElement !== inlineSearchInput &&
        !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)
      ) {
        e.preventDefault();
        inlineSearchInput.focus();
      }
    });
  }

  // 5. TOC scroll spy (day pages)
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

  // 6. Reading progress bar (day pages)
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
})();
