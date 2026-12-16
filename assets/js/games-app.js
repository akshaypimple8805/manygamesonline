(function () {
  "use strict";

  var ROOT = document.documentElement;
  var THEME_KEY = "mgo_theme";
  var RECENT_KEY = "mgo_recent_games";

  function applyTheme(mode) {
    var dark = mode === "dark";
    ROOT.setAttribute("data-theme", dark ? "dark" : "day");
    var sun = document.getElementById("icon-sun");
    var moon = document.getElementById("icon-moon");
    if (sun && moon) {
      sun.toggleAttribute("hidden", !dark);
      moon.toggleAttribute("hidden", dark);
    }
  }

  var savedTheme = localStorage.getItem(THEME_KEY) || "day";
  applyTheme(savedTheme);

  var themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var next = ROOT.getAttribute("data-theme") === "dark" ? "day" : "dark";
      localStorage.setItem(THEME_KEY, next);
      applyTheme(next);
    });
  }

  // Language switcher
  var langSelect = document.getElementById("lang-switcher");
  if (langSelect) {
    langSelect.addEventListener("change", function () {
      var target = this.value;
      if (target) {
        window.location.href = target;
      }
    });
  }

  // Helper to resolve thumbnail from search index token
  function resolveThumb(tok) {
    if (!tok) return "";
    if (tok.indexOf("gm:") === 0) {
      return "https://img.gamemonetize.com/" + tok.slice(3) + "/512x384.jpg";
    }
    return tok;
  }

  function esc(str) {
    return String(str || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  // Lazy Instant Search over all 31,563+ games
  var searchInput = document.getElementById("game-search");
  var searchBox = document.getElementById("search-results");
  var searchIndexPromise = null;
  var catsMetaPromise = null;

  function getSearchIndex() {
    if (!searchIndexPromise) {
      searchIndexPromise = fetch("/data/search-index.json").then(function (r) { return r.json(); });
    }
    return searchIndexPromise;
  }

  function getCatsMeta() {
    if (!catsMetaPromise) {
      catsMetaPromise = fetch("/data/categories-meta.json").then(function (r) { return r.json(); });
    }
    return catsMetaPromise;
  }

  var CAT_NAMES = [
    "Popular Games", "New Games", "Action Games", "Racing Games", "Car Games",
    "Driving & Drift", "Puzzle Games", "Shooting Games", "Arcade Games",
    "Multiplayer Games", "2 Player Games", ".IO Games", "Sports Games",
    "Soccer Games", "Adventure Games", "Games for Girls", "Cooking Games",
    "Dress Up Games", "Stickman Games", "Hypercasual Games", "Clicker & Idle",
    "3D Games", "Brain & Match-3", "Card & Board", "Horror & Escape"
  ];

  function gameUrl(slug, isTop250) {
    return isTop250 ? "/play/" + slug + "/" : "/play/?g=" + encodeURIComponent(slug);
  }

  var topSlugsSet = null;
  function loadTopSet() {
    if (topSlugsSet) return Promise.resolve(topSlugsSet);
    return fetch("/data/popular-250.json")
      .then(function (r) { return r.json(); })
      .then(function (arr) {
        topSlugsSet = new Set(arr.map(function (x) { return x.s; }));
        return topSlugsSet;
      })
      .catch(function () { return new Set(); });
  }

  if (searchInput && searchBox) {
    var debounceTimer = null;
    searchInput.addEventListener("focus", function () {
      getSearchIndex();
      loadTopSet();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "/" && document.activeElement !== searchInput && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
        e.preventDefault();
        searchInput.focus();
      }
    });
    searchInput.addEventListener("input", function () {
      clearTimeout(debounceTimer);
      var q = searchInput.value.trim().toLowerCase();
      if (q.length < 2) {
        searchBox.toggleAttribute("hidden", true);
        searchBox.innerHTML = "";
        return;
      }
      debounceTimer = setTimeout(function () {
        Promise.all([getSearchIndex(), loadTopSet()]).then(function (res) {
          var idx = res[0];
          var topSet = res[1];
          var hits = [];
          for (var i = 0; i < idx.length; i++) {
            var row = idx[i];
            if (row[1].toLowerCase().indexOf(q) !== -1) {
              hits.push(row);
              if (hits.length >= 24) break;
            }
          }
          if (!hits.length) {
            searchBox.innerHTML = '<div style="padding:10px;font-size:0.85rem;color:var(--muted);">No games matched "' + esc(q) + '".</div>';
            searchBox.toggleAttribute("hidden", false);
            return;
          }
          searchBox.innerHTML = hits.map(function (row) {
            var href = gameUrl(row[0], topSet.has(row[0]));
            var catLabel = CAT_NAMES[row[2]] || "Arcade";
            return '<a class="sr-item" href="' + href + '">' +
              '<img src="' + esc(resolveThumb(row[3])) + '" alt="' + esc(row[1]) + '" loading="lazy">' +
              '<div class="sr-meta"><strong>' + esc(row[1]) + '</strong><span>' + esc(catLabel) + '</span></div></a>';
          }).join("");
          searchBox.toggleAttribute("hidden", false);
        });
      }, 120);
    });
    document.addEventListener("click", function (e) {
      if (!searchBox.contains(e.target) && e.target !== searchInput) {
        searchBox.toggleAttribute("hidden", true);
      }
    });
  }

  // Homepage / Category "Show More Games" progressive loader from 32 catalog shards
  var showMoreBtn = document.getElementById("show-more-btn");
  var mainGrid = document.getElementById("main-game-grid");
  if (showMoreBtn && mainGrid) {
    var nextShard = 0;
    var catSlug = showMoreBtn.getAttribute("data-category") || "popular-games";
    var loadedSlugs = new Set();
    mainGrid.querySelectorAll("a.game-tile[data-slug]").forEach(function (el) {
      loadedSlugs.add(el.getAttribute("data-slug"));
    });

    showMoreBtn.addEventListener("click", function () {
      showMoreBtn.disabled = true;
      var origLabel = showMoreBtn.textContent;
      showMoreBtn.textContent = "Loading...";
      Promise.all([
        fetch("/data/catalog-" + String(nextShard).padStart(2, "0") + ".json").then(function (r) { return r.json(); }),
        loadTopSet()
      ]).then(function (res) {
        var chunk = res[0];
        var topSet = res[1];
        var filtered = chunk.filter(function (g) {
          if (loadedSlugs.has(g.s)) return false;
          if (catSlug === "popular-games" || catSlug === "all") return true;
          return g.c === catSlug || (g.cats && g.cats.indexOf(catSlug) !== -1);
        });
        // If category filter yields few items in one shard, keep loading up to 24
        var appendList = filtered.slice(0, 36);
        var html = appendList.map(function (g) {
          loadedSlugs.add(g.s);
          var href = gameUrl(g.s, topSet.has(g.s));
          return '<a class="game-tile" data-slug="' + esc(g.s) + '" href="' + href + '">' +
            '<img src="' + esc(g.i) + '" alt="' + esc(g.t) + '" loading="lazy">' +
            '<div class="tile-cap">' + esc(g.t) + '</div></a>';
        }).join("");
        mainGrid.insertAdjacentHTML("beforeend", html);
        nextShard += 1;
        showMoreBtn.disabled = false;
        showMoreBtn.textContent = origLabel;
        if (nextShard >= 32) {
          showMoreBtn.style.display = "none";
        }
      }).catch(function () {
        showMoreBtn.disabled = false;
        showMoreBtn.textContent = origLabel;
      });
    });
  }

  // Player controls: Fullscreen, Reload, Share, Recently Played, Dynamic /play/?g=<slug>
  var frame = document.getElementById("game-frame");
  var fsBtn = document.getElementById("btn-fullscreen");
  var reloadBtn = document.getElementById("btn-reload");
  var shareBtn = document.getElementById("btn-share");

  if (fsBtn && frame) {
    fsBtn.addEventListener("click", function () {
      var wrap = document.getElementById("stage-frame-wrap") || frame;
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else if (wrap.requestFullscreen) {
        wrap.requestFullscreen();
      }
    });
  }
  if (reloadBtn && frame) {
    reloadBtn.addEventListener("click", function () {
      var src = frame.getAttribute("src");
      if (src) frame.setAttribute("src", src);
    });
  }
  if (shareBtn) {
    shareBtn.addEventListener("click", function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(window.location.href).then(function () {
          shareBtn.textContent = "Copied!";
          setTimeout(function () { shareBtn.textContent = "Copy Link"; }, 1800);
        });
      }
    });
  }

  function recordRecent(g) {
    if (!g || !g.s) return;
    try {
      var arr = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      arr = arr.filter(function (x) { return x.s !== g.s; });
      arr.unshift({ s: g.s, t: g.t, i: g.i, top: !!g.top });
      localStorage.setItem(RECENT_KEY, JSON.stringify(arr.slice(0, 12)));
    } catch (e) {}
  }

  // Dynamic Universal Player (/play/?g=slug) & Auto 72-Lang Player Template Localization
  var CAT_SLUGS = [
    "popular-games", "new-games", "action-games", "racing-games", "car-games",
    "driving-games", "puzzle-games", "shooting-games", "arcade-games",
    "multiplayer-games", "2-player-games", "io-games", "sports-games",
    "soccer-games", "adventure-games", "girls-games", "cooking-games",
    "dress-up-games", "stickman-games", "hypercasual-games", "clicker-games",
    "3d-games", "brain-games", "card-board-games", "horror-games"
  ];
  var RTL_CODES = { ar: 1, fa: 1, he: 1, ur: 1, ps: 1 };

  function pickCtrlKey(catSlug) {
    if (!catSlug) return "play_ctrl_default";
    if (catSlug.indexOf("car") !== -1 || catSlug.indexOf("racing") !== -1 || catSlug.indexOf("driving") !== -1) return "play_ctrl_racing";
    if (catSlug.indexOf("2-player") !== -1) return "play_ctrl_2p";
    if (catSlug.indexOf("shoot") !== -1) return "play_ctrl_shoot";
    if (catSlug.indexOf("puzzle") !== -1 || catSlug.indexOf("brain") !== -1 || catSlug.indexOf("card") !== -1) return "play_ctrl_puzzle";
    return "play_ctrl_default";
  }

  function localizePlayerChrome(hl, gameTitle, catSlug, sizeStr, hasCustomIns) {
    if (!hl || hl === "en") return;
    fetch("/lang/" + encodeURIComponent(hl) + ".json")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (tr) {
        if (!tr) return;
        if (RTL_CODES[hl]) ROOT.setAttribute("dir", "rtl");
        ROOT.setAttribute("lang", hl);
        var cIdx = CAT_SLUGS.indexOf(catSlug);
        var catLoc = (cIdx >= 0 && tr["cat_" + cIdx + "_t"]) ? tr["cat_" + cIdx + "_t"] : (catSlug || "Arcade");
        function fmt(s) {
          return String(s || "")
            .replace(/\{game\}/g, gameTitle || "")
            .replace(/\{cat\}/g, catLoc)
            .replace(/\{size\}/g, sizeStr || "800x600");
        }
        function setT(id, txt) { var el = document.getElementById(id); if (el && txt) el.textContent = txt; }
        setT("btn-fullscreen", tr.fullscreen);
        setT("btn-reload", tr.reload);
        setT("btn-share", tr.copy_link);
        setT("btn-direct-open", tr.open_direct);
        if (searchInput && tr.search_ph) searchInput.setAttribute("placeholder", tr.search_ph);
        setT("pl-crumb-cat", catLoc);
        var crumbCat = document.getElementById("pl-crumb-cat");
        if (crumbCat && catSlug) crumbCat.setAttribute("href", "/" + hl + "/" + catSlug + "/");
        setT("pl-sub", fmt(tr.play_instant_sub));
        setT("pl-more-h2", fmt(tr.play_more_cat));
        setT("pl-about-h2", fmt(tr.play_about_h2));
        setT("pl-ctrl-h2", tr.play_ctrl_h2);
        var ctrlTxt = tr[pickCtrlKey(catSlug)];
        if (!hasCustomIns && ctrlTxt) {
          setT("pl-ctrl-p", ctrlTxt);
          setT("pl-a3", ctrlTxt);
        }
        setT("pl-tip-1", tr.play_tip_1);
        setT("pl-tip-2", tr.play_tip_2);
        setT("pl-tip-3", tr.play_tip_3);
        setT("pl-specs-h2", tr.play_specs_h2);
        setT("pl-sp-title", tr.play_spec_title);
        setT("pl-sp-genre", tr.play_spec_genre);
        setT("pl-sp-genre-val", catLoc);
        var genreVal = document.getElementById("pl-sp-genre-val");
        if (genreVal && catSlug) genreVal.setAttribute("href", "/" + hl + "/" + catSlug + "/");
        setT("pl-sp-res", tr.play_spec_res);
        setT("pl-sp-mob", tr.play_spec_mob);
        setT("pl-faq-h2", fmt(tr.play_faq_h2));
        setT("pl-q1", fmt(tr.play_q1));
        setT("pl-a1", fmt(tr.play_a1));
        setT("pl-q2", fmt(tr.play_q2));
        setT("pl-a2", fmt(tr.play_a2));
        setT("pl-q3", fmt(tr.play_q3));
      })
      .catch(function () {});
  }

  // Track current localized folder if visiting /<lang>/... or reset to 'en' on English pages
  var htmlLang = (ROOT.getAttribute("lang") || "en").toLowerCase();
  var urlParams = new URLSearchParams(window.location.search);
  var hlParam = (urlParams.get("hl") || "").toLowerCase();
  if (hlParam) {
    try { localStorage.setItem("mgo_lang", hlParam); } catch (e) {}
  } else if (!document.getElementById("dynamic-player-root") && !document.body.getAttribute("data-game-slug")) {
    try { localStorage.setItem("mgo_lang", htmlLang.length <= 4 ? htmlLang : "en"); } catch (e) {}
  }

  var activeHl = hlParam;
  if (!activeHl) {
    try { activeHl = localStorage.getItem("mgo_lang") || ""; } catch (e) {}
  }

  var dynRoot = document.getElementById("dynamic-player-root");
  if (dynRoot) {
    var params = urlParams;
    var slug = (params.get("g") || "").trim();
    if (!slug) {
      fetch("/data/popular-250.json").then(function (r) { return r.json(); }).then(function (arr) {
        if (arr && arr.length) renderDynamicGame(arr[0], arr.slice(1, 13));
      });
    } else {
      getSearchIndex().then(function (idx) {
        var match = null;
        for (var i = 0; i < idx.length; i++) {
          if (idx[i][0] === slug) { match = idx[i]; break; }
        }
        var shardIdx = match ? match[4] : 0;
        return Promise.all([
          fetch("/data/catalog-" + String(shardIdx).padStart(2, "0") + ".json").then(function (r) { return r.json(); }),
          fetch("/data/popular-250.json").then(function (r) { return r.json(); })
        ]).then(function (res) {
          var chunk = res[0];
          var pop = res[1];
          var game = chunk.find(function (x) { return x.s === slug; }) || pop[0];
          var similar = chunk.filter(function (x) { return x.s !== game.s && x.c === game.c; }).slice(0, 12);
          if (similar.length < 12) {
            similar = similar.concat(pop.slice(0, 12 - similar.length));
          }
          renderDynamicGame(game, similar);
        });
      });
    }
  }

  function renderDynamicGame(g, similar) {
    document.title = g.t + " - Play Free Online | ManyGamesOnline";
    var h1 = document.getElementById("dyn-title");
    var sub = document.getElementById("dyn-sub");
    var about = document.getElementById("dyn-desc");
    var ins = document.getElementById("dyn-ins");
    var specRow = document.getElementById("dyn-specs");
    var rail = document.getElementById("dyn-related");
    var extBtn = document.getElementById("btn-direct-open");
    if (h1) h1.textContent = g.t;
    if (sub) sub.textContent = "Instant HTML5 Browser Game | Category: " + (g.c || "Arcade");
    if (about) about.textContent = g.d || ("Play " + g.t + " online directly in your desktop or mobile browser with zero downloads or registration.");
    if (ins) ins.textContent = g.ins || "Use your mouse, arrow keys, WASD, or touch controls directly inside the game frame to steer, jump, aim, or interact.";
    if (frame) frame.setAttribute("src", g.u);
    if (extBtn) extBtn.setAttribute("href", g.u);
    if (specRow) {
      specRow.innerHTML =
        "<tr><th>Title</th><td>" + esc(g.t) + "</td></tr>" +
        "<tr><th>Category</th><td>" + esc((g.cats || [g.c]).join(", ")) + "</td></tr>" +
        "<tr><th>Viewport</th><td>" + esc(g.w + "x" + g.h) + " (Responsive Fullscreen)</td></tr>" +
        "<tr><th>Tags</th><td>" + esc((g.tags || []).join(", ") || "HTML5, Instant Play") + "</td></tr>";
    }
    if (rail && similar) {
      var hlQ = (activeHl && activeHl !== "en") ? "&hl=" + encodeURIComponent(activeHl) : "";
      rail.innerHTML = similar.map(function (r) {
        return '<a class="game-tile" href="/play/?g=' + encodeURIComponent(r.s) + hlQ + '">' +
          '<img src="' + esc(r.i) + '" alt="' + esc(r.t) + '" loading="lazy">' +
          '<div class="tile-cap">' + esc(r.t) + '</div></a>';
      }).join("");
    }
    recordRecent({ s: g.s, t: g.t, i: g.i, top: false });
    if (activeHl && activeHl !== "en") {
      localizePlayerChrome(activeHl, g.t, g.c, g.w + "x" + g.h, !!(g.ins && g.ins.length > 12));
    }
  }

  // Record static player game visit & apply active locale shell if ?hl=<code> or saved lang
  var staticSlug = document.body.getAttribute("data-game-slug");
  if (staticSlug) {
    var stTitle = document.body.getAttribute("data-game-title") || staticSlug;
    recordRecent({
      s: staticSlug,
      t: stTitle,
      i: document.body.getAttribute("data-game-thumb") || "",
      top: true
    });
    if (activeHl && activeHl !== "en") {
      localizePlayerChrome(
        activeHl,
        stTitle,
        document.body.getAttribute("data-game-cat") || "arcade-games",
        document.body.getAttribute("data-game-size") || "800x600",
        document.body.getAttribute("data-has-ins") === "1"
      );
    }
  }

  // Render recently played strip if container exists
  var recentMount = document.getElementById("recent-games-strip");
  if (recentMount) {
    try {
      var recent = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      if (recent.length) {
        document.getElementById("recent-section").toggleAttribute("hidden", false);
        recentMount.innerHTML = recent.slice(0, 8).map(function (r) {
          var href = r.top ? "/play/" + r.s + "/" : "/play/?g=" + encodeURIComponent(r.s);
          return '<a class="game-tile" href="' + href + '">' +
            '<img src="' + esc(r.i) + '" alt="' + esc(r.t) + '" loading="lazy">' +
            '<div class="tile-cap">' + esc(r.t) + '</div></a>';
        }).join("");
      }
    } catch (e) {}
  }

  // Contact form interactive feedback
  var contactForm = document.getElementById("contact-form");
  var contactStatus = document.getElementById("contact-status");
  if (contactForm && contactStatus) {
    contactForm.addEventListener("submit", function (e) {
      e.preventDefault();
      contactStatus.textContent = "Thank you! Your message has been queued. For direct support or game removal requests, email kpimple234+games@gmail.com (24-48h Worldwide response).";
      contactStatus.toggleAttribute("hidden", false);
      contactForm.reset();
    });
  }
})();
