/* Sakina Study Guide — app */
(function () {
  "use strict";

  // ---------------- basics ----------------
  var $app = document.getElementById("app");
  var S = {
    token: lsGet("ssg_token"),
    role: null,
    child: null,
    prog: null,
    bookQuiz: false,
    lastSync: 0
  };
  var ORDER = window.buildWordOrder();
  var ORDER_MAP = {};
  ORDER.forEach(function (o) { ORDER_MAP[o.word.toLowerCase()] = o; });
  var INTERVALS = [1, 1, 2, 4, 7, 14, 30, 60]; // days until next test, by box
  var MASTERED = 6;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(sel) { return $app.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call($app.querySelectorAll(sel)); }
  function on(sel, ev, fn) { var el = $(sel); if (el) el.addEventListener(ev, fn); return el; }
  function rand(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function today() { var d = new Date(); return ymd(d); }
  function ymd(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function addDays(dstr, n) { var p = dstr.split("-"); var d = new Date(+p[0], +p[1] - 1, +p[2]); d.setDate(d.getDate() + n); return ymd(d); }
  function niceDate(dstr) { var p = dstr.split("-"); var d = new Date(+p[0], +p[1] - 1, +p[2]); return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }); }
  function scrollTop() { window.scrollTo(0, 0); }

  var toastTimer;
  function toast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = { "content-type": "application/json" };
    if (S.token) headers.authorization = "Bearer " + S.token;
    return fetch("/api" + path, { method: opts.method || "GET", headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (!r.ok) {
            var e = new Error(data.error || ("Something went wrong (" + r.status + ")"));
            e.status = r.status; throw e;
          }
          return data;
        });
      });
  }

  // ---------------- speech ----------------
  var voice = null;
  function pickVoice() {
    if (!("speechSynthesis" in window)) return;
    var vs = speechSynthesis.getVoices();
    voice = vs.find(function (v) { return /en-GB/i.test(v.lang) && /female|serena|kate|martha|libby|sonia|google uk english female/i.test(v.name); }) ||
            vs.find(function (v) { return /en-GB/i.test(v.lang); }) ||
            vs.find(function (v) { return /^en/i.test(v.lang); }) || null;
  }
  if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function speak(text, rate) {
    if (!("speechSynthesis" in window)) { toast("Sorry, this device can't read out loud."); return; }
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice ? voice.lang : "en-GB";
    u.rate = rate || 0.85;
    speechSynthesis.speak(u);
  }
  function speakWord(item) { speak(item.word + ". . " + (item.sentence || "") + " . . " + item.word + "."); }

  // ---------------- progress ----------------
  function blankProgress() {
    return { v: 1, words: {}, days: {}, stars: 0, best: 0, books: [], maths: {}, school: [], schoolVersion: 0, settings: {} };
  }
  function normaliseProgress(p) {
    var b = blankProgress();
    p = p || {};
    Object.keys(b).forEach(function (k) { if (p[k] == null) p[k] = b[k]; });
    ["add", "mult"].forEach(function (k) { if (!p.maths[k]) p.maths[k] = { level: 0, unlocked: 0, passes: {}, history: [] }; });
    // Days a grown-up has credited (practised away from the app), from homework.js
    var cr = (window.STREAK_CREDIT || {}).spell || [];
    p.credited = p.credited || {};
    cr.forEach(function (d) {
      if (p.credited["spell:" + d]) return;
      p.credited["spell:" + d] = 1; S.creditNew = true;
      p.days[d] = p.days[d] || {};
      if (!p.days[d].spell) p.days[d].spell = { score: 0, total: 0, wrong: [], credited: true };
      p.days[d].gift = p.days[d].gift || {}; p.days[d].gift.spell = 1;
    });
    // Streak surprises a grown-up has given (opened one by one from the home screen)
    var gp = (window.STREAK_CREDIT || {}).gifts;
    if (gp && !p.credited["gifts:" + gp.id]) {
      p.credited["gifts:" + gp.id] = 1; S.creditNew = true;
      p.pendingGifts = (p.pendingGifts || []).concat(gp.streaks.map(function (n) { return { key: gp.key || "spell", streak: n }; }));
    }
    return p;
  }
  function settings() {
    var s = S.prog.settings || {};
    return { newPerDay: s.newPerDay || 3, testLen: s.testLen || 10, startWeek: s.startWeek || "" };
  }
  function dayRec(d) { var r = S.prog.days[d || today()]; if (!r) { r = S.prog.days[d || today()] = {}; } return r; }

  var saveTimer = null, saving = false, dirty = false;
  function save(now) {
    dirty = true;
    lsSet("ssg_cache_" + (S.child && S.child.id), JSON.stringify(S.prog));
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, now ? 0 : 1500);
  }
  function flush() {
    if (saving || !dirty || S.role !== "child") return;
    saving = true; dirty = false;
    api("/progress", { method: "PUT", body: { progress: S.prog } })
      .then(function (r) {
        S.prog.settings = r.settings || S.prog.settings;
        applySchool(r.school, r.schoolVersion);
      })
      .catch(function (e) { dirty = true; if (e.status === 401) return signOut(); })
      .then(function () { saving = false; if (dirty) saveTimer = setTimeout(flush, 4000); });
  }
  function applySchool(list, version) {
    if (!Array.isArray(list)) return;
    S.prog.school = list;
    S.prog.schoolVersion = version || 0;
  }
  window.addEventListener("pagehide", function () { if (dirty) flush(); });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden" && dirty) flush();
  });

  function streak() {
    var d = today();
    if (!(S.prog.days[d] && S.prog.days[d].spell)) d = addDays(d, -1);
    var n = 0;
    while (S.prog.days[d] && S.prog.days[d].spell) { n++; d = addDays(d, -1); }
    return n;
  }

  // ---------------- spelling engine ----------------
  function wordKey(w) { return String(w).trim().toLowerCase(); }
  function schoolList() {
    var list = (S.prog.school || []).slice();
    activeHomework().forEach(function (hw) {
      (hw.missions || []).forEach(function (m) {
        if (m.type !== "spelling") return;
        m.words.forEach(function (w) { list.push({ word: w[0], sentence: w[1], unit: hw.id + ":" + m.id }); });
      });
    });
    return list;
  }
  function schoolMap() {
    var m = {};
    schoolList().forEach(function (s) { var k = wordKey(s.word); if (!m[k]) m[k] = s; });
    return m;
  }
  function activeHomework() {
    var t = today();
    return (window.HOMEWORK || []).filter(function (hw) { return !hw.done && t <= addDays(hw.due, 3); });
  }
  function wordInfo(key) {
    var sm = schoolMap();
    var o = ORDER_MAP[key];
    if (sm[key]) {
      return { word: sm[key].word, sentence: sm[key].sentence || (o && o.sentence) || "", unit: sm[key].unit || "school" };
    }
    var hwW = HW_WORDS()[key];
    if (hwW) return { word: hwW.word, sentence: hwW.sentence, unit: hwW.unit };
    if (o) return o;
    var e = S.prog.words[key];
    return { word: e ? e.w : key, sentence: e && e.sen || "", unit: "tricky" };
  }
  function newWordQueue() {
    var q = [];
    schoolList().forEach(function (s) {
      var k = wordKey(s.word);
      if (!S.prog.words[k] && q.indexOf(k) < 0) q.push(k);
    });
    var schoolNew = q.length;
    // start from the chosen week, then loop back to the earlier weeks
    var start = 0, sw = settings().startWeek;
    if (sw) { var idx = ORDER.findIndex(function (o) { return o.unit === sw; }); if (idx > 0) start = idx; }
    ORDER.slice(start).concat(ORDER.slice(0, start)).forEach(function (o) {
      var k = wordKey(o.word);
      if (!S.prog.words[k] && q.indexOf(k) < 0) q.push(k);
    });
    return { queue: q, schoolNew: schoolNew };
  }
  function buildDailyTest() {
    var st = settings(), t = today(), sm = schoolMap();
    var nq = newWordQueue();
    var newCount = nq.schoolNew ? Math.min(5, Math.max(st.newPerDay, nq.schoolNew)) : st.newPerDay;
    var news = nq.queue.slice(0, newCount);
    var len = Math.max(st.testLen, news.length + 4);
    var entries = Object.keys(S.prog.words).map(function (k) { return { k: k, e: S.prog.words[k] }; });
    // school words keep coming back every day until they are well known
    var due = entries.filter(function (x) { return x.e.due <= t || (sm[x.k] && x.e.b < 4); });
    due.sort(function (a, b) { return (a.e.due < b.e.due ? -1 : a.e.due > b.e.due ? 1 : a.e.b - b.e.b); });
    var picks = due.slice(0, len - news.length).map(function (x) { return x.k; });
    if (picks.length + news.length < len) {
      var extra = entries.filter(function (x) { return picks.indexOf(x.k) < 0 && x.e.b < MASTERED; })
        .sort(function (a, b) { return a.e.b - b.e.b || (a.e.last < b.e.last ? -1 : 1); });
      extra.slice(0, len - news.length - picks.length).forEach(function (x) { picks.push(x.k); });
    }
    return { news: news, items: shuffle(picks.concat(news)) };
  }
  function record(key, correct) {
    var t = today();
    var info = wordInfo(key);
    var e = S.prog.words[key] || { w: info.word, b: 0, r: 0, x: 0, first: t };
    if (info.unit === "school" || HW_WORDS()[key]) { e.s = 1; if (info.sentence) e.sen = info.sentence; }
    if (correct) { e.b = Math.min(e.b + 1, 7); e.r++; }
    else { e.b = 0; e.x++; }
    e.last = t;
    e.due = addDays(t, e.s && e.b < MASTERED ? Math.min(INTERVALS[e.b], 7) : INTERVALS[e.b]);
    S.prog.words[key] = e;
  }
  function sameWord(typed, word) {
    var a = String(typed || "").trim().replace(/[‘’]/g, "'");
    return a.toLowerCase() === String(word).toLowerCase();
  }
  function blankSentence(sentence, word) {
    if (!sentence) return "";
    var re = new RegExp("\\b" + word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "gi");
    return esc(sentence).replace(re, '<span class="blank">&nbsp;</span>');
  }
  function diffLetters(typed, word) {
    typed = String(typed || "").trim().toLowerCase();
    return word.split("").map(function (ch, i) {
      return typed[i] === ch.toLowerCase() ? esc(ch) : '<span class="x">' + esc(ch) + "</span>";
    }).join("");
  }

  // ---------------- router ----------------
  function go(view, arg) {
    scrollTop(); if ("speechSynthesis" in window) speechSynthesis.cancel();
    if (S.ttKey) { document.removeEventListener("keydown", S.ttKey); S.ttKey = null; }
    if (S.role === "child" && S.prog) {
      earnCheck();
      // Weekly practice can't be opened until every homework job is done on paper.
      if (WEEKLY_VIEWS[view] && homeworkLeft().length) { toast("🔒 Finish your homework first!"); S.view = "home"; return VIEWS.home(); }
      // Games are hidden until she has earned game time.
      if ((GAME_VIEWS[view] || view === "arcade") && playLeft() <= 0) { toast("🎮 Finish a piece of work to earn 5 minutes of games"); S.view = "home"; return VIEWS.home(); }
    }
    var gate = screenGate(view);
    if (gate) { S.view = gate; return VIEWS[gate]({ view: view, arg: arg }); }
    S.view = view; VIEWS[view](arg);
  }

  function boot() {
    $app.innerHTML = '<div class="loader"></div>';
    api("/state").then(function (st) {
      S.bookQuiz = st.bookQuiz;
      if (!st.setup) return go("setup");
      if (!S.token) return go("welcome");
      return api("/me").then(function (me) {
        S.role = me.role;
        if (me.role === "child") {
          S.child = me.child;
          S.prog = normaliseProgress(me.progress);
          if (seedPastHomework() || S.creditNew) { S.creditNew = false; save(); }
          S.lastSync = Date.now();
          go("home");
        } else go("parent");
      });
    }).catch(function (e) {
      if (e.status === 401) { S.token = null; lsSet("ssg_token", null); return go("welcome"); }
      if (e.status === 503) { $app.innerHTML = '<div class="card center"><h2>Almost there!</h2><p>' + esc(e.message) + "</p></div>"; return; }
      $app.innerHTML = '<div class="card center"><h2>Can\'t connect</h2><p class="muted">' + esc(e.message) + '</p><button class="btn block" id="retry">Try again</button></div>';
      on("#retry", "click", boot);
    });
  }
  function signOut() {
    flush();
    if (S.token) api("/logout", { method: "POST" }).catch(function () {});
    S.token = null; S.role = null; S.child = null; S.prog = null;
    lsSet("ssg_token", null);
    go("welcome");
  }
  function topbar(title, back) {
    return '<div class="topbar">' + (back ? '<button class="iconbtn" id="back" aria-label="Back">←</button>' : "") +
      '<div class="title">' + esc(title) + "</div></div>";
  }
  function wireBack(fn) { on("#back", "click", fn); }

  var VIEWS = {};

  // ---------------- setup & sign in ----------------
  VIEWS.setup = function () {
    $app.innerHTML =
      '<div class="center" style="margin:20px 0"><div style="font-size:64px">📚</div><h1>Set up your family</h1>' +
      '<p class="muted">Do this once. The first person to open the app sets it up.</p></div>' +
      '<div class="card"><form id="f">' +
      '<label>Family code (6+ letters or numbers)</label><input id="code" autocomplete="off" autocapitalize="off" placeholder="e.g. husain2026">' +
      '<label>Parent PIN (4–8 numbers)</label><input id="ppin" inputmode="numeric" type="password" autocomplete="new-password">' +
      '<label>Child\'s name</label><input id="cname" value="Sakina">' +
      '<label>Child\'s PIN (4–8 numbers)</label><input id="cpin" inputmode="numeric" type="password" autocomplete="new-password">' +
      '<div class="err" id="err"></div><div style="height:14px"></div>' +
      '<button class="btn block" type="submit">Create</button></form></div>';
    on("#f", "submit", function (ev) {
      ev.preventDefault();
      var body = { familyCode: $("#code").value, parentPin: $("#ppin").value, childName: $("#cname").value, childPin: $("#cpin").value };
      api("/setup", { method: "POST", body: body }).then(function () {
        lsSet("ssg_code", body.familyCode.trim());
        toast("All set! Now sign in.");
        go("welcome");
      }).catch(function (e) { $("#err").textContent = e.message; });
    });
  };

  VIEWS.welcome = function () {
    $app.innerHTML =
      '<div class="center" style="margin:30px 0 24px"><div style="font-size:72px">🌟</div><h1>Study Guide</h1><p class="muted">Spellings, books and number families</p></div>' +
      '<button class="tile" id="kid"><div class="emoji bg-sun">🧒</div><div><div class="t">I\'m a learner</div><div class="s">Let\'s practise!</div></div></button>' +
      '<button class="tile" id="par"><div class="emoji bg-plum">👨‍👩‍👧</div><div><div class="t">I\'m a parent</div><div class="s">See progress and settings</div></div></button>';
    on("#kid", "click", function () { go("codeEntry", "child"); });
    on("#par", "click", function () { go("codeEntry", "parent"); });
  };

  VIEWS.codeEntry = function (role) {
    $app.innerHTML = topbar(role === "parent" ? "Parent sign in" : "Hello!", true) +
      '<div class="card"><form id="f"><label>Family code</label><input id="code" autocomplete="off" autocapitalize="off" value="' + esc(lsGet("ssg_code") || "") + '">' +
      (role === "parent" ? '<label>Parent PIN</label><input id="pin" type="password" inputmode="numeric">' : "") +
      '<div class="err" id="err"></div><div style="height:14px"></div><button class="btn block" type="submit">Next</button></form></div>';
    wireBack(function () { go("welcome"); });
    on("#f", "submit", function (ev) {
      ev.preventDefault();
      var code = $("#code").value.trim();
      if (role === "parent") {
        api("/login", { method: "POST", body: { familyCode: code, role: "parent", pin: $("#pin").value } }).then(function (r) {
          lsSet("ssg_code", code); S.token = r.token; lsSet("ssg_token", r.token); S.role = "parent"; go("parent");
        }).catch(function (e) { $("#err").textContent = e.message; });
      } else {
        api("/children", { method: "POST", body: { familyCode: code } }).then(function (r) {
          lsSet("ssg_code", code); go("pickName", { code: code, children: r.children });
        }).catch(function (e) { $("#err").textContent = e.message; });
      }
    });
  };

  VIEWS.pickName = function (ctx) {
    var faces = ["🦊", "🐼", "🦄", "🐯", "🐸", "🐨", "🦁", "🐰"];
    $app.innerHTML = topbar("Who are you?", true) + '<div class="names">' +
      ctx.children.map(function (c, i) { return '<button class="namebtn" data-id="' + esc(c.id) + '"><span class="e">' + faces[i % faces.length] + "</span>" + esc(c.name) + "</button>"; }).join("") + "</div>";
    wireBack(function () { go("codeEntry", "child"); });
    $$(".namebtn").forEach(function (b) {
      b.addEventListener("click", function () {
        var c = ctx.children.find(function (x) { return x.id === b.getAttribute("data-id"); });
        go("pin", { code: ctx.code, child: c, children: ctx.children });
      });
    });
  };

  VIEWS.pin = function (ctx) {
    var pin = "";
    $app.innerHTML = topbar("Hi " + ctx.child.name + "!", true) +
      '<p class="center">Type your secret PIN</p><div class="pindots" id="dots"></div><div class="err center" id="err"></div>' +
      '<div class="pinpad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, "⌫", 0, "✓"].map(function (k) { return '<button data-k="' + k + '">' + k + "</button>"; }).join("") + "</div>";
    wireBack(function () { go("pickName", ctx); });
    function dots() {
      var n = Math.max(4, pin.length);
      $("#dots").innerHTML = Array.from({ length: n }, function (_, i) { return '<span class="' + (i < pin.length ? "on" : "") + '"></span>'; }).join("");
    }
    function submit() {
      if (pin.length < 4) return;
      api("/login", { method: "POST", body: { familyCode: ctx.code, role: "child", childId: ctx.child.id, pin: pin } }).then(function (r) {
        S.token = r.token; lsSet("ssg_token", r.token); boot();
      }).catch(function (e) { $("#err").textContent = e.message; pin = ""; dots(); });
    }
    $$(".pinpad button").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-k");
        if (k === "⌫") pin = pin.slice(0, -1);
        else if (k === "✓") return submit();
        else if (pin.length < 8) pin += k;
        $("#err").textContent = "";
        dots();
      });
    });
    dots();
  };

  // ---------------- child home ----------------
  function syncFromServer() {
    if (Date.now() - S.lastSync < 60000 || dirty || saving) return;
    S.lastSync = Date.now();
    api("/me").then(function (me) {
      if (me.role !== "child" || dirty || saving) return;
      var p = me.progress || {};
      if (p.settings) S.prog.settings = p.settings;
      applySchool(p.school, p.schoolVersion);
    }).catch(function () {});
  }

  VIEWS.home = function (opts) {
    syncFromServer();
    opts = opts || {};
    var t = today(), dt = S.prog.days[t] || {};
    var st = streak();
    if (st > (S.prog.best || 0)) S.prog.best = st;
    var tricky = Object.keys(S.prog.words).filter(function (k) { var e = S.prog.words[k]; return e.x > 0 && e.b < 3; }).length;
    var monday = (function () { var d = new Date(); var day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day); return ymd(d); })();
    var week = ["M", "T", "W", "T", "F", "S", "S"].map(function (l, i) {
      var d = addDays(monday, i), on = S.prog.days[d] && S.prog.days[d].spell;
      return '<div class="d">' + l + '<div class="dot ' + (on ? "on" : "") + (d === t ? " today" : "") + '">' + (on ? "🔥" : "") + "</div></div>";
    }).join("");
    var bookWeek = [0, 1, 2, 3, 4, 5, 6].some(function (i) { var r = S.prog.days[addDays(monday, i)]; return r && r.books; });
    var add = S.prog.maths.add, mult = S.prog.maths.mult;
    var school = (S.prog.school || []).length;
    var todo = homeworkToDo(), finished = homeworkFinished();
    // weekly items: [id, emoji, colour, title, subtitle, done]
    var weekly = [
      ["spell", "✏️", "teal", "Today's spellings", dt.spell ? "Done today! Come back tomorrow." : "Keep your streak going! 🔥 " + st + (school ? " · " + school + " school words" : ""), !!dt.spell],
      tricky ? ["tricky", "🎯", "coral", "Tricky words", dt.tricky ? "Done today!" : tricky + " words to practise" + (streakFor("tricky") ? " · 🔥 " + streakFor("tricky") : ""), !!dt.tricky] : null,
      ["tt", "⚡", "sun", "Times tables", dt.tt ? "Done today! " + goalCount("tt") + " of 3 this week" : ttLabel() + " · " + Math.min(goalCount("tt"), 3) + " of 3 this week", !!dt.tt],
      ["read", "📚", "plum", "Reading time", dt.read ? "Read today! " + goalCount("read") + " of 5 days" : "20 minutes with a book · " + Math.min(goalCount("read"), 5) + " of 5 days", !!dt.read],
      ["island", "🏝️", "teal", "Maths Island", goalCount("path") >= 2 ? "Done this week! ⭐" : (islandNext() >= 0 ? "Next: " + ISLAND[islandNext()].title : "Replay a stop") + " · " + Math.min(goalCount("path"), 2) + " of 2", goalCount("path") >= 2],
      ["nums", "🔢", "sky", "Number families", dt.nums ? "Done today!" : "➕ Level " + (add.level + 1) + " · ✖️ Level " + (mult.level + 1) + (streakFor("nums") ? " · 🔥 " + streakFor("nums") : ""), !!dt.nums]
    ].filter(Boolean);
    var wi = 0;
    $app.innerHTML =
      '<div class="hello"><div class="avatar">🦊</div><div><h1>Hi ' + esc(S.child.name) + '!</h1><div class="muted">' + greeting() + '</div></div><div class="spacer"></div><button class="iconbtn" id="out" aria-label="Sign out">⏻</button></div>' +
      '<div class="stats"><div class="stat"><div class="big">🔥 ' + st + '</div><div class="lbl">day streak' + (S.prog.best > st ? " · best " + S.prog.best : "") + '</div></div>' +
      '<div class="stat"><div class="big">⭐ ' + (S.prog.stars || 0) + '</div><div class="lbl">stars</div></div></div>' +
      ((S.prog.pendingGifts || []).length ? '<button class="btn block gift call" id="gpack">🎁 You have ' + S.prog.pendingGifts.length + " streak surprise" + (S.prog.pendingGifts.length > 1 ? "s" : "") + " to open!</button>" : "") +
      // 1. homework
      '<h2 class="sec">📝 Homework</h2>' +
      (todo.length ? homeworkTiles(todo)
        : '<div class="card center alldone"><div style="font-size:40px">🎉</div><b>All your homework is done!</b><p class="muted" style="margin:4px 0 0">Try your weekly practice below.</p></div>') +
      // 2. weekly (hidden until every homework job is done on paper)
      '<h2 class="sec" id="weekly">🌟 Weekly practice</h2>' +
      (homeworkLeft().length ? '<div class="card center weeklylocked"><div style="font-size:36px">🔒</div><b>Weekly practice unlocks when your homework is done</b><p class="muted" style="margin:6px 0 0">Finish all your homework jobs on paper first. Each one earns 5 minutes of games! 🎮</p></div>' :
      '<div class="weeklybox' + (opts.weekly ? " glow" : "") + '">' + weeklyEggHtml() + '<div class="week">' + week + "</div>" +
      weekly.map(function (w) {
        var call = !w[5] ? " call" : "", delay = !w[5] ? ' style="--d:' + (wi++ * 0.6) + 's"' : "";
        return '<button class="tile wk' + call + '" id="' + w[0] + '"' + delay + '><div class="emoji bg-' + w[2] + '">' + w[1] + '</div><div><div class="t">' + w[3] + '</div><div class="s">' + w[4] + "</div></div>" +
          (w[5] ? '<span class="badge">✓ Done</span>' : '<span class="badge go">Go!</span>') + "</button>";
      }).join("") + "</div>") +
      // 3. collection
      '<h2 class="sec">🐾 My collection</h2>' +
      (myPets().length && playLeft() > 0 ? '<button class="tile call" id="games"><div class="emoji bg-coral">🎮</div><div style="flex:1"><div class="t">Games</div><div class="s">⏱️ ' + fmtSecs(playLeft()) + ' of game time to use!</div></div><span class="badge go">Play!</span></button>' : "") +
      '<div class="row2"><button class="tile mini" id="album"><div class="emoji bg-plum">🐣</div><div><div class="t">Pet album</div><div class="s">' + myPets().length + " pets</div></div></button>" +
      '<button class="tile mini" id="stk"><div class="emoji bg-sun">📒</div><div><div class="t">Stickers</div><div class="s">' + Object.keys(S.prog.stickers || {}).length + " stickers</div></div></button></div>" +
      // 4. done
      (finished.length ? '<h2 class="sec">✅ Done</h2><div class="card donelist">' + finished.map(function (hw) {
        var p = (hwState(hw.id).pet || {});
        return '<button class="donerow" data-done="' + esc(hw.id) + '"' + (hw.done ? " disabled" : "") + '><span class="dicon">' + (p.hatched ? creatureSvg(petById(p.kind), 40) : "⭐") + '</span><span><b>' + esc(hw.title) + '</b><br><small class="muted">' + (daysUntil(hw.due) > 0 ? "All done · hand in " : "Handed in ") + niceDate(hw.due) + (p.hatched ? " · hatched " + esc(p.name) : "") + "</small></span><span class=\"tick\">✓</span></button>";
      }).join("") + "</div>" : "");
    on("#out", "click", function () { if (confirm("Sign out?")) signOut(); });
    on("#spell", "click", function () { go(dt.spell ? "spellDone" : "spellStart"); });
    on("#tricky", "click", function () { go("trickyStart"); });
    on("#tt", "click", function () { go("tt"); });
    on("#read", "click", function () { go("reading"); });
    on("#island", "click", function () { go("island"); });
    on("#wegg", "click", function () { if (dayGoalsMet()) go("weekHatch"); else toast("Finish today's spellings, times tables and reading to hatch it!"); });
    on("#nums", "click", function () { go("numbers"); });
    on("#album", "click", function () { go("album"); });
    on("#games", "click", function () { go("arcade"); });
    on("#gpack", "click", function () { go("giftPack"); });
    on("#stk", "click", function () { go("stickers", { back: function () { go("home"); } }); });
    $$("[data-hw]").forEach(function (b) { b.addEventListener("click", function () { go("hwHub", b.getAttribute("data-hw")); }); });
    $$("[data-done]").forEach(function (b) { b.addEventListener("click", function () { go("hwHub", b.getAttribute("data-done")); }); });
    $app.insertAdjacentHTML("beforeend", '<p class="appver">Sakina Study Guide · v' + esc(window.APP_VERSION || "") + "</p>");
    if (opts.weekly) setTimeout(function () { var w = $("#weekly"); if (w) w.scrollIntoView({ behavior: "smooth" }); }, 80);
  };
  function greeting() {
    var h = new Date().getHours();
    return h < 12 ? "Good morning! ☀️" : h < 17 ? "Good afternoon! 🌈" : "Good evening! 🌙";
  }

  // ---------------- spelling: flow ----------------
  var SP = null; // current spelling session

  VIEWS.spellDone = function () {
    var r = S.prog.days[today()].spell;
    $app.innerHTML = topbar("Today's spellings", true) +
      '<div class="card center"><div class="celebrate">🎉</div><h2>You did it today!</h2><p>You scored ' + r.score + " out of " + r.total + '.</p><p class="muted">Your next test is ready tomorrow. Words come back again and again until you know them really well.</p>' +
      '<button class="btn block sun" id="again">Practise again (just for fun)</button></div>';
    wireBack(function () { go("home"); });
    on("#again", "click", function () {
      var keys = Object.keys(S.prog.words).filter(function (k) { return S.prog.words[k].last === today(); });
      startSession({ mode: "practice", news: [], items: shuffle(keys) });
    });
  };

  VIEWS.spellStart = function () {
    var plan = buildDailyTest();
    if (!plan.items.length) {
      $app.innerHTML = topbar("Today's spellings", true) + '<div class="card center"><div class="celebrate">🏆</div><h2>Wow!</h2><p>You have learned every word. Ask a grown-up to add your school spellings.</p></div>';
      return wireBack(function () { go("home"); });
    }
    $app.innerHTML = topbar("Today's spellings", true) +
      '<div class="card center"><div style="font-size:64px">✏️</div><h2>' + plan.items.length + " words today</h2>" +
      (plan.news.length ? "<p>" + plan.news.length + " new word" + (plan.news.length > 1 ? "s" : "") + " to learn first, then the test.</p>" : "<p>All words you have met before. Let's see what you remember!</p>") +
      '<p class="muted">Tap 🔊 to hear each word. Turn your sound on!</p>' +
      '<button class="btn block" id="go">Let\'s go!</button></div>';
    wireBack(function () { go("home"); });
    on("#go", "click", function () { startSession({ mode: "daily", news: plan.news, items: plan.items }); });
  };

  VIEWS.trickyStart = function () {
    var keys = Object.keys(S.prog.words).filter(function (k) { var e = S.prog.words[k]; return e.x > 0 && e.b < 3; })
      .sort(function (a, b) { return S.prog.words[b].x - S.prog.words[a].x; }).slice(0, 8);
    startSession({ mode: "practice", news: keys.slice(), items: shuffle(keys), tricky: true });
  };

  function startSession(plan) {
    SP = { mode: plan.mode, news: plan.news.slice(), learnIndex: 0, queue: plan.items.slice(), total: plan.items.length,
           pos: 0, score: 0, firstTry: {}, retries: {}, wrongWords: [], answered: 0, lastUnit: null, tricky: plan.tricky, hw: plan.hw };
    if (SP.news.length) go("learn"); else go("test");
  }

  // Look, say, cover, write, check — for new (or tricky) words
  VIEWS.learn = function () {
    var key = SP.news[SP.learnIndex];
    var item = wordInfo(key);
    var unit = window.UNIT_INFO[item.unit] || window.UNIT_INFO.tricky;
    var showTip = SP.lastUnit !== item.unit;
    SP.lastUnit = item.unit;
    var stage = "look";
    function render() {
      $app.innerHTML = topbar(SP.tricky ? "Tricky word " + (SP.learnIndex + 1) + " of " + SP.news.length : "New word " + (SP.learnIndex + 1) + " of " + SP.news.length, true) +
        (showTip ? '<div class="tipbox" style="margin-bottom:14px"><b>' + esc(unit.title) + "</b><br>" + esc(unit.tip) + "</div>" : "") +
        '<div class="card center">' +
        '<p class="muted" style="margin:0">' + (stage === "look" ? "👀 Look and say it" : "✍️ Now write it from memory") + "</p>" +
        '<div class="bigword ' + (stage === "write" ? "covered" : "") + '">' + esc(item.word) + "</div>" +
        '<button class="speak" id="say" aria-label="Hear the word">🔊</button>' +
        (item.sentence ? '<p class="sentence">' + (stage === "write" ? blankSentence(item.sentence, item.word) : esc(item.sentence)) + "</p>" : "") +
        (stage === "look"
          ? '<button class="btn block" id="cover">Cover it 🙈</button>'
          : '<input class="spellinput" id="inp" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="type it here"><div id="fb"></div><div style="height:12px"></div><button class="btn block" id="check">Check ✓</button>') +
        "</div>";
      wireBack(function () { if (SP.hw) go("job", SP.hw.ctx); else go("home"); });
      on("#say", "click", function () { speakWord(item); });
      if (stage === "look") {
        on("#cover", "click", function () { stage = "write"; render(); setTimeout(function () { var i = $("#inp"); if (i) i.focus(); }, 50); });
      } else {
        var check = function () {
          var v = $("#inp").value;
          if (!v.trim()) return;
          if (sameWord(v, item.word)) {
            $("#fb").innerHTML = '<div class="feedback good">Brilliant! ⭐</div>';
            setTimeout(next, 900);
          } else {
            $("#fb").innerHTML = '<div class="feedback bad">Nearly! Look again:<div class="letters">' + diffLetters(v, item.word) + "</div></div>";
            stage = "look";
            setTimeout(function () { var b = $("#check"); if (b) { b.textContent = "Look again 👀"; b.onclick = function () { render(); }; } }, 10);
          }
        };
        on("#check", "click", check);
        on("#inp", "keydown", function (e) { if (e.key === "Enter") check(); });
      }
    }
    function next() {
      SP.learnIndex++;
      if (SP.learnIndex < SP.news.length) go("learn"); else go("testIntro");
    }
    render();
    if (stage === "look") setTimeout(function () { speakWord(item); }, 250);
  };

  VIEWS.testIntro = function () {
    $app.innerHTML = topbar("Ready?", false) +
      '<div class="card center"><div style="font-size:64px">🎧</div><h2>Test time!</h2><p>Listen to each word, then type it. No peeking!</p><button class="btn block" id="go">Start the test</button></div>';
    on("#go", "click", function () { go("test"); });
  };

  VIEWS.test = function () {
    if (!SP.queue.length) return go("spellResult");
    var key = SP.queue[0];
    var item = wordInfo(key);
    var isRetry = SP.retries[key] > 0;
    var done = Object.keys(SP.firstTry).length;
    $app.innerHTML = topbar((SP.mode === "daily" ? "Spelling test" : SP.hw ? "Grown-up test" : "Practice") + " · " + Math.min(done + 1, SP.total) + " of " + SP.total, true) +
      '<div class="progressbar"><div style="width:' + Math.round(done / SP.total * 100) + '%"></div></div>' +
      '<div class="card center">' + (isRetry ? '<p class="muted">Let\'s try this one again 💪</p>' : "") +
      '<button class="speak" id="say" aria-label="Hear the word">🔊</button>' +
      (item.sentence ? '<p class="sentence">' + blankSentence(item.sentence, item.word) + "</p>" : '<p class="sentence">Spell the word you hear.</p>') +
      '<input class="spellinput" id="inp" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="type the word">' +
      '<div id="fb"></div><div style="height:12px"></div><button class="btn block" id="check">Check ✓</button></div>';
    wireBack(function () { if (confirm("Stop the test? Your answers so far are saved.")) { save(true); if (SP.hw) go("job", SP.hw.ctx); else go("home"); } });
    on("#say", "click", function () { speakWord(item); setTimeout(function () { var i = $("#inp"); if (i) i.focus(); }, 50); });
    setTimeout(function () { speakWord(item); var i = $("#inp"); if (i) i.focus(); }, 300);

    var answered = false;
    function check() {
      var v = $("#inp").value;
      if (!v.trim() || answered) return;
      answered = true;
      var ok = sameWord(v, item.word);
      var first = !(key in SP.firstTry);
      if (first) {
        SP.firstTry[key] = ok;
        if (ok) { SP.score++; if (SP.mode === "daily") S.prog.stars = (S.prog.stars || 0) + 1; }
        else SP.wrongWords.push(key);
        if (SP.mode === "daily" || SP.hw) { record(key, ok); save(); }
      }
      SP.queue.shift();
      if (ok) {
        var capNote = v.trim() !== item.word && item.word[0] === item.word[0].toUpperCase() ? "<br><small>Remember the capital letter: " + esc(item.word) + "</small>" : "";
        $("#fb").innerHTML = '<div class="feedback good">' + pick(["Yes! ⭐", "Super! 🌟", "Correct! 🎉", "Amazing! ✨", "Well done! 👏"]) + capNote + "</div>";
        $("#check").textContent = "Next →";
        $("#check").onclick = function () { go("test"); };
      } else {
        // copy it correctly while it is shown, then it comes back later
        SP.retries[key] = (SP.retries[key] || 0) + 1;
        if (SP.retries[key] <= 2) SP.queue.splice(Math.min(SP.queue.length, 3), 0, key);
        $("#fb").innerHTML = '<div class="feedback bad">Not quite. It\'s spelt:<div class="letters">' + diffLetters(v, item.word) + "</div>Type it while you look 👀</div>";
        $("#inp").value = ""; $("#inp").placeholder = item.word; $("#inp").focus();
        $("#check").textContent = "I copied it ✓";
        $("#check").onclick = function () {
          if (sameWord($("#inp").value, item.word)) go("test");
          else { $("#inp").value = ""; toast("Copy it carefully, letter by letter."); }
        };
      }
    }
    on("#check", "click", check);
    on("#inp", "keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); $("#check").click(); } });
  };

  VIEWS.spellResult = function () {
    if (SP.hw) return go("hwSpellDone");
    var total = SP.total, score = SP.score;
    var t = today();
    var newBest = false;
    if (SP.mode === "daily") {
      var d = dayRec(t);
      d.spell = { score: score, total: total, wrong: SP.wrongWords.map(function (k) { return wordInfo(k).word; }) };
      S.prog.stars = (S.prog.stars || 0) + 5;
      var st = streak();
      if (st > (S.prog.best || 0)) { S.prog.best = st; newBest = st > 1; }
      save(true);
    }
    var gift = SP.mode === "daily" ? giftCheck("spell") : SP.tricky ? giftCheck("tricky") : null;
    var st2 = streak();
    var pct = total ? score / total : 0;
    var badge = [30, 14, 7, 3].find(function (n) { return st2 === n; });
    $app.innerHTML = topbar("Finished!", false) +
      '<div class="card center"><div class="celebrate">' + (pct === 1 ? "🏆" : pct >= 0.7 ? "🌟" : "💪") + "</div>" +
      '<div class="score">' + score + " / " + total + "</div>" +
      "<p>" + (pct === 1 ? "Perfect! Every word right first time!" : pct >= 0.7 ? "Great spelling!" : "Good try! Practice makes progress.") + "</p>" +
      (SP.mode === "daily" ? '<p><b>🔥 ' + st2 + " day streak!</b>" + (newBest ? " That's your best ever!" : "") + "</p>" : "") +
      (SP.tricky ? '<p><b>🔥 ' + streakFor("tricky") + " day tricky words streak!</b></p>" : "") +
      (badge && SP.mode === "daily" ? '<div class="tipbox">🏅 You earned the <b>' + badge + "-day streak</b> badge!</div>" : "") +
      (SP.wrongWords.length ? '<p style="margin-top:14px">These words will come back tomorrow:</p><div class="chips" style="justify-content:center">' +
        SP.wrongWords.map(function (k) { return '<span class="chip bad">' + esc(wordInfo(k).word) + "</span>"; }).join("") + "</div>" : "") +
      giftButton(gift) +
      '<div style="height:12px"></div><button class="btn block' + (gift && !gift.none ? " ghost" : "") + '" id="home">Back home</button></div>';
    on("#home", "click", function () { go("home"); });
    wireGift(gift, function () { go("home"); });
  };

  // ---------------- book quiz ----------------
  var BK = { photos: [], title: "", quiz: null, i: 0, score: 0 };

  function shrinkImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var max = 1280, w = img.naturalWidth, h = img.naturalHeight;
        var s = Math.min(1, max / Math.max(w, h));
        var c = document.createElement("canvas");
        c.width = Math.round(w * s); c.height = Math.round(h * s);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Couldn't open that photo.")); };
      img.src = url;
    });
  }

  VIEWS.book = function () {
    var past = (S.prog.books || []).slice(-3).reverse();
    $app.innerHTML = topbar("My book quiz", true) +
      (S.bookQuiz ? "" : '<div class="tipbox" style="margin-bottom:14px">The book quiz needs a grown-up to switch it on first (see the setup guide).</div>') +
      '<div class="card"><h2>📷 Snap your book</h2><p>Take a photo of the <b>cover</b>. For the best quiz, also snap <b>2 or 3 pages</b> you have read.</p>' +
      '<div class="thumbs" id="thumbs"></div>' +
      '<label class="btn block sun filebtn" style="margin:0">📷 Take a photo<input type="file" id="file" accept="image/*" capture="environment"></label>' +
      '<label class="btn block ghost filebtn" style="margin-top:10px">🖼️ Choose photos<input type="file" id="files" accept="image/*" multiple></label>' +
      '<label for="title">Book name (if you know it)</label><input id="title" value="' + esc(BK.title) + '" placeholder="e.g. The Owl Who Was Afraid of the Dark">' +
      '<div class="err" id="err"></div><div style="height:14px"></div><button class="btn block" id="make">Make my quiz ✨</button></div>' +
      (past.length ? '<div class="card"><h3>My last quizzes</h3>' + past.map(function (b) { return "<p>📘 <b>" + esc(b.title || "My book") + "</b> — " + b.score + "/" + b.total + ' <span class="muted">' + niceDate(b.date) + "</span></p>"; }).join("") + "</div>" : "");
    wireBack(function () { go("home"); });
    function drawThumbs() {
      $("#thumbs").innerHTML = BK.photos.map(function (p, i) { return '<div class="thumb"><img src="' + p + '" alt="Photo ' + (i + 1) + '"><button data-i="' + i + '" aria-label="Remove photo">×</button></div>'; }).join("");
      $$("#thumbs button").forEach(function (b) { b.addEventListener("click", function () { BK.photos.splice(+b.getAttribute("data-i"), 1); drawThumbs(); }); });
    }
    function addFiles(list) {
      var files = Array.prototype.slice.call(list || []);
      var room = 4 - BK.photos.length;
      if (room <= 0) return toast("You can use up to 4 photos.");
      Promise.all(files.slice(0, room).map(shrinkImage)).then(function (urls) {
        BK.photos = BK.photos.concat(urls); drawThumbs();
      }).catch(function (e) { toast(e.message); });
    }
    on("#file", "change", function (e) { addFiles(e.target.files); e.target.value = ""; });
    on("#files", "change", function (e) { addFiles(e.target.files); e.target.value = ""; });
    on("#title", "input", function (e) { BK.title = e.target.value; });
    on("#make", "click", function () {
      if (!BK.photos.length) { $("#err").textContent = "Take a photo of your book first!"; return; }
      $app.innerHTML = topbar("My book quiz", false) + '<div class="card center"><div class="loader"></div><h2>Reading your book…</h2><p class="muted">This takes about 20 seconds.</p></div>';
      api("/book-quiz", { method: "POST", body: { images: BK.photos, title: BK.title } }).then(function (q) {
        if (q.needPages || !q.questions.length) {
          go("book");
          $("#err").textContent = "I don't know this book yet. Please add photos of 2 or 3 pages you've read.";
          return;
        }
        BK.quiz = q; BK.i = 0; BK.score = 0;
        go("bookQ");
      }).catch(function (e) { go("book"); $("#err").textContent = e.message; });
    });
    drawThumbs();
  };

  VIEWS.bookQ = function () {
    var q = BK.quiz, item = q.questions[BK.i];
    var typeLabel = { retrieval: "🔍 Find it", vocabulary: "📖 Word meaning", inference: "🤔 Think about it", prediction: "🔮 Predict", summary: "📝 Sum it up" }[item.type] || "❓ Question";
    $app.innerHTML = topbar((q.title || "My book") + " · " + (BK.i + 1) + "/" + q.questions.length, true) +
      '<div class="progressbar"><div style="width:' + Math.round(BK.i / q.questions.length * 100) + '%"></div></div>' +
      '<div class="card"><div class="row"><span class="chip">' + typeLabel + '</span><div class="spacer"></div><button class="iconbtn" id="say" aria-label="Read it to me">🔊</button></div>' +
      '<h2 style="margin-top:14px">' + esc(item.q) + "</h2>" +
      item.options.map(function (o, i) { return '<button class="choice" data-i="' + i + '">' + esc(o) + "</button>"; }).join("") +
      '<div id="fb"></div></div>';
    wireBack(function () { if (confirm("Stop the quiz?")) go("home"); });
    on("#say", "click", function () { speak(item.q + ". " + item.options.map(function (o, i) { return "Answer " + (i + 1) + ": " + o; }).join(". "), 0.9); });
    $$(".choice").forEach(function (b) {
      b.addEventListener("click", function () {
        var i = +b.getAttribute("data-i");
        var ok = i === item.answer;
        if (ok) BK.score++;
        $$(".choice").forEach(function (c, j) { c.disabled = true; if (j === item.answer) c.classList.add("right"); else if (j === i) c.classList.add("wrong"); });
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? "Yes! ⭐ " : "Not quite. ") + esc(item.explain || "") + "</div>" +
          '<button class="btn block" id="next">' + (BK.i + 1 < q.questions.length ? "Next →" : "See my score") + "</button>";
        on("#next", "click", function () { BK.i++; if (BK.i < q.questions.length) go("bookQ"); else go("bookResult"); });
      });
    });
  };

  VIEWS.bookResult = function () {
    var q = BK.quiz, total = q.questions.length;
    S.prog.books.push({ date: today(), title: q.title || BK.title || "My book", author: q.author || "", score: BK.score, total: total });
    if (S.prog.books.length > 100) S.prog.books = S.prog.books.slice(-100);
    S.prog.stars = (S.prog.stars || 0) + BK.score;
    var d = dayRec(); d.books = (d.books || 0) + 1;
    save(true);
    var pct = BK.score / total;
    $app.innerHTML = topbar("Quiz finished!", false) +
      '<div class="card center"><div class="celebrate">' + (pct >= 0.9 ? "🏆" : pct >= 0.6 ? "📚" : "💪") + '</div><div class="score">' + BK.score + " / " + total + "</div>" +
      "<p>" + (pct >= 0.9 ? "You really understood that book!" : pct >= 0.6 ? "Great reading!" : "Good try! Maybe read it again and have another go.") + "</p>" +
      '<p class="muted">+' + BK.score + ' stars</p><button class="btn block" id="home">Back home</button></div>';
    BK = { photos: [], title: "", quiz: null, i: 0, score: 0 };
    on("#home", "click", function () { go("home"); });
  };

  // ---------------- number families ----------------
  var LEVELS = {
    add: [
      { name: "Bonds to 10", gen: function () { var a = rand(1, 9); return [a, 10 - a, 10]; } },
      { name: "Bonds to 20", gen: function () { var c = rand(11, 20), a = rand(2, c - 2); return [a, c - a, c]; } },
      { name: "Adding tens", gen: function () { var a = rand(1, 8), b = rand(1, 9 - a); return [a * 10, b * 10, (a + b) * 10]; } },
      { name: "Tens and ones", gen: function () { var a; do { a = rand(12, 89); } while (a % 10 === 0); var b = rand(2, Math.min(9, 99 - a)); return [a, b, a + b]; } },
      { name: "Two-digit numbers", gen: function () { var a = rand(11, 78), b = rand(11, 99 - a); return [a, b, a + b]; } }
    ],
    mult: [
      { name: "2, 5 and 10", tables: [2, 5, 10] },
      { name: "3 times table", tables: [3] },
      { name: "4 times table", tables: [4] },
      { name: "8 times table", tables: [8] },
      { name: "All Year 3 tables", tables: [2, 3, 4, 5, 8, 10] }
    ]
  };
  function genFamily(kind, level) {
    if (kind === "add") return LEVELS.add[level].gen();
    var t = pick(LEVELS.mult[level].tables), b = rand(2, 12);
    return Math.random() < 0.5 ? [t, b, t * b] : [b, t, t * b];
  }
  var OPS = { add: ["+", "−"], mult: ["×", "÷"] };
  function factsOf(kind, f) {
    var a = f[0], b = f[1], c = f[2], p = OPS[kind][0], m = OPS[kind][1];
    return [[a, p, b, c], [b, p, a, c], [c, m, a, b], [c, m, b, a]];
  }
  function factText(x) { return x[0] + " " + x[1] + " " + x[2] + " = " + x[3]; }

  function familySvg(kind, f) {
    var c1 = kind === "add" ? "#ff7a59" : "#7b5ea7";
    return '<svg class="family-svg" viewBox="0 0 300 232" role="img" aria-label="Number family ' + f.join(", ") + '">' +
      '<line x1="150" y1="58" x2="70" y2="160" stroke="#d9cbb3" stroke-width="6"/><line x1="150" y1="58" x2="230" y2="160" stroke="#d9cbb3" stroke-width="6"/><line x1="70" y1="160" x2="230" y2="160" stroke="#d9cbb3" stroke-width="6" stroke-dasharray="8 8"/>' +
      '<circle cx="150" cy="52" r="42" fill="' + c1 + '"/><text x="150" y="64" text-anchor="middle" font-family="Lexend" font-weight="800" font-size="' + (f[2] > 99 ? 28 : 34) + '" fill="#fff">' + f[2] + "</text>" +
      '<circle cx="70" cy="160" r="38" fill="#2a9d8f"/><text x="70" y="171" text-anchor="middle" font-family="Lexend" font-weight="800" font-size="30" fill="#fff">' + f[0] + "</text>" +
      '<circle cx="230" cy="160" r="38" fill="#4ea8de"/><text x="230" y="171" text-anchor="middle" font-family="Lexend" font-weight="800" font-size="30" fill="#fff">' + f[1] + "</text>" +
      '<text x="150" y="226" text-anchor="middle" font-family="Lexend" font-size="13" fill="#6b7680">' + (kind === "add" ? "top = the whole · bottom = the parts" : "top = the total · bottom = the two numbers we multiply") + "</text></svg>";
  }
  function pictureSvg(kind, f) {
    if (kind === "add") {
      var W = 300, wa = Math.max(40, Math.round(W * f[0] / f[2])), wb = W - wa;
      return '<svg class="family-svg" viewBox="0 0 300 110" role="img" aria-label="Bar model">' +
        '<rect x="0" y="4" width="300" height="44" rx="10" fill="#ffe1d8" stroke="#ff7a59" stroke-width="3"/><text x="150" y="34" text-anchor="middle" font-family="Lexend" font-weight="800" font-size="22" fill="#23303b">' + f[2] + "</text>" +
        '<rect x="0" y="58" width="' + (wa - 3) + '" height="44" rx="10" fill="#d9f2ee" stroke="#2a9d8f" stroke-width="3"/><text x="' + (wa / 2) + '" y="88" text-anchor="middle" font-family="Lexend" font-weight="800" font-size="22" fill="#23303b">' + f[0] + "</text>" +
        '<rect x="' + (wa + 3) + '" y="58" width="' + (wb - 3) + '" height="44" rx="10" fill="#ddeefa" stroke="#4ea8de" stroke-width="3"/><text x="' + (wa + wb / 2) + '" y="88" text-anchor="middle" font-family="Lexend" font-weight="800" font-size="22" fill="#23303b">' + f[1] + "</text></svg>";
    }
    var rows = f[0], cols = f[1], gap = Math.min(24, Math.floor(290 / Math.max(cols, 1))), r = Math.max(4, gap / 2 - 2);
    var h = rows * gap + 10, dots = "";
    for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) dots += '<circle cx="' + (10 + x * gap + gap / 2) + '" cy="' + (5 + y * gap + gap / 2) + '" r="' + r + '" fill="' + (y % 2 ? "#7b5ea7" : "#2a9d8f") + '"/>';
    return '<svg class="family-svg" viewBox="0 0 ' + (cols * gap + 20) + " " + h + '" role="img" aria-label="' + rows + " rows of " + cols + '">' + dots + "</svg>" +
      '<p class="muted center">' + rows + " rows of " + cols + " = " + f[2] + " dots. Turn it sideways: " + cols + " rows of " + rows + ".</p>";
  }

  VIEWS.numbers = function () {
    var a = S.prog.maths.add, m = S.prog.maths.mult;
    $app.innerHTML = topbar("Number families", true) +
      '<div class="tipbox" style="margin-bottom:14px">A <b>number family</b> is 3 numbers that belong together. Know one fact and you know <b>four</b>!</div>' +
      familyCard("add", "➕➖", "Add & take away families", a) + familyCard("mult", "✖️➗", "Times & share families", m);
    wireBack(function () { go("home"); });
    $$("[data-learn]").forEach(function (b) { b.addEventListener("click", function () { go("famLearn", b.getAttribute("data-learn")); }); });
    $$("[data-test]").forEach(function (b) { b.addEventListener("click", function () { go("famTest", b.getAttribute("data-test")); }); });
    $$(".lvl").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-k"), l = +b.getAttribute("data-l");
        S.prog.maths[k].level = l; save(); go("numbers");
      });
    });
  };
  function familyCard(kind, emoji, title, m) {
    var last = m.history.filter(function (h) { return h.level === m.level; }).slice(-1)[0];
    return '<div class="card"><h2>' + emoji + " " + title + "</h2>" +
      '<div class="levels">' + LEVELS[kind].map(function (L, i) {
        return '<button class="lvl ' + (i === m.level ? "on" : "") + '" data-k="' + kind + '" data-l="' + i + '" ' + (i > m.unlocked ? "disabled" : "") + ">" + (i > m.unlocked ? "🔒 " : "") + (i + 1) + ". " + L.name + "</button>";
      }).join("") + "</div>" +
      (last ? '<p class="muted">Last test at this level: ' + last.score + "/" + last.total + "</p>" : '<p class="muted">Get 9 or 10 out of 10 twice to unlock the next level.</p>') +
      '<div class="row"><button class="btn ghost" data-learn="' + kind + '" style="flex:1">💡 Learn</button><button class="btn" data-test="' + kind + '" style="flex:1">✏️ Test</button></div></div>';
  }

  VIEWS.famLearn = function (kind) {
    var m = S.prog.maths[kind];
    var f = genFamily(kind, m.level);
    var shown = 0;
    var facts = factsOf(kind, f);
    var intro = kind === "add"
      ? "<p>The <b>two parts</b> join together to make the <b>whole</b>.</p><p>➕ Part + part = whole. You can add them either way round!</p><p>➖ Whole − one part = the other part.</p>"
      : "<p>Two numbers <b>multiply</b> to make the <b>total</b>.</p><p>✖️ You can multiply either way round!</p><p>➗ Total ÷ one number = the other number. Dividing means sharing into equal groups.</p>";
    function render() {
      $app.innerHTML = topbar(kind === "add" ? "Add & take away families" : "Times & share families", true) +
        '<div class="card">' + intro + "</div>" +
        '<div class="card center"><h3>The ' + f.join(", ") + " family</h3>" + familySvg(kind, f) +
        '<div class="facts">' + facts.map(function (x, i) { return '<div class="fact ' + (i < shown ? "show" : "") + '">' + factText(x) + "</div>"; }).join("") + "</div>" +
        (shown < 4 ? '<button class="btn block sun" id="more">Show fact ' + (shown + 1) + " of 4</button>" : '<p><b>4 facts from 1 family! 🎉</b></p>') +
        '<div style="height:14px"></div>' + pictureSvg(kind, f) +
        '<div style="height:10px"></div><div class="row"><button class="btn ghost" id="new" style="flex:1">🔄 New family</button><button class="btn" id="test" style="flex:1">I\'m ready ✏️</button></div></div>';
      wireBack(function () { go("numbers"); });
      on("#more", "click", function () { var fx = facts[shown]; shown++; render(); speak(sayFact(kind, fx), 0.9); });
      on("#new", "click", function () { f = genFamily(kind, m.level); facts = factsOf(kind, f); shown = 0; render(); });
      on("#test", "click", function () { go("famTest", kind); });
    }
    render();
  };
  function sayFact(kind, x) {
    var w = { "+": "add", "−": "take away", "×": "times", "÷": "divided by" };
    return x[0] + " " + w[x[1]] + " " + x[2] + " equals " + x[3];
  }

  function makeQuestions(kind, level) {
    var qs = [], used = {};
    var types = shuffle(["miss", "miss", "miss", "miss", "miss", "miss", "if", "if", "not", "not"]);
    types.forEach(function (type) {
      var f, tries = 0;
      do { f = genFamily(kind, level); tries++; } while (used[f.slice().sort().join(",")] && tries < 20);
      used[f.slice().sort().join(",")] = 1;
      var facts = factsOf(kind, f);
      if (type === "miss") {
        var fx = pick(facts), hide = pick([0, 2, 3]);
        qs.push({ type: type, f: f, fact: fx, hide: hide, answer: fx[hide] });
      } else if (type === "if") {
        var given = pick(facts.slice(0, 2)), ask = pick(facts.slice(2));
        qs.push({ type: type, f: f, given: given, ask: ask, answer: ask[3] });
      } else {
        var wrong = Math.random() < 0.5
          ? [f[2], OPS[kind][0], f[0], f[1]]
          : (function () { var x = pick(facts).slice(); var d = kind === "add" ? pick([1, 2, 10]) : pick([1, 2]); x[3] = x[3] + (Math.random() < 0.5 && x[3] > d ? -d : d); return x; })();
        var opts = shuffle(shuffle(facts).slice(0, 3).concat([wrong]));
        qs.push({ type: type, f: f, options: opts, answer: opts.indexOf(wrong) });
      }
    });
    return qs;
  }

  var FT = null;
  VIEWS.famTest = function (kind) {
    var m = S.prog.maths[kind];
    FT = { kind: kind, level: m.level, qs: makeQuestions(kind, m.level), i: 0, score: 0 };
    go("famQ");
  };
  VIEWS.famQ = function () {
    var q = FT.qs[FT.i], kind = FT.kind;
    var body;
    if (q.type === "miss") {
      body = '<p class="muted center">Find the missing number</p><div class="eq">' + q.fact.map(function (x, i) {
        var tok = i === q.hide ? '<span class="box">?</span>' : esc(x);
        return i === 2 ? tok + " =" : tok;
      }).join(" ") + "</div>";
    } else if (q.type === "if") {
      body = '<p class="center">If you know</p><div class="eq" style="font-size:28px">' + esc(factText(q.given)) + '</div><p class="center">then what is</p><div class="eq">' + esc(q.ask[0] + " " + q.ask[1] + " " + q.ask[2]) + ' = <span class="box">?</span></div>';
    } else {
      body = '<p class="center">Which fact is <b>NOT</b> in the <b>' + q.f.join(", ") + "</b> family?</p>" +
        q.options.map(function (o, i) { return '<button class="choice center" data-i="' + i + '" style="font-size:22px;font-weight:700">' + esc(factText(o)) + "</button>"; }).join("");
    }
    $app.innerHTML = topbar((kind === "add" ? "➕➖ " : "✖️➗ ") + "Question " + (FT.i + 1) + " of 10", true) +
      '<div class="progressbar"><div style="width:' + (FT.i * 10) + '%"></div></div><div class="card">' + body +
      (q.type !== "not" ? '<input id="ans" class="spellinput" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="?"><div style="height:12px"></div><button class="btn block" id="check">Check ✓</button>' : "") +
      '<div id="fb"></div></div>';
    wireBack(function () { if (confirm("Stop the test?")) go("numbers"); });
    function done(ok, shown) {
      if (ok) { FT.score++; S.prog.stars = (S.prog.stars || 0) + 1; }
      var expl = "The family is " + q.f.join(", ") + ". " + factsOf(kind, q.f).map(factText).join(" · ");
      $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? pick(["Correct! ⭐", "Brilliant! 🌟", "Yes! 🎉"]) : "The answer is " + esc(shown) + ".") +
        '<br><small style="font-weight:500">' + esc(expl) + "</small></div>" +
        '<button class="btn block" id="next">' + (FT.i < 9 ? "Next →" : "See my score") + "</button>";
      var c = $("#check"); if (c) c.remove();
      on("#next", "click", function () { FT.i++; if (FT.i < FT.qs.length) go("famQ"); else go("famResult"); });
      $("#next").focus();
    }
    if (q.type === "not") {
      $$(".choice").forEach(function (b) {
        b.addEventListener("click", function () {
          var i = +b.getAttribute("data-i");
          $$(".choice").forEach(function (c, j) { c.disabled = true; if (j === q.answer) c.classList.add("right"); else if (j === i) c.classList.add("wrong"); });
          done(i === q.answer, factText(q.options[q.answer]));
        });
      });
    } else {
      setTimeout(function () { var a = $("#ans"); if (a) a.focus(); }, 50);
      var check = function () {
        var v = $("#ans").value.trim();
        if (v === "") return;
        $("#ans").disabled = true;
        done(parseInt(v, 10) === q.answer, String(q.answer));
      };
      on("#check", "click", check);
      on("#ans", "keydown", function (e) { if (e.key === "Enter") check(); });
    }
  };
  VIEWS.famResult = function () {
    var kind = FT.kind, m = S.prog.maths[kind];
    m.history.push({ date: today(), level: FT.level, score: FT.score, total: 10 });
    if (m.history.length > 200) m.history = m.history.slice(-200);
    var unlocked = false;
    if (FT.score >= 9) {
      m.passes[FT.level] = (m.passes[FT.level] || 0) + 1;
      if (m.passes[FT.level] >= 2 && FT.level === m.unlocked && m.unlocked < LEVELS[kind].length - 1) {
        m.unlocked++; m.level = m.unlocked; unlocked = true;
      }
    }
    var d = dayRec(); d.maths = (d.maths || []).concat([{ kind: kind, level: FT.level, score: FT.score }]);
    save(true);
    var gift = giftCheck("nums");
    var need = FT.score >= 9 && !unlocked && FT.level === m.unlocked && m.unlocked < LEVELS[kind].length - 1 ? 2 - (m.passes[FT.level] || 0) : 0;
    $app.innerHTML = topbar("Finished!", false) +
      '<div class="card center"><div class="celebrate">' + (unlocked ? "🔓" : FT.score >= 9 ? "🌟" : FT.score >= 6 ? "👍" : "💪") + '</div><div class="score">' + FT.score + " / 10</div>" +
      (unlocked ? "<p><b>New level unlocked: " + esc(LEVELS[kind][m.level].name) + "!</b></p>" : "") +
      (need > 0 ? "<p>One more score of 9 or 10 to unlock the next level!</p>" : "") +
      (FT.score < 6 ? "<p>Try the 💡 Learn page, then have another go.</p>" : "") +
      '<p><b>🔥 ' + streakFor("nums") + " day number families streak!</b></p>" + giftButton(gift) + '<div style="height:12px"></div>' +
      '<div class="row"><button class="btn ghost" id="again" style="flex:1">Again</button><button class="btn" id="back2" style="flex:1">Done</button></div></div>';
    on("#again", "click", function () { go("famTest", kind); });
    on("#back2", "click", function () { go("numbers"); });
    wireGift(gift, function () { go("numbers"); });
  };

  // ---------------- parent ----------------
  var PD = { children: [] };
  VIEWS.parent = function () {
    $app.innerHTML = topbar("Parent dashboard", false) + '<div class="loader"></div>';
    api("/dashboard").then(function (r) {
      PD.children = r.children.map(function (c) { c.progress = normaliseProgressCopy(c.progress); return c; });
      renderParent();
    }).catch(function (e) { if (e.status === 401) return signOut(); $app.innerHTML = '<div class="card">' + esc(e.message) + "</div>"; });
  };
  function normaliseProgressCopy(p) { return normaliseProgress(JSON.parse(JSON.stringify(p || {}))); }
  function childStreak(p) {
    var d = today();
    if (!(p.days[d] && p.days[d].spell)) d = addDays(d, -1);
    var n = 0; while (p.days[d] && p.days[d].spell) { n++; d = addDays(d, -1); }
    return n;
  }
  function lastActive(p) {
    var ds = Object.keys(p.days).sort();
    return ds.length ? ds[ds.length - 1] : null;
  }
  function renderParent() {
    $app.innerHTML = '<div class="topbar"><div class="title">Parent dashboard</div><button class="iconbtn" id="out" aria-label="Sign out">⏻</button></div>' +
      PD.children.map(function (c) {
        var p = c.progress, st = childStreak(p), la = lastActive(p);
        var words = Object.keys(p.words), mastered = words.filter(function (k) { return p.words[k].b >= MASTERED; }).length;
        var doneToday = p.days[today()] && p.days[today()].spell;
        return '<button class="tile" data-id="' + esc(c.id) + '"><div class="emoji bg-sun">🦊</div><div><div class="t">' + esc(c.name) + "</div>" +
          '<div class="s">🔥 ' + st + " day streak · " + mastered + " mastered · " + words.length + " started<br>" +
          (la ? "Last active " + (la === today() ? "today" : niceDate(la)) : "Not started yet") + "</div></div>" +
          (doneToday ? '<span class="badge">✓ Today</span>' : '<span class="badge" style="background:#fff1c7;color:#8a6a00">Not yet</span>') + "</button>";
      }).join("") +
      '<div class="card"><h3>Family</h3><div class="row wrap"><button class="btn small" id="addc">➕ Add a child</button><button class="btn small ghost" id="ppin">Change parent PIN</button></div></div>';
    var rel = window.APP_RELEASES || [];
    $app.insertAdjacentHTML("beforeend", '<div class="card"><h3>App version ' + esc(window.APP_VERSION || "") + '</h3>' +
      rel.slice(0, 5).map(function (r) { return '<div class="logrow"><b>v' + esc(r[0]) + "</b> · " + niceDate(r[1]) + '<br><small class="muted">' + esc(r[2]) + "</small></div>"; }).join("") + "</div>");
    on("#out", "click", function () { signOut(); });
    $$(".tile[data-id]").forEach(function (b) { b.addEventListener("click", function () { go("parentChild", b.getAttribute("data-id")); }); });
    on("#addc", "click", function () {
      var name = prompt("Child's name?"); if (!name) return;
      var pin = prompt("Choose a PIN for " + name + " (4–8 numbers)"); if (!pin) return;
      api("/parent/child", { method: "POST", body: { name: name, pin: pin } }).then(function () { toast("Added " + name); go("parent"); }).catch(function (e) { alert(e.message); });
    });
    on("#ppin", "click", function () {
      var pin = prompt("New parent PIN (4–8 numbers)"); if (!pin) return;
      api("/parent/pin", { method: "PUT", body: { pin: pin } }).then(function () { toast("Parent PIN changed"); }).catch(function (e) { alert(e.message); });
    });
  }

  VIEWS.parentChild = function (id) {
    var c = PD.children.find(function (x) { return x.id === id; });
    if (!c) return go("parent");
    var p = c.progress, words = Object.keys(p.words);
    var boxes = [0, 0, 0]; // learning, getting there, mastered
    words.forEach(function (k) { var b = p.words[k].b; boxes[b >= MASTERED ? 2 : b >= 3 ? 1 : 0]++; });
    var notStarted = Math.max(0, ORDER.length - words.filter(function (k) { return ORDER_MAP[k]; }).length);
    var totalBar = words.length + notStarted || 1;
    var cal = ""; for (var i = 13; i >= 0; i--) { var d = addDays(today(), -i); cal += '<div class="' + (p.days[d] && p.days[d].spell ? "on" : "") + '" title="' + d + '"></div>'; }
    var trickiest = words.filter(function (k) { return p.words[k].x > 0; }).sort(function (a, b) { return p.words[b].x - p.words[a].x; }).slice(0, 10);
    var tests = Object.keys(p.days).filter(function (d) { return p.days[d].spell; }).sort().reverse().slice(0, 7);
    var cs = p.settings || {};
    var schoolText = (p.school || []).map(function (s) { return s.word + (s.sentence ? " | " + s.sentence : ""); }).join("\n");
    var mathRow = function (k, label) {
      var m = p.maths[k], last = m.history.slice(-3).reverse();
      return "<tr><td>" + label + "</td><td>Level " + (m.level + 1) + ": " + esc(LEVELS[k][m.level].name) + "</td><td>" + (last.length ? last.map(function (h) { return h.score + "/10"; }).join(", ") : "—") + "</td></tr>";
    };
    $app.innerHTML = topbar(c.name, true) +
      '<div class="stats"><div class="stat"><div class="big">🔥 ' + childStreak(p) + '</div><div class="lbl">day streak · best ' + (p.best || 0) + '</div></div><div class="stat"><div class="big">⭐ ' + (p.stars || 0) + '</div><div class="lbl">stars</div></div></div>' +
      '<div class="card"><h3>✏️ Spellings</h3><p class="muted">Last 14 days</p><div class="cal">' + cal + "</div>" +
      '<div class="boxbar" style="margin-top:14px"><span style="width:' + (boxes[2] / totalBar * 100) + '%;background:#2bb673"></span><span style="width:' + (boxes[1] / totalBar * 100) + '%;background:#ffc93c"></span><span style="width:' + (boxes[0] / totalBar * 100) + '%;background:#ff7a59"></span></div>' +
      '<div class="legend"><span><i style="background:#2bb673"></i>Mastered ' + boxes[2] + '</span><span><i style="background:#ffc93c"></i>Getting there ' + boxes[1] + '</span><span><i style="background:#ff7a59"></i>Learning ' + boxes[0] + '</span><span><i style="background:#f1e8d8"></i>Not started ' + notStarted + "</span></div>" +
      (tests.length ? '<table style="margin-top:12px"><tr><th>Day</th><th>Score</th><th>Missed</th></tr>' + tests.map(function (d) { var r = p.days[d].spell; return "<tr><td>" + niceDate(d) + "</td><td>" + (r.credited ? "Added by a grown-up" : r.score + "/" + r.total) + "</td><td>" + esc((r.wrong || []).join(", ")) + "</td></tr>"; }).join("") + "</table>" : '<p class="muted" style="margin-top:12px">No tests yet.</p>') +
      (trickiest.length ? '<p style="margin-top:12px"><b>Trickiest words</b></p><div class="chips">' + trickiest.map(function (k) { return '<span class="chip bad">' + esc(p.words[k].w) + " ✗" + p.words[k].x + "</span>"; }).join("") + "</div>" : "") +
      "</div>" +
      '<div class="card"><h3>🏫 This week\'s school spellings</h3><p class="muted">Type the words from Heathland\'s homework sheet, one per line. These are taught first and tested every day until known. Add a sentence after a | if you like.</p>' +
      '<textarea id="school" placeholder="neighbour | Our neighbour has a fluffy dog.&#10;weight&#10;eight">' + esc(schoolText) + "</textarea>" +
      '<div style="height:10px"></div><button class="btn block" id="saveSchool">Save school spellings</button></div>' +
      '<div class="card"><h3>⚙️ Daily test</h3><div class="row"><div style="flex:1"><label>New words a day</label><select id="npd">' +
      [1, 2, 3, 4, 5, 6].map(function (n) { return "<option " + ((cs.newPerDay || 3) === n ? "selected" : "") + ">" + n + "</option>"; }).join("") + '</select></div><div style="flex:1"><label>Words per test</label><select id="tl">' +
      [6, 8, 10, 12, 15, 20].map(function (n) { return "<option " + ((cs.testLen || 10) === n ? "selected" : "") + ">" + n + "</option>"; }).join("") + "</select></div></div>" +
      '<label>Start new words from</label><select id="sw"><option value="">Autumn 1 · Week 1 (the beginning)</option>' +
      window.SPELLING_WEEKS.map(function (wk) { return '<option value="' + wk.id + '" ' + (cs.startWeek === wk.id ? "selected" : "") + ">" + esc(wk.term + " · Week " + wk.week + ": " + wk.title) + "</option>"; }).join("") +
      '</select><p class="muted" style="margin-top:6px">Earlier weeks are still taught afterwards.</p>' +
      '<div style="height:10px"></div><button class="btn block ghost" id="saveSet">Save</button></div>' +
      '<div class="card"><h3>📖 Book quizzes</h3>' + (p.books.length ? "<table><tr><th>Date</th><th>Book</th><th>Score</th></tr>" + p.books.slice(-10).reverse().map(function (b) { return "<tr><td>" + niceDate(b.date) + "</td><td>" + esc(b.title) + "</td><td>" + b.score + "/" + b.total + "</td></tr>"; }).join("") + "</table>" : '<p class="muted">No book quizzes yet.</p>') + "</div>" +
      parentHomework(p) + parentTargets(p, cs) +
      '<div class="card"><h3>🔢 Number families</h3><table><tr><th></th><th>Level</th><th>Recent</th></tr>' + mathRow("add", "➕➖") + mathRow("mult", "✖️➗") + "</table></div>" +
      '<div class="card"><h3>Manage</h3><div class="row wrap"><button class="btn small ghost" id="rename">Rename</button><button class="btn small ghost" id="pin">Reset PIN</button><button class="btn small ghost" id="reset">Reset progress</button><button class="btn small danger" id="del">Remove</button></div></div>';
    wireBack(function () { go("parent"); });
    var put = function (body, msg) {
      return api("/parent/child/" + id, { method: "PUT", body: body }).then(function () { toast(msg); go("parent"); }).catch(function (e) { alert(e.message); });
    };
    on("#saveSchool", "click", function () {
      var list = $("#school").value.split(/\n|,/).map(function (line) {
        var parts = line.split("|");
        return { word: (parts[0] || "").trim(), sentence: (parts[1] || "").trim() };
      }).filter(function (x) { return x.word; });
      put({ school: list }, "School spellings saved");
    });
    var allSet = function () { return { newPerDay: +$("#npd").value, testLen: +$("#tl").value, startWeek: $("#sw").value, screenLimit: (S.prog && S.prog.settings && S.prog.settings.screenLimit) || 45, breakEvery: 15 }; };
    on("#saveSet", "click", function () { put({ settings: allSet() }, "Saved"); });
    on("#rename", "click", function () { var n = prompt("New name", c.name); if (n) put({ name: n }, "Renamed"); });
    on("#pin", "click", function () { var n = prompt("New PIN for " + c.name + " (4–8 numbers)"); if (n) put({ pin: n }, "PIN changed"); });
    on("#reset", "click", function () { if (confirm("Reset all of " + c.name + "'s progress? This can't be undone.")) put({ resetProgress: true }, "Progress reset"); });
    on("#del", "click", function () {
      if (!confirm("Remove " + c.name + " and all their progress?")) return;
      api("/parent/child/" + id, { method: "DELETE" }).then(function () { toast("Removed"); go("parent"); }).catch(function (e) { alert(e.message); });
    });
  };

  function parentTargets(p, cs) {
    var days = []; for (var i = 6; i >= 0; i--) days.push(addDays(today(), -i));
    var ws = weekStart(), inWeek = function (d) { return d >= ws; };
    var tt = p.tt || { level: 0, gold: {}, big: [], facts: {} }, lv = Math.min(tt.level || 0, TT_LEVELS.length - 1);
    var rounds = Object.keys(p.days).filter(function (d) { return p.days[d].tt; }).sort().reverse().slice(0, 6);
    var weak = Object.keys(tt.facts || {}).filter(function (k) { return tt.facts[k].w; }).sort(function (a, b) { return tt.facts[b].w - tt.facts[a].w; }).slice(0, 8);
    var big = (tt.big || []).slice(-3).reverse();
    var path = p.path || { best: {}, log: [] }, doneStops = ISLAND.filter(function (st) { return (path.best || {})[st.id]; });
    var rd = (p.reading || {}).log || [];
    var week = function (f) { return days.filter(function (d) { return inWeek(d) && p.days[d] && p.days[d][f]; }).length; };
    var mins = days.map(function (d) { var r = p.days[d] || {}; return "<td>" + Math.round((r.screen || 0) / 60) + "</td>"; }).join("");
    var rmins = days.map(function (d) { var r = p.days[d] || {}; return "<td>" + (r.readMins || 0) + "</td>"; }).join("");
    var hdr = days.map(function (d) { return "<th>" + niceDate(d).split(" ")[0] + "</th>"; }).join("");
    var sl = cs.screenLimit || 45, sb = cs.breakEvery || 15;
    return '<div class="card"><h3>🎯 End of year targets</h3><p class="muted" style="margin-top:0">From the Autumn report. Weekly goals: times tables 3×, reading 5 days, Maths Island 2 stops. A daily egg hatches on days she does spellings, times tables and reading.</p>' +
      '<table><tr><th>This week</th><th>Done</th></tr><tr><td>⚡ Times tables</td><td>' + week("tt") + ' / 3</td></tr><tr><td>📚 Reading 20 min</td><td>' + week("read") + " / 5</td></tr><tr><td>🏝️ Maths Island stops</td><td>" + (path.log || []).filter(function (e) { return e.date >= ws && e.pass; }).length + " / 2</td></tr></table></div>" +
      '<div class="card"><h3>⚡ Times tables (2, 4, 8, 5, 10)</h3><p>' + ((tt.level || 0) >= TT_LEVELS.length ? "All levels mastered 🏆" : "Now on: <b>" + TT_LEVELS[lv].name + "</b> · gold rounds " + ((tt.gold || {})[lv] || 0) + "/" + TT_GOLD) + "</p>" +
      (rounds.length ? "<table><tr><th>Day</th><th>Score</th><th>Time</th></tr>" + rounds.map(function (d) { var r = p.days[d].tt; return "<tr><td>" + niceDate(d) + "</td><td>" + r.score + "/" + r.total + "</td><td>" + fmtSecs(r.secs) + "</td></tr>"; }).join("") + "</table>" : '<p class="muted">No rounds yet.</p>') +
      (weak.length ? '<p style="margin-top:10px"><b>Facts to practise</b></p><div class="chips">' + weak.map(function (k) { return '<span class="chip bad">' + k.replace("x", " × ") + "</span>"; }).join("") + "</div>" : "") +
      '<p style="margin-top:10px"><b>Big Challenge</b> (100 questions, goal under 10:00): ' + (big.length ? big.map(function (b) { return b.score + "/100 in " + fmtSecs(b.secs); }).join(", ") : "not tried yet") + "</p></div>" +
      '<div class="card"><h3>🏝️ Maths Island</h3><p>' + doneStops.length + " of " + ISLAND.length + " stops done</p>" +
      '<div class="chips">' + ISLAND.map(function (st) { var b = (path.best || {})[st.id]; return '<span class="chip' + (b ? "" : " off") + '">' + st.emoji + " " + st.title + (b ? " " + "⭐⭐⭐".slice(0, b.stars) : "") + "</span>"; }).join("") + "</div></div>" +
      '<div class="card"><h3>📚 Reading</h3><table><tr><th></th>' + hdr + "</tr><tr><td>Minutes</td>" + rmins + "</tr></table>" +
      (rd.length ? rd.slice(-8).reverse().map(function (e) { return '<div class="logrow"><b>' + niceDate(e.date) + "</b> · " + esc(e.title || "Book") + " (" + esc(genre(e.genre).name) + ", " + e.mins + ' min)<br><small class="muted">' + esc(e.q) + "</small><br>" + esc(e.a) + "</div>"; }).join("") : '<p class="muted">No reading logged yet.</p>') + "</div>" +
      '<div class="card"><h3>⏱️ Screen time</h3><table><tr><th></th>' + hdr + "</tr><tr><td>Minutes</td>" + mins + "</tr></table>" +
      '<p class="muted" style="margin-top:10px">No daily limit. After each finished piece of work (a homework job on paper or a piece of weekly practice) she gets a 5-minute break, then 5 minutes of games. Games stay hidden until she has earned time.</p></div>';
  }

  // ---------------- homework ----------------
  (window.HOMEWORK || []).forEach(function (hw) {
    (hw.missions || []).forEach(function (m) {
      if (m.type === "spelling") window.UNIT_INFO[hw.id + ":" + m.id] = { title: m.title, tip: m.tip };
    });
    if (hw.spelling) window.UNIT_INFO[hw.id + ":spell"] = { title: "Spellings from " + niceDate(hw.due), tip: hw.spelling.tip };
  });
  var COLOURS = { teal: ["#d9f2ee", "#2a9d8f"], sky: ["#ddeefa", "#3b8fc4"], coral: ["#ffe1d8", "#ff7a59"], plum: ["#ebe3f6", "#7b5ea7"], sun: ["#fff1c7", "#d9a61f"] };
  function hwById(id) { return (window.HOMEWORK || []).find(function (h) { return h.id === id; }); }
  function hwState(hwId) { S.prog.hw = S.prog.hw || {}; return S.prog.hw[hwId] || (S.prog.hw[hwId] = {}); }
  function mState(hwId, mId) { var h = hwState(hwId); return h[mId] || (h[mId] = {}); }
  // A homework job has two steps: practise in the app (ms.done) and do it on paper (ms.paper).
  // The job only counts as finished once it is done on paper.
  // Weeks handed in before the paper step existed count as done on paper once practised.
  function isMarked(hw, mId) { return (hw.markedDone || []).indexOf(mId) >= 0; }
  function onPaper(hw, ms, mId) { return isMarked(hw, mId) || !!(ms && (ms.paper || (ms.done && hw.due < "2026-11-22"))); }
  function hwDoneCount(hw, st) { return hwMissions(hw).filter(function (m) { return onPaper(hw, (st || {})[m.id], m.id); }).length; }
  function daysUntil(d) { return Math.round((new Date(d + "T12:00") - new Date(today() + "T12:00")) / 86400000); }
  function dueText(due) {
    var n = daysUntil(due);
    return n > 1 ? "Hand in " + niceDate(due) + " · " + n + " days to go" : n === 1 ? "Hand in tomorrow!" : n === 0 ? "Hand in today!" : "Handed in " + niceDate(due);
  }
  function hwComplete(hw) { var n = hwMissions(hw).length; return hw.done || (n > 0 && hwDoneCount(hw, (S.prog.hw || {})[hw.id]) === n && !!(hwState(hw.id).pet || {}).hatched); }
  // Homework still to do (or finished but egg not yet hatched).
  // Homework weeks that still have jobs not done on paper.
  function homeworkLeft() { return activeHomework().filter(function (hw) { var n = hwMissions(hw).length; return !hw.done && n > 0 && hwDoneCount(hw, (S.prog.hw || {})[hw.id]) < n; }); }
  function homeworkToDo() { return activeHomework().filter(function (hw) { return !hwComplete(hw); }); }
  function homeworkFinished() { var todo = homeworkToDo(); return (window.HOMEWORK || []).filter(function (hw) { return todo.indexOf(hw) < 0; }).sort(function (a, b) { return a.due < b.due ? 1 : -1; }); }
  function homeworkTiles(list) {
    return list.map(function (hw, i) {
      var st = (S.prog.hw || {})[hw.id], d = hwDoneCount(hw, st), n = hwMissions(hw).length;
      return '<button class="tile hwtile' + (i === 0 ? " call" : "") + '" data-hw="' + esc(hw.id) + '"><div class="emoji bg-plum">' + (d === n ? "🥚" : "📝") + '</div><div style="flex:1"><div class="t">' + esc(hw.title) + '</div><div class="s">' + dueText(hw.due) + "</div>" +
        '<div class="hwdots">' + hwMissions(hw).map(function (m) { return '<span class="' + (onPaper(hw, (st || {})[m.id], m.id) ? "on" : "") + '">' + m.emoji + "</span>"; }).join("") + "</div></div>" +
        (d === n ? '<span class="badge">🐣 Hatch!</span>' : '<span class="badge" style="background:#ebe3f6;color:#5d4583">' + d + "/" + n + "</span>") + "</button>";
    }).join("");
  }

  VIEWS.hwHub = function (hwId) {
    var hw = hwById(hwId); if (!hw) return go("home");
    var st = hwState(hwId), d = hwDoneCount(hw, st), n = hwMissions(hw).length;
    var nextId = (hwMissions(hw).find(function (m) { return !onPaper(hw, st[m.id], m.id); }) || {}).id;
    var bonus = hwBonus(hw);
    $app.innerHTML = topbar("My homework", true) +
      '<div class="hwhead"><div class="t">📝 ' + esc(hw.title) + "</div><div>" + dueText(hw.due) + "</div>" +
      '<div class="progressbar light"><div style="width:' + Math.round(d / n * 100) + '%"></div></div><div class="small">' + d + " of " + n + " jobs done on paper" + (d === n ? " 🎉" : "") + "</div></div>" +
      eggCard(hw, st, d, n) +
      (d === n ? '<div class="tipbox" style="margin-bottom:14px">🏆 <b>Homework hero!</b> Pack your homework book in your bag.</div>' : "") +
      hwMissions(hw).map(function (m, i) {
        var c = COLOURS[m.colour] || COLOURS.teal, ms = Object.assign({}, st[m.id] || {}), isNext = m.id === nextId;
        if (isMarked(hw, m.id)) { ms.done = true; ms.paper = true; }
        return '<button class="job ' + (ms.paper ? "done " : "") + (isNext ? "next" : "") + '" data-m="' + esc(m.id) + '" style="--mc:' + c[1] + ";--mb:" + c[0] + '">' +
          (isNext ? '<div class="ribbon">Start here 👉</div>' : "") +
          '<div class="jtop"><div class="jnum">' + (ms.paper ? "⭐" : i + 1) + '</div><div class="memoji">' + m.emoji + '</div><div style="flex:1"><div class="t">' + esc(m.title) + '</div><div class="s">15 minutes</div></div></div>' +
          '<div class="jsteps"><span class="' + (ms.done ? "on" : "") + '">' + (ms.done ? "✓" : "📱") + " Practise</span><span class=\"" + (ms.paper ? "on" : "") + '">' + (ms.paper ? "✓" : "✏️") + " On paper</span></div></button>";
      }).join("") +
      (bonus ? '<button class="job bonusjob" data-bonus="1"><div class="jtop"><div class="memoji">' + bonus.emoji + '</div><div style="flex:1"><div class="t">Bonus: ' + bonus.title + '</div><div class="s">Not homework · just for extra stars</div></div><div class="mgo">›</div></div></button>' : "");
    wireBack(function () { go("home"); });
    on("#hatch", "click", function () { go("hatch", hwId); });
    on("#play", "click", function () { go("petGame", { pet: petFor(hwId).id, name: (st.pet && st.pet.name) || "My pet", back: function () { go("hwHub", hwId); } }); });
    on("[data-bonus]", "click", function () { go("hw_review", { hw: hw, m: bonus }); });
    $$("[data-m]").forEach(function (b) {
      b.addEventListener("click", function () { go("job", { hw: hw, m: hwMissions(hw).find(function (x) { return x.id === b.getAttribute("data-m"); }) }); });
    });
  };
  function realMission(ctx) { return hwMissions(ctx.hw).find(function (x) { return x.id === ctx.m.id; }) || ctx.m; }
  function paperDetail(m, ms) {
    var h = ""; ms = ms || {};
    if (m.type === "estimate") h += '<div class="papersums">' + m.sums.map(function (x, i) { return "<span><small>" + (i + 1) + ".</small> " + x[0] + " + " + x[1] + "</span>"; }).join("") + '</div><p class="muted">For each: estimate first, then column method, then "Was it a good estimate? How do you know?"</p>';
    if (m.type === "selfie" && ms.plan) h += '<div class="card plancard"><b>My plan</b><br>👀 ' + esc(ms.plan.look) + "<br>😊 " + esc(ms.plan.personality) + "<br>⭐ " + esc(ms.plan.talents) + "<br>🦋 " + esc(ms.plan.sim1) + " · " + esc(ms.plan.sim2) + "<br>🎁 " + esc(ms.plan.met1) + " · " + esc(ms.plan.met2) + "</div>";
    if (m.type === "family" && ms.family) h += '<div class="card plancard"><b>My family plan</b>' + ms.family.map(function (f) { return "<br>" + esc(f.who) + ": " + f.words.join(", "); }).join("") + "</div>";
    if (m.type === "istate") h += '<div class="card plancard"><b>The problem:</b> Your friend keeps talking while you are trying to explain something.' + (ms.mine ? '<br><br><b>My I statement:</b><br>"I feel ' + esc(ms.mine.feel) + " when " + esc(ms.mine.when) + ". So can you please " + esc(ms.mine.ask) + '."' : "") + "</div>";
    if (m.type === "arrays") h += '<div class="papersums">' + m.sums.map(function (x, i) { return "<span><small>" + (i + 1) + ".</small> " + x + "</span>"; }).join("") + '</div><p class="muted">Draw an array of dots for each one and write the answer. Then make up some of your own from the 3, 4 and 8 times tables!</p>';
    if (m.type === "schoolmap") h += '<div class="card plancard"><b>Your map needs:</b><br>🛣️ Roads · 🏪 Landmarks and places · 🏷️ Labels · ➡️ Arrows for your route<br><b>Challenge:</b> 🔑 a map key and 🧭 compass directions' + (ms.route ? "<br><br><b>My route:</b><br>" + ms.route.map(esc).join(" → ") : "") + "</div>";
    if (m.type === "breathe") h += '<div class="card plancard"><b>Write about your belly breathing:</b><br>1. When did you practise it?<br>2. When was it the most helpful?' + (ms.log && ms.log.length ? "<br><br><b>My log:</b>" + ms.log.map(function (e) { return "<br>" + niceDate(e.d) + ": " + esc(e.when) + (e.how ? " (" + esc(e.how) + ")" : ""); }).join("") : "") + "</div>";
    if (m.type === "diary") h += '<div class="card plancard"><b>Write in your diary:</b><br>1. What my responsibility was' + (ms.resp ? " (" + esc(ms.resp) + ")" : "") + "<br>2. How many days I did it" + (ms.log ? " (" + Object.keys(ms.log).length + " so far)" : "") + "<br>3. One challenge I faced<br>4. How it helped someone else<br>5. What I learned about being responsible</div>";
    if (m.type === "spelling") h += '<div class="chips paperwords">' + m.words.map(function (w) { return '<span class="chip">' + esc(w[0]) + "</span>"; }).join("") + "</div>";
    if (m.type === "colsub" || m.type === "coladd") h += '<div class="papersums">' + m.sums.map(function (x, i) { return "<span><small>" + (i + 1) + ".</small> " + x[0] + (m.type === "coladd" ? " + " : " − ") + x[1] + " =</span>"; }).join("") + "</div>";
    if (m.type === "handwriting") h += m.ownSentences ? '<p class="muted" style="margin-bottom:4px">Use these words:</p><div class="chips paperwords">' + m.words.map(function (w) { return '<span class="chip">' + esc(w) + "</span>"; }).join("") + "</div>" : '<p class="paperpara">' + esc(m.paragraph) + "</p>";
    if (m.type === "to100") h += '<div class="papersums">' + m.nums.map(function (x, i) { return "<span><small>" + (i + 1) + ".</small> " + x + " + ? = 100</span>"; }).join("") + "</div>";
    if (m.type === "venn") h += '<div class="vennwrap">' + vennSvg([]) + "</div>";
    return h;
  }
  VIEWS.job = function (ctx) {
    ctx = { hw: ctx.hw, m: realMission(ctx) };
    var m = ctx.m, ms = mState(ctx.hw.id, m.id);
    if (isMarked(ctx.hw, m.id)) {
      $app.innerHTML = topbar(m.emoji + " " + m.title, true) +
        '<div class="card center"><div class="celebrate">⭐</div><h2>All done!</h2><p>A grown-up has marked this job as finished. Well done!</p>' +
        '<button class="btn block ghost" id="prac">Practise anyway ↻</button><div style="height:10px"></div><button class="btn block" id="back2">Back to my homework</button></div>';
      wireBack(function () { go("hwHub", ctx.hw.id); });
      on("#prac", "click", function () { go("hw_" + m.type, ctx); });
      on("#back2", "click", function () { go("hwHub", ctx.hw.id); });
      return;
    }
    $app.innerHTML = topbar(m.emoji + " " + m.title, true) +
      '<p class="center muted" style="margin:-6px 0 12px">About 15 minutes · 2 steps</p>' +
      '<div class="stepcard s1 ' + (ms.done ? "done" : "") + '"><div class="sh"><span class="sn">1</span><div><b>📱 Practise here</b><small>about 5 minutes</small></div>' + (ms.done ? '<span class="sok">✓ Done</span>' : "") + "</div>" +
      "<p>" + esc(m.practice || m.sub) + "</p>" +
      '<button class="btn block ' + (ms.done ? "ghost" : "") + '" id="prac">' + (m.type === "diary" ? (ms.log && ms.log[today()] ? "Open my diary 📖" : "Tick today in my diary ✓") : m.type === "breathe" ? (ms.done ? "Breathe again 🌬️" : "Start belly breathing 🌬️") : ms.done ? "Practise again ↻" : "Start practising ▶") + "</button></div>" +
      '<div class="stepdown">⬇️</div>' +
      '<div class="stepcard s2 ' + (ms.paper ? "done" : "") + '"><div class="sh"><span class="sn">2</span><div><b>✏️ Now do it on paper</b><small>about 10 minutes · in your homework book</small></div>' + (ms.paper ? '<span class="sok">✓ Done</span>' : "") + "</div>" +
      "<p><b>" + esc(m.paper || "Do this part of your homework in your book.") + "</b></p>" + paperDetail(m, ms) +
      '<p class="muted">When you have finished, show a grown-up.</p>' +
      (ms.paper ? '<button class="btn block ghost" id="unpaper">Oops, not finished yet</button>'
        : (!ms.done ? '<p class="nudge">Tip: do step 1 first, so you are ready!</p>' : "") + '<button class="btn block sun" id="paper">I\'ve done it on paper ✓</button>') +
      "</div>";
    wireBack(function () { go("hwHub", ctx.hw.id); });
    on("#prac", "click", function () { go("hw_" + m.type, ctx); });
    on("#paper", "click", function () {
      ms.paper = true; ms.paperDate = today();
      S.prog.stars = (S.prog.stars || 0) + 3; save(true);
      var st = hwState(ctx.hw.id), d = hwDoneCount(ctx.hw, st), n = hwMissions(ctx.hw).length;
      if (d === n) {
        $app.innerHTML = topbar("Well done! ⭐", false) + '<div class="card center"><div class="celebrate">✏️</div><h2>Brilliant work!</h2><p><b>' + esc(m.title) + "</b> is finished. +3 stars ⭐</p>" +
          '<p class="big2">That\'s all your homework! Your egg is ready to hatch! 🥚</p><button class="btn block sun" id="hub">Hatch my egg 🐣</button></div>';
        speak("Brilliant work! Your egg is ready to hatch!", 0.95);
        on("#hub", "click", function () { go("hatch", ctx.hw.id); });
        return;
      }
      $app.innerHTML = topbar("Well done! ⭐", false) + '<div class="card center"><div class="celebrate">✏️</div><h2>Brilliant work!</h2><p><b>' + esc(m.title) + "</b> is finished. +3 stars ⭐</p>" +
        '<p class="big2">' + d + " of " + n + " jobs done. Your egg grew! 🥚</p>" +
        '<p>You\'ve earned <b>5 minutes of games</b> 🎮. First, a 5 minute break!</p>' +
        '<button class="btn block sun lg" id="hub">Start my break ☕</button></div>';
      speak("Brilliant work! Time for a 5 minute break.", 0.95);
      on("#hub", "click", function () { go("hwHub", ctx.hw.id); });
    });
    on("#unpaper", "click", function () { ms.paper = false; save(true); go("job", ctx); });
  };
  function finishMission(ctx, data, stars) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    var first = !ms.done;
    Object.keys(data || {}).forEach(function (k) { ms[k] = data[k]; });
    ms.done = true; ms.date = today();
    if (first && stars) S.prog.stars = (S.prog.stars || 0) + stars;
    var d = dayRec(); d.hw = (d.hw || 0) + 1;
    save(true);
  }
  function missionDone(ctx, html) {
    var bonus = ctx.m.type === "review";
    $app.innerHTML = topbar(bonus ? "Bonus done! ⭐" : "Practice done! ⭐", false) +
      '<div class="card center"><div class="celebrate">' + ctx.m.emoji + "</div>" + html +
      (bonus ? '<div style="height:14px"></div><button class="btn block" id="hub">Back to my homework</button>'
        : '<div class="paper big">✏️ <b>Step 2:</b> now do it on paper in your homework book.</div><div style="height:12px"></div><button class="btn block sun" id="hub">Go to step 2 ✏️</button>') + "</div>";
    on("#hub", "click", function () { if (bonus) go("hwHub", ctx.hw.id); else go("job", ctx); });
  }
  function mTop(ctx, extra) { return topbar(ctx.m.emoji + " " + (extra || ctx.m.title), true); }
  function backToHub(ctx) { wireBack(function () { if (ctx.m.type === "review") go("hwHub", ctx.hw.id); else go("job", ctx); }); }
  function focusSoon(sel) { setTimeout(function () { var i = $(sel); if (i) i.focus(); }, 60); }

  // ----- spelling mission -----
  VIEWS.hw_spelling = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="tipbox" style="margin-bottom:14px">💡 ' + esc(ctx.m.tip) + "</div>" +
      '<div class="card center"><p><b>Your ' + ctx.m.words.length + ' words.</b> Tap one to hear it.</p><div class="chips" style="justify-content:center">' + ctx.m.words.map(function (w) {
        return '<button class="chip big say" data-w="' + esc(w[0]) + '">' + (ctx.m.mark ? esc(w[0]).replace(ctx.m.mark, "<u>" + ctx.m.mark + "</u>") : esc(w[0])) + "</button>";
      }).join("") + "</div>" +
      '<div style="height:16px"></div><button class="btn block" id="test">Spelling test 🎧 (' + ctx.m.words.length + " words)</button>" +
      (ms.score != null ? '<p class="muted" style="margin-top:8px">Best so far: ' + (ms.best || ms.score) + " / " + ms.total + "</p>" : "") + "</div>" +
      (ctx.m.pairs ? '<button class="mission small" id="pairs" style="--mc:#7b5ea7;--mb:#ebe3f6"><div class="memoji">🤔</div><div style="flex:1"><div class="t">Bonus game: Which one?</div><div class="s">Sound-alike words' + (ms.pairs != null ? " · best " + ms.pairs : "") + '</div></div><div class="mgo">›</div></button>' : "");
    backToHub(ctx);
    on("#pairs", "click", function () { go("pairGame", { ctx: ctx }); });
    $$(".say").forEach(function (b) { b.addEventListener("click", function () { speak(b.getAttribute("data-w")); }); });
    var keys = ctx.m.words.map(function (w) { return wordKey(w[0]); });
    on("#test", "click", function () { startSession({ mode: "hw", news: [], items: shuffle(keys), hw: { hwId: ctx.hw.id, ctx: ctx } }); });
  };
  VIEWS.hwSpellDone = function () {
    var ctx = SP.hw.ctx, score = SP.score, total = SP.total;
    var ms = mState(ctx.hw.id, ctx.m.id);
    finishMission(ctx, { score: score, total: total, best: Math.max(ms.best || 0, score), wrong: SP.wrongWords.map(function (k) { return wordInfo(k).word; }) }, score);
    missionDone(ctx, '<div class="score">' + score + " / " + total + "</div><p>" +
      (score === total ? "Perfect! You got every word right!" : score >= 7 ? "Great spelling!" : "Good try! Practise a bit more and try again.") + "</p>" +
      (SP.wrongWords.length ? '<div class="chips" style="justify-content:center">' + SP.wrongWords.map(function (k) { return '<span class="chip bad">' + esc(wordInfo(k).word) + "</span>"; }).join("") +
        '</div><p class="muted">These will come back in your daily spellings.</p>' : ""));
  };

  // ----- column subtraction mission -----
  var PLACE = ["ones", "tens", "hundreds"], PLACE1 = ["one", "ten", "hundred"];
  // Practise 3 sums in the app: the ones with the most exchanging or carrying.
  function practiceSums(m) {
    var all = m.allSums || m.sums, add = m.type === "coladd";
    var hard = function (x) {
      var a = x[0], b = x[1], n = 0;
      if (add) { if (a % 10 + b % 10 >= 10) n++; if (Math.floor(a / 10) % 10 + Math.floor(b / 10) % 10 + (a % 10 + b % 10 >= 10 ? 1 : 0) >= 10) n++; }
      else { if (a % 10 < b % 10) n++; if (Math.floor(a / 10) % 10 - (a % 10 < b % 10 ? 1 : 0) < Math.floor(b / 10) % 10) n++; if (Math.floor(a / 10) % 10 === 0) n++; }
      return n;
    };
    var idx = all.map(function (_, i) { return i; }).sort(function (i, j) { return hard(all[j]) - hard(all[i]) || i - j; }).slice(0, 3).sort(function (i, j) { return i - j; });
    return idx.map(function (i) { return all[i]; });
  }
  function sumsCtx(ctx) { var m = realMission(ctx); return { hw: ctx.hw, m: Object.assign({}, m, { allSums: m.sums, sums: practiceSums(m) }) }; }
  VIEWS.hw_colsub = function (ctx) {
    ctx = sumsCtx(ctx);
    var ms = mState(ctx.hw.id, ctx.m.id); ms.solved = ms.solved || {};
    var n = ctx.m.sums.length, solved = Object.keys(ms.solved).filter(function (k) { return k < n; }).length;
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><h3>💡 Exchanging</h3><div class="exch"><div class="rod">10</div><div class="arrow">→</div><div class="ones">' + new Array(11).join("<i></i>") + "</div></div>" +
      "<p>Top number too small? Take <b>1</b> from next door: <b>1 ten = 10 ones</b>. Always start with the <b>ones</b>.</p></div>" +
      '<div class="card"><h3>Practise these 3 sums · ' + solved + " done</h3><div class=\"sumgrid\">" +
      ctx.m.sums.map(function (s, i) {
        var d = ms.solved[i];
        return '<button class="sumbtn ' + (d ? "done" : "") + '" data-i="' + i + '"><small>' + (i + 1) + "</small>" + s[0] + " − " + s[1] + (d ? "<span>" + (d.stars ? "⭐" : "✓") + "</span>" : "") + "</button>";
      }).join("") + '</div><p class="muted" style="margin-top:10px">Then you\'ll do all ' + ctx.m.allSums.length + " on paper.</p></div>";
    backToHub(ctx);
    $$(".sumbtn").forEach(function (b) { b.addEventListener("click", function () { go("colsubDo", { ctx: ctx, i: +b.getAttribute("data-i") }); }); });
  };

  VIEWS.colsubDo = function (o) {
    var ctx = o.ctx, sum = ctx.m.sums[o.i];
    function digits(n) { return [n % 10, Math.floor(n / 10) % 10, Math.floor(n / 100) % 10]; }
    var top = digits(sum[0]), bot = digits(sum[1]);
    var cur = top.slice(), changed = [false, false, false], ans = [null, null, null];
    var p = 0, stage = "ask", need = null, mistakes = 0, msg = "", msgType = "";
    var ms = mState(ctx.hw.id, ctx.m.id); ms.solved = ms.solved || {};

    function nextIndex() {
      for (var k = 1; k <= ctx.m.sums.length; k++) { var j = (o.i + k) % ctx.m.sums.length; if (!ms.solved[j]) return j; }
      return null;
    }
    function render() {
      var cols = [2, 1, 0], prompt;
      if (stage === "ask") prompt = "Look at the <b>" + PLACE[p] + "</b>. Can we take away <b>" + bot[p] + "</b> from <b>" + cur[p] + "</b>?";
      else if (stage === "exchange") prompt = need === p + 2
        ? "Oh! There are <b>0 " + PLACE[p + 1] + "</b>. Tap the <b>" + PLACE[p + 2] + "</b> first, to swap 1 " + PLACE1[p + 2] + " for 10 " + PLACE[p + 1] + "."
        : "Not enough " + PLACE[p] + "! Tap the <b>" + PLACE[p + 1] + "</b> to swap 1 " + PLACE1[p + 1] + " for 10 " + PLACE[p] + ".";
      else if (stage === "answer") prompt = "Work out <b>" + cur[p] + " − " + bot[p] + "</b> and type it in the " + PLACE[p] + " box.";
      else prompt = "🎉 You did it! <b>" + sum[0] + " − " + sum[1] + " = " + (sum[0] - sum[1]) + "</b>";
      $app.innerHTML = mTop(ctx, "Sum " + (o.i + 1) + " of " + ctx.m.sums.length) +
        '<div class="bubble">' + prompt + "</div>" +
        (msg ? '<div class="feedback ' + msgType + '" style="margin-top:0">' + msg + "</div>" : "") +
        '<div class="card"><div class="colgrid">' +
        cols.map(function (c) { return '<div class="ch c' + c + '">' + "OTH"[c] + "</div>"; }).join("") +
        cols.map(function (c) { return '<div class="cex">' + (changed[c] ? cur[c] : "") + "</div>"; }).join("") +
        cols.map(function (c) {
          var cls = (changed[c] ? "crossed " : "") + (stage === "exchange" && c === need ? "hot " : "") + (c === p && stage !== "done" ? "cur" : "");
          return '<button class="ctop ' + cls + '" data-c="' + c + '" aria-label="' + PLACE[c] + " " + top[c] + '">' + top[c] + "</button>";
        }).join("") +
        cols.map(function (c, j) { return '<div class="cbot ' + (c === p && stage !== "done" ? "cur" : "") + '">' + (j === 0 ? '<span class="minus">−</span>' : "") + bot[c] + "</div>"; }).join("") +
        '<div class="cline"></div>' +
        cols.map(function (c) {
          if (c === p && stage === "answer") return '<input class="cans" id="cans" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" aria-label="' + PLACE[c] + ' answer">';
          return '<div class="cans ' + (ans[c] != null ? "filled" : "") + '">' + (ans[c] != null ? ans[c] : "") + "</div>";
        }).join("") +
        "</div>" +
        (stage === "ask" ? '<div class="row" style="margin-top:16px"><button class="btn" id="yes" style="flex:1">Yes 👍</button><button class="btn coral" id="no" style="flex:1">No, exchange 🔄</button></div>' : "") +
        (stage === "answer" ? '<div style="height:14px"></div><button class="btn block" id="ok">Check ✓</button>' : "") +
        (stage === "done" ? '<div class="paper" style="margin-top:14px">✍️ Write this in your book. Cross out and write the new numbers, just like here.</div><div style="height:12px"></div><button class="btn block" id="next">' + (nextIndex() != null ? "Next sum →" : "Finish ⭐") + "</button>" : "") +
        "</div>";
      wire();
    }
    function wire() {
      wireBack(function () { go("hw_colsub", ctx); });
      on("#yes", "click", function () {
        if (cur[p] >= bot[p]) { msg = ""; stage = "answer"; }
        else { mistakes++; msg = cur[p] + " is smaller than " + bot[p] + ", so we need to exchange!"; msgType = "bad"; stage = "exchange"; need = cur[p + 1] === 0 ? p + 2 : p + 1; }
        render(); focusSoon("#cans");
      });
      on("#no", "click", function () {
        if (cur[p] < bot[p]) { msg = "Good spotting! 🔍 " + cur[p] + " is smaller than " + bot[p] + "."; msgType = "good"; stage = "exchange"; need = cur[p + 1] === 0 ? p + 2 : p + 1; }
        else { mistakes++; msg = "We don't need to! " + cur[p] + " is not smaller than " + bot[p] + "."; msgType = "bad"; stage = "answer"; }
        render(); focusSoon("#cans");
      });
      $$(".ctop").forEach(function (b) {
        b.addEventListener("click", function () {
          if (stage !== "exchange") return;
          var c = +b.getAttribute("data-c");
          if (c !== need) { toast("Tap the " + PLACE[need] + " 👈"); return; }
          cur[c] -= 1; cur[c - 1] += 10; changed[c] = true; changed[c - 1] = true;
          msg = "Swapped! 1 " + PLACE1[c] + " → 10 " + PLACE[c - 1] + " ✨"; msgType = "good";
          if (c === p + 2) need = p + 1; else stage = "answer";
          render(); focusSoon("#cans");
        });
      });
      var check = function () {
        var v = $("#cans").value.trim(); if (v === "") return;
        if (parseInt(v, 10) === cur[p] - bot[p]) {
          ans[p] = cur[p] - bot[p]; msg = ""; p++;
          if (p > 2) { stage = "done"; complete(); }
          else stage = "ask";
          render();
        } else {
          mistakes++; msg = "Not quite! Try counting back " + bot[p] + " from " + cur[p] + "."; msgType = "bad";
          render(); focusSoon("#cans");
        }
      };
      on("#ok", "click", check);
      on("#cans", "keydown", function (e) { if (e.key === "Enter") check(); });
      on("#next", "click", function () {
        var nx = nextIndex();
        if (nx != null) return go("colsubDo", { ctx: ctx, i: nx });
        var stars = Object.keys(ms.solved).filter(function (k) { return ms.solved[k].stars; }).length;
        finishMission(ctx, {}, 5);
        missionDone(ctx, "<h2>Practice sums done!</h2><p>" + stars + " of " + ctx.m.sums.length + " right first time ⭐</p>");
      });
    }
    function complete() {
      var stars = mistakes === 0 ? 1 : 0;
      if (!ms.solved[o.i]) { ms.solved[o.i] = { stars: stars }; S.prog.stars = (S.prog.stars || 0) + 1 + stars; }
      save(true);
    }
    render();
  };

  // ----- prediction mission -----
  VIEWS.hw_predict = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx) +
      '<div class="bookhead"><div class="bk">📕</div><div><div class="t">' + esc(ctx.m.book) + '</div><div class="s">by ' + esc(ctx.m.author) + "</div></div></div>" +
      '<div class="card"><h3>🔍 Clue detective</h3><p>A <b>prediction</b> is a clever guess about what will happen. There are no wrong answers, but good detectives use clues! Tap each clue word in the title.</p>' +
      '<div class="clues">' + ctx.m.clues.map(function (c, i) { return '<button class="clue" data-i="' + i + '"><div class="cw">' + c.emoji + " " + esc(c.word) + '</div><div class="ct">' + esc(c.text) + "</div></button>"; }).join("") + "</div></div>" +
      (ms.sentences ? '<div class="card"><h3>My predictions</h3>' + ms.sentences.map(function (t) { return '<p class="mysent">' + esc(t) + "</p>"; }).join("") + "</div>" : "") +
      '<button class="btn block coral" id="go">' + (ms.sentences ? "Write them again ✍️" : "Make my predictions ✍️") + "</button>";
    backToHub(ctx);
    $$(".clue").forEach(function (b) {
      b.addEventListener("click", function () { b.classList.add("open"); speak(ctx.m.clues[+b.getAttribute("data-i")].text, 0.9); });
    });
    on("#go", "click", function () { go("predictWrite", { ctx: ctx, i: 0, out: [], bonus: 0 }); });
  };
  VIEWS.predictWrite = function (o) {
    var ctx = o.ctx, s = ctx.m.sentences[o.i], askedWhy = false;
    $app.innerHTML = mTop(ctx, "Prediction " + (o.i + 1) + " of " + ctx.m.sentences.length) +
      '<div class="card"><p class="muted">Finish the sentence. Pick an idea, or use your own!</p>' +
      '<div class="starter">' + esc(s.start) + " …</div>" +
      '<div class="chips" style="margin-bottom:12px">' + s.ideas.map(function (t) { return '<button class="chip idea">' + esc(t) + "</button>"; }).join("") + "</div>" +
      '<textarea id="end" class="sentbox" rows="3" placeholder="…type the rest of your sentence here"></textarea>' +
      '<div id="fb"></div><div style="height:10px"></div><button class="btn block coral" id="ok">Check my sentence ✓</button></div>';
    wireBack(function () { go("hw_predict", ctx); });
    $$(".idea").forEach(function (b) { b.addEventListener("click", function () { $("#end").value = b.textContent; $("#end").focus(); }); });
    function accept(full, why) {
      o.out.push(full); if (why) o.bonus++;
      if (o.i + 1 < ctx.m.sentences.length) return go("predictWrite", { ctx: ctx, i: o.i + 1, out: o.out, bonus: o.bonus });
      finishMission(ctx, { sentences: o.out }, 3 + o.bonus);
      missionDone(ctx, "<h2>Super predictions!</h2>" + o.out.map(function (t) { return '<p class="mysent">' + esc(t) + "</p>"; }).join("") +
        (o.bonus ? '<p class="muted">+' + o.bonus + " bonus stars for explaining with <b>because</b> ⭐</p>" : ""));
    }
    function check() {
      var end = $("#end").value.trim().replace(/\s+/g, " ");
      var fb = $("#fb");
      if (end.split(" ").filter(Boolean).length < 2) { fb.innerHTML = '<div class="feedback bad">Add a few more words to finish your sentence.</div>'; return; }
      if (!/[.!]$/.test(end)) {
        fb.innerHTML = '<div class="feedback bad">Nearly! Every sentence ends with a <b>full stop</b>. <br><button class="btn small" id="stop" style="margin-top:8px">Add a full stop .</button></div>';
        on("#stop", "click", function () { $("#end").value = end + "."; fb.innerHTML = ""; });
        return;
      }
      var why = /\bbecause\b/i.test(end);
      var full = s.start + " " + end;
      if (!why && !askedWhy) {
        askedWhy = true;
        fb.innerHTML = '<div class="feedback good">Great sentence! 🌟<br>Can you <b>explain why</b>? Add <b>because…</b> for a bonus star.' +
          '<div class="row" style="margin-top:10px;justify-content:center"><button class="btn small" id="because">Add because</button><button class="btn small ghost" id="keep">Keep it</button></div></div>';
        on("#because", "click", function () { $("#end").value = end.replace(/[.!]$/, "") + " because "; fb.innerHTML = ""; $("#end").focus(); });
        on("#keep", "click", function () { accept(full, false); });
        return;
      }
      accept(full, why);
    }
    on("#ok", "click", check);
  };

  // ----- compass map mission -----
  var DIRS = [["N", "North", 0], ["NE", "North-East", 45], ["E", "East", 90], ["SE", "South-East", 135], ["S", "South", 180], ["SW", "South-West", 225], ["W", "West", 270], ["NW", "North-West", 315]];
  var HUNT = ["N", "S", "E", "W", "NW", "NE", "SE", "SW"];
  function dirInfo(code) { return DIRS.find(function (d) { return d[0] === code; }); }
  function mapPlaces() {
    var M = window.UK_MAP, out = [];
    Object.keys(M.places).forEach(function (n) { out.push({ name: n, x: M.places[n][0], y: M.places[n][1], sea: false }); });
    Object.keys(M.seas).forEach(function (n) { out.push({ name: n, x: M.seas[n][0], y: M.seas[n][1], sea: true }); });
    return out;
  }
  function placeByName(n) { return mapPlaces().find(function (p) { return p.name === n; }); }
  function angleBetween(a, b) { var ang = Math.atan2(b.x - a.x, a.y - b.y) * 180 / Math.PI; return (ang + 360) % 360; }
  function angDiff(a, b) { var d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }
  function sectorOf(ang) { return DIRS[Math.round(ang / 45) % 8]; }
  function fitsDir(m, p, code) { return (m.accept[code] || []).indexOf(p.name) >= 0; }
  function whereIs(m, p) {
    var order = ["NW", "NE", "SE", "SW", "N", "E", "S", "W"];
    for (var i = 0; i < order.length; i++) if (fitsDir(m, p, order[i])) return dirInfo(order[i])[1];
    return null;
  }
  var LABELS = { Cardiff: ["end", -7], Bristol: ["start", 7], London: ["end", -4], Liverpool: ["end", 0], Glasgow: ["end", 0], York: ["start", -2], Leeds: ["start", 3] };
  function ukMapSvg(hi) {
    var M = window.UK_MAP; hi = hi || {};
    var places = mapPlaces();
    var s = '<svg class="ukmap" viewBox="0 0 ' + M.w + " " + M.h + '" role="img" aria-label="Map of the United Kingdom">' +
      '<rect width="' + M.w + '" height="' + M.h + '" fill="#cfe9f7"/>' +
      '<path d="' + M.fr + '" fill="#ece6da"/><path d="' + M.ie + '" fill="#ece6da" stroke="#d3c9b6" stroke-width="0.8"/>' +
      '<path d="' + M.uk + '" fill="#bfe3b4" stroke="#6aa865" stroke-width="0.8"/>' +
      // compass rose, bottom-left in the sea
      '<g transform="translate(42 392)"><circle r="27" fill="#fff" opacity=".85"/>' +
      '<path d="M0 -24 L5 -5 L0 0 L-5 -5Z" fill="#e5484d"/><path d="M0 24 L5 5 L0 0 L-5 5Z" fill="#23303b"/><path d="M24 0 L5 5 L0 0 L5 -5Z" fill="#23303b"/><path d="M-24 0 L-5 5 L0 0 L-5 -5Z" fill="#23303b"/>' +
      '<text y="-28" text-anchor="middle" font-size="11" font-weight="800" fill="#e5484d">N</text><text y="38" text-anchor="middle" font-size="10" font-weight="700">S</text>' +
      '<text x="33" y="4" text-anchor="middle" font-size="10" font-weight="700">E</text><text x="-33" y="4" text-anchor="middle" font-size="10" font-weight="700">W</text></g>';
    places.forEach(function (p) {
      var on = hi[p.name], lb = LABELS[p.name] || [p.x > 225 ? "end" : "start", 0];
      var left = lb[0] === "end", ly = p.y + 3.5 + (lb[1] || 0);
      if (p.sea) {
        s += '<g class="pl sea' + (on ? " on " + on : "") + '" data-p="' + p.name + '"><rect x="' + (p.x - 48) + '" y="' + (p.y - 13) + '" width="96" height="24" rx="10" fill="transparent"/>' +
          '<text x="' + p.x + '" y="' + (p.y + 4) + '" text-anchor="middle" class="seatxt">' + p.name + "</text></g>";
        return;
      }
      s += '<g class="pl' + (on ? " on " + on : "") + '" data-p="' + p.name + '"><circle cx="' + p.x + '" cy="' + p.y + '" r="13" fill="transparent"/>' +
        '<circle class="dot" cx="' + p.x + '" cy="' + p.y + '" r="' + (on ? 6 : 4) + '"/>' +
        '<text x="' + (p.x + (left ? -7 : 7)) + '" y="' + ly + '" text-anchor="' + (left ? "end" : "start") + '">' + p.name + "</text></g>";
    });
    return s + "</svg>";
  }

  VIEWS.hw_compass = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    var answers = ms.answers || {};
    var step = function (n, done, t, s, id) {
      return '<button class="mission small ' + (done ? "done" : "") + '" id="' + id + '" style="--mc:#7b5ea7;--mb:#ebe3f6"><div class="memoji">' + n + '</div><div style="flex:1"><div class="t">' + t + '</div><div class="s">' + s + '</div></div><div class="mgo">' + (done ? "✓" : "›") + "</div></button>";
    };
    $app.innerHTML = mTop(ctx) +
      step("🧭", ms.learnt, "1. Learn the compass", "Never Eat Shredded Wheat!", "s1") +
      step("🎯", ms.quiz != null, "2. Compass quiz", ms.quiz != null ? "Best score: " + ms.quiz + " / 8" : "8 map questions", "s2") +
      step("🗺️", ms.done, "3. Map hunt (your homework)", "Find a place for each direction", "s3") +
      (Object.keys(answers).length ? '<div class="card"><h3>My answers</h3>' + answerTable(answers) + "</div>" : "");
    backToHub(ctx);
    on("#s1", "click", function () { go("compassLearn", ctx); });
    on("#s2", "click", function () { go("compassQuiz", { ctx: ctx, qs: compassQuestions(), i: 0, score: 0 }); });
    on("#s3", "click", function () { go("compassHunt", { ctx: ctx, i: 0, answers: {} }); });
  };
  function answerTable(a) {
    return "<table>" + HUNT.filter(function (c) { return a[c]; }).map(function (c, i) {
      return (i === 4 ? '<tr><td colspan="2" style="padding-top:12px"><b>Challenge</b></td></tr>' : "") + "<tr><td><b>" + dirInfo(c)[1] + ":</b></td><td>" + esc(a[c]) + "</td></tr>";
    }).join("") + "</table>";
  }
  VIEWS.compassLearn = function (ctx) {
    var rose = '<svg viewBox="-110 -110 220 220" class="rose" role="img" aria-label="Compass">' +
      '<circle r="100" fill="#ebe3f6"/><circle r="70" fill="#fff"/>' +
      '<path d="M0 -66 L12 -12 L0 0 L-12 -12Z" fill="#e5484d"/><path d="M0 66 L12 12 L0 0 L-12 12Z" fill="#7b5ea7"/><path d="M66 0 L12 12 L0 0 L12 -12Z" fill="#7b5ea7"/><path d="M-66 0 L-12 12 L0 0 L-12 -12Z" fill="#7b5ea7"/>' +
      '<path d="M40 -40 L8 0 L0 0 L0 -8Z" fill="#c9b8e4"/><path d="M40 40 L8 0 L0 0 L0 8Z" fill="#c9b8e4"/><path d="M-40 40 L-8 0 L0 0 L0 8Z" fill="#c9b8e4"/><path d="M-40 -40 L-8 0 L0 0 L0 -8Z" fill="#c9b8e4"/>' +
      DIRS.map(function (d) {
        var r = d[0].length === 1 ? 85 : 84, a = d[2] * Math.PI / 180, x = Math.sin(a) * r, y = -Math.cos(a) * r;
        return '<g class="rl" data-d="' + d[1] + '"><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="15" fill="' + (d[0] === "N" ? "#e5484d" : "#7b5ea7") + '"/><text x="' + x.toFixed(1) + '" y="' + (y + 4.5).toFixed(1) + '" text-anchor="middle" fill="#fff" font-weight="800" font-size="' + (d[0].length === 1 ? 14 : 10) + '">' + d[0] + "</text></g>";
      }).join("") + "</svg>";
    $app.innerHTML = mTop(ctx, "Learn the compass") +
      '<div class="card center">' + rose + '<p class="muted">Tap a letter to hear it</p>' +
      '<div class="rhyme">Go clockwise from the top:<br><b>N</b>ever <b>E</b>at <b>S</b>hredded <b>W</b>heat</div></div>' +
      '<div class="card"><h3>In-between directions</h3><p>Between North and East is <b>North-East</b>. North or South always comes first: <b>North</b>-West, <b>South</b>-East.</p>' +
      '<p>On a map, <b>North is at the top</b>. So the top of the UK (Scotland) is in the north, and the bottom is in the south.</p>' +
      '<button class="btn block plum" id="done">Got it! 👍</button></div>';
    wireBack(function () { go("hw_compass", ctx); });
    $$(".rl").forEach(function (g) { g.addEventListener("click", function () { speak(g.getAttribute("data-d")); }); });
    on("#done", "click", function () { mState(ctx.hw.id, ctx.m.id).learnt = true; save(); go("hw_compass", ctx); });
  };
  function compassQuestions() {
    var pl = mapPlaces().filter(function (p) { return !p.sea; }), qs = [];
    var axes = [["North", function (p) { return -p.y; }], ["South", function (p) { return p.y; }], ["East", function (p) { return p.x; }], ["West", function (p) { return -p.x; }]];
    shuffle(axes).forEach(function (ax) {
      for (var t = 0; t < 50; t++) {
        var opts = shuffle(pl).slice(0, 3), sc = opts.map(ax[1]).sort(function (a, b) { return b - a; });
        if (sc[0] - sc[1] < 30) continue;
        var best = opts.reduce(function (a, b) { return ax[1](a) > ax[1](b) ? a : b; });
        qs.push({ q: "Which place is furthest <b>" + ax[0] + "</b>?", opts: opts.map(function (p) { return p.name; }), answer: best.name, hi: opts.map(function (p) { return p.name; }) });
        break;
      }
    });
    var tries = 0;
    while (qs.length < 8 && tries++ < 400) {
      var two = shuffle(pl).slice(0, 2), a = two[0], b = two[1];
      if (Math.hypot(a.x - b.x, a.y - b.y) < 60) continue;
      var ang = angleBetween(b, a), sec = sectorOf(ang);
      if (angDiff(ang, sec[2]) > 12) continue;
      if (qs.some(function (q) { return q.from === b.name || q.to === a.name; })) continue;
      var wrong = shuffle(DIRS.filter(function (d) { return d !== sec; })).slice(0, 3).map(function (d) { return d[1]; });
      qs.push({ q: "<b>" + a.name + "</b> is ___ of <b>" + b.name + "</b>.", opts: shuffle(wrong.concat([sec[1]])), answer: sec[1], hi: [a.name, b.name], to: a.name, from: b.name });
    }
    return shuffle(qs);
  }
  VIEWS.compassQuiz = function (o) {
    var ctx = o.ctx, q = o.qs[o.i], hi = {};
    q.hi.forEach(function (n) { hi[n] = "pick"; });
    $app.innerHTML = mTop(ctx, "Compass quiz · " + (o.i + 1) + " of " + o.qs.length) +
      '<div class="progressbar"><div style="width:' + (o.i / o.qs.length * 100) + '%"></div></div>' +
      '<div class="mapwrap">' + ukMapSvg(hi) + "</div>" +
      '<div class="card"><h3 style="margin-bottom:12px">' + q.q + "</h3>" +
      q.opts.map(function (t) { return '<button class="choice">' + esc(t) + "</button>"; }).join("") + '<div id="fb"></div></div>';
    wireBack(function () { go("hw_compass", ctx); });
    $$(".choice").forEach(function (b) {
      b.addEventListener("click", function () {
        var ok = b.textContent === q.answer;
        if (ok) o.score++;
        $$(".choice").forEach(function (c) { c.disabled = true; if (c.textContent === q.answer) c.classList.add("right"); else if (c === b) c.classList.add("wrong"); });
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? pick(["Yes! 🧭", "Spot on! ⭐", "Brilliant! 🌟"]) : "The answer is " + esc(q.answer) + ". Look at the map!") + "</div>" +
          '<button class="btn block plum" id="next">' + (o.i + 1 < o.qs.length ? "Next →" : "See my score") + "</button>";
        on("#next", "click", function () {
          if (o.i + 1 < o.qs.length) return go("compassQuiz", { ctx: ctx, qs: o.qs, i: o.i + 1, score: o.score });
          var ms = mState(ctx.hw.id, ctx.m.id);
          if (ms.quiz == null) S.prog.stars = (S.prog.stars || 0) + o.score;
          ms.quiz = Math.max(ms.quiz || 0, o.score); save(true);
          $app.innerHTML = topbar("Quiz finished!", false) + '<div class="card center"><div class="celebrate">' + (o.score >= 7 ? "🧭" : "💪") + '</div><div class="score">' + o.score + ' / 8</div><p>' +
            (o.score >= 7 ? "You're a map master!" : "Good try! Remember: North is at the top.") + '</p><button class="btn block plum" id="b">Next: the map hunt →</button></div>';
          on("#b", "click", function () { go("compassHunt", { ctx: ctx, i: 0, answers: {} }); });
        });
      });
    });
  };
  VIEWS.compassHunt = function (o) {
    var ctx = o.ctx, code = HUNT[o.i], d = dirInfo(code), hi = {};
    Object.keys(o.answers).forEach(function (c) { hi[o.answers[c]] = "got"; });
    $app.innerHTML = mTop(ctx, "Map hunt · " + (o.i + 1) + " of " + HUNT.length) +
      (o.i === 4 ? '<div class="tipbox" style="margin-bottom:10px">⭐ <b>Challenge time!</b> Now the in-between directions.</div>' : "") +
      '<div class="bubble">Tap a place in the <b>' + d[1].toUpperCase() + '</b> of the map <span class="dirbadge">' + code + "</span></div>" +
      '<div id="fb"></div><div class="mapwrap">' + ukMapSvg(hi) + "</div>";
    wireBack(function () { go("hw_compass", ctx); });
    speak("Tap a place in the " + d[1] + " of the map", 0.9);
    $$(".pl").forEach(function (g) {
      g.addEventListener("click", function () {
        var p = placeByName(g.getAttribute("data-p"));
        var used = Object.keys(o.answers).some(function (c) { return o.answers[c] === p.name; });
        if (fitsDir(ctx.m, p, code) && !used) {
          o.answers[code] = p.name;
          g.classList.add("on", "got");
          $("#fb").innerHTML = '<div class="feedback good">Yes! <b>' + esc(p.name) + "</b> is in the " + d[1].toLowerCase() + ". ⭐</div>";
          $$(".pl").forEach(function (x) { x.style.pointerEvents = "none"; });
          setTimeout(function () {
            if (o.i + 1 < HUNT.length) return go("compassHunt", { ctx: ctx, i: o.i + 1, answers: o.answers });
            finishMission(ctx, { answers: o.answers }, 8);
            missionDone(ctx, "<h2>Map hunt complete!</h2><p>Copy these into your book:</p>" + answerTable(o.answers));
          }, 1300);
          return;
        }
        var w = whereIs(ctx.m, p);
        $("#fb").innerHTML = '<div class="feedback bad">' + (used ? esc(p.name) + " is already one of your answers. Pick a different place!"
          : !w ? esc(p.name) + " is near the middle of the map. Try one nearer the edge!"
          : esc(p.name) + " is more in the " + w.toLowerCase() + ". Try again!") + "</div>";
      });
    });
  };

  // ----- discussion mission -----
  VIEWS.hw_discuss = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    if (!ms.warm) return go("discussWarm", { ctx: ctx, i: 0, score: 0, order: shuffle(ctx.m.warmup) });
    ms.talked = ms.talked || {}; ms.notes = ms.notes || {};
    var n = ctx.m.questions.length, t = Object.keys(ms.talked).length;
    var pal = ["#ffe1d8", "#ddeefa", "#d9f2ee", "#ebe3f6", "#fff1c7"];
    $app.innerHTML = mTop(ctx) +
      '<div class="tipbox" style="margin-bottom:14px">💬 Sit with a grown-up and talk about each question. Tap 💡 if you need ideas. Then tap <b>We talked!</b></div>' +
      '<p class="center muted">' + t + " of " + n + " talked about</p>" +
      ctx.m.questions.map(function (q, i) {
        var done = !!ms.talked[i];
        return '<div class="qcard ' + (done ? "done" : "") + '" style="background:' + pal[i % pal.length] + '"><div class="qn">' + (i + 1) + "</div><h3>" + esc(q.q) + "</h3>" +
          '<div class="ideas" id="id' + i + '" hidden><div class="chips">' + q.ideas.map(function (x) { return '<span class="chip">' + esc(x) + "</span>"; }).join("") + "</div></div>" +
          '<textarea class="note" data-i="' + i + '" rows="2" placeholder="My answer (if you want to write it)">' + esc(ms.notes[i] || "") + "</textarea>" +
          '<div class="row" style="margin-top:8px"><button class="btn small ghost" data-idea="' + i + '">💡 Ideas</button><div class="spacer"></div>' +
          '<button class="btn small ' + (done ? "" : "sun") + '" data-talk="' + i + '">' + (done ? "✓ Talked" : "We talked!") + "</button></div></div>";
      }).join("");
    backToHub(ctx);
    $$("[data-idea]").forEach(function (b) { b.addEventListener("click", function () { var el = $("#id" + b.getAttribute("data-idea")); el.hidden = !el.hidden; }); });
    $$(".note").forEach(function (t) { t.addEventListener("change", function () { ms.notes[t.getAttribute("data-i")] = t.value.trim().slice(0, 300); save(); }); });
    $$("[data-talk]").forEach(function (b) {
      b.addEventListener("click", function () {
        $$(".note").forEach(function (t) { ms.notes[t.getAttribute("data-i")] = t.value.trim().slice(0, 300); });
        var i = b.getAttribute("data-talk");
        if (ms.talked[i]) delete ms.talked[i]; else ms.talked[i] = 1;
        save();
        if (Object.keys(ms.talked).length === n && !ms.done) {
          finishMission(ctx, {}, 5);
          return missionDone(ctx, "<h2>Lovely talking!</h2><p>You know so much about being a good friend. 💛</p>");
        }
        var y = window.scrollY; go("hw_discuss", ctx); window.scrollTo(0, y);
      });
    });
  };
  VIEWS.discussWarm = function (o) {
    var ctx = o.ctx, item = o.order[o.i];
    $app.innerHTML = mTop(ctx, "Warm-up · " + (o.i + 1) + " of " + o.order.length) +
      '<div class="card center"><p class="muted">Is this kind or not kind?</p><div class="scenario">' + esc(item[0]) + "</div>" +
      '<div class="row"><button class="btn" id="k" style="flex:1">👍 Kind</button><button class="btn coral" id="nk" style="flex:1">👎 Not kind</button></div><div id="fb"></div></div>';
    wireBack(function () { go("hwHub", ctx.hw.id); });
    function answer(kind) {
      var ok = kind === item[1]; if (ok) o.score++;
      $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? "That's right! " : "Hmm, think again. ") + (item[1] ? "That is a kind thing to do. 💛" : "That would make a friend feel sad.") + "</div>" +
        '<button class="btn block sun" id="next">Next →</button>';
      $("#k").disabled = $("#nk").disabled = true;
      on("#next", "click", function () {
        if (o.i + 1 < o.order.length) return go("discussWarm", { ctx: ctx, i: o.i + 1, score: o.score, order: o.order });
        mState(ctx.hw.id, ctx.m.id).warm = o.score; save(); go("hw_discuss", ctx);
      });
    }
    on("#k", "click", function () { answer(true); });
    on("#nk", "click", function () { answer(false); });
  };

  // ----- homophone "which one?" game (spelling missions with pairs) -----
  VIEWS.pairGame = function (o) {
    var ctx = o.ctx;
    if (!o.qs) {
      var qs = [];
      ctx.m.pairs.forEach(function (p) {
        p.forEach(function (w, i) {
          var row = ctx.m.words.find(function (x) { return x[0] === w; });
          if (row) qs.push({ word: w, other: p[1 - i], sentence: row[1] });
        });
      });
      o.qs = shuffle(qs); o.i = 0; o.score = 0;
    }
    var q = o.qs[o.i], hints = ctx.m.hints || {};
    var opts = shuffle([q.word, q.other]);
    $app.innerHTML = mTop(ctx, "Which one? · " + (o.i + 1) + " of " + o.qs.length) +
      '<div class="progressbar"><div style="width:' + (o.i / o.qs.length * 100) + '%"></div></div>' +
      '<div class="card center"><p class="muted">Which word fits the sentence?</p>' +
      '<button class="speak" id="say" aria-label="Hear the sentence">🔊</button>' +
      '<p class="sentence">' + blankSentence(q.sentence, q.word) + "</p>" +
      '<div class="row">' + opts.map(function (w) { return '<button class="choice center pairbtn" style="flex:1;font-size:26px;font-weight:800">' + esc(w) + "</button>"; }).join("") + "</div>" +
      '<div id="fb"></div></div>';
    wireBack(function () { go("hw_spelling", ctx); });
    on("#say", "click", function () { speak(q.sentence, 0.9); });
    setTimeout(function () { speak(q.sentence, 0.9); }, 300);
    $$(".pairbtn").forEach(function (b) {
      b.addEventListener("click", function () {
        var ok = b.textContent === q.word;
        if (ok) o.score++;
        $$(".pairbtn").forEach(function (c) { c.disabled = true; if (c.textContent === q.word) c.classList.add("right"); else if (c === b) c.classList.add("wrong"); });
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? pick(["Yes! ⭐", "Spot on! 🎯", "Brilliant! 🌟"]) : "It's <b>" + esc(q.word) + "</b> here.") +
          '<br><small style="font-weight:500"><b>' + esc(q.word) + "</b> = " + esc(hints[q.word] || "") + " · <b>" + esc(q.other) + "</b> = " + esc(hints[q.other] || "") + "</small></div>" +
          '<button class="btn block" id="next">' + (o.i + 1 < o.qs.length ? "Next →" : "See my score") + "</button>";
        on("#next", "click", function () {
          if (o.i + 1 < o.qs.length) { o.i++; return go("pairGame", o); }
          var ms = mState(ctx.hw.id, ctx.m.id);
          if (ms.pairs == null) S.prog.stars = (S.prog.stars || 0) + o.score;
          ms.pairs = Math.max(ms.pairs || 0, o.score); save(true);
          $app.innerHTML = topbar("Game finished!", false) + '<div class="card center"><div class="celebrate">' + (o.score >= 8 ? "🎯" : "💪") + '</div><div class="score">' + o.score + " / " + o.qs.length + "</div><p>" +
            (o.score >= 8 ? "You really know your sound-alike words!" : "Good try! Listen to what each sentence means.") + '</p><button class="btn block" id="b">Back to spellings</button></div>';
          on("#b", "click", function () { go("hw_spelling", ctx); });
        });
      });
    });
  };

  // ----- column addition mission -----
  function digits3(n) { return [n % 10, Math.floor(n / 10) % 10, Math.floor(n / 100) % 10]; }
  VIEWS.hw_coladd = function (ctx) {
    ctx = sumsCtx(ctx);
    var ms = mState(ctx.hw.id, ctx.m.id); ms.solved = ms.solved || {};
    var n = ctx.m.sums.length, solved = Object.keys(ms.solved).filter(function (k) { return k < n; }).length;
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><h3>💡 Carrying</h3><div class="exch"><div class="ones">' + new Array(11).join("<i></i>") + '</div><div class="arrow">→</div><div class="rod">10</div></div>' +
      "<p>A column makes <b>10 or more</b>? <b>10 ones = 1 ten</b>, so carry the 1 next door. Always start with the <b>ones</b>.</p></div>" +
      '<div class="card"><h3>Practise these 3 sums · ' + solved + " done</h3><div class=\"sumgrid\">" +
      ctx.m.sums.map(function (s, i) {
        var d = ms.solved[i];
        return '<button class="sumbtn ' + (d ? "done" : "") + '" data-i="' + i + '"><small>' + (i + 1) + "</small>" + s[0] + " + " + s[1] + (d ? "<span>" + (d.stars ? "⭐" : "✓") + "</span>" : "") + "</button>";
      }).join("") + '</div><p class="muted" style="margin-top:10px">Then you\'ll do all ' + ctx.m.allSums.length + " on paper.</p></div>";
    backToHub(ctx);
    $$(".sumbtn").forEach(function (b) { b.addEventListener("click", function () { go("coladdDo", { ctx: ctx, i: +b.getAttribute("data-i") }); }); });
  };
  VIEWS.coladdDo = function (o) {
    var ctx = o.ctx, sum = ctx.m.sums[o.i];
    var top = digits3(sum[0]), bot = digits3(sum[1]), carry = [0, 0, 0], ans = [null, null, null];
    var p = 0, stage = "sum", total = null, mistakes = 0, msg = "", msgType = "";
    var ms = mState(ctx.hw.id, ctx.m.id); ms.solved = ms.solved || {};
    var botShown = function (c) { return (c === 2 && sum[1] < 100) || (c === 1 && sum[1] < 10) ? "" : String(bot[c]); };
    function nextIndex() {
      for (var k = 1; k <= ctx.m.sums.length; k++) { var j = (o.i + k) % ctx.m.sums.length; if (!ms.solved[j]) return j; }
      return null;
    }
    function terms() {
      var t = [top[p]]; if (botShown(p) !== "") t.push(bot[p]); if (carry[p]) t.push(carry[p]);
      return t;
    }
    function render() {
      var cols = [2, 1, 0], prompt;
      if (stage === "sum") prompt = "Add the <b>" + PLACE[p] + "</b>: <b>" + terms().join(" + ") + "</b>" + (carry[p] ? '<br><small>(the 1 is the ten you carried)</small>' : "") + (terms().length === 1 ? "<br><small>Nothing to add, so just bring it down!</small>" : "");
      else if (stage === "carry") prompt = "<b>" + total + "</b> is 10 or more! Write the <b>" + (total % 10) + "</b> in the " + PLACE[p] + " and carry <b>1</b> " + PLACE1[p + 1] + ". Tap the <b>" + PLACE[p + 1] + "</b>!";
      else prompt = "🎉 You did it! <b>" + sum[0] + " + " + sum[1] + " = " + (sum[0] + sum[1]) + "</b>";
      $app.innerHTML = mTop(ctx, "Sum " + (o.i + 1) + " of " + ctx.m.sums.length) +
        '<div class="bubble">' + prompt + "</div>" +
        (msg ? '<div class="feedback ' + msgType + '" style="margin-top:0">' + msg + "</div>" : "") +
        '<div class="card"><div class="colgrid">' +
        cols.map(function (c) { return '<div class="ch c' + c + '">' + "OTH"[c] + "</div>"; }).join("") +
        cols.map(function (c) {
          var cls = (stage === "carry" && c === p + 1 ? "hot " : "") + (c === p && stage !== "done" ? "cur" : "");
          return '<button class="ctop ' + cls + '" data-c="' + c + '" aria-label="' + PLACE[c] + " " + top[c] + '">' + top[c] + "</button>";
        }).join("") +
        cols.map(function (c, j) { return '<div class="cbot ' + (c === p && stage !== "done" ? "cur" : "") + '">' + (j === 0 ? '<span class="minus">+</span>' : "") + botShown(c) + "</div>"; }).join("") +
        '<div class="cline"></div>' +
        cols.map(function (c) {
          if (c === p && stage === "sum") return '<input class="cans" id="cans" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" aria-label="' + PLACE[c] + ' answer">';
          return '<div class="cans ' + (ans[c] != null ? "filled" : "") + '">' + (ans[c] != null ? ans[c] : "") + "</div>";
        }).join("") +
        cols.map(function (c) { return '<div class="ccarry">' + (carry[c] ? carry[c] : "") + "</div>"; }).join("") +
        "</div>" +
        (stage === "sum" ? '<div style="height:14px"></div><button class="btn block" id="ok">Check ✓</button>' : "") +
        (stage === "done" ? '<div class="paper" style="margin-top:14px">✍️ Write this in your book, with the little carried 1s under the line, just like here.</div><div style="height:12px"></div><button class="btn block" id="next">' + (nextIndex() != null ? "Next sum →" : "Finish ⭐") + "</button>" : "") +
        "</div>";
      wire();
    }
    function wire() {
      wireBack(function () { go("hw_coladd", ctx); });
      var check = function () {
        var v = $("#cans").value.trim(); if (v === "") return;
        var want = terms().reduce(function (a, b) { return a + b; }, 0);
        if (parseInt(v, 10) !== want) {
          mistakes++; msg = "Not quite! Count on carefully: " + terms().join(" + ") + "."; msgType = "bad";
          render(); focusSoon("#cans"); return;
        }
        msg = "";
        if (want >= 10 && p < 2) { total = want; stage = "carry"; render(); return; }
        ans[p] = want; p++;
        if (p > 2) { stage = "done"; complete(); } else stage = "sum";
        render(); focusSoon("#cans");
      };
      on("#ok", "click", check);
      on("#cans", "keydown", function (e) { if (e.key === "Enter") check(); });
      $$(".ctop").forEach(function (b) {
        b.addEventListener("click", function () {
          if (stage !== "carry") return;
          var c = +b.getAttribute("data-c");
          if (c !== p + 1) { toast("Tap the " + PLACE[p + 1] + " 👈"); return; }
          ans[p] = total % 10; carry[p + 1] = 1; p++; stage = "sum";
          msg = "Carried! 10 " + PLACE[p - 1] + " → 1 " + PLACE1[p] + " ✨"; msgType = "good";
          render(); focusSoon("#cans");
        });
      });
      on("#next", "click", function () {
        var nx = nextIndex();
        if (nx != null) return go("coladdDo", { ctx: ctx, i: nx });
        var stars = Object.keys(ms.solved).filter(function (k) { return ms.solved[k].stars; }).length;
        finishMission(ctx, {}, 5);
        missionDone(ctx, "<h2>Practice sums done!</h2><p>" + stars + " of " + ctx.m.sums.length + " right first time ⭐</p>");
      });
    }
    function complete() {
      var stars = mistakes === 0 ? 1 : 0;
      if (!ms.solved[o.i]) { ms.solved[o.i] = { stars: stars }; S.prog.stars = (S.prog.stars || 0) + 1 + stars; }
      save(true);
    }
    render();
    focusSoon("#cans");
  };

  // ----- character description mission -----
  var FEAT = {
    time: { emoji: "⏰", name: "Time adverbial", what: "Tells us <b>when</b> it happened. Put a comma after it.", eg: "Yesterday, One sunny morning, After school," },
    noun: { emoji: "🧩", name: "Expanded noun phrase", what: "Describing words in front of the noun, to tell us more. Two describing words? Put a comma between them.", eg: "the brave, curly-haired boy" },
    simile: { emoji: "🦊", name: "Simile", what: "Compares something to something else using <b>like</b> or <b>as … as</b>.", eg: "like a sneaky fox · as quiet as a mouse" }
  };
  var TIME_RE = /(^|[.!?]\s+)(yesterday|today|tomorrow|tonight|one (sunny |rainy |cold |dark |snowy |bright |windy |quiet )?(morning|day|night|afternoon|evening)|last (night|week|year|summer|winter|weekend)|after (school|lunch|dinner|that|breakfast)|before (school|bed|breakfast)|suddenly|at (midnight|night|dawn|sunset|lunchtime|first|last)|in the (morning|evening|afternoon|night)|later( that day)?|then|next|finally|meanwhile|soon|once upon a time|every (day|morning|night)|early|first|at last)\b/i;
  var NOUN_RE = /\b(the|a|an|my|his|her|their|our|this|that)\s+[a-z-]+,\s*[a-z-]+\s+[a-z-]+/i;
  var SIMILE_RE = /\blike (a|an|the)\b|\bas [a-z-]+ as\b/i;
  function featureCheck(text) {
    var t = text.trim();
    var sentences = t.split(/(?<=[.!?])\s+/).map(function (x) { return x.trim(); }).filter(Boolean);
    return {
      time: TIME_RE.test(t),
      noun: NOUN_RE.test(t),
      simile: SIMILE_RE.test(t),
      caps: sentences.length > 0 && sentences.every(function (x) { return /^["'“‘]?[A-Z]/.test(x); }),
      stops: t.length > 0 && /[.!?]["'”’]?$/.test(t),
      three: sentences.filter(function (x) { return x.split(/\s+/).length >= 3; }).length >= 3
    };
  }
  VIEWS.hw_describe = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    var ex = ctx.m.example.map(function (part) { return part[1] ? '<span class="feat-' + part[1] + '">' + esc(part[0]) + "</span>" : esc(part[0]); }).join("");
    $app.innerHTML = mTop(ctx) +
      '<div class="card"><h3>👀 Look at the example</h3><p class="exsent">' + ex + "</p>" +
      ["time", "noun", "simile"].map(function (k) {
        return '<div class="featcard feat-' + k + '-bg"><div class="ft">' + FEAT[k].emoji + " " + FEAT[k].name + '</div><div class="fw">' + FEAT[k].what + '</div><div class="fe">e.g. ' + esc(FEAT[k].eg) + "</div></div>";
      }).join("") + "</div>" +
      '<button class="mission small" id="s1" style="--mc:#ff7a59;--mb:#ffe1d8"><div class="memoji">🧱</div><div style="flex:1"><div class="t">1. Sentence builder</div><div class="s">' + ((ms.built || []).length ? (ms.built.length + " sentences saved") : "Build a super sentence") + '</div></div><div class="mgo">›</div></button>' +
      '<button class="mission small ' + (ms.done ? "done" : "") + '" id="s2" style="--mc:#ff7a59;--mb:#ffe1d8"><div class="memoji">✍️</div><div style="flex:1"><div class="t">2. Write my paragraph</div><div class="s">About your favourite character</div></div><div class="mgo">' + (ms.done ? "✓" : "›") + "</div></button>" +
      (ms.paragraph ? '<div class="card"><h3>My paragraph</h3><p class="mysent">' + esc(ms.paragraph) + "</p></div>" : "");
    backToHub(ctx);
    on("#s1", "click", function () { go("describeBuild", { ctx: ctx }); });
    on("#s2", "click", function () { go("describeWrite", { ctx: ctx }); });
  };
  VIEWS.describeBuild = function (o) {
    var ctx = o.ctx, B = ctx.m.builder;
    o.pick = o.pick || { time: B.time[0], adj: [B.adj[0], B.adj[5]], who: "", action: B.action[0], simile: B.simile[0] };
    var P = o.pick;
    function sentence() {
      var who = (P.who || "the little dragon").trim();
      var m = who.match(/^(the|a|an|my|our|his|her)\s+(.*)$/i);
      var det = m ? m[1].toLowerCase() : (/^[A-Z]/.test(who) ? "" : "the");
      var noun = m ? m[2] : who;
      return P.time + " " + (det ? det + " " : "") + P.adj[0] + ", " + P.adj[1] + " " + noun + " " + P.action + " " + P.simile + ".";
    }
    function group(key, title, list, cls) {
      return '<div class="bgroup"><div class="bt feat-' + cls + '-bg">' + title + '</div><div class="chips">' + list.map(function (t) {
        var on = key === "adj" ? P.adj.indexOf(t) >= 0 : P[key] === t;
        return '<button class="chip idea pickchip ' + (on ? "on" : "") + '" data-k="' + key + '">' + esc(t) + "</button>";
      }).join("") + "</div></div>";
    }
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Sentence builder") +
      '<div class="card"><p class="muted" style="margin-bottom:6px">Your sentence</p><p class="exsent big" id="prev">' + esc(sentence()) + "</p>" +
      '<div class="row"><button class="btn small ghost" id="hear">🔊 Hear it</button><button class="btn small ghost" id="mix">🔀 Surprise me</button></div></div>' +
      '<div class="card"><label for="who" style="margin-top:0">Who is your character?</label><input id="who" value="' + esc(P.who) + '" placeholder="e.g. the little dragon, or a name">' +
      group("time", "⏰ When? (time adverbial)", B.time, "time") +
      group("adj", "🧩 Pick 2 describing words", B.adj, "noun") +
      '<div class="bgroup"><div class="bt">🏃 What did they do?</div><div class="chips">' + B.action.map(function (t) { return '<button class="chip idea pickchip ' + (P.action === t ? "on" : "") + '" data-k="action">' + esc(t) + "</button>"; }).join("") + "</div></div>" +
      group("simile", "🦊 Like what? (simile)", B.simile, "simile") +
      '<div style="height:12px"></div><button class="btn block coral" id="keep">Save this sentence ⭐</button></div>';
    wireBack(function () { go("hw_describe", ctx); });
    on("#who", "input", function (e) { P.who = e.target.value; $("#prev").textContent = sentence(); });
    on("#hear", "click", function () { speak(sentence(), 0.9); });
    on("#mix", "click", function () {
      var a = shuffle(B.adj);
      o.pick = { time: pick(B.time), adj: [a[0], a[1]], who: P.who, action: pick(B.action), simile: pick(B.simile) };
      go("describeBuild", o);
    });
    $$(".pickchip").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-k"), v = b.textContent;
        if (k === "adj") { if (P.adj.indexOf(v) < 0) P.adj = [P.adj[1], v]; }
        else P[k] = v;
        var y = window.scrollY; go("describeBuild", o); window.scrollTo(0, y);
      });
    });
    on("#keep", "click", function () {
      ms.built = (ms.built || []).concat([sentence()]).slice(-6); save();
      toast("Saved! Use it in your paragraph ⭐");
    });
  };
  VIEWS.describeWrite = function (o) {
    var ctx = o.ctx, ms = mState(ctx.hw.id, ctx.m.id);
    var labels = { time: "⏰ A time adverbial (with a comma)", noun: "🧩 An expanded noun phrase (two describing words + comma)", simile: "🦊 A simile (like a… / as … as)", caps: "🔠 Capital letters to start sentences", stops: "⚫ Full stop at the end", three: "📏 At least 3 sentences" };
    $app.innerHTML = mTop(ctx, "Write my paragraph") +
      '<div class="card"><p>Write <b>3 to 5 sentences</b> about your favourite character. Use all three tools!</p>' +
      ((ms.built || []).length ? '<p class="muted" style="margin-bottom:6px">Your saved sentences (tap to add):</p><div class="chips" style="margin-bottom:10px">' + ms.built.map(function (t, i) { return '<button class="chip idea usebuilt" data-i="' + i + '">' + esc(t) + "</button>"; }).join("") + "</div>" : "") +
      '<textarea id="para" class="sentbox" rows="7" placeholder="One rainy morning, the cheeky, sparkly-eyed…">' + esc(o.draft || ms.paragraph || "") + "</textarea>" +
      '<div class="checklist" id="chk"></div><div id="fb"></div><div style="height:10px"></div><button class="btn block coral" id="done">I\'m finished ✓</button></div>';
    wireBack(function () { o.draft = $("#para").value; go("hw_describe", ctx); });
    function refresh() {
      var r = featureCheck($("#para").value);
      $("#chk").innerHTML = Object.keys(labels).map(function (k) { return '<div class="ck ' + (r[k] ? "on" : "") + '"><span>' + (r[k] ? "✓" : "○") + "</span>" + labels[k] + "</div>"; }).join("");
      return r;
    }
    on("#para", "input", function () { $("#fb").innerHTML = ""; refresh(); });
    $$(".usebuilt").forEach(function (b) {
      b.addEventListener("click", function () {
        var t = $("#para").value.trim();
        $("#para").value = (t ? t + " " : "") + ms.built[+b.getAttribute("data-i")];
        refresh();
      });
    });
    on("#done", "click", function () {
      var text = $("#para").value.trim().replace(/\s+/g, " ");
      var r = refresh(), miss = [];
      if (!r.three) miss.push("write at least 3 sentences");
      if (!r.time) miss.push("add a time adverbial, like <b>Yesterday,</b>");
      if (!r.noun) miss.push("add two describing words with a comma, like <b>the brave, curly-haired</b> …");
      if (!r.simile) miss.push("add a simile, like <b>as quiet as a mouse</b>");
      if (!r.stops) miss.push("finish with a full stop");
      if (miss.length) { $("#fb").innerHTML = '<div class="feedback bad">Nearly there! Can you:<br>' + miss.map(function (m) { return "• " + m; }).join("<br>") + "</div>"; return; }
      finishMission(ctx, { paragraph: text }, 5 + (r.caps ? 1 : 0));
      missionDone(ctx, "<h2>What a description!</h2><p class='mysent'>" + esc(text) + "</p>" + (r.caps ? "" : "<p class='muted'>Tip: check every sentence starts with a capital letter when you copy it.</p>"));
    });
    refresh();
  };

  // ----- estimate then column add (7 Dec) -----
  function r100(n) { return Math.round(n / 100) * 100; }
  function estOk(a, b, v) { return v === r100(a) + r100(b) || v === Math.round(a / 10) * 10 + Math.round(b / 10) * 10; }
  VIEWS.hw_estimate = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><h3>🎯 Step 1: Estimate</h3><p>Round each number to the <b>nearest 100</b>, then add.</p>' +
      '<p class="big2" style="text-align:center">194 + 307</p><p style="text-align:center">194 is close to <b>200</b>. 307 is close to <b>300</b>.<br>Estimate: 200 + 300 = <b>500</b></p>' +
      '<div class="tipbox">💡 Look at the <b>tens</b>: 50 or more, round <b>up</b>. Less than 50, round <b>down</b>. 194 → 200 (90 is 50 or more). 307 → 300 (0 is less than 50).</div></div>' +
      '<div class="card"><h3>🏰 Step 2: Column method</h3>' + colAddGrid(194, 307, true) + colAddWhy(194, 307) + "</div>" +
      '<div class="card"><h3>🤔 Step 3: Was it a good estimate?</h3><p>Estimate <b>500</b>, answer <b>501</b>. Only 1 away, so yes! A good estimate is <b>close</b> to the real answer.</p></div>' +
      '<button class="btn block" id="go">Try 4 with new numbers ▶' + (ms.best != null ? " (best " + ms.best + "/8)" : "") + "</button>";
    backToHub(ctx);
    on("#go", "click", function () {
      var qs = [];
      while (qs.length < 4) { var a = rand(112, 689), b = rand(108, 299); if (a % 100 !== 50 && b % 100 !== 50 && a + b < 1000) qs.push([a, b]); }
      go("estQ", { ctx: ctx, qs: qs, i: 0, step: 0, score: 0, est: 0 });
    });
  };
  VIEWS.estQ = function (o) {
    var ctx = o.ctx, a = o.qs[o.i][0], b = o.qs[o.i][1];
    $app.innerHTML = mTop(ctx, "Sum " + (o.i + 1) + " of 4 · " + (o.step ? "Exact answer" : "Estimate")) +
      '<div class="progressbar"><div style="width:' + ((o.i * 2 + o.step) / 8 * 100) + '%"></div></div>' +
      '<div class="card center">' + (o.step === 0 ? "<h2>" + a + " + " + b + '</h2><p class="muted">Round each number to the nearest 100. What is your estimate?</p>' :
        '<p class="muted">Your estimate: <b>' + o.est + "</b>. Now use the column method:</p>" + colAddGrid(a, b, false)) +
      '<input id="ans" class="spellinput" style="max-width:200px" inputmode="numeric" autocomplete="off" placeholder="?"><div style="height:12px"></div><button class="btn block" id="ok">Check ✓</button><div id="fb"></div></div>';
    wireBack(function () { go("hw_estimate", ctx); });
    focusSoon("#ans");
    var check = function () {
      var v = +$("#ans").value.trim(); if (!$("#ans").value.trim()) return;
      $("#ans").disabled = true; $("#ok").remove();
      var ok, html;
      if (o.step === 0) {
        ok = estOk(a, b, v); o.est = ok ? v : r100(a) + r100(b);
        html = (ok ? "Great estimate! ⭐ " : "Not quite. ") + a + " → <b>" + r100(a) + "</b>, " + b + " → <b>" + r100(b) + "</b>. Estimate: <b>" + (r100(a) + r100(b)) + "</b>";
      } else {
        ok = v === a + b; var diff = Math.abs(a + b - o.est);
        html = (ok ? "Yes! ⭐ " : "Not quite. ") + a + " + " + b + " = <b>" + (a + b) + "</b>" + (ok ? "" : colAddGrid(a, b, true) + colAddWhy(a, b)) +
          "<br>🤔 Estimate " + o.est + ", answer " + (a + b) + ": only <b>" + diff + "</b> away. " + (diff <= 60 ? "A good estimate! 👍" : "Quite close!");
      }
      if (ok) o.score++;
      $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '" style="text-align:left">' + html + "</div>" +
        '<button class="btn block" id="next">' + (o.i === 3 && o.step === 1 ? "See my score" : "Next →") + "</button>";
      on("#next", "click", function () {
        if (o.step === 0) { o.step = 1; return go("estQ", o); }
        if (o.i < 3) { o.i++; o.step = 0; return go("estQ", o); }
        var ms = mState(ctx.hw.id, ctx.m.id);
        finishMission(ctx, { score: o.score, total: 8, best: Math.max(ms.best || 0, o.score) }, o.score);
        missionDone(ctx, '<div class="score">' + o.score + " / 8</div><p>" + (o.score >= 6 ? "Super estimating! 🎯" : "Good try! Round first, then check with the column method.") + "</p>");
      });
    };
    on("#ok", "click", check);
    on("#ans", "keydown", function (e) { if (e.key === "Enter") check(); });
  };

  // ----- me as a story character: similes and metaphors (7 Dec) -----
  var FIGQ = [
    ["My hair bounces like a spring.", "simile"], ["I am as busy as a bee.", "simile"], ["I can run like the wind.", "simile"],
    ["My laugh is as loud as thunder.", "simile"], ["I am as brave as a lion.", "simile"], ["My eyes sparkle like stars.", "simile"],
    ["My imagination is a treasure chest full of ideas.", "metaphor"], ["My determination is a mountain.", "metaphor"], ["My smile is sunshine.", "metaphor"],
    ["My brain is a busy library.", "metaphor"], ["My heart is a warm blanket.", "metaphor"], ["I am a whirlwind in the playground.", "metaphor"],
    ["My pencil danced across the page.", "personification"], ["The sun smiled down at me.", "personification"], ["My alarm clock shouted at me to wake up.", "personification"]
  ];
  var FIG = {
    simile: { e: "🦋", name: "Simile", what: "Compares using <b>like</b> or <b>as</b>.", eg: "My hair bounces <b>like a spring</b>." },
    metaphor: { e: "🎁", name: "Metaphor", what: "Says something <b>is</b> something else.", eg: "My imagination <b>is a treasure chest</b>." },
    personification: { e: "🗣️", name: "Personification", what: "Gives a thing human actions. (Challenge!)", eg: "My pencil <b>danced</b> across the page." }
  };
  VIEWS.hw_selfie = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><p>Imagine <b>you</b> are a character in a story. Writers use these to make descriptions exciting:</p>' +
      Object.keys(FIG).map(function (k) { var f = FIG[k]; return '<div class="featcard feat-' + (k === "simile" ? "simile" : k === "metaphor" ? "noun" : "time") + '-bg"><div class="ft">' + f.e + " " + f.name + '</div><div class="fw">' + f.what + '</div><div class="fe">e.g. ' + f.eg + "</div></div>"; }).join("") + "</div>" +
      '<button class="mission small' + (ms.game ? " done" : "") + '" id="s1" style="--mc:#ff7a59;--mb:#ffe1d8"><div class="memoji">🎯</div><div style="flex:1"><div class="t">1. Simile or metaphor?</div><div class="s">' + (ms.game ? "Score " + ms.game + "/8 ✓" : "8 quick questions") + "</div></div></button>" +
      '<button class="mission small' + (ms.done ? " done" : "") + '" id="s2" style="--mc:#ff7a59;--mb:#ffe1d8"><div class="memoji">📝</div><div style="flex:1"><div class="t">2. Plan my paragraph</div><div class="s">' + (ms.done ? "Plan saved ✓" : "Ideas for appearance, personality, talents") + "</div></div></button>";
    backToHub(ctx);
    on("#s1", "click", function () {
      var qs = shuffle(FIGQ.filter(function (q) { return q[1] === "simile"; })).slice(0, 3).concat(shuffle(FIGQ.filter(function (q) { return q[1] === "metaphor"; })).slice(0, 3), shuffle(FIGQ.filter(function (q) { return q[1] === "personification"; })).slice(0, 2));
      go("figQ", { ctx: ctx, qs: shuffle(qs), i: 0, score: 0 });
    });
    on("#s2", "click", function () { go("selfPlan", { ctx: ctx }); });
  };
  VIEWS.figQ = function (o) {
    var ctx = o.ctx, q = o.qs[o.i];
    $app.innerHTML = mTop(ctx, "Simile or metaphor? · " + (o.i + 1) + "/8") + '<div class="progressbar"><div style="width:' + o.i / 8 * 100 + '%"></div></div>' +
      '<div class="card center"><h2 style="margin:8px 0 16px">"' + esc(q[0]) + '"</h2>' +
      Object.keys(FIG).map(function (k) { return '<button class="choice" data-k="' + k + '">' + FIG[k].e + " " + FIG[k].name + "</button>"; }).join("") + '<div id="fb"></div></div>';
    wireBack(function () { go("hw_selfie", ctx); });
    $$(".choice").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-k"), ok = k === q[1]; if (ok) o.score++;
        $$(".choice").forEach(function (c) { c.disabled = true; if (c.getAttribute("data-k") === q[1]) c.classList.add("right"); else if (c === b) c.classList.add("wrong"); });
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? "Yes! ⭐ " : "") + "It's a <b>" + FIG[q[1]].name.toLowerCase() + "</b>. " + FIG[q[1]].what + "</div>" +
          '<button class="btn block coral" id="next">' + (o.i < 7 ? "Next →" : "Done") + "</button>";
        on("#next", "click", function () {
          if (o.i < 7) { o.i++; return go("figQ", o); }
          var ms = mState(ctx.hw.id, ctx.m.id); ms.game = Math.max(ms.game || 0, o.score); save(true);
          toast(o.score + " / 8! Now plan your paragraph ⭐"); go("hw_selfie", ctx);
        });
      });
    });
  };
  var SELF_IDEAS = {
    look: ["long dark hair", "curly hair", "a gap-toothed grin", "sparkly brown eyes", "rosy cheeks", "a big smile"],
    personality: ["cheerful", "kind", "funny", "curious", "chatty", "brave", "helpful", "creative"],
    talents: ["reading", "drawing", "dancing", "riding my bike", "baking", "singing", "maths puzzles", "playing with friends"],
    simile: ["as busy as a bee", "as quick as a cheetah", "like a bouncing spring", "as bright as the sun", "as quiet as a mouse", "like a whirlwind"],
    metaphor: ["My imagination is a treasure chest.", "My laugh is a burst of sunshine.", "My brain is a busy library.", "My kindness is a warm blanket.", "I am a shooting star on sports day."]
  };
  VIEWS.selfPlan = function (o) {
    var ctx = o.ctx, ms = mState(ctx.hw.id, ctx.m.id), p = o.plan || ms.plan || {};
    o.plan = p;
    var rows = [["look", "👀 What I look like"], ["personality", "😊 My personality"], ["talents", "⭐ My talents and interests"], ["sim1", "🦋 Simile 1 (like / as)"], ["sim2", "🦋 Simile 2"], ["met1", "🎁 Metaphor 1 (is / am)"], ["met2", "🎁 Metaphor 2"]];
    var src = { look: "look", personality: "personality", talents: "talents", sim1: "simile", sim2: "simile", met1: "metaphor", met2: "metaphor" };
    $app.innerHTML = mTop(ctx, "Plan my paragraph") + '<p class="muted center">Tap an idea or type your own. You\'ll copy this onto paper.</p>' +
      rows.map(function (r) {
        return '<div class="card"><label style="margin-top:0">' + r[1] + '</label><input class="pin2" data-k="' + r[0] + '" value="' + esc(p[r[0]] || "") + '" maxlength="80">' +
          '<div class="chips" style="margin-top:6px">' + SELF_IDEAS[src[r[0]]].map(function (t) { return '<button class="chip idea" data-k="' + r[0] + '">' + esc(t) + "</button>"; }).join("") + "</div></div>";
      }).join("") + '<div id="fb"></div><button class="btn block coral" id="save">Save my plan ✓</button>';
    wireBack(function () { go("hw_selfie", ctx); });
    $$(".pin2").forEach(function (i) { i.addEventListener("input", function () { p[i.getAttribute("data-k")] = i.value; }); });
    $$(".chip.idea").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-k"), inp = $('.pin2[data-k="' + k + '"]'), t = b.textContent;
        var multi = k === "look" || k === "personality" || k === "talents";
        inp.value = multi && inp.value.trim() ? inp.value.trim() + ", " + t : t; p[k] = inp.value;
      });
    });
    on("#save", "click", function () {
      var miss = rows.filter(function (r) { return !(p[r[0]] || "").trim(); });
      if (miss.length) { $("#fb").innerHTML = '<div class="feedback bad">Fill in: ' + miss.map(function (r) { return r[1]; }).join(", ") + "</div>"; return; }
      finishMission(ctx, { plan: p }, 5);
      missionDone(ctx, "<h2>Brilliant plan!</h2><p>Now write your paragraph on paper. Start like this:</p><p class='mysent'>I am a " + esc((p.personality || "").split(",")[0]) + " character with " + esc((p.look || "").split(",")[0]) + "…</p>");
    });
  };

  // ----- my family with polite adjectives (7 Dec) -----
  var KINDWORDS = ["kind", "caring", "funny", "helpful", "generous", "patient", "gentle", "cheerful", "brave", "clever", "loving", "thoughtful", "friendly", "hard-working", "creative", "calm"];
  var UNKIND = ["grumpy", "bossy", "lazy", "rude", "greedy", "messy", "moany", "noisy"];
  VIEWS.hw_family = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><p>Every family is different, and that\'s what makes us special! 💛</p><p>A <b>polite adjective</b> is a kind describing word, like <b>caring</b>, <b>funny</b> or <b>helpful</b>.</p></div>' +
      '<button class="mission small' + (ms.game ? " done" : "") + '" id="s1" style="--mc:#7b5ea7;--mb:#ebe3f6"><div class="memoji">😊</div><div style="flex:1"><div class="t">1. Kind word or not?</div><div class="s">' + (ms.game ? "Score " + ms.game + "/10 ✓" : "Sort 10 describing words") + "</div></div></button>" +
      '<button class="mission small' + (ms.done ? " done" : "") + '" id="s2" style="--mc:#7b5ea7;--mb:#ebe3f6"><div class="memoji">👨‍👩‍👧</div><div style="flex:1"><div class="t">2. Plan my family picture</div><div class="s">' + (ms.done ? "Saved ✓" : "Pick kind words for each person") + "</div></div></button>";
    backToHub(ctx);
    on("#s1", "click", function () {
      var cards = shuffle(shuffle(KINDWORDS).slice(0, 6).map(function (w) { return [w, true]; }).concat(shuffle(UNKIND).slice(0, 4).map(function (w) { return [w, false]; })));
      go("kindQ", { ctx: ctx, cards: cards, i: 0, score: 0 });
    });
    on("#s2", "click", function () { go("famPlan", { ctx: ctx }); });
  };
  VIEWS.kindQ = function (o) {
    var ctx = o.ctx, c = o.cards[o.i];
    $app.innerHTML = mTop(ctx, "Kind word or not? · " + (o.i + 1) + "/10") + '<div class="progressbar"><div style="width:' + o.i * 10 + '%"></div></div>' +
      '<div class="card center"><h2 style="font-size:38px;margin:10px 0 18px">' + esc(c[0]) + '</h2><div class="row"><button class="btn lg" style="flex:1" data-a="1">😊 Kind word</button><button class="btn ghost lg" style="flex:1" data-a="0">😬 Not kind</button></div><div id="fb"></div></div>';
    wireBack(function () { go("hw_family", ctx); });
    $$("[data-a]").forEach(function (b) {
      b.addEventListener("click", function () {
        var ok = (b.getAttribute("data-a") === "1") === c[1]; if (ok) o.score++;
        $$("[data-a]").forEach(function (x) { x.disabled = true; });
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (c[1] ? "<b>" + esc(c[0]) + "</b> is a kind, polite word. 😊" : "<b>" + esc(c[0]) + "</b> isn't very polite. Try a kind word instead! 😬") + "</div>" +
          '<button class="btn block plum" id="next">' + (o.i < 9 ? "Next →" : "Done") + "</button>";
        on("#next", "click", function () {
          if (o.i < 9) { o.i++; return go("kindQ", o); }
          var ms = mState(ctx.hw.id, ctx.m.id); ms.game = Math.max(ms.game || 0, o.score); save(true);
          toast(o.score + " / 10! Now plan your family picture ⭐"); go("hw_family", ctx);
        });
      });
    });
  };
  VIEWS.famPlan = function (o) {
    var ctx = o.ctx, ms = mState(ctx.hw.id, ctx.m.id);
    o.list = o.list || (ms.family ? JSON.parse(JSON.stringify(ms.family)) : [{ who: "Me", words: [] }]);
    var L = o.list;
    $app.innerHTML = mTop(ctx, "Plan my family picture") + '<p class="muted center">Add each person, then tap 2 or 3 kind words for them.</p>' +
      L.map(function (m, i) {
        return '<div class="card"><div class="row" style="align-items:center"><input class="famwho" data-i="' + i + '" value="' + esc(m.who) + '" placeholder="e.g. Mum, Baba, my brother" maxlength="30" style="flex:1">' + (i ? '<button class="iconbtn" data-del="' + i + '" aria-label="Remove">✕</button>' : "") + "</div>" +
          '<div class="chips" style="margin-top:8px">' + KINDWORDS.map(function (w) { return '<button class="chip idea pickchip' + (m.words.indexOf(w) >= 0 ? " on" : "") + '" data-i="' + i + '" data-w="' + w + '">' + w + "</button>"; }).join("") + "</div></div>";
      }).join("") +
      '<button class="btn block ghost" id="add">+ Add a person</button><div style="height:10px"></div><div id="fb"></div><button class="btn block plum" id="save">Save my plan ✓</button>';
    wireBack(function () { go("hw_family", ctx); });
    var redraw = function () { var y = window.scrollY; go("famPlan", o); window.scrollTo(0, y); };
    $$(".famwho").forEach(function (inp) { inp.addEventListener("input", function () { L[+inp.getAttribute("data-i")].who = inp.value; }); });
    $$("[data-w]").forEach(function (b) {
      b.addEventListener("click", function () {
        var m = L[+b.getAttribute("data-i")], w = b.getAttribute("data-w"), k = m.words.indexOf(w);
        if (k >= 0) m.words.splice(k, 1); else { m.words.push(w); if (m.words.length > 3) m.words.shift(); }
        redraw();
      });
    });
    $$("[data-del]").forEach(function (b) { b.addEventListener("click", function () { L.splice(+b.getAttribute("data-del"), 1); redraw(); }); });
    on("#add", "click", function () { L.push({ who: "", words: [] }); redraw(); });
    on("#save", "click", function () {
      var good = L.filter(function (m) { return m.who.trim() && m.words.length; });
      if (good.length < 2) { $("#fb").innerHTML = '<div class="feedback bad">Add at least 2 people, each with a kind word.</div>'; return; }
      finishMission(ctx, { family: good }, 5);
      missionDone(ctx, "<h2>What a lovely family!</h2>" + good.map(function (m) { return "<p><b>" + esc(m.who) + "</b>: " + m.words.join(", ") + "</p>"; }).join("") + "<p class='muted'>Now draw them on paper and write these words next to each person.</p>");
    });
  };

  // ----- responsibility diary over 4-5 days (7 Dec) -----
  var RESP = ["Feeding a pet 🐱", "Tidying my room 🧸", "Helping set the table 🍽️", "Watering the plants 🪴", "Packing my school bag 🎒", "Making my bed 🛏️"];
  VIEWS.hw_diary = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id), log = ms.log || {}, days = Object.keys(log).sort(), t = today();
    if (!ms.resp) {
      $app.innerHTML = mTop(ctx, "Pick my responsibility") +
        '<div class="card"><p>Being <b>responsible</b> means doing a job you\'ve promised to do, even when nobody reminds you! 💪</p><p>Choose <b>one</b> job to do every day for 4 or 5 days:</p>' +
        '<div class="chips">' + RESP.map(function (r) { return '<button class="chip idea" data-r="' + esc(r) + '">' + esc(r) + "</button>"; }).join("") + "</div>" +
        '<label>Or type your own</label><input id="own" maxlength="40" placeholder="e.g. Feeding the fish"><div style="height:10px"></div><button class="btn block" id="ok">This is my job ✓</button></div>';
      backToHub(ctx);
      var choice = "";
      $$("[data-r]").forEach(function (b) { b.addEventListener("click", function () { choice = b.getAttribute("data-r"); $$("[data-r]").forEach(function (x) { x.classList.toggle("on", x === b); }); $("#own").value = ""; }); });
      on("#ok", "click", function () { var v = $("#own").value.trim() || choice; if (!v) return toast("Choose a job first"); ms.resp = v; ms.log = {}; save(true); go("hw_diary", ctx); });
      return;
    }
    $app.innerHTML = mTop(ctx, "My responsibility diary") +
      '<div class="card center"><div style="font-size:40px">💪</div><h2 style="margin:4px 0">' + esc(ms.resp) + '</h2><p class="muted">Do it every day and tick it here. Aim for 4 or 5 days!</p>' +
      '<div class="diarydots">' + [0, 1, 2, 3, 4].map(function (i) { var d = days[i]; return '<div class="dd' + (d ? " on" : "") + '"><span>' + (d ? "✓" : i + 1) + "</span><small>" + (d ? niceDate(d).split(" ")[0] : "Day " + (i + 1)) + "</small></div>"; }).join("") + "</div></div>" +
      (log[t] ? '<div class="card"><p>✓ <b>Done today!</b> ' + esc(log[t].note || "") + "</p></div>" :
        '<div class="card"><h3>Did you do it today?</h3><label>How did it go? Was anything tricky? (optional)</label><input id="note" maxlength="100" placeholder="e.g. I nearly forgot but Mum reminded me"><div style="height:10px"></div><button class="btn block sun" id="tick">Yes, I did it today! ✓</button></div>') +
      (days.length ? '<div class="card"><h3>📖 My diary so far</h3>' + days.map(function (d, i) { return '<div class="logrow"><b>Day ' + (i + 1) + " · " + niceDate(d) + "</b>" + (log[d].note ? "<br>" + esc(log[d].note) : "") + "</div>"; }).join("") + "</div>" : "") +
      '<button class="btn block ghost" id="change">Change my job</button>';
    backToHub(ctx);
    on("#tick", "click", function () {
      log[t] = { note: $("#note").value.trim() }; ms.log = log;
      var n = Object.keys(log).length;
      if (!ms.done) { finishMission(ctx, {}, 3); } else { S.prog.stars = (S.prog.stars || 0) + 1; save(true); }
      $app.innerHTML = topbar("Brilliant! 💪", false) + '<div class="card center"><div class="celebrate">💪</div><h2>Day ' + n + " done!</h2><p>" + (n >= 4 ? "You've done 4 days. That's real responsibility! Fill in your diary on paper." : "Come back tomorrow to tick day " + (n + 1) + ".") + "</p>" +
        '<button class="btn block sun" id="back2">OK</button></div>';
      speak("Day " + n + " done!", 0.95);
      on("#back2", "click", function () { go("job", ctx); });
    });
    on("#change", "click", function () { if (confirm("Choose a different job? Your ticks will be cleared.")) { ms.resp = ""; ms.log = {}; save(true); go("hw_diary", ctx); } });
  };

  // ----- I statements (14 Dec) -----
  var ISTATE = [
    { s: "Your friend leaves you out of a game.", feel: ["hurt", "excited", "sleepy"], when: ["you don't invite me to join in", "you share your snack", "you sing a song"], ask: ["invite me next time", "go away forever", "be quiet"] },
    { s: "Your brother takes your pencil without asking.", feel: ["upset", "proud", "hungry"], when: ["you take my things without asking", "you help me tidy up", "you tell a joke"], ask: ["ask me first next time", "take more pencils", "never talk to me"] },
    { s: "Someone pushes in front of you in the line.", feel: ["annoyed", "happy", "silly"], when: ["you push in front of me", "you wait your turn", "you smile at me"], ask: ["wait your turn next time", "push harder", "stop playing"] },
    { s: "A friend laughs when you get an answer wrong.", feel: ["embarrassed", "brave", "bored"], when: ["you laugh at my mistakes", "you clap for me", "you lend me a rubber"], ask: ["be kind when I make a mistake", "laugh louder", "go home"] }
  ];
  VIEWS.hw_istate = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><p>An <b>I statement</b> tells someone how you feel, calmly and clearly. It has 3 parts:</p>' +
      '<div class="ipart p1"><b>I feel</b> … <span class="muted">(how you feel)</span></div><div class="ipart p2"><b>when you</b> … <span class="muted">(what they did)</span></div><div class="ipart p3"><b>So can you please</b> … <span class="muted">(what you\'d like)</span></div>' +
      '<p class="mysent" style="margin-top:10px">"I feel hurt when you don\'t invite me to join in. So can you please invite me next time."</p></div>' +
      '<button class="mission small' + (ms.game ? " done" : "") + '" id="s1" style="--mc:#ff7a59;--mb:#ffe1d8"><div class="memoji">🧩</div><div style="flex:1"><div class="t">1. Build I statements</div><div class="s">' + (ms.game ? "Score " + ms.game + "/12 ✓" : "4 little problems to solve") + "</div></div></button>" +
      '<button class="mission small' + (ms.done ? " done" : "") + '" id="s2" style="--mc:#ff7a59;--mb:#ffe1d8"><div class="memoji">💬</div><div style="flex:1"><div class="t">2. My homework I statement</div><div class="s">' + (ms.done ? "Saved ✓" : "Your friend keeps talking while you explain") + "</div></div></button>";
    backToHub(ctx);
    on("#s1", "click", function () { go("iBuild", { ctx: ctx, i: 0, part: 0, score: 0, picked: [] }); });
    on("#s2", "click", function () { go("iMine", { ctx: ctx }); });
  };
  VIEWS.iBuild = function (o) {
    var ctx = o.ctx, sc = ISTATE[o.i], keys = ["feel", "when", "ask"], lbl = ["I feel …", "when you …", "So can you please …"], k = keys[o.part];
    var opts = o.opts || (o.opts = shuffle(sc[k].slice()));
    var sofar = (o.picked[0] ? "I feel <b>" + esc(o.picked[0]) + "</b>" : "I feel …") + (o.part > 0 ? " when <b>" + esc(o.picked[1] || "…") + "</b>." : "") + (o.part > 1 ? " So can you please <b>" + esc(o.picked[2] || "…") + "</b>." : "");
    $app.innerHTML = mTop(ctx, "Problem " + (o.i + 1) + " of 4") + '<div class="progressbar"><div style="width:' + (o.i * 3 + o.part) / 12 * 100 + '%"></div></div>' +
      '<div class="card"><p class="muted" style="margin-top:0">The problem:</p><h2 style="margin:4px 0 12px">' + esc(sc.s) + '</h2><p class="mysent">' + sofar + "</p>" +
      '<p><b>Pick: ' + lbl[o.part] + "</b></p>" + opts.map(function (t, i) { return '<button class="choice" data-i="' + i + '">' + esc(t) + "</button>"; }).join("") + '<div id="fb"></div></div>';
    wireBack(function () { go("hw_istate", ctx); });
    $$(".choice").forEach(function (b) {
      b.addEventListener("click", function () {
        var t = opts[+b.getAttribute("data-i")], ok = t === sc[k][0]; if (ok) o.score++;
        $$(".choice").forEach(function (c) { c.disabled = true; if (opts[+c.getAttribute("data-i")] === sc[k][0]) c.classList.add("right"); else if (c === b) c.classList.add("wrong"); });
        o.picked[o.part] = sc[k][0];
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? "Yes! ⭐" : "A kind, clear choice is: <b>" + esc(sc[k][0]) + "</b>") + "</div>" +
          '<button class="btn block coral" id="next">' + (o.part < 2 ? "Next part →" : o.i < 3 ? "Next problem →" : "Done") + "</button>";
        on("#next", "click", function () {
          o.opts = null;
          if (o.part < 2) { o.part++; return go("iBuild", o); }
          if (o.i < 3) { toast("✨ I feel " + o.picked[0] + " when " + o.picked[1] + ". So can you please " + o.picked[2] + "."); o.i++; o.part = 0; o.picked = []; return go("iBuild", o); }
          var ms = mState(ctx.hw.id, ctx.m.id); ms.game = Math.max(ms.game || 0, o.score); save(true);
          toast(o.score + " / 12! Now write your own ⭐"); go("hw_istate", ctx);
        });
      });
    });
  };
  VIEWS.iMine = function (o) {
    var ctx = o.ctx, ms = mState(ctx.hw.id, ctx.m.id), p = ms.mine || {};
    var ideas = { feel: ["frustrated", "upset", "annoyed", "ignored", "sad"], when: ["you keep talking while I'm explaining", "you talk over me", "you don't listen to me"], ask: ["let me finish first", "wait for your turn to talk", "listen until I've finished"] };
    $app.innerHTML = mTop(ctx, "My I statement") + '<div class="card"><p class="muted" style="margin-top:0">The problem:</p><h2 style="margin:4px 0">Your friend keeps talking while you are trying to explain something.</h2></div>' +
      [["feel", "I feel …"], ["when", "when …"], ["ask", "So can you please …"]].map(function (r) {
        return '<div class="card"><label style="margin-top:0">' + r[1] + '</label><input class="pin2" data-k="' + r[0] + '" value="' + esc(p[r[0]] || "") + '" maxlength="80"><div class="chips" style="margin-top:6px">' +
          ideas[r[0]].map(function (t) { return '<button class="chip idea" data-k="' + r[0] + '">' + esc(t) + "</button>"; }).join("") + "</div></div>";
      }).join("") + '<p class="mysent" id="prev"></p><div id="fb"></div><button class="btn block coral" id="save">Save ✓</button>';
    wireBack(function () { go("hw_istate", ctx); });
    var show = function () { $("#prev").innerHTML = '"I feel <b>' + esc(p.feel || "…") + "</b> when <b>" + esc(p.when || "…") + "</b>. So can you please <b>" + esc(p.ask || "…") + '</b>."'; };
    $$(".pin2").forEach(function (i) { i.addEventListener("input", function () { p[i.getAttribute("data-k")] = i.value.trim(); show(); }); });
    $$(".chip.idea").forEach(function (b) { b.addEventListener("click", function () { var k = b.getAttribute("data-k"); p[k] = b.textContent; $('.pin2[data-k="' + k + '"]').value = b.textContent; show(); }); });
    show();
    on("#save", "click", function () {
      if (!p.feel || !p.when || !p.ask) { $("#fb").innerHTML = '<div class="feedback bad">Fill in all 3 parts.</div>'; return; }
      finishMission(ctx, { mine: p }, 5);
      missionDone(ctx, "<h2>Clear and kind! 💬</h2><p class='mysent'>\"I feel " + esc(p.feel) + " when " + esc(p.when) + ". So can you please " + esc(p.ask) + ".\"</p><p class='muted'>Now write it on paper.</p>");
    });
  };

  // ----- arrays for the 3, 4 and 8 times tables (14 Dec) -----
  function arraySvg(r, c, hi) {
    var g = 30, W = c * g + 10, H = r * g + 10, h = "";
    for (var i = 0; i < r; i++) for (var j = 0; j < c; j++) h += '<circle cx="' + (j * g + 20) + '" cy="' + (i * g + 20) + '" r="11" fill="' + (hi ? "#ff7a59" : "#4ea8de") + '"/>';
    return '<svg viewBox="0 0 ' + (W + 10) + " " + (H + 10) + '" class="arrsvg" style="max-width:' + Math.min(320, (W + 10)) + 'px">' + h + "</svg>";
  }
  function arrFacts() { var out = []; [3, 4, 8].forEach(function (t) { for (var n = 2; n <= 6; n++) out.push([t, n]); }); return out; }
  VIEWS.hw_arrays = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><p>An <b>array</b> is dots in neat <b>rows</b>. Each row has the same number.</p><div class="row" style="justify-content:space-around;align-items:flex-end">' +
      '<div class="center">' + arraySvg(3, 4) + '<p><b>3 rows of 4</b><br>3 × 4 = 12</p></div><div class="center">' + arraySvg(4, 3, true) + '<p><b>4 rows of 3</b><br>4 × 3 = 12</p></div></div>' +
      '<div class="tipbox">💡 Turn it round and the answer stays the same! 3 × 4 = 4 × 3</div></div>' +
      '<button class="btn block" id="go">Array game ▶' + (ms.best != null ? " (best " + ms.best + "/6)" : "") + "</button>";
    backToHub(ctx);
    on("#go", "click", function () {
      var f = shuffle(arrFacts()).slice(0, 6).map(function (x, i) { return { r: x[0], c: x[1], mode: i % 2 ? "build" : "read" }; });
      go("arrQ", { ctx: ctx, qs: f, i: 0, score: 0 });
    });
  };
  VIEWS.arrQ = function (o) {
    var ctx = o.ctx, q = o.qs[o.i], r = 1, c = 1;
    var head = mTop(ctx, "Arrays · " + (o.i + 1) + " of 6") + '<div class="progressbar"><div style="width:' + o.i / 6 * 100 + '%"></div></div>';
    if (q.mode === "read") {
      $app.innerHTML = head + '<div class="card center"><p class="muted">How many rows? How many in each row?</p>' + arraySvg(q.r, q.c) +
        '<div class="arrinputs"><input id="a1" inputmode="numeric" placeholder="rows"> × <input id="a2" inputmode="numeric" placeholder="in a row"> = <input id="a3" inputmode="numeric" placeholder="total"></div>' +
        '<button class="btn block" id="ok">Check ✓</button><div id="fb"></div></div>';
    } else {
      $app.innerHTML = head + '<div class="card center"><p class="muted">Make an array for</p><h2 style="margin:0 0 8px">' + q.r + " × " + q.c + "</h2><p class=\"muted\">(" + q.r + " rows of " + q.c + ')</p><div id="arr"></div>' +
        '<div class="steppers"><div>Rows <button class="btn small ghost" data-s="r-">−</button> <b id="rv">1</b> <button class="btn small ghost" data-s="r+">+</button></div>' +
        '<div>In each row <button class="btn small ghost" data-s="c-">−</button> <b id="cv">1</b> <button class="btn small ghost" data-s="c+">+</button></div></div>' +
        '<label>Total</label><input id="a3" inputmode="numeric" style="max-width:120px;text-align:center"><div style="height:10px"></div><button class="btn block" id="ok">Check ✓</button><div id="fb"></div></div>';
      var paint = function () { $("#arr").innerHTML = arraySvg(r, c); $("#rv").textContent = r; $("#cv").textContent = c; };
      $$("[data-s]").forEach(function (b) { b.addEventListener("click", function () { var s = b.getAttribute("data-s"); if (s === "r+") r = Math.min(10, r + 1); if (s === "r-") r = Math.max(1, r - 1); if (s === "c+") c = Math.min(10, c + 1); if (s === "c-") c = Math.max(1, c - 1); paint(); }); });
      paint();
    }
    wireBack(function () { go("hw_arrays", ctx); });
    on("#ok", "click", function () {
      var ok;
      if (q.mode === "read") ok = +$("#a1").value === q.r && +$("#a2").value === q.c && +$("#a3").value === q.r * q.c;
      else ok = r === q.r && c === q.c && +$("#a3").value === q.r * q.c;
      if (ok) o.score++;
      $("#ok").remove();
      $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? "Yes! ⭐ " : "Not quite. ") + "<b>" + q.r + " rows of " + q.c + "</b>: " + q.r + " × " + q.c + " = <b>" + q.r * q.c + "</b>" + (ok ? "" : arraySvg(q.r, q.c, true)) + "</div>" +
        '<button class="btn block" id="next">' + (o.i < 5 ? "Next →" : "See my score") + "</button>";
      on("#next", "click", function () {
        if (o.i < 5) { o.i++; return go("arrQ", o); }
        var ms = mState(ctx.hw.id, ctx.m.id);
        finishMission(ctx, { score: o.score, total: 6, best: Math.max(ms.best || 0, o.score) }, o.score);
        missionDone(ctx, '<div class="score">' + o.score + " / 6</div><p>Array star! Now draw your arrays on paper. ✏️</p>");
      });
    });
  };

  // ----- map of my journey to school (14 Dec) -----
  var MAPKEY = [["🏠", "my home"], ["🏫", "school"], ["🌳", "park"], ["🏪", "shop"], ["🚸", "crossing"], ["🚏", "bus stop"], ["🕌", "mosque"], ["⛪", "church"], ["🚦", "traffic lights"]];
  VIEWS.hw_schoolmap = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><p>A good map has <b>labels</b>, <b>arrows</b> to show the route, a <b>key</b> for the symbols, and a <b>compass</b> (N, E, S, W).</p>' +
      '<div class="compass"><span class="n">N</span><span class="e">E</span><span class="s">S</span><span class="w">W</span><b>🧭</b></div><p class="center muted">Remember: <b>N</b>ever <b>E</b>at <b>S</b>oggy <b>W</b>affles!</p></div>' +
      '<button class="mission small' + (ms.game ? " done" : "") + '" id="s1" style="--mc:#2a9d8f;--mb:#d6f1ec"><div class="memoji">🧭</div><div style="flex:1"><div class="t">1. Map skills quiz</div><div class="s">' + (ms.game ? "Score " + ms.game + "/6 ✓" : "Compass and map key") + "</div></div></button>" +
      '<button class="mission small' + (ms.done ? " done" : "") + '" id="s2" style="--mc:#2a9d8f;--mb:#d6f1ec"><div class="memoji">🗺️</div><div style="flex:1"><div class="t">2. Plan my route</div><div class="s">' + (ms.done ? "Route saved ✓" : "What do you pass on the way?") + "</div></div></button>";
    backToHub(ctx);
    on("#s1", "click", function () {
      var dirs = shuffle([["⬆️", "North"], ["➡️", "East"], ["⬇️", "South"], ["⬅️", "West"]]).slice(0, 3).map(function (d) { return { q: "On a map, which direction is " + d[0] + " ?", a: d[1], opts: ["North", "East", "South", "West"] }; });
      var keys = shuffle(MAPKEY.slice(1)).slice(0, 3).map(function (k) { var wrong = shuffle(MAPKEY.filter(function (x) { return x !== k; })).slice(0, 2).map(function (x) { return x[1]; }); return { q: "In a map key, what could " + k[0] + " stand for?", a: k[1], opts: shuffle([k[1]].concat(wrong)) }; });
      go("mapQ", { ctx: ctx, qs: shuffle(dirs.concat(keys)), i: 0, score: 0 });
    });
    on("#s2", "click", function () { go("routePlan", { ctx: ctx }); });
  };
  VIEWS.mapQ = function (o) {
    var ctx = o.ctx, q = o.qs[o.i];
    $app.innerHTML = mTop(ctx, "Map skills · " + (o.i + 1) + "/6") + '<div class="card center"><h2 style="margin:8px 0 16px">' + q.q + "</h2>" + q.opts.map(function (t) { return '<button class="choice" data-t="' + esc(t) + '">' + esc(t) + "</button>"; }).join("") + '<div id="fb"></div></div>';
    wireBack(function () { go("hw_schoolmap", ctx); });
    $$(".choice").forEach(function (b) {
      b.addEventListener("click", function () {
        var ok = b.getAttribute("data-t") === q.a; if (ok) o.score++;
        $$(".choice").forEach(function (c) { c.disabled = true; if (c.getAttribute("data-t") === q.a) c.classList.add("right"); else if (c === b) c.classList.add("wrong"); });
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? "Yes! ⭐" : "It's <b>" + esc(q.a) + "</b>.") + "</div>" + '<button class="btn block" id="next">' + (o.i < 5 ? "Next →" : "Done") + "</button>";
        on("#next", "click", function () {
          if (o.i < 5) { o.i++; return go("mapQ", o); }
          var ms = mState(ctx.hw.id, ctx.m.id); ms.game = Math.max(ms.game || 0, o.score); save(true);
          toast(o.score + " / 6! Now plan your route ⭐"); go("hw_schoolmap", ctx);
        });
      });
    });
  };
  VIEWS.routePlan = function (o) {
    var ctx = o.ctx, ms = mState(ctx.hw.id, ctx.m.id);
    o.list = o.list || (ms.route ? ms.route.slice() : ["🏠 My home"]);
    var L = o.list;
    $app.innerHTML = mTop(ctx, "Plan my route") + '<p class="muted center">Add the places you pass, in order, from home to school.</p>' +
      '<div class="card"><div class="route">' + L.map(function (x, i) { return '<div class="rstop"><span>' + esc(x) + "</span>" + (i ? '<button class="iconbtn" data-del="' + i + '" aria-label="Remove">✕</button>' : "") + "</div>" + '<div class="rarrow">⬇️</div>'; }).join("") + '<div class="rstop end">🏫 School</div></div></div>' +
      '<div class="card"><label style="margin-top:0">Add a place</label><div class="chips">' + MAPKEY.slice(2).map(function (k) { return '<button class="chip idea" data-add="' + esc(k[0] + " " + k[1].charAt(0).toUpperCase() + k[1].slice(1)) + '">' + k[0] + " " + k[1] + "</button>"; }).join("") + "</div>" +
      '<label>Or type one (e.g. a road name or a shop)</label><div class="row"><input id="own" maxlength="40" style="flex:1"><button class="btn small" id="addown">Add</button></div></div>' +
      '<div id="fb"></div><button class="btn block" id="save">Save my route ✓</button>';
    wireBack(function () { go("hw_schoolmap", ctx); });
    var redraw = function () { var y = window.scrollY; go("routePlan", o); window.scrollTo(0, y); };
    $$("[data-add]").forEach(function (b) { b.addEventListener("click", function () { L.push(b.getAttribute("data-add")); redraw(); }); });
    $$("[data-del]").forEach(function (b) { b.addEventListener("click", function () { L.splice(+b.getAttribute("data-del"), 1); redraw(); }); });
    on("#addown", "click", function () { var v = $("#own").value.trim(); if (v) { L.push("📍 " + v); redraw(); } });
    on("#save", "click", function () {
      if (L.length < 3) { $("#fb").innerHTML = '<div class="feedback bad">Add at least 2 places you pass on the way.</div>'; return; }
      finishMission(ctx, { route: L.concat(["🏫 School"]) }, 5);
      missionDone(ctx, "<h2>Great route! 🗺️</h2><p>" + L.concat(["🏫 School"]).map(esc).join(" → ") + "</p><p class='muted'>Now draw your map on paper with labels, arrows, a key and a compass.</p>");
    });
  };

  // ----- Brain Buddies belly breathing (14 Dec) -----
  var BREATHE_WHEN = ["Before school 🌅", "When I felt cross 😠", "When I felt worried 😟", "Before a test ✏️", "Before bed 🌙", "After playing 🏃", "When I was upset 😢"];
  VIEWS.hw_breathe = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id), log = ms.log || [];
    $app.innerHTML = mTop(ctx, "Belly breathing") +
      '<div class="card center"><p>Put one hand on your <b>chest</b> and one on your <b>tummy</b>. Follow the bubble!</p>' +
      '<div class="breath" id="bub"><span id="btxt">Ready?</span></div><p class="big2" id="bcount"></p>' +
      '<button class="btn block sun" id="go">Start (5 breaths) ▶</button></div>' +
      '<div class="card"><h3>📖 When did I practise?</h3>' + (log.length ? log.map(function (e) { return '<div class="logrow"><b>' + niceDate(e.d) + "</b> · " + esc(e.when) + "</div>"; }).join("") : '<p class="muted">Nothing yet. Do a breathing round, then log it!</p>') + "</div>";
    backToHub(ctx);
    on("#go", "click", function () {
      $("#go").remove();
      var n = 0, bub = $("#bub"), txt = $("#btxt");
      function round() {
        if (!document.body.contains(bub)) return;
        if (n >= 5) { txt.textContent = "Well done! 🌟"; bub.className = "breath"; speak("Well done!", 0.9); return go("breatheLog", { ctx: ctx }); }
        n++; $("#bcount").textContent = "Breath " + n + " of 5";
        bub.className = "breath in"; txt.textContent = "Breathe in through your nose… 1, 2, 3, 4";
        setTimeout(function () { if (!document.body.contains(bub)) return; bub.className = "breath out"; txt.textContent = "Breathe out slowly through your mouth…"; setTimeout(round, 6000); }, 4000);
      }
      speak("Breathe in through your nose, and let your tummy get bigger.", 0.9);
      round();
    });
  };
  VIEWS.breatheLog = function (o) {
    var ctx = o.ctx, ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Log my breathing") + '<div class="card"><h3>When did you use belly breathing?</h3><div class="chips">' +
      BREATHE_WHEN.map(function (w) { return '<button class="chip idea" data-w="' + esc(w) + '">' + esc(w) + "</button>"; }).join("") + "</div>" +
      '<label>Or type your own</label><input id="own" maxlength="60"><label>Did it help? How did you feel after?</label><input id="how" maxlength="100" placeholder="e.g. I felt calmer"><div style="height:10px"></div><button class="btn block sun" id="save">Save ✓</button></div>';
    wireBack(function () { go("hw_breathe", ctx); });
    var w = "";
    $$("[data-w]").forEach(function (b) { b.addEventListener("click", function () { w = b.getAttribute("data-w"); $$("[data-w]").forEach(function (x) { x.classList.toggle("on", x === b); }); }); });
    on("#save", "click", function () {
      var when = $("#own").value.trim() || w; if (!when) return toast("Pick when you practised");
      ms.log = (ms.log || []).concat([{ d: today(), when: when, how: $("#how").value.trim() }]);
      if (!ms.done) finishMission(ctx, {}, 3); else save(true);
      toast("Saved! Try it again at another time today 🌬️"); go("job", ctx);
    });
  };

  // ----- rock hunt mission -----
  var ROCK_TYPE = { granite: "igneous", basalt: "igneous", pumice: "igneous", sandstone: "sedimentary", limestone: "sedimentary", chalk: "sedimentary", flint: "sedimentary", marble: "metamorphic", slate: "metamorphic" };
  var ROCK_FAM = {
    igneous: { emoji: "🌋", colour: "#ffe1d8", text: "Made when hot, runny rock (lava or magma) cools down and goes hard. Often has shiny crystals.", eg: "granite, basalt, pumice" },
    sedimentary: { emoji: "🏖️", colour: "#fff1c7", text: "Made from tiny bits of sand, mud and shells that settle in layers and get squashed together over millions of years. Can have fossils!", eg: "sandstone, limestone, chalk, flint" },
    metamorphic: { emoji: "🔥", colour: "#ebe3f6", text: "A rock that has been changed by lots of heat and squeezing deep underground.", eg: "marble (was limestone), slate (was mudstone)" }
  };
  var ROCK_OR_NOT = [
    ["🍽️", "Marble dining table", true, "marble"], ["🪣", "Plastic bucket", false, "plastic"], ["🍳", "Granite kitchen worktop", true, "granite"],
    ["🚪", "Wooden door", false, "wood"], ["🏠", "Slate roof tiles", true, "slate"], ["🧶", "Woolly jumper", false, "wool"],
    ["🖍️", "Chalk for drawing", true, "chalk"], ["🥄", "Metal spoon", false, "metal"], ["🧱", "Sandstone garden wall", true, "sandstone"],
    ["🪨", "Garden pebbles", true, "rock, often flint or granite"]
  ];
  VIEWS.hw_rocks = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    var step = function (n, done, t, s, id) {
      return '<button class="mission small ' + (done ? "done" : "") + '" id="' + id + '" style="--mc:#7b5ea7;--mb:#ebe3f6"><div class="memoji">' + n + '</div><div style="flex:1"><div class="t">' + t + '</div><div class="s">' + s + '</div></div><div class="mgo">' + (done ? "✓" : "›") + "</div></button>";
    };
    $app.innerHTML = mTop(ctx) +
      step("🤔", ms.sorted != null, "1. Rock or not?", ms.sorted != null ? "Best: " + ms.sorted + " / " + ROCK_OR_NOT.length : "A quick sorting game", "s1") +
      step("🌋", ms.quiz != null, "2. Rock families", ms.quiz != null ? "Quiz: " + ms.quiz + " / 6" : "Igneous, sedimentary, metamorphic", "s2") +
      step("🔍", ms.done, "3. My rock hunt list", (ms.list || []).length + " things found", "s3");
    backToHub(ctx);
    on("#s1", "click", function () { go("rockSort", { ctx: ctx, order: shuffle(ROCK_OR_NOT), i: 0, score: 0 }); });
    on("#s2", "click", function () { go("rockFamilies", ctx); });
    on("#s3", "click", function () { go("rockList", ctx); });
  };
  VIEWS.rockSort = function (o) {
    var ctx = o.ctx, it = o.order[o.i];
    $app.innerHTML = mTop(ctx, "Rock or not? · " + (o.i + 1) + " of " + o.order.length) +
      '<div class="progressbar"><div style="width:' + (o.i / o.order.length * 100) + '%"></div></div>' +
      '<div class="card center"><div style="font-size:72px">' + it[0] + '</div><div class="scenario" style="margin:8px 0 20px">' + esc(it[1]) + "</div>" +
      '<div class="row"><button class="btn plum" id="y" style="flex:1">🪨 Rock</button><button class="btn ghost" id="n" style="flex:1">Not rock</button></div><div id="fb"></div></div>';
    wireBack(function () { go("hw_rocks", ctx); });
    function answer(rock) {
      var ok = rock === it[2]; if (ok) o.score++;
      $("#y").disabled = $("#n").disabled = true;
      $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? "Yes! " : "Not quite. ") + (it[2] ? "It's made of <b>" + esc(it[3]) + "</b>, a kind of rock." : "It's made of " + esc(it[3]) + ", not rock.") + "</div>" +
        '<button class="btn block plum" id="next">' + (o.i + 1 < o.order.length ? "Next →" : "See my score") + "</button>";
      on("#next", "click", function () {
        if (o.i + 1 < o.order.length) { o.i++; return go("rockSort", o); }
        var ms = mState(ctx.hw.id, ctx.m.id);
        if (ms.sorted == null) S.prog.stars = (S.prog.stars || 0) + o.score;
        ms.sorted = Math.max(ms.sorted || 0, o.score); save(true);
        go("hw_rocks", ctx);
      });
    }
    on("#y", "click", function () { answer(true); });
    on("#n", "click", function () { answer(false); });
  };
  function rockCycleSvg() {
    return '<svg viewBox="0 0 320 250" class="cycle" role="img" aria-label="The rock cycle">' +
      '<defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#7b5ea7"/></marker></defs>' +
      '<path d="M200 52 Q 280 80 268 150" fill="none" stroke="#7b5ea7" stroke-width="3" marker-end="url(#ah)"/>' +
      '<path d="M222 200 Q 160 238 98 200" fill="none" stroke="#7b5ea7" stroke-width="3" marker-end="url(#ah)"/>' +
      '<path d="M52 150 Q 40 80 120 52" fill="none" stroke="#7b5ea7" stroke-width="3" marker-end="url(#ah)"/>' +
      '<g><circle cx="160" cy="44" r="38" fill="#ffe1d8"/><text x="160" y="40" text-anchor="middle" font-size="22">🌋</text><text x="160" y="62" text-anchor="middle" font-size="11" font-weight="800">Igneous</text></g>' +
      '<g><circle cx="262" cy="190" r="38" fill="#fff1c7"/><text x="262" y="186" text-anchor="middle" font-size="22">🏖️</text><text x="262" y="208" text-anchor="middle" font-size="11" font-weight="800">Sedimentary</text></g>' +
      '<g><circle cx="58" cy="190" r="38" fill="#ebe3f6"/><text x="58" y="186" text-anchor="middle" font-size="22">🔥</text><text x="58" y="208" text-anchor="middle" font-size="11" font-weight="800">Metamorphic</text></g>' +
      '<text x="242" y="106" font-size="10.5" fill="#5d4583" text-anchor="end">wind and rain</text><text x="242" y="119" font-size="10.5" fill="#5d4583" text-anchor="end">break it into bits</text>' +
      '<text x="160" y="244" font-size="10.5" fill="#5d4583" text-anchor="middle">heat and squeezing change it</text>' +
      '<text x="80" y="106" font-size="10.5" fill="#5d4583">it melts,</text><text x="80" y="119" font-size="10.5" fill="#5d4583">then cools</text></svg>';
  }
  VIEWS.rockFamilies = function (ctx) {
    $app.innerHTML = mTop(ctx, "Rock families") +
      '<div class="card"><p>There are <b>3 families</b> of rock. You learned about <b>igneous</b> rocks a few weeks ago!</p>' +
      Object.keys(ROCK_FAM).map(function (k) { var f = ROCK_FAM[k]; return '<div class="featcard" style="background:' + f.colour + '"><div class="ft">' + f.emoji + " " + k.charAt(0).toUpperCase() + k.slice(1) + '</div><div class="fw">' + f.text + '</div><div class="fe">e.g. ' + f.eg + "</div></div>"; }).join("") + "</div>" +
      '<div class="card center"><h3>How rocks transform 🔄</h3>' + rockCycleSvg() + '<p class="muted">Rocks keep changing from one family to another, very, very slowly. This is the <b>rock cycle</b>.</p></div>' +
      '<button class="btn block plum" id="quiz">Rock families quiz 🎯</button>';
    wireBack(function () { go("hw_rocks", ctx); });
    on("#quiz", "click", function () {
      var qs = shuffle(Object.keys(ROCK_TYPE)).slice(0, 6).map(function (r) { return { rock: r, answer: ROCK_TYPE[r] }; });
      go("rockQuiz", { ctx: ctx, qs: qs, i: 0, score: 0 });
    });
  };
  VIEWS.rockQuiz = function (o) {
    var ctx = o.ctx, q = o.qs[o.i];
    $app.innerHTML = mTop(ctx, "Rock quiz · " + (o.i + 1) + " of " + o.qs.length) +
      '<div class="progressbar"><div style="width:' + (o.i / o.qs.length * 100) + '%"></div></div>' +
      '<div class="card"><h2 style="margin-bottom:14px">Which family is <b>' + q.rock + "</b> in?</h2>" +
      Object.keys(ROCK_FAM).map(function (k) { return '<button class="choice" data-k="' + k + '">' + ROCK_FAM[k].emoji + " " + k.charAt(0).toUpperCase() + k.slice(1) + "</button>"; }).join("") + '<div id="fb"></div></div>';
    wireBack(function () { go("rockFamilies", ctx); });
    $$(".choice").forEach(function (b) {
      b.addEventListener("click", function () {
        var ok = b.getAttribute("data-k") === q.answer; if (ok) o.score++;
        $$(".choice").forEach(function (c) { c.disabled = true; if (c.getAttribute("data-k") === q.answer) c.classList.add("right"); else if (c === b) c.classList.add("wrong"); });
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? "Yes! " : "") + esc(q.rock.charAt(0).toUpperCase() + q.rock.slice(1)) + " is " + q.answer + ". " + ROCK_FAM[q.answer].emoji + "</div>" +
          '<button class="btn block plum" id="next">' + (o.i + 1 < o.qs.length ? "Next →" : "See my score") + "</button>";
        on("#next", "click", function () {
          if (o.i + 1 < o.qs.length) { o.i++; return go("rockQuiz", o); }
          var ms = mState(ctx.hw.id, ctx.m.id);
          if (ms.quiz == null) S.prog.stars = (S.prog.stars || 0) + o.score;
          ms.quiz = Math.max(ms.quiz || 0, o.score); save(true);
          go("hw_rocks", ctx);
        });
      });
    });
  };
  VIEWS.rockList = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id); ms.list = ms.list || [];
    var ideas = ["Kitchen worktop", "Dining table", "Front path", "Roof tiles", "Window sill", "Fireplace", "Doorstep", "Garden pebbles", "Garden wall"];
    $app.innerHTML = mTop(ctx, "My rock hunt list") +
      '<div class="tipbox" style="margin-bottom:14px">🔍 Look around your home and outside. What is made of rock? Ask a grown-up which rock it is if you\'re not sure. Bricks and concrete are made by people, so they aren\'t natural rocks!</div>' +
      (ms.list.length ? '<div class="card"><table><tr><th>Thing</th><th>Rock</th><th>Type</th><th></th></tr>' + ms.list.map(function (r, i) {
        return "<tr><td>" + esc(r.thing) + "</td><td>" + esc(r.rock) + "</td><td>" + esc(ROCK_TYPE[r.rock] || "?") + '</td><td><button class="btn small ghost rm" data-i="' + i + '" aria-label="Remove">×</button></td></tr>';
      }).join("") + "</table></div>" : "") +
      '<div class="card"><h3>Add something you found</h3><input id="thing" placeholder="e.g. kitchen worktop">' +
      '<div class="chips" style="margin:10px 0">' + ideas.map(function (t) { return '<button class="chip idea thingidea">' + t + "</button>"; }).join("") + "</div>" +
      '<label for="rock">What rock is it? (challenge)</label><select id="rock"><option value="not sure">Not sure</option>' +
      Object.keys(ROCK_TYPE).map(function (r) { return '<option value="' + r + '">' + r.charAt(0).toUpperCase() + r.slice(1) + " (" + ROCK_TYPE[r] + ")</option>"; }).join("") + "</select>" +
      '<div style="height:12px"></div><button class="btn block plum" id="add">Add to my list ➕</button></div>' +
      (ms.list.length >= 3 ? '<button class="btn block" id="fin">' + (ms.done ? "Update my list ⭐" : "My list is finished ⭐") + "</button>" : '<p class="muted center">Find at least 3 things to finish.</p>');
    wireBack(function () { go("hw_rocks", ctx); });
    $$(".thingidea").forEach(function (b) { b.addEventListener("click", function () { $("#thing").value = b.textContent; }); });
    $$(".rm").forEach(function (b) { b.addEventListener("click", function () { ms.list.splice(+b.getAttribute("data-i"), 1); save(); go("rockList", ctx); }); });
    on("#add", "click", function () {
      var t = $("#thing").value.trim().slice(0, 60); if (!t) { toast("Type what you found first!"); return; }
      ms.list.push({ thing: t, rock: $("#rock").value }); save(); go("rockList", ctx);
    });
    on("#fin", "click", function () {
      var named = ms.list.filter(function (r) { return ROCK_TYPE[r.rock]; }).length;
      finishMission(ctx, { list: ms.list }, 3 + named);
      missionDone(ctx, "<h2>Rock detective!</h2><p>You found <b>" + ms.list.length + "</b> things made of rock" + (named ? " and named " + named + " of the rocks 🪨" : "") + ".</p>");
    });
  };

  // ----- World Children's Day interviews -----
  var RIGHTS = [
    ["🛡️", "to be safe", "Nobody should hurt you. Grown-ups should keep you safe."],
    ["📚", "to learn", "Every child can go to school and learn."],
    ["🎈", "to play and rest", "Time to play, rest and have fun."],
    ["🩺", "to be healthy", "To see a doctor and get medicine when you're ill."],
    ["🍎", "to food and clean water", "Enough healthy food and clean water every day."],
    ["🏠", "to a home and family", "A safe place to live with people who care for you."],
    ["🪪", "to a name", "Every child has a name and belongs to a country."],
    ["🗣️", "to be heard", "To share your ideas and be listened to."]
  ];
  VIEWS.hw_rights = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id); ms.people = ms.people || [];
    $app.innerHTML = mTop(ctx) +
      '<div class="card"><p>On <b>' + esc(ctx.m.day) + "</b> it's <b>World Children's Day</b>. Every child in the world has <b>rights</b>: things every child needs to be safe, healthy and happy. Tap one to hear it.</p>" +
      '<div class="rights">' + RIGHTS.map(function (r, i) { return '<button class="rightcard" data-i="' + i + '"><div class="re">' + r[0] + '</div><div class="rn">The right ' + esc(r[1]) + '</div><div class="rt">' + esc(r[2]) + "</div></button>"; }).join("") + "</div></div>" +
      '<div class="card"><h3>🎤 Your job: interview 3 people</h3><p>Ask each person: <b>"Which right do you think is most important, and why?"</b></p>' +
      '<button class="btn small ghost" id="ask">🔊 Hear the question</button>' +
      '<p class="muted" style="margin-top:10px">Example answer: "I think the right to be safe is the most important because every child should feel safe and protected."</p></div>' +
      (ms.people.length ? '<div class="card"><h3>My interviews (' + ms.people.length + ' of 3)</h3>' + ms.people.map(function (p, i) {
        var r = RIGHTS[p.right];
        return '<div class="interview"><div class="iw">' + r[0] + " <b>" + esc(p.who) + "</b> chose the right " + esc(r[1]) + "</div>" + (p.why ? '<div class="iy">because ' + esc(p.why) + "</div>" : "") + '<button class="btn small ghost rmp" data-i="' + i + '">Remove</button></div>';
      }).join("") + "</div>" : "") +
      (ms.people.length < 3 ? '<button class="btn block sun" id="add">Add person ' + (ms.people.length + 1) + " 🎤</button>" : "");
    backToHub(ctx);
    $$(".rightcard").forEach(function (b) { b.addEventListener("click", function () { var r = RIGHTS[+b.getAttribute("data-i")]; speak("The right " + r[1] + ". " + r[2], 0.9); }); });
    on("#ask", "click", function () { speak("Which right do you think is most important, and why?", 0.9); });
    $$(".rmp").forEach(function (b) { b.addEventListener("click", function () { ms.people.splice(+b.getAttribute("data-i"), 1); ms.done = false; save(); go("hw_rights", ctx); }); });
    on("#add", "click", function () { go("rightsAdd", { ctx: ctx, right: null }); });
  };
  VIEWS.rightsAdd = function (o) {
    var ctx = o.ctx, ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Interview " + (ms.people.length + 1) + " of 3") +
      '<div class="card"><label for="who" style="margin-top:0">Who did you ask?</label><input id="who" placeholder="e.g. Mum, Grandad, our neighbour" value="' + esc(o.who || "") + '">' +
      '<label>Which right did they choose?</label><div class="rights small">' + RIGHTS.map(function (r, i) {
        return '<button class="rightcard ' + (o.right === i ? "on" : "") + '" data-i="' + i + '"><div class="re">' + r[0] + '</div><div class="rn">' + esc(r[1]) + "</div></button>";
      }).join("") + "</div>" +
      '<label for="why">Why? (what did they say)</label><textarea id="why" rows="3" placeholder="because…">' + esc(o.why || "") + "</textarea>" +
      '<div id="fb"></div><div style="height:12px"></div><button class="btn block sun" id="save">Save interview ✓</button></div>';
    wireBack(function () { go("hw_rights", ctx); });
    $$(".rightcard").forEach(function (b) {
      b.addEventListener("click", function () { o.right = +b.getAttribute("data-i"); o.who = $("#who").value; o.why = $("#why").value; go("rightsAdd", o); });
    });
    on("#save", "click", function () {
      var who = $("#who").value.trim().slice(0, 40), why = $("#why").value.trim().replace(/^because\s+/i, "").slice(0, 300);
      if (!who) { $("#fb").innerHTML = '<div class="feedback bad">Who did you ask?</div>'; return; }
      if (o.right == null) { $("#fb").innerHTML = '<div class="feedback bad">Tap the right they chose.</div>'; return; }
      ms.people.push({ who: who, right: o.right, why: why }); save(true);
      if (ms.people.length >= 3) {
        finishMission(ctx, { people: ms.people }, 5);
        return missionDone(ctx, "<h2>Great interviewing!</h2>" + ms.people.map(function (p) { return '<p class="mysent"><b>' + esc(p.who) + "</b>: the right " + esc(RIGHTS[p.right][1]) + (p.why ? ", because " + esc(p.why) : "") + "</p>"; }).join(""));
      }
      go("hw_rights", ctx);
    });
  };

  // ----- times tables mission -----
  function factKey(a, b) { return Math.min(a, b) + "×" + Math.max(a, b); }
  function tipFor(a, b) {
    var lo = Math.min(a, b), hi = Math.max(a, b), other = function (n) { return a === n ? b : a; };
    if (lo === 1) return "Anything times 1 stays the same!";
    if (a === 10 || b === 10) return "Times 10: just put a 0 on the end! " + other(10) + " → " + other(10) * 10 + ".";
    if ((a === 11 || b === 11) && other(11) <= 9) return "Times 11 up to 9: write the number twice! 11 × " + other(11) + " = " + other(11) * 11 + ".";
    if (a === 2 || b === 2) return "Times 2: just double it! Double " + other(2) + " is " + other(2) * 2 + ".";
    if (a === 5 || b === 5) return "Times 5: do times 10, then halve it. " + other(5) + " × 10 = " + other(5) * 10 + ", half is " + other(5) * 5 + ".";
    if (a === 4 || b === 4) return "Times 4: double, then double again. " + other(4) + " → " + other(4) * 2 + " → " + other(4) * 4 + ".";
    if (a === 9 || b === 9) return "Times 9: do times 10, then take one away. " + other(9) + " × 10 = " + other(9) * 10 + ", take away " + other(9) + " = " + other(9) * 9 + ".";
    if (a === 12 || b === 12) return "Times 12: times 10, then add 2 more. " + other(12) + " × 10 = " + other(12) * 10 + ", plus " + other(12) * 2 + " = " + other(12) * 12 + ".";
    if (a === 11 || b === 11) return "Times 11: times 10, then add one more. " + other(11) * 10 + " + " + other(11) + " = " + other(11) * 11 + ".";
    if (lo === hi) return lo + " × " + lo + " is a square number: " + lo * lo + ".";
    return "Swap them round if it's easier: " + hi + " × " + lo + " is the same as " + lo + " × " + hi + ".";
  }
  function noteMiss(a, b, missed) {
    S.prog.tt = S.prog.tt || {};
    var k = factKey(a, b);
    if (missed) S.prog.tt[k] = (S.prog.tt[k] || 0) + 1;
    else if (S.prog.tt[k]) { S.prog.tt[k]--; if (!S.prog.tt[k]) delete S.prog.tt[k]; }
  }
  function trickyFacts(n) {
    var tt = S.prog.tt || {};
    return Object.keys(tt).sort(function (x, y) { return tt[y] - tt[x]; }).slice(0, n || 8);
  }
  var TT_ROUNDS = 5;
  // 20 questions from the sheet, the harder tables first.
  function ttPractice(m) {
    var seen = {}, list = [];
    m.facts.forEach(function (f) { var k = factKey(f[0], f[1]); if (!seen[k]) { seen[k] = 1; list.push(f); } });
    var easy = function (f) { return [1, 2, 5, 10].indexOf(f[0]) >= 0 || [1, 2, 5, 10].indexOf(f[1]) >= 0 ? 1 : 0; };
    var tricky = S.prog.tt || {};
    list.sort(function (x, y) { return (tricky[factKey(y[0], y[1])] || 0) - (tricky[factKey(x[0], x[1])] || 0) || easy(x) - easy(y); });
    return shuffle(list.slice(0, 20));
  }
  function ttRoundFacts(m, r) { var per = Math.ceil(m.facts.length / TT_ROUNDS); return m.facts.slice(r * per, (r + 1) * per); }
  VIEWS.hw_times = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    var tricky = trickyFacts(6);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><h3>💡 Times table tricks</h3><div class="tricks">' +
      [["🔄", "Swap them", "6 × 12 = 12 × 6"], ["🔟", "Times 10", "Put a 0 on the end"], ["9️⃣", "Times 9", "Times 10, take one away"], ["🧮", "Times 12", "Times 10, add 2 more"]]
        .map(function (t) { return '<div class="trick"><span>' + t[0] + "</span><b>" + t[1] + "</b><small>" + t[2] + "</small></div>"; }).join("") + "</div></div>" +
      '<div class="card center"><p><b>20 questions</b> from your sheet, the tricky ones first.</p>' +
      '<button class="btn block" id="go">Start ▶</button>' + (ms.best != null ? '<p class="muted" style="margin-top:8px">Best so far: ' + ms.best + " / 20</p>" : "") + "</div>" +
      (tricky.length ? '<div class="card"><h3>🎯 Your tricky ones</h3><div class="chips">' + tricky.map(function (k) { return '<span class="chip bad">' + k + "</span>"; }).join("") + "</div></div>" : "");
    backToHub(ctx);
    on("#go", "click", function () {
      go("timesQ", { ctx: ctx, qs: ttPractice(ctx.m).map(function (f) { return { a: f[0], b: f[1] }; }), i: 0, score: 0, retries: [], firstDone: 0, total: 20 });
    });
  };
  VIEWS.timesQ = function (o) {
    var ctx = o.ctx, q = o.qs[o.i], val = "", locked = false;
    var total = o.total;
    $app.innerHTML = mTop(ctx, Math.min(o.firstDone + 1, total) + " of " + total + (q.retry ? " · try again" : "")) +
      '<div class="progressbar"><div style="width:' + (o.firstDone / total * 100) + '%"></div></div>' +
      '<div class="card center"><div class="ttq">' + q.a + " × " + q.b + ' = <span class="ttans" id="ans">?</span></div><div id="fb" class="ttfb"></div>' +
      '<div class="pinpad tt">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, "⌫", 0, "✓"].map(function (k) { return '<button data-k="' + k + '">' + k + "</button>"; }).join("") + "</div></div>";
    wireBack(function () { if (confirm("Stop practising?")) go("job", ctx); });
    function show() { $("#ans").textContent = val || "?"; }
    function next() {
      o.i++;
      if (o.i >= o.qs.length && o.retries.length) { o.qs = o.qs.concat(o.retries); o.retries = []; }
      if (o.i < o.qs.length) return go("timesQ", o);
      var ms = mState(ctx.hw.id, ctx.m.id);
      ms.best = Math.max(ms.best || 0, o.score);
      finishMission(ctx, {}, o.score);
      missionDone(ctx, '<div class="score">' + o.score + " / " + total + "</div><p>" + (o.score === total ? "Every one right first time!" : "Great work! The tricky ones will come back to practise.") + "</p>");
    }
    function check() {
      if (!val || locked) return;
      locked = true;
      var ok = parseInt(val, 10) === q.a * q.b;
      if (!q.retry) { o.firstDone++; if (ok) o.score++; }
      noteMiss(q.a, q.b, !ok && !q.retry);
      if (ok) {
        $("#fb").innerHTML = '<div class="feedback good" style="margin:8px 0">' + pick(["Yes! ⭐", "Correct! 🎉", "Super! 🌟", "Brilliant! ✨"]) + "</div>";
        setTimeout(next, 650);
      } else {
        if (!q.retry) o.retries.push({ a: q.a, b: q.b, retry: true });
        $("#fb").innerHTML = '<div class="feedback bad" style="margin:8px 0"><b>' + q.a + " × " + q.b + " = " + q.a * q.b + "</b><br><small style='font-weight:500'>" + esc(tipFor(q.a, q.b)) + '</small></div><button class="btn block" id="nx">Got it →</button>';
        on("#nx", "click", next);
      }
    }
    $$(".pinpad.tt button").forEach(function (b) {
      b.addEventListener("click", function () {
        if (locked) return;
        var k = b.getAttribute("data-k");
        if (k === "⌫") val = val.slice(0, -1);
        else if (k === "✓") return check();
        else if (val.length < 3) val += k;
        show();
      });
    });
    var onKey = function (e) {
      if (!document.body.contains($("#ans"))) return document.removeEventListener("keydown", onKey);
      if (locked) return;
      if (/^[0-9]$/.test(e.key) && val.length < 3) { val += e.key; show(); }
      else if (e.key === "Backspace") { val = val.slice(0, -1); show(); }
      else if (e.key === "Enter") check();
    };
    document.addEventListener("keydown", onKey);
  };

  // ----- handwriting mission -----
  var ASC = "bdfhklt", DESC = "gjpqy";
  function letterKind(ch) {
    if (/[A-Z]/.test(ch)) return "asc";
    if (ASC.indexOf(ch) >= 0) return "asc";
    if (DESC.indexOf(ch) >= 0) return "desc";
    if (/[a-z]/.test(ch)) return "small";
    return "";
  }
  function writeLetters(text) {
    return text.split("").map(function (ch) { var k = letterKind(ch); return k && k !== "small" ? '<span class="lk-' + k + '">' + esc(ch) + "</span>" : esc(ch); }).join("");
  }
  VIEWS.hw_handwriting = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><h3>✏️ Three kinds of letter</h3>' +
      '<div class="hwlines big"><span class="lk-asc">b d f h k l t</span></div><p><b class="ink-asc">Tall letters</b> reach up high.</p>' +
      '<div class="hwlines big"><span>a c e m n o r s u</span></div><p><b>Small letters</b> are all the same size.</p>' +
      '<div class="hwlines big"><span class="lk-desc">g j p q y</span></div><p><b class="ink-desc">Tails</b> hang below the line.</p>' +
      '<button class="btn block coral" id="game">' + (ms.game != null ? "Play again" : "Play") + " Tall, small or tail? 🎯" + (ms.game != null ? " (best " + ms.game + "/8)" : "") + "</button></div>" +
      '<div class="card"><h3>👀 ' + (ctx.m.ownSentences ? "Look at these example sentences" : "Look at your paragraph") + "</h3>" + '<p class="muted">Tall letters are purple, tails are orange. Tap 🔊 to hear it.</p><div class="hwlines">' + writeLetters(ctx.m.paragraph) + "</div>" +
      '<div style="height:10px"></div><button class="btn small ghost" id="say">🔊 Hear it</button></div>' +
      (ms.game != null ? '<button class="btn block" id="fin">I\'m ready to write ✓</button>' : '<p class="muted center">Play the game first, then you\'re ready to write.</p>');
    backToHub(ctx);
    on("#say", "click", function () { speak(ctx.m.paragraph, 0.8); });
    on("#game", "click", function () { go("letterGame", { ctx: ctx, qs: shuffle((ASC + DESC + "acemnorsuvwxz").split("")).slice(0, 8), i: 0, score: 0 }); });
    on("#fin", "click", function () { finishMission(ctx, {}, 3); missionDone(ctx, "<h2>Ready to write!</h2><p>Remember: tall letters up high, tails below the line, small letters all the same size. ✨</p>"); });
  };
  VIEWS.letterGame = function (o) {
    var ctx = o.ctx, ch = o.qs[o.i], kind = letterKind(ch);
    $app.innerHTML = mTop(ctx, "Tall, small or tail? · " + (o.i + 1) + " of " + o.qs.length) +
      '<div class="progressbar"><div style="width:' + (o.i / o.qs.length * 100) + '%"></div></div>' +
      '<div class="card center"><div class="hwlines huge"><span>' + ch + "</span></div>" +
      '<div class="row" style="margin-top:14px"><button class="btn small plum lg" data-k="asc" style="flex:1">⬆️ Tall</button><button class="btn small lg" data-k="small" style="flex:1">◻️ Small</button><button class="btn small coral lg" data-k="desc" style="flex:1">⬇️ Tail</button></div><div id="fb"></div></div>';
    wireBack(function () { go("hw_handwriting", ctx); });
    $$("[data-k]").forEach(function (b) {
      b.addEventListener("click", function () {
        var ok = b.getAttribute("data-k") === kind; if (ok) o.score++;
        $$("[data-k]").forEach(function (x) { x.disabled = true; });
        var name = { asc: "a tall letter: it reaches up high", small: "a small letter: it sits on the line", desc: "a tail letter: it hangs below the line" }[kind];
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? "Yes! " : "Not quite. ") + "<b>" + ch + "</b> is " + name + ".</div>" +
          '<button class="btn block" id="next">' + (o.i + 1 < o.qs.length ? "Next →" : "See my score") + "</button>";
        on("#next", "click", function () {
          if (o.i + 1 < o.qs.length) { o.i++; return go("letterGame", o); }
          var ms = mState(ctx.hw.id, ctx.m.id);
          if (ms.game == null) S.prog.stars = (S.prog.stars || 0) + o.score;
          ms.game = Math.max(ms.game || 0, o.score); save(true);
          go("hw_handwriting", ctx);
        });
      });
    });
  };

  // ----- Stone Age mission -----
  var STONE = [
    ["⛰️", "Cave or shelter", "Kept them dry and safe from wind, snow and wild animals."],
    ["🔥", "Fire", "Kept them warm, gave light, scared away animals and cooked their food."],
    ["🦌", "Animal skins", "Made into clothes and blankets to keep warm in the freezing Ice Age."],
    ["🗡️", "Spear", "A long stick with a sharp stone tip for hunting deer, bison and even mammoths."],
    ["🪨", "Stone tools", "Sharp flint hand axes for cutting meat, scraping skins and chopping wood."]
  ];
  function stoneSvg(labelled) {
    labelled = labelled || {};
    var spots = [[60, 72], [236, 150], [165, 128], [204, 30], [262, 196]];
    return '<svg viewBox="0 0 320 220" class="stonescene" role="img" aria-label="A Stone Age person by a cave">' +
      '<rect width="320" height="220" fill="#ddeefa"/><circle cx="285" cy="35" r="16" fill="#ffe08a"/>' +
      '<rect y="172" width="320" height="48" fill="#c9b48a"/>' +
      '<path d="M0 172 L0 38 Q60 4 128 58 L134 172 Z" fill="#8d8a86"/><path d="M22 172 Q28 92 68 86 Q104 92 104 172 Z" fill="#3e3a36"/>' +
      '<g transform="translate(236 168)"><path d="M-22 4 L22 -4 M-22 -4 L22 4" stroke="#7a4b2a" stroke-width="6" stroke-linecap="round"/>' +
      '<path d="M-16 -2 Q-18 -30 -4 -44 Q-6 -26 4 -22 Q2 -36 10 -48 Q20 -26 16 -2 Z" fill="#ff7a59"/><path d="M-8 -2 Q-8 -18 0 -26 Q2 -14 8 -12 Q10 -6 8 -2 Z" fill="#ffc93c"/></g>' +
      '<line x1="196" y1="22" x2="196" y2="178" stroke="#7a4b2a" stroke-width="5" stroke-linecap="round"/><path d="M196 6 L203 26 L189 26 Z" fill="#8d8a86"/>' +
      '<line x1="158" y1="150" x2="154" y2="180" stroke="#d9a77a" stroke-width="7" stroke-linecap="round"/><line x1="172" y1="150" x2="176" y2="180" stroke="#d9a77a" stroke-width="7" stroke-linecap="round"/>' +
      '<path d="M182 106 L196 96" stroke="#d9a77a" stroke-width="7" stroke-linecap="round"/><path d="M148 106 L138 130" stroke="#d9a77a" stroke-width="7" stroke-linecap="round"/>' +
      '<path d="M146 100 L184 100 L190 154 L180 148 L172 156 L164 148 L156 156 L148 148 L140 154 Z" fill="#9c6b3f"/>' +
      '<circle cx="156" cy="118" r="4" fill="#6e4a2a"/><circle cx="174" cy="128" r="5" fill="#6e4a2a"/><circle cx="160" cy="138" r="3" fill="#6e4a2a"/>' +
      '<circle cx="165" cy="84" r="15" fill="#d9a77a"/><path d="M150 82 Q150 64 165 66 Q182 64 181 84 Q176 72 165 74 Q154 72 150 82 Z" fill="#3e2a1a"/>' +
      '<circle cx="160" cy="86" r="1.8" fill="#23303b"/><circle cx="170" cy="86" r="1.8" fill="#23303b"/><path d="M160 93 Q165 96 170 93" stroke="#23303b" stroke-width="1.5" fill="none"/>' +
      '<path d="M284 202 Q292 180 302 202 Q293 210 284 202 Z" fill="#6f6b66" stroke="#4d4a46" stroke-width="1.5"/>' +
      spots.map(function (p, i) {
        var on = labelled[i];
        return '<g class="spot ' + (on ? "on" : "") + '"><circle cx="' + p[0] + '" cy="' + p[1] + '" r="11" fill="' + (on ? "#2bb673" : "#7b5ea7") + '" stroke="#fff" stroke-width="2"/><text x="' + p[0] + '" y="' + (p[1] + 4.5) + '" text-anchor="middle" font-size="12" font-weight="800" fill="#fff">' + (i + 1) + "</text>" +
          (on ? '<text x="' + p[0] + '" y="' + (p[1] + (i === 3 ? 26 : -15)) + '" text-anchor="middle" class="spotlbl">' + STONE[i][1] + "</text>" : "") + "</g>";
      }).join("") + "</svg>";
  }
  VIEWS.hw_stoneage = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><p>The <b>Palaeolithic</b> is the <b>Old Stone Age</b>, in the Ice Age. People hunted animals, picked berries and moved from place to place.</p>' +
      '<div class="mapwrap" style="margin:6px 0 0">' + stoneSvg({}) + "</div></div>" +
      '<div class="card"><h3>5 things that helped them survive</h3>' + STONE.map(function (x) { return '<p class="survive"><span>' + x[0] + "</span><b>" + x[1] + ":</b> " + x[2] + "</p>"; }).join("") + "</div>" +
      '<button class="btn block plum" id="go">Label the picture game 🏷️' + (ms.labelGame != null ? " (best " + ms.labelGame + "/5)" : "") + "</button>";
    backToHub(ctx);
    on("#go", "click", function () { go("stoneLabel", { ctx: ctx, order: shuffle([0, 1, 2, 3, 4]), i: 0, score: 0, got: {} }); });
  };
  VIEWS.stoneLabel = function (o) {
    var ctx = o.ctx, n = o.order[o.i];
    $app.innerHTML = mTop(ctx, "Label the picture · " + (o.i + 1) + " of 5") +
      '<div class="mapwrap">' + stoneSvg(o.got) + "</div>" +
      '<div class="card"><h3 style="margin-bottom:12px">What is number <span class="dirbadge">' + (n + 1) + "</span>?</h3>" +
      shuffle([0, 1, 2, 3, 4]).map(function (k) { return '<button class="choice" data-k="' + k + '">' + STONE[k][0] + " " + STONE[k][1] + "</button>"; }).join("") + '<div id="fb"></div></div>';
    wireBack(function () { go("hw_stoneage", ctx); });
    $$(".choice").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = +b.getAttribute("data-k"), ok = k === n; if (ok) o.score++;
        o.got[n] = 1;
        $$(".choice").forEach(function (c) { c.disabled = true; if (+c.getAttribute("data-k") === n) c.classList.add("right"); else if (c === b) c.classList.add("wrong"); });
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? "Yes! " : "It's the <b>" + STONE[n][1].toLowerCase() + "</b>. ") + esc(STONE[n][2]) + "</div>" +
          '<button class="btn block plum" id="next">' + (o.i + 1 < 5 ? "Next →" : "Finish") + "</button>";
        on("#next", "click", function () {
          if (o.i + 1 < 5) { o.i++; return go("stoneLabel", o); }
          var ms = mState(ctx.hw.id, ctx.m.id);
          ms.labelGame = Math.max(ms.labelGame || 0, o.score); ms.labelled = true;
          finishMission(ctx, {}, o.score);
          missionDone(ctx, '<div class="score">' + o.score + ' / 5</div><p>Now you know what to draw and label!</p>');
        });
      });
    });
  };
  VIEWS.stonePlan = function (o) {
    var ctx = o.ctx, ms = mState(ctx.hw.id, ctx.m.id);
    o.pick = o.pick || Object.keys(ms.labels || {}).map(Number);
    o.text = o.text || Object.assign({}, ms.labels || {});
    $app.innerHTML = mTop(ctx, "Plan my drawing") +
      '<div class="card"><p>Pick at least <b>3 things</b> to draw with your Palaeolithic person. Then write a short label for each one saying how it helped them survive.</p>' +
      '<div class="rights">' + STONE.map(function (s, i) { return '<button class="rightcard ' + (o.pick.indexOf(i) >= 0 ? "on" : "") + '" data-i="' + i + '"><div class="re">' + s[0] + '</div><div class="rn">' + s[1] + "</div></button>"; }).join("") + "</div></div>" +
      (o.pick.length ? '<div class="card"><h3>My labels</h3>' + o.pick.map(function (i) {
        return '<label for="lb' + i + '">' + STONE[i][0] + " " + STONE[i][1] + '</label><input id="lb' + i + '" class="lbl" data-i="' + i + '" value="' + esc(o.text[i] || "") + '" placeholder="e.g. ' + esc(STONE[i][1]) + ' helped them…">';
      }).join("") + "</div>" : "") +
      '<div id="fb"></div><button class="btn block plum" id="fin">My plan is ready ⭐</button>';
    wireBack(function () { go("hw_stoneage", ctx); });
    var grab = function () { $$(".lbl").forEach(function (x) { o.text[x.getAttribute("data-i")] = x.value; }); };
    $$(".rightcard").forEach(function (b) {
      b.addEventListener("click", function () {
        grab(); var i = +b.getAttribute("data-i"), at = o.pick.indexOf(i);
        if (at >= 0) o.pick.splice(at, 1); else o.pick.push(i);
        var y = window.scrollY; go("stonePlan", o); window.scrollTo(0, y);
      });
    });
    on("#fin", "click", function () {
      grab();
      var good = o.pick.filter(function (i) { return (o.text[i] || "").trim().split(/\s+/).length >= 3; });
      if (o.pick.length < 3) { $("#fb").innerHTML = '<div class="feedback bad">Pick at least 3 things to draw.</div>'; return; }
      if (good.length < 3) { $("#fb").innerHTML = '<div class="feedback bad">Write a label for each one, like "Fire kept them warm."</div>'; return; }
      var labels = {}; good.forEach(function (i) { labels[i] = o.text[i].trim().slice(0, 120); });
      finishMission(ctx, { labels: labels }, 5);
      missionDone(ctx, "<h2>Great Stone Age plan!</h2>" + good.map(function (i) { return '<p class="mysent">' + STONE[i][0] + " " + esc(labels[i]) + "</p>"; }).join(""));
    });
  };

  // ----- Children's Commissioner mission -----
  VIEWS.hw_commissioner = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    var p = (ms.plans || [])[0] || {};
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><p>Imagine you are the <b>Children\'s Commissioner</b> for a day. Their job is to stand up for children. What would <b>you</b> change?</p>' +
      '<p class="muted">Example: "' + esc(ctx.m.example) + '"</p></div>' +
      '<div class="card"><div class="starter">I would …</div>' +
      '<div class="chips" style="margin-bottom:10px">' + ctx.m.ideas.map(function (t) { return '<button class="chip idea cidea">' + esc(t) + "</button>"; }).join("") + "</div>" +
      '<textarea id="what" class="sentbox" rows="2" placeholder="…make more parks">' + esc(p.what || "") + "</textarea>" +
      '<div class="starter" style="margin-top:12px">because …</div><textarea id="why" class="sentbox" rows="2" placeholder="…children need safe places to play">' + esc(p.why || "") + "</textarea>" +
      '<div id="fb"></div><div style="height:10px"></div><button class="btn block sun" id="add">That\'s my idea ✓</button></div>';
    backToHub(ctx);
    $$(".cidea").forEach(function (b) { b.addEventListener("click", function () { $("#what").value = b.textContent; $("#why").focus(); }); });
    on("#add", "click", function () {
      var what = $("#what").value.trim().replace(/^i would\s+/i, "").replace(/[.!]$/, ""), why = $("#why").value.trim().replace(/^because\s+/i, "").replace(/[.!]$/, "");
      if (what.split(/\s+/).length < 2) { $("#fb").innerHTML = '<div class="feedback bad">What would you change? Tap an idea or write your own.</div>'; return; }
      if (why.split(/\s+/).length < 3) { $("#fb").innerHTML = '<div class="feedback bad">Now say <b>why</b>, after "because".</div>'; return; }
      finishMission(ctx, { plans: [{ what: what.slice(0, 160), why: why.slice(0, 240) }] }, 4);
      missionDone(ctx, '<h2>Great idea!</h2><p class="mysent">I would ' + esc(what) + " because " + esc(why) + ".</p>");
    });
  };

  // ----- make 100 mission -----
  function to100Line(n) {
    var t = Math.ceil(n / 10) * 10, a = t - n, b = 100 - t, x0 = 24, x1 = a ? 96 : 24, x2 = 296;
    var arc = function (xa, xb, h, lbl, col) { var mid = (xa + xb) / 2; return '<path d="M' + xa + " 70 Q" + mid + " " + (70 - h) + " " + xb + ' 70" fill="none" stroke="' + col + '" stroke-width="3"/><text x="' + mid + '" y="' + (70 - h / 2 - 6) + '" text-anchor="middle" font-size="15" font-weight="800" fill="' + col + '">+' + lbl + "</text>"; };
    return '<svg viewBox="0 0 320 100" class="numline" role="img" aria-label="Number line from ' + n + ' to 100">' +
      '<line x1="14" y1="70" x2="306" y2="70" stroke="#23303b" stroke-width="2"/>' +
      (a ? arc(x0, x1, 36, a, "#ff7a59") : "") + arc(x1, x2, 70, b, "#4ea8de") +
      [[x0, n], [x1, t], [x2, 100]].filter(function (p, i) { return i !== 1 || a; }).map(function (p) { return '<line x1="' + p[0] + '" y1="64" x2="' + p[0] + '" y2="76" stroke="#23303b" stroke-width="2"/><text x="' + p[0] + '" y="94" text-anchor="middle" font-size="14" font-weight="800" fill="#23303b">' + p[1] + "</text>"; }).join("") + "</svg>";
  }
  function to100Explain(n) {
    var t = Math.ceil(n / 10) * 10, a = t - n, b = 100 - t, tens = n - n % 10, ones = n % 10;
    return to100Line(n) + "<p>Jump <b>+" + a + "</b> to " + t + ", then <b>+" + b + "</b> to 100. " + a + " + " + b + " = <b>" + (100 - n) + "</b></p>" +
      (ones ? '<p class="muted">Or split it: ' + n + " = " + tens + " + " + ones + ". Ones: " + ones + " + " + (10 - ones) + " = 10. Tens: " + tens + " + " + (90 - tens) + " = 90. So the answer is " + (90 - tens) + " + " + (10 - ones) + " = <b>" + (100 - n) + "</b>.</p>" : "");
  }
  VIEWS.hw_to100 = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><h3>🦘 Way 1: jump on a number line</h3><p>Start at <b>58</b>. Jump to the next ten, then jump to 100.</p>' + to100Line(58) +
      "<p>+2 then +40. So <b>58 + 42 = 100</b> 🎉</p></div>" +
      '<div class="card"><h3>✂️ Way 2: split the number</h3><p><b>68</b> = 60 + 8.</p><p>The <b>ones</b> make 10: 8 + <b>2</b> = 10.<br>The <b>tens</b> make 90: 60 + <b>30</b> = 90.</p><p>So <b>68 + 32 = 100</b> 🎉</p>' +
      '<div class="tipbox">💡 Check: the ones always add to <b>10</b> and the tens add to <b>90</b>.</div></div>' +
      '<button class="btn block" id="go">Try 5 with new numbers ▶' + (ms.best != null ? " (best " + ms.best + "/5)" : "") + "</button>";
    backToHub(ctx);
    on("#go", "click", function () {
      var nums = [];
      while (nums.length < 5) { var n = rand(12, 88); if (n % 10 && ctx.m.nums.indexOf(n) < 0 && nums.indexOf(n) < 0) nums.push(n); }
      go("to100Q", { ctx: ctx, nums: nums, i: 0, score: 0 });
    });
  };
  VIEWS.to100Q = function (o) {
    var ctx = o.ctx, n = o.nums[o.i];
    $app.innerHTML = mTop(ctx, "Make 100 · " + (o.i + 1) + " of 5") +
      '<div class="progressbar"><div style="width:' + (o.i / 5 * 100) + '%"></div></div>' +
      '<div class="card center"><h2 style="margin:6px 0 14px">' + n + " + <span class=\"qbox\">?</span> = 100</h2>" +
      '<input id="ans" class="spellinput" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="?"><div style="height:12px"></div><button class="btn block" id="ok">Check ✓</button><div id="fb"></div></div>';
    wireBack(function () { go("hw_to100", ctx); });
    focusSoon("#ans");
    var check = function () {
      var v = $("#ans").value.trim(); if (!v) return;
      var ok = +v === 100 - n; if (ok) o.score++;
      $("#ans").disabled = true; $("#ok").remove();
      $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '" style="text-align:left">' + (ok ? "Yes! ⭐ " : "Not quite. ") + n + " + " + (100 - n) + " = 100.<br>" + to100Explain(n) + "</div>" +
        '<button class="btn block" id="next">' + (o.i + 1 < 5 ? "Next →" : "See my score") + "</button>";
      on("#next", "click", function () {
        if (o.i + 1 < 5) { o.i++; return go("to100Q", o); }
        var ms = mState(ctx.hw.id, ctx.m.id);
        finishMission(ctx, { score: o.score, total: 5, best: Math.max(ms.best || 0, o.score) }, o.score);
        missionDone(ctx, '<div class="score">' + o.score + " / 5</div><p>" + (o.score >= 4 ? "You're a make-100 star! 💯" : "Good try! Use the number line on paper to help you.") + "</p>");
      });
    };
    on("#ok", "click", check);
    on("#ans", "keydown", function (e) { if (e.key === "Enter") check(); });
  };

  // ----- Venn diagram mission -----
  var VENN = {
    then: [["🕳️", "Lived in caves and tents"], ["🗡️", "Hunted with spears"], ["🪨", "Made tools from stone"], ["🦌", "Wore animal skins"], ["🚶", "Walked everywhere"]],
    both: [["👨‍👩‍👧", "Live in families"], ["🍖", "Cook food"], ["🎨", "Make art and paintings"], ["🧥", "Wear clothes to keep warm"], ["🗣️", "Talk to each other"]],
    now: [["🏠", "Live in houses"], ["🛒", "Buy food from shops"], ["🏫", "Go to school"], ["🚗", "Travel by car or bus"], ["📱", "Use phones and computers"]]
  };
  var VENN_NAME = { then: "Stone Age only", both: "Both", now: "Today only" };
  function vennSvg(placed) {
    var slots = { then: [[78, 70], [70, 108], [84, 146]], both: [[160, 82], [160, 132]], now: [[242, 70], [250, 108], [236, 146]] }, used = { then: 0, both: 0, now: 0 };
    var marks = placed.map(function (p) { var sl = slots[p.zone][used[p.zone]++]; return sl ? '<text x="' + sl[0] + '" y="' + (sl[1] + 9) + '" text-anchor="middle" font-size="26">' + p.emoji + "</text>" : ""; }).join("");
    return '<svg viewBox="0 0 320 210" class="venn" role="img" aria-label="Venn diagram">' +
      '<circle cx="118" cy="108" r="88" fill="#ebe3f6" fill-opacity="0.85" stroke="#7b5ea7" stroke-width="3"/>' +
      '<circle cx="202" cy="108" r="88" fill="#d5ecfa" fill-opacity="0.7" stroke="#4ea8de" stroke-width="3"/>' +
      '<text x="92" y="14" text-anchor="middle" font-size="13" font-weight="800" fill="#7b5ea7">Palaeolithic times</text>' +
      '<text x="232" y="14" text-anchor="middle" font-size="13" font-weight="800" fill="#2f7fb3">Today</text>' + marks + "</svg>";
  }
  VIEWS.hw_venn = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><p>A <b>Venn diagram</b> has two circles that overlap.</p>' +
      '<div class="vennwrap">' + vennSvg([]) + "</div>" +
      '<p>🟣 Things only <b>Stone Age</b> people did go in the left part.<br>🔵 Things only <b>we do today</b> go in the right part.<br>🤝 Things <b>both</b> do go in the middle, where the circles overlap.</p></div>' +
      '<button class="btn block plum" id="go">Sort the cards game ⭕' + (ms.best != null ? " (best " + ms.best + "/9)" : "") + "</button>";
    backToHub(ctx);
    on("#go", "click", function () {
      var cards = [];
      ["then", "both", "now"].forEach(function (z) { shuffle(VENN[z]).slice(0, 3).forEach(function (c) { cards.push({ emoji: c[0], text: c[1], zone: z }); }); });
      go("vennSort", { ctx: ctx, cards: shuffle(cards), i: 0, score: 0, placed: [] });
    });
  };
  VIEWS.vennSort = function (o) {
    var ctx = o.ctx, c = o.cards[o.i];
    $app.innerHTML = mTop(ctx, "Sort the cards · " + (o.i + 1) + " of " + o.cards.length) +
      '<div class="vennwrap">' + vennSvg(o.placed) + "</div>" +
      '<div class="card center"><div style="font-size:44px">' + c.emoji + '</div><h2 style="margin:6px 0 14px">' + esc(c.text) + "</h2>" +
      '<div class="row"><button class="btn small plum lg" data-z="then" style="flex:1">🟣 Stone Age</button><button class="btn small lg" data-z="both" style="flex:1">🤝 Both</button><button class="btn small lg" data-z="now" style="flex:1">🔵 Today</button></div><div id="fb"></div></div>';
    wireBack(function () { go("hw_venn", ctx); });
    $$("[data-z]").forEach(function (b) {
      b.addEventListener("click", function () {
        var ok = b.getAttribute("data-z") === c.zone; if (ok) o.score++;
        $$("[data-z]").forEach(function (x) { x.disabled = true; });
        o.placed.push(c);
        $(".vennwrap").innerHTML = vennSvg(o.placed);
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? "Yes! " : "Not quite. ") + "It goes in <b>" + VENN_NAME[c.zone] + "</b>.</div>" +
          '<button class="btn block plum" id="next">' + (o.i + 1 < o.cards.length ? "Next →" : "See my score") + "</button>";
        on("#next", "click", function () {
          if (o.i + 1 < o.cards.length) { o.i++; return go("vennSort", o); }
          var ms = mState(ctx.hw.id, ctx.m.id), list = function (z) { return o.cards.filter(function (x) { return x.zone === z; }).map(function (x) { return x.emoji + " " + esc(x.text); }).join("<br>"); };
          finishMission(ctx, { score: o.score, total: o.cards.length, best: Math.max(ms.best || 0, o.score) }, o.score);
          missionDone(ctx, '<div class="score">' + o.score + " / " + o.cards.length + '</div><div class="vennwrap">' + vennSvg(o.placed) + "</div>" +
            '<p style="text-align:left"><b>🟣 Stone Age only</b><br>' + list("then") + '</p><p style="text-align:left"><b>🤝 Both</b><br>' + list("both") + '</p><p style="text-align:left"><b>🔵 Today only</b><br>' + list("now") + "</p>" +
            '<p class="muted">You can use these ideas, and add your own!</p>');
        });
      });
    });
  };

  // ----- friendship poem mission -----
  var POEMQ = [
    { q: "Which word rhymes with <b>play</b>?", opts: ["day", "game", "fun"], a: 0 },
    { q: "Which word rhymes with <b>care</b>?", opts: ["kind", "share", "help"], a: 1 },
    { q: "Which word rhymes with <b>friend</b>?", opts: ["mend", "pal", "love"], a: 0 },
    { q: "Which word rhymes with <b>smile</b>?", opts: ["happy", "laugh", "while"], a: 2 },
    { q: "Which word rhymes with <b>kind</b>?", opts: ["nice", "mind", "good"], a: 1 },
    { q: "Which word rhymes with <b>fun</b>?", opts: ["sun", "joy", "play"], a: 0 },
    { q: "<b>Alliteration</b> means words start with the same sound. Which one has alliteration?", opts: ["Friendly foxes", "Happy cats", "Kind dogs"], a: 0 },
    { q: "Which one has <b>alliteration</b>?", opts: ["Big kind bear", "Brilliant buddies", "Good little friends"], a: 1 },
    { q: "Which one has <b>alliteration</b>?", opts: ["Sharing smiles", "Happy faces", "Playing games"], a: 0 },
    { q: "Finish the alliteration: <b>Perfect pals …</b>", opts: ["play", "run", "laugh"], a: 0 },
    { q: "In an <b>acrostic</b> poem, what spells the word?", opts: ["The last letter of each line", "The first letter of each line", "The title"], a: 1 },
    { q: "What could the <b>F</b> line be in a FRIENDSHIP acrostic?", opts: ["Fun with my friends", "Happy days", "Kind words"], a: 0 }
  ];
  VIEWS.hw_poem = function (ctx) {
    var ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx, "Practise") +
      '<div class="card"><h3>🔤 Acrostic poem</h3><p>The <b>first letter</b> of each line spells a word, top to bottom:</p>' +
      '<p class="acrostic"><b>F</b>riendly words<br><b>R</b>espect others<br><b>I</b>nclude everyone<br><b>E</b>ncourage friends<br>…</p></div>' +
      '<div class="card"><h3>🎵 Rhyme</h3><p>Rhyming words end with the same sound: <b>play</b> / <b>day</b>, <b>care</b> / <b>share</b>.</p>' +
      '<h3>🦊 Alliteration</h3><p>Words next to each other start with the same sound: <b>f</b>riendly <b>f</b>oxes, <b>b</b>rilliant <b>b</b>uddies.</p></div>' +
      '<button class="btn block sun" id="go">Poem power game 🎯' + (ms.best != null ? " (best " + ms.best + "/6)" : "") + "</button>";
    backToHub(ctx);
    on("#go", "click", function () { go("poemQ", { ctx: ctx, qs: shuffle(POEMQ.slice(0, 6)).slice(0, 3).concat(shuffle(POEMQ.slice(6)).slice(0, 3)), i: 0, score: 0 }); });
  };
  VIEWS.poemQ = function (o) {
    var ctx = o.ctx, q = o.qs[o.i];
    $app.innerHTML = mTop(ctx, "Poem power · " + (o.i + 1) + " of " + o.qs.length) +
      '<div class="progressbar"><div style="width:' + (o.i / o.qs.length * 100) + '%"></div></div>' +
      '<div class="card"><h2 style="margin:6px 0 14px">' + q.q + "</h2>" +
      q.opts.map(function (t, i) { return '<button class="choice" data-i="' + i + '">' + esc(t) + "</button>"; }).join("") + '<div id="fb"></div></div>';
    wireBack(function () { go("hw_poem", ctx); });
    $$(".choice").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = +b.getAttribute("data-i"), ok = k === q.a; if (ok) o.score++;
        $$(".choice").forEach(function (c) { c.disabled = true; if (+c.getAttribute("data-i") === q.a) c.classList.add("right"); else if (c === b) c.classList.add("wrong"); });
        $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? pick(["Yes! ⭐", "Brilliant! 🌟", "Poetry star! ✨"]) : "The answer is <b>" + esc(q.opts[q.a]) + "</b>.") + "</div>" +
          '<button class="btn block sun" id="next">' + (o.i + 1 < o.qs.length ? "Next →" : "See my score") + "</button>";
        on("#next", "click", function () {
          if (o.i + 1 < o.qs.length) { o.i++; return go("poemQ", o); }
          var ms = mState(ctx.hw.id, ctx.m.id);
          finishMission(ctx, { score: o.score, total: o.qs.length, best: Math.max(ms.best || 0, o.score) }, o.score);
          missionDone(ctx, '<div class="score">' + o.score + " / " + o.qs.length + "</div><p>Now write your friendship poem! Try a rhyme like <b>play / day</b> and alliteration like <b>brilliant buddies</b>. 💛</p>");
        });
      });
    });
  };

  // ================= Report targets (Autumn report, 25 Nov 2026) =================
  function weekStart(d) { var p = (d || today()).split("-"), x = new Date(+p[0], +p[1] - 1, +p[2]); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return ymd(x); }
  function weekDays() { var m = weekStart(); return [0, 1, 2, 3, 4, 5, 6].map(function (i) { return addDays(m, i); }); }
  function countWeekDays(field) { return weekDays().filter(function (d) { var r = S.prog.days[d]; return r && r[field]; }).length; }
  function dotsHtml(c, n) { var h = ""; for (var i = 0; i < n; i++) h += '<i class="' + (i < c ? "on" : "") + '"></i>'; return h; }

  // ---------- weekly goals and the weekly egg ----------
  var GOALS = [
    { k: "tt", n: 3, label: "Times tables", emoji: "⚡", unit: "times" },
    { k: "read", n: 5, label: "Reading", emoji: "📚", unit: "days" },
    { k: "path", n: 2, label: "Maths Island", emoji: "🏝️", unit: "stops" }
  ];
  function goalCount(k) {
    if (k === "tt" || k === "read") return countWeekDays(k);
    var ws = weekStart();
    return ((S.prog.path || {}).log || []).filter(function (e) { return e.date >= ws && e.pass; }).length;
  }
  // The daily egg hatches when today's spellings, times tables and reading are all done.
  var DAILY = [
    { k: "spell", label: "Spellings", emoji: "✏️" },
    { k: "tt", label: "Times tables", emoji: "⚡" },
    { k: "read", label: "Reading 20 min", emoji: "📚" }
  ];
  function dayEgg() { S.prog.dayEggs = S.prog.dayEggs || {}; return S.prog.dayEggs[today()] || {}; }
  function dailyDone(k) { var d = S.prog.days[today()] || {}; return !!d[k]; }
  function dayGoalsMet() { return DAILY.every(function (g) { return dailyDone(g.k); }); }
  function weeklyEggHtml() {
    var st = dayEgg(), pet = petFor("day-" + today());
    if (st.hatched) return '<div class="card weekegg"><div class="weggimg">' + creatureSvg(petById(st.kind), 70) + '</div><div style="flex:1"><b>' + esc(st.name) + " hatched today! 🎉</b><div class=\"muted\">A new egg arrives tomorrow.</div></div></div>";
    var got = DAILY.filter(function (g) { return dailyDone(g.k); }).length, ready = got === DAILY.length;
    var rows = DAILY.map(function (g) { var ok = dailyDone(g.k); return '<div class="goalrow"><span>' + g.emoji + " " + g.label + '</span><span class="tickdot' + (ok ? " on" : "") + '">' + (ok ? "✓" : "") + "</span></div>"; }).join("");
    return '<button class="card weekegg' + (ready ? " call ready" : "") + '" id="wegg"><div class="weggimg">' + eggSvg(pet, got, DAILY.length) + '</div><div style="flex:1;text-align:left"><b>' + (ready ? "Today's egg is ready! Tap to hatch 🐣" : "🥚 Today's egg") + "</b>" + rows + "</div></button>";
  }
  VIEWS.weekHatch = function () {
    var day = today(), pet = petFor("day-" + day), taps = 0;
    if (!dayGoalsMet() || dayEgg().hatched) return go("home", { weekly: true });
    function egg() {
      $app.innerHTML = topbar("Hatching! 🐣", true) + '<div class="card center"><p class="muted">You did your spellings, times tables and reading today! Tap the egg to help it hatch!</p><button class="eggtap ' + (taps ? "shake" : "") + '" id="egg">' + eggSvg(pet, 4 + taps, 4) + "</button>" +
        '<div class="eggdots big">' + [0, 1, 2].map(function (i) { return '<span class="' + (i < taps ? "on" : "") + '"></span>'; }).join("") + "</div></div>";
      wireBack(function () { go("home", { weekly: true }); });
      on("#egg", "click", function () { taps++; if (taps < 3) return egg(); reveal(); });
    }
    function reveal() {
      $app.innerHTML = topbar("Hatched! 🎉", false) + '<div class="card center"><div class="confetti">🎉 ✨ ⭐ ✨ 🎉</div><div class="petbox pop">' + creatureSvg(pet, 160) + "</div><h2>It's a " + pet.name + "!</h2><p>What will you call your new pet?</p>" +
        '<input id="pname" maxlength="16" placeholder="Pet\'s name" style="text-align:center"><div style="height:12px"></div><button class="btn block sun" id="save">That\'s its name! ✓</button></div>';
      speak("Hooray! It's a " + pet.name + "!", 0.95);
      on("#save", "click", function () {
        var nm = $("#pname").value.trim().slice(0, 16) || "Sparkle";
        S.prog.dayEggs[day] = { kind: pet.id, name: nm, hatched: day };
        S.prog.stars = (S.prog.stars || 0) + 10; save(true);
        $app.innerHTML = topbar("In your album! 📒", false) + '<div class="card center"><div class="petbox">' + creatureSvg(pet, 120) + "</div><h2>" + esc(nm) + " is in your album!</h2><p>Brilliant practising today. +10 stars ⭐</p>" +
          '<button class="btn block sun" id="alb">See my album 🐣</button><div style="height:10px"></div><button class="btn block ghost" id="hm">Home</button></div>';
        on("#alb", "click", function () { go("album"); });
        on("#hm", "click", function () { go("home"); });
      });
    }
    egg();
  };

  // ---------- times tables (2, 4, 8 fast; 5 and 10 recall) ----------
  var TT_LEVELS = [
    { name: "2 times table", tables: [2], badge: "2" },
    { name: "4 times table", tables: [4], badge: "4" },
    { name: "8 times table", tables: [8], badge: "8" },
    { name: "5 and 10 times tables", tables: [5, 10], badge: "5·10" },
    { name: "Mix of 2, 4 and 8", tables: [2, 4, 8], badge: "2·4·8" },
    { name: "Mix of them all", tables: [2, 4, 5, 8, 10], badge: "All" }
  ];
  var TT_GOLD = 2, TT_ROUND = 20, TT_GOLD_SECS = 100, BIG_N = 100, BIG_TARGET = 600;
  function ttState() { var t = S.prog.tt; if (!t) t = S.prog.tt = {}; t.level = t.level || 0; t.facts = t.facts || {}; t.gold = t.gold || {}; t.big = t.big || []; return t; }
  function ttFacts(lv) { var out = []; TT_LEVELS[lv].tables.forEach(function (t) { for (var n = 1; n <= 12; n++) out.push(t + "x" + n); }); return out; }
  function ttQ(key) {
    var p = key.split("x"), t = +p[0], n = +p[1], v = pick([0, 0, 1, 1, 2, 3]);
    if (v === 0) return { key: key, q: n + " × " + t, a: t * n };
    if (v === 1) return { key: key, q: t + " × " + n, a: t * n };
    if (v === 2) return { key: key, q: t * n + " ÷ " + t, a: n };
    return { key: key, q: t * n + " ÷ " + n, a: t };
  }
  function ttPick(lv, count) {
    var tt = ttState(), facts = ttFacts(lv);
    var weight = function (k) { var f = tt.facts[k] || {}; return (f.w || 0) * 2 - (f.r || 0) + Math.random() * 2; };
    var pool = facts.slice().sort(function (a, b) { return weight(b) - weight(a); });
    if (count === 1) return [ttQ(pool[0])];
    var out = shuffle(pool);
    while (out.length < count) out = out.concat(shuffle(pool.slice(0, Math.min(pool.length, count - out.length))));
    return shuffle(out.slice(0, count)).map(ttQ);
  }
  VIEWS.tt = function () {
    var tt = ttState(), lv = Math.min(tt.level, TT_LEVELS.length - 1), wk = goalCount("tt"), dt = S.prog.days[today()] || {};
    var bigOpen = tt.level >= 4, bigBest = tt.big.length ? Math.min.apply(null, tt.big.filter(function (b) { return b.score >= 95; }).map(function (b) { return b.secs; }).concat([99999])) : 99999;
    $app.innerHTML = topbar("⚡ Times tables", true) +
      '<div class="card"><div class="ttpath">' + TT_LEVELS.map(function (L, i) {
        var cls = i < tt.level ? "done" : i === lv ? "now" : "";
        return '<div class="ttstep ' + cls + '"><span>' + (i < tt.level ? "🏆" : L.badge) + "</span></div>";
      }).join('<div class="ttline"></div>') + "</div>" +
      (tt.level >= TT_LEVELS.length ? "<h2 class=\"center\">You've mastered every table! 🏆</h2>" :
        '<h2 class="center" style="margin:10px 0 4px">Now learning: ' + TT_LEVELS[lv].name + "</h2>" +
        '<p class="center muted">Get <b>' + TT_GOLD + " gold rounds</b> (19+ right in under " + TT_GOLD_SECS + " seconds) to win the trophy. Gold rounds: <b>" + (tt.gold[lv] || 0) + " / " + TT_GOLD + "</b></p>") + "</div>" +
      '<div class="card"><div class="goalrow"><span><b>This week</b> (3 times)</span><span class="gdots">' + dotsHtml(Math.min(wk, 3), 3) + "</span></div>" +
      (dt.tt ? '<p class="muted" style="margin:6px 0 0">✓ Done today! You can practise again if you like.</p>' : "") + "</div>" +
      '<button class="btn block sun lg" id="go">' + (dt.tt ? "Practise again ▶" : "Start today's training ▶") + '</button><p class="center muted" style="margin-top:6px">About 4 minutes: 1 number family, then a 20-question speed round.</p>' +
      '<div class="card bigch' + (bigOpen ? "" : " locked") + '"><h3>🏁 Big Challenge: 100 in 10 minutes</h3><p class="muted" style="margin:0 0 8px">Your end of year goal: answer 100 times tables questions in less than 10 minutes.</p>' +
      (bigOpen ? (bigBest < 99999 ? "<p>Best time: <b>" + fmtSecs(bigBest) + "</b>" + (bigBest < BIG_TARGET ? " 🏆 Goal reached!" : "") + "</p>" : "") + '<button class="btn block plum" id="big">Try the Big Challenge</button>' :
        "<p>🔒 Unlocks when you win the 2, 4, 8 and 5·10 trophies.</p>") + "</div>";
    wireBack(function () { go("home", { weekly: true }); });
    on("#go", "click", function () { go("ttFamily"); });
    on("#big", "click", function () { go("ttRun", { mode: "big", qs: ttPick(5, BIG_N) }); });
  };
  function ttLabel() { var t = ttState(); return t.level >= TT_LEVELS.length ? "All trophies won! 🏆" : "Learning the " + TT_LEVELS[t.level].name; }
  function fmtSecs(s) { s = Math.round(s); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
  VIEWS.ttFamily = function () {
    var tt = ttState(), lv = Math.min(tt.level, TT_LEVELS.length - 1), q = ttPick(lv, 1)[0], p = q.key.split("x"), t = +p[0], n = +p[1];
    if (t === n) n = n === 12 ? 11 : n + 1;
    var prod = t * n;
    var lines = [[t + " × " + n + " = ", prod], [n + " × " + t + " = ", prod], [prod + " ÷ " + t + " = ", n], [prod + " ÷ " + n + " = ", t]];
    $app.innerHTML = topbar("Number family 👨‍👩‍👧‍👦", true) +
      '<div class="card center"><p>These 3 numbers are a <b>family</b>. They make 4 facts!</p>' +
      '<div class="famtri"><div class="ft top">' + prod + '</div><div class="ft l">' + t + '</div><div class="ft r">' + n + "</div></div>" +
      '<div class="famlines">' + lines.map(function (L, i) { return '<div class="famline"><span>' + L[0] + '</span><input class="faminp" data-i="' + i + '" inputmode="numeric" autocomplete="off"></div>'; }).join("") + "</div>" +
      '<button class="btn block" id="chk">Check ✓</button><div id="fb"></div></div>';
    wireBack(function () { go("tt"); });
    focusSoon(".faminp");
    on("#chk", "click", function () {
      var ok = 0;
      $$(".faminp").forEach(function (inp) { var i = +inp.getAttribute("data-i"), good = +inp.value === lines[i][1]; if (good) ok++; inp.classList.add(good ? "good" : "bad"); if (!good) inp.value = lines[i][1]; inp.disabled = true; });
      $("#chk").remove();
      $("#fb").innerHTML = '<div class="feedback ' + (ok === 4 ? "good" : "bad") + '">' + (ok === 4 ? "Perfect family! ⭐" : ok + " of 4. Look at the red ones. They use the same 3 numbers!") + "</div>" +
        '<button class="btn block sun" id="speed">Speed round! ⚡</button>';
      on("#speed", "click", function () { go("ttRun", { mode: "round", lv: lv, qs: ttPick(lv, TT_ROUND) }); });
    });
  };
  VIEWS.ttRun = function (o) {
    var i = 0, right = 0, typed = "", start = Date.now(), qStart = Date.now(), busy = false, wrong = [];
    var total = o.qs.length, tt = ttState();
    $app.innerHTML = topbar(o.mode === "big" ? "🏁 Big Challenge" : "⚡ Speed round", true) +
      '<div class="ttbar"><span id="cnt">1 / ' + total + '</span><span id="clock">0:00</span></div><div class="progressbar"><div id="pb" style="width:0%"></div></div>' +
      '<div class="card center ttcard" id="ttcard"><div class="ttq" id="ttq"></div><div class="ttans" id="ttans">?</div></div>' +
      '<div class="keypad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, "⌫", 0, "✓"].map(function (k) { return '<button data-k="' + k + '">' + k + "</button>"; }).join("") + "</div>";
    var clock = setInterval(function () { var c = $("#clock"); if (!c) return clearInterval(clock); c.textContent = fmtSecs((Date.now() - start) / 1000); }, 500);
    wireBack(function () { clearInterval(clock); go("tt"); });
    function show() {
      var q = o.qs[i]; typed = ""; qStart = Date.now();
      $("#ttq").textContent = q.q + " ="; $("#ttans").textContent = "?"; $("#ttcard").className = "card center ttcard";
      $("#cnt").textContent = (i + 1) + " / " + total; $("#pb").style.width = (i / total * 100) + "%";
    }
    function answer() {
      if (busy || !typed) return;
      var q = o.qs[i], ok = +typed === q.a, secs = (Date.now() - qStart) / 1000, f = tt.facts[q.key] || (tt.facts[q.key] = {});
      if (ok) { right++; if (secs < 5) f.r = (f.r || 0) + 1; } else { f.w = (f.w || 0) + 1; f.r = 0; wrong.push(q.q + " = " + q.a); }
      busy = true;
      $("#ttcard").className = "card center ttcard " + (ok ? "good" : "bad");
      if (!ok) $("#ttans").innerHTML = '<s>' + esc(typed) + "</s> " + q.a;
      setTimeout(function () { busy = false; i++; if (i < total) show(); else finish(); }, ok ? 350 : 1400);
    }
    function key(k) {
      if (busy) return;
      if (k === "⌫") typed = typed.slice(0, -1);
      else if (k === "✓") return answer();
      else if (typed.length < 3) typed += k;
      $("#ttans").textContent = typed || "?";
      if (typed.length >= String(o.qs[i].a).length) answer();
    }
    $$(".keypad button").forEach(function (b) { b.addEventListener("click", function () { key(b.getAttribute("data-k")); }); });
    S.ttKey = function (e) { if (/^[0-9]$/.test(e.key)) key(e.key); else if (e.key === "Backspace") key("⌫"); else if (e.key === "Enter") key("✓"); };
    document.addEventListener("keydown", S.ttKey);
    function finish() {
      clearInterval(clock);
      var secs = Math.round((Date.now() - start) / 1000), d = dayRec(), msg = "", lvUp = false;
      if (o.mode === "big") {
        tt.big.push({ date: today(), score: right, secs: secs });
        msg = right >= 95 && secs < BIG_TARGET ? "🏆 You beat the end of year goal!" : right >= 95 ? "Great accuracy! Keep going to get under 10:00." : "Great effort! Keep practising your tables.";
      } else {
        var gold = right >= TT_ROUND - 1 && secs <= TT_GOLD_SECS;
        if (gold) { tt.gold[o.lv] = (tt.gold[o.lv] || 0) + 1; if (tt.gold[o.lv] >= TT_GOLD && tt.level === o.lv) { tt.level++; lvUp = true; } }
        msg = lvUp ? "🏆 TROPHY! You've mastered the " + TT_LEVELS[o.lv].name + "!" : gold ? "🥇 Gold round! " + (tt.gold[o.lv] || 0) + " of " + TT_GOLD : right >= 15 ? "Great work! Get 19+ in under " + TT_GOLD_SECS + "s for gold." : "Good try! Practice makes you faster.";
      }
      d.tt = { score: right, total: total, secs: secs, level: o.lv };
      S.prog.stars = (S.prog.stars || 0) + (lvUp ? 10 : Math.ceil(right / (o.mode === "big" ? 10 : 5)));
      save(true);
      var wk = goalCount("tt");
      $app.innerHTML = topbar("Results ⚡", false) + '<div class="card center">' + (lvUp ? '<div class="celebrate">🏆</div>' : '<div class="celebrate">⚡</div>') +
        '<div class="score">' + right + " / " + total + "</div><p>Time: <b>" + fmtSecs(secs) + "</b></p><p class=\"big2\">" + msg + "</p>" +
        (wrong.length ? '<p class="muted">Practise these: ' + wrong.slice(0, 6).map(esc).join(", ") + "</p>" : "") + "</div>" +
        '<div class="card"><div class="goalrow"><span>⚡ This week</span><span class="gdots">' + dotsHtml(Math.min(wk, 3), 3) + "</span></div>" + (dayGoalsMet() ? '<p class="muted" style="margin:6px 0 0">Today\'s egg is ready to hatch! 🥚</p>' : "") + "</div>" +
        '<button class="btn block sun" id="again">Back to times tables</button><div style="height:10px"></div><button class="btn block ghost" id="hm">Home</button>';
      speak(lvUp ? "Trophy! Amazing!" : right + " out of " + total + "!", 0.95);
      on("#again", "click", function () { go("tt"); });
      on("#hm", "click", function () { go("home", { weekly: true }); });
    }
    show();
  };

  // ---------- Maths Island: the other maths targets ----------
  function jumpsSvg(start, jumps) {
    var pts = [start], v = start; jumps.forEach(function (j) { v += j; pts.push(v); });
    var W = 320, x0 = 24, x1 = 296, lo = Math.min.apply(null, pts), hi = Math.max.apply(null, pts), sc = function (n) { return x0 + (n - lo) / Math.max(1, hi - lo) * (x1 - x0); };
    var cols = ["#4ea8de", "#ff7a59", "#7b5ea7"], h = "";
    jumps.forEach(function (j, k) {
      var a = sc(pts[k]), b = sc(pts[k + 1]), mid = (a + b) / 2, ht = 28 + Math.min(40, Math.abs(b - a) / 3);
      h += '<path d="M' + a + " 70 Q" + mid + " " + (70 - ht * 1.6) + " " + b + ' 70" fill="none" stroke="' + cols[k % 3] + '" stroke-width="3"/><text x="' + mid + '" y="' + (70 - ht * 0.8 - 6) + '" text-anchor="middle" font-size="15" font-weight="800" fill="' + cols[k % 3] + '">' + (j > 0 ? "+" : "−") + Math.abs(j) + "</text>";
    });
    pts.forEach(function (p) { var x = sc(p); h += '<line x1="' + x + '" y1="64" x2="' + x + '" y2="76" stroke="#23303b" stroke-width="2"/><text x="' + x + '" y="94" text-anchor="middle" font-size="14" font-weight="800" fill="#23303b">' + p + "</text>"; });
    return '<svg viewBox="0 0 ' + W + ' 100" class="numline"><line x1="10" y1="70" x2="310" y2="70" stroke="#23303b" stroke-width="2"/>' + h + "</svg>";
  }
  function digits3(n) { return [n % 10, Math.floor(n / 10) % 10, Math.floor(n / 100) % 10]; }
  function colAddGrid(a, b, showAns) {
    var A = digits3(a), B = digits3(b), R = digits3(a + b), carry = [0, 0, 0];
    for (var p = 0; p < 2; p++) { var s = A[p] + B[p] + carry[p]; if (s >= 10) carry[p + 1] = 1; }
    var cols = [2, 1, 0];
    return '<div class="colgrid small">' + cols.map(function (c) { return '<div class="ch c' + c + '">' + "OTH"[c] + "</div>"; }).join("") +
      cols.map(function (c) { return '<div class="cex">' + (showAns && carry[c] ? "¹" : "") + "</div>"; }).join("") +
      cols.map(function (c) { return '<div class="ctop">' + A[c] + "</div>"; }).join("") +
      cols.map(function (c, j) { return '<div class="cbot">' + (j === 0 ? '<span class="minus">+</span>' : "") + B[c] + "</div>"; }).join("") +
      '<div class="cline"></div>' + cols.map(function (c) { return '<div class="cans filled">' + (showAns ? R[c] : "?") + "</div>"; }).join("") + "</div>";
  }
  function colSubGrid(a, b) {
    var A = digits3(a), B = digits3(b), cols = [2, 1, 0];
    return '<div class="colgrid small">' + cols.map(function (c) { return '<div class="ch c' + c + '">' + "OTH"[c] + "</div>"; }).join("") +
      cols.map(function () { return '<div class="cex"></div>'; }).join("") +
      cols.map(function (c) { return '<div class="ctop">' + A[c] + "</div>"; }).join("") +
      cols.map(function (c, j) { return '<div class="cbot">' + (j === 0 ? '<span class="minus">−</span>' : "") + B[c] + "</div>"; }).join("") +
      '<div class="cline"></div>' + cols.map(function () { return '<div class="cans filled">?</div>'; }).join("") + "</div>";
  }
  function colAddWhy(a, b) {
    var A = digits3(a), B = digits3(b), c = 0, out = [], names = ["Ones", "Tens", "Hundreds"];
    for (var p = 0; p < 3; p++) { var s = A[p] + B[p] + c; out.push(names[p] + ": " + A[p] + " + " + B[p] + (c ? " + 1" : "") + " = " + s + (s >= 10 && p < 2 ? " → write " + (s % 10) + ", carry 1" : "")); c = s >= 10 ? 1 : 0; }
    return "<p>" + out.join("<br>") + "</p>";
  }
  function jugSvg(ml, max) {
    var top = 20, bot = 180, y = function (v) { return bot - (bot - top) * v / max; }, step = max / 10, h = "";
    for (var v = 0; v <= max; v += step) { var big = v % (max / 5) === 0; h += '<line x1="150" y1="' + y(v) + '" x2="' + (big ? 176 : 166) + '" y2="' + y(v) + '" stroke="#23303b" stroke-width="2"/>' + (big ? '<text x="182" y="' + (y(v) + 5) + '" font-size="13" font-weight="700" fill="#23303b">' + v + "</text>" : ""); }
    return '<svg viewBox="0 0 240 200" class="jug"><rect x="60" y="' + y(ml) + '" width="116" height="' + (bot - y(ml)) + '" fill="#d5ecfa"/><path d="M60 14 L60 180 Q60 190 70 190 L166 190 Q176 190 176 180 L176 14" fill="none" stroke="#4ea8de" stroke-width="4"/><path d="M176 50 Q214 60 210 110 Q206 150 176 150" fill="none" stroke="#4ea8de" stroke-width="4"/>' + h + '<text x="14" y="104" font-size="13" fill="#5b6770">ml</text></svg>';
  }
  var RECIPES = [
    { name: "Pancakes 🥞", serves: 4, items: [["plain flour", 100, "g"], ["milk", 300, "ml"], ["eggs", 2, ""], ["sugar", 20, "g"]] },
    { name: "Fruity flapjacks 🍯", serves: 8, items: [["oats", 200, "g"], ["butter", 120, "g"], ["honey", 60, "g"], ["raisins", 40, "g"]] },
    { name: "Banana muffins 🧁", serves: 6, items: [["self-raising flour", 240, "g"], ["bananas", 2, ""], ["milk", 100, "ml"], ["sugar", 80, "g"]] }
  ];
  function recipeCard(r, mult) {
    return '<div class="recipe"><b>' + r.name + "</b> <small class=\"muted\">serves " + r.serves + "</small>" + r.items.map(function (it) { return "<div>" + it[1] + (it[2] ? " " + it[2] : "") + " " + it[0] + "</div>"; }).join("") + "</div>";
  }
  var ISLAND = [
    { zone: "🏖️ Bond Beach", id: "b1", emoji: "🐚", title: "Tens to 100",
      lesson: "<p>If you know <b>8 + 2 = 10</b>, then you know <b>80 + 20 = 100</b>! Just add a zero.</p>",
      gen: function () { var a = rand(1, 9) * 10; return { q: "<b>" + a + " + ? = 100</b>", a: 100 - a, why: "<p>" + a / 10 + " + " + (10 - a / 10) + " = 10, so " + a + " + " + (100 - a) + " = 100.</p>" }; } },
    { zone: "🏖️ Bond Beach", id: "b2", emoji: "🦀", title: "Any number to 100",
      lesson: "<p>Jump to the next ten, then jump to 100:</p>" + "LINE28" + "<p><b>28 + 72 = 100</b>. Check: the ones make 10 (8 + 2) and the tens make 90 (20 + 70).</p>",
      gen: function () { var n; do { n = rand(11, 89); } while (!(n % 10)); return { q: "<b>" + n + " + ? = 100</b>", a: 100 - n, why: to100Explain(n) }; } },
    { zone: "🌳 Number Line Forest", id: "l1", emoji: "🐿️", title: "Add on a number line",
      lesson: "<p>To add <b>46 + 27</b>: jump the tens first, then the ones.</p>" + "J46_20_7" + "<p>46 + 20 = 66, then 66 + 7 = <b>73</b></p>",
      gen: function () { var a = rand(14, 59), b; do { b = rand(12, 38); } while (!(b % 10) || a + b > 99); var t = b - b % 10; return { q: "<b>" + a + " + " + b + " = ?</b>", a: a + b, why: jumpsSvg(a, [t, b % 10]) + "<p>" + a + " + " + t + " = " + (a + t) + ", then + " + b % 10 + " = <b>" + (a + b) + "</b></p>" }; } },
    { zone: "🌳 Number Line Forest", id: "l2", emoji: "🦉", title: "Take away on a number line",
      lesson: "<p>To work out <b>83 − 25</b>: jump back the tens, then the ones.</p>" + "J83_-20_-5" + "<p>83 − 20 = 63, then 63 − 5 = <b>58</b></p>",
      gen: function () { var a = rand(45, 99), b; do { b = rand(12, a - 12); } while (!(b % 10) || b > 49); var t = b - b % 10; return { q: "<b>" + a + " − " + b + " = ?</b>", a: a - b, why: jumpsSvg(a, [-t, -(b % 10)]) + "<p>" + a + " − " + t + " = " + (a - t) + ", then − " + b % 10 + " = <b>" + (a - b) + "</b></p>" }; } },
    { zone: "🏰 Column Castle", id: "c1", emoji: "🛡️", title: "Column adding",
      lesson: "<p>Line up the <b>H</b>undreds, <b>T</b>ens and <b>O</b>nes. Always start with the <b>ones</b>!</p>" + "CA243_125",
      gen: function () { var a, b; do { a = rand(111, 666); b = rand(111, 333); } while (a % 10 + b % 10 > 9 || Math.floor(a / 10) % 10 + Math.floor(b / 10) % 10 > 9 || a + b > 999); return { q: colAddGrid(a, b, false), a: a + b, why: colAddGrid(a, b, true) + colAddWhy(a, b) }; } },
    { zone: "🏰 Column Castle", id: "c2", emoji: "⚔️", title: "Adding with exchange",
      lesson: "<p>If a column makes <b>10 or more</b>, write the ones and <b>carry 1</b> to the next column.</p>" + "CA258_137",
      gen: function () { var a, b; do { a = rand(115, 589); b = rand(108, 389); } while (a % 10 + b % 10 < 10 || a + b > 999); return { q: colAddGrid(a, b, false), a: a + b, why: colAddGrid(a, b, true) + colAddWhy(a, b) }; } },
    { zone: "🏰 Column Castle", id: "c3", emoji: "👑", title: "Column take away",
      lesson: "<p>Line up the columns. Start with the <b>ones</b>: top number take away bottom number.</p>",
      gen: function () { var a, b; do { a = rand(345, 999); b = rand(111, a - 100); } while (a % 10 < b % 10 || Math.floor(a / 10) % 10 < Math.floor(b / 10) % 10); return { q: colSubGrid(a, b), a: a - b, why: colWorked(a, b) }; } },
    { zone: "🏰 Column Castle", id: "c4", emoji: "🐉", title: "Take away with exchange",
      lesson: "<p>If the top number is <b>smaller</b>, exchange: take 1 ten from the next column and make it 10 more ones.</p>",
      gen: function () { var g = SKILLS.colsub.gen(); var m = /(\d+) − (\d+)/.exec(g.q); return { q: colSubGrid(+m[1], +m[2]), a: g.answer, why: g.worked }; } },
    { zone: "🍰 Kitchen Cove", id: "k1", emoji: "🥛", title: "Read the jug",
      lesson: "<p>Look at where the milk comes up to. Count the marks between the numbers!</p>",
      gen: function () { var max = pick([500, 1000]), ml = rand(1, 19) * (max / 20); return { q: jugSvg(ml, max) + "<b>How many ml of milk?</b>", a: ml, why: "<p>Each small mark is " + max / 10 + " ml. The milk is at <b>" + ml + " ml</b>.</p>" }; } },
    { zone: "🍰 Kitchen Cove", id: "k2", emoji: "🥞", title: "Double the recipe",
      lesson: "<p><b>Double</b> means 2 times as much: twice the people, twice the food!</p>",
      gen: function () { var r = pick(RECIPES), it = pick(r.items); return { q: recipeCard(r) + "<b>Double it! How much " + it[0] + "?</b>", a: it[1] * 2, unit: it[2], why: "<p>" + it[1] + " + " + it[1] + " = <b>" + it[1] * 2 + (it[2] ? " " + it[2] : "") + "</b></p>" }; } },
    { zone: "🍰 Kitchen Cove", id: "k3", emoji: "🧁", title: "Half the recipe",
      lesson: "<p><b>Half</b> means split into 2 equal parts. Half of 100 is 50.</p>",
      gen: function () { var r = pick(RECIPES), it = pick(r.items); return { q: recipeCard(r) + "<b>Make half! How much " + it[0] + "?</b>", a: it[1] / 2, unit: it[2], why: "<p>" + it[1] / 2 + " + " + it[1] / 2 + " = " + it[1] + ", so half is <b>" + it[1] / 2 + (it[2] ? " " + it[2] : "") + "</b></p>" }; } },
    { zone: "🍰 Kitchen Cove", id: "k4", emoji: "👩‍🍳", title: "Cook with a grown-up", offscreen: true }
  ];
  function islandFill(html) {
    return html.replace("LINE28", to100Line(28)).replace("J46_20_7", jumpsSvg(46, [20, 7])).replace("J83_-20_-5", jumpsSvg(83, [-20, -5]))
      .replace("CA243_125", colAddGrid(243, 125, true)).replace("CA258_137", colAddGrid(258, 137, true) + colAddWhy(258, 137));
  }
  function pathState() { var p = S.prog.path || (S.prog.path = {}); p.best = p.best || {}; p.log = p.log || []; return p; }
  function islandNext() { var p = pathState(); for (var i = 0; i < ISLAND.length; i++) if (!p.best[ISLAND[i].id]) return i; return -1; }
  VIEWS.island = function () {
    var p = pathState(), nx = islandNext(), wk = goalCount("path"), zone = "";
    var h = topbar("🏝️ Maths Island", true) +
      '<div class="card"><div class="goalrow"><span><b>This week</b>: 2 stops</span><span class="gdots">' + dotsHtml(Math.min(wk, 2), 2) + "</span></div>" +
      (nx < 0 ? '<p style="margin:6px 0 0">🏆 You finished the whole island! Replay any stop to keep sharp.</p>' : "") + "</div><div class=\"island\">";
    ISLAND.forEach(function (st, i) {
      if (st.zone !== zone) { zone = st.zone; h += '<div class="zone">' + zone + "</div>"; }
      var b = p.best[st.id], locked = nx >= 0 && i > nx, now = i === nx;
      h += '<button class="stop ' + (b ? "done" : "") + (now ? " now call" : "") + (locked ? " locked" : "") + '" data-i="' + i + '"' + (locked ? " disabled" : "") + ' style="margin-left:' + [8, 30, 52, 30][i % 4] + '%">' +
        '<span class="se">' + (locked ? "🔒" : st.emoji) + '</span><span class="st"><b>' + st.title + "</b>" + (b ? "<small>" + "⭐⭐⭐".slice(0, b.stars) + "</small>" : now ? "<small>Next stop! 👉</small>" : "") + "</span></button>";
    });
    $app.innerHTML = h + "</div>";
    wireBack(function () { go("home", { weekly: true }); });
    $$(".stop[data-i]").forEach(function (b) { b.addEventListener("click", function () { go("stop", +b.getAttribute("data-i")); }); });
  };
  VIEWS.stop = function (i) {
    var st = ISLAND[i];
    if (st.offscreen) {
      var r = pick(RECIPES);
      $app.innerHTML = topbar(st.emoji + " " + st.title, true) + '<div class="card"><p>This stop happens in the <b>kitchen</b>, not on the screen! 🍳</p>' + recipeCard(r) +
        '<div class="steps" style="text-align:left"><div>⚖️ Weigh or measure each ingredient yourself.</div><div>🧮 Work out how much you need to <b>double</b> it, then to <b>half</b> it.</div><div>👩‍🍳 Cook it together (a grown-up does the hot bits!).</div></div></div>' +
        '<button class="btn block sun" id="did">We cooked together! ✓</button>';
      wireBack(function () { go("island"); });
      on("#did", "click", function () { stopDone(i, 3, 3); });
      return;
    }
    $app.innerHTML = topbar(st.emoji + " " + st.title, true) + '<div class="card"><h3>💡 How it works</h3>' + islandFill(st.lesson) + "</div>" +
      '<button class="btn block sun" id="go">Try 8 questions ▶</button>';
    wireBack(function () { go("island"); });
    on("#go", "click", function () { var qs = []; for (var k = 0; k < 8; k++) qs.push(st.gen()); go("stopQ", { i: i, qs: qs, n: 0, score: 0 }); });
  };
  VIEWS.stopQ = function (o) {
    var st = ISLAND[o.i], q = o.qs[o.n];
    $app.innerHTML = topbar(st.emoji + " " + st.title + " · " + (o.n + 1) + "/8", true) + '<div class="progressbar"><div style="width:' + o.n / 8 * 100 + '%"></div></div>' +
      '<div class="card center"><div class="stopq">' + q.q + "</div>" +
      '<div class="row" style="justify-content:center;align-items:center"><input id="ans" class="spellinput" style="max-width:180px" inputmode="numeric" autocomplete="off" placeholder="?">' + (q.unit ? '<b style="font-size:22px">' + q.unit + "</b>" : "") + "</div>" +
      '<div style="height:12px"></div><button class="btn block" id="ok">Check ✓</button><div id="fb"></div></div>';
    wireBack(function () { go("island"); });
    focusSoon("#ans");
    var check = function () {
      var v = $("#ans").value.trim(); if (!v) return;
      var ok = +v === q.a; if (ok) o.score++;
      $("#ans").disabled = true; $("#ok").remove();
      $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '" style="text-align:left">' + (ok ? "Yes! ⭐ " : "Not quite. The answer is <b>" + q.a + (q.unit ? " " + q.unit : "") + "</b>.") + (ok ? "" : q.why) + "</div>" +
        '<button class="btn block" id="next">' + (o.n < 7 ? "Next →" : "See my score") + "</button>";
      on("#next", "click", function () { if (o.n < 7) { o.n++; return go("stopQ", o); } stopDone(o.i, o.score, 8); });
    };
    on("#ok", "click", check);
    on("#ans", "keydown", function (e) { if (e.key === "Enter") check(); });
  };
  function stopDone(i, score, total) {
    var st = ISLAND[i], p = pathState(), pass = score >= Math.ceil(total * 0.75), stars = total === 3 ? 3 : score >= 8 ? 3 : score >= 7 ? 2 : pass ? 1 : 0;
    p.log.push({ id: st.id, date: today(), score: score, total: total, pass: pass });
    if (pass && (!p.best[st.id] || p.best[st.id].stars < stars)) p.best[st.id] = { stars: stars, date: today() };
    if (pass) S.prog.stars = (S.prog.stars || 0) + 3;
    save(true);
    var wk = goalCount("path"), nx = islandNext();
    $app.innerHTML = topbar(pass ? "Stop complete! 🏝️" : "Nearly!", false) + '<div class="card center"><div class="celebrate">' + (pass ? st.emoji : "💪") + "</div>" +
      (total === 3 ? "<h2>Yum! Well done, chef! 👩‍🍳</h2>" : '<div class="score">' + score + " / " + total + "</div>") +
      (pass ? '<p class="big2">' + "⭐⭐⭐".slice(0, stars) + "</p><p>" + (nx >= 0 && nx > i ? "Next stop unlocked: <b>" + ISLAND[nx].title + "</b> " + ISLAND[nx].emoji : "") + "</p>" : "<p>Get 6 or more to pass. Have another go!</p>") + "</div>" +
      '<div class="card"><div class="goalrow"><span>🏝️ This week</span><span class="gdots">' + dotsHtml(Math.min(wk, 2), 2) + "</span></div></div>" +
      '<button class="btn block sun" id="map">Back to the map 🗺️</button><div style="height:10px"></div><button class="btn block ghost" id="hm">Home</button>';
    on("#map", "click", function () { go("island"); });
    on("#hm", "click", function () { go("home", { weekly: true }); });
  }

  // ---------- reading: 20 minutes a day ----------
  var GENRES = [
    { id: "story", e: "🧚", name: "Story", info: "Fiction: a made-up story." },
    { id: "fact", e: "🔬", name: "Fact book", info: "Non-fiction: true facts about real things." },
    { id: "poem", e: "🎵", name: "Poems", info: "Poems play with rhythm, rhyme and beautiful words." },
    { id: "news", e: "📰", name: "News or magazine", info: "Articles tell you true things happening in the world." },
    { id: "mystery", e: "🔍", name: "Mystery", info: "A made-up story with a puzzle or secret to solve." },
    { id: "history", e: "🏰", name: "Historical story", info: "A made-up story set in the real past." }
  ];
  var FICTION_Q = ["What do you think will happen next?", "How do you think the main character is feeling? Why?", "Which character do you like best, and why?", "What was the most exciting part today, and why?"];
  var FACT_Q = ["What is one fact you learned today?", "What was the most surprising thing you read?", "What would you like to find out more about, and why?"];
  var POEM_Q = ["What picture did the poem make in your head?", "Which words in the poem did you like best, and why?"];
  function readState() { var r = S.prog.reading || (S.prog.reading = {}); r.log = r.log || []; return r; }
  function genre(id) { return GENRES.find(function (g) { return g.id === id; }) || GENRES[0]; }
  VIEWS.reading = function () {
    var r = readState(), dt = S.prog.days[today()] || {}, wk = goalCount("read"), seen = {};
    r.log.forEach(function (e) { seen[e.genre] = 1; });
    $app.innerHTML = topbar("📚 Reading time", true) +
      '<div class="card center"><div style="font-size:46px">📖</div><h2 style="margin:4px 0">Read for 20 minutes every day</h2>' +
      (dt.read ? '<p class="big2">✓ You read today! Well done!</p>' : '<p class="muted">' + (dt.readMins ? dt.readMins + " minutes so far today. " : "") + "Read a real book. The app is just your timer!</p>") +
      '<button class="btn block sun lg" id="go">' + (dt.read ? "Read some more ▶" : "Start reading ▶") + "</button></div>" +
      '<div class="card"><div class="goalrow"><span><b>This week</b>: 5 days</span><span class="gdots">' + dotsHtml(Math.min(wk, 5), 5) + "</span></div></div>" +
      '<div class="card"><h3>🛂 Reading passport</h3><p class="muted" style="margin-top:0">Collect a stamp for each kind of reading!</p><div class="passport">' +
      GENRES.map(function (g) { return '<div class="stamp ' + (seen[g.id] ? "on" : "") + '"><span>' + g.e + "</span><b>" + g.name + "</b><small>" + g.info + "</small></div>"; }).join("") + "</div></div>" +
      '<button class="tile" id="quiz"><div class="emoji bg-sun">📸</div><div><div class="t">Finished a book?</div><div class="s">Take a photo and answer 10 questions</div></div></button>' +
      (r.log.length ? '<div class="card"><h3>📝 My reading log</h3>' + r.log.slice(-5).reverse().map(function (e) { return '<div class="logrow">' + genre(e.genre).e + " <b>" + esc(e.title || "My book") + '</b> <small class="muted">' + niceDate(e.date) + " · " + e.mins + " min</small></div>"; }).join("") + "</div>" : "");
    wireBack(function () { go("home", { weekly: true }); });
    on("#go", "click", function () { go("readSetup"); });
    on("#quiz", "click", function () { go("book"); });
  };
  VIEWS.readSetup = function () {
    var r = readState(), last = r.log[r.log.length - 1] || {}, sel = last.genre || "";
    $app.innerHTML = topbar("📚 What are you reading?", true) +
      '<div class="card"><label>Book title</label><input id="title" maxlength="60" value="' + esc(last.title || "") + '" placeholder="e.g. The Iron Man">' +
      '<label style="margin-top:12px">What kind of book is it?</label><div class="genres">' +
      GENRES.map(function (g) { return '<button class="genre' + (g.id === sel ? " on" : "") + '" data-g="' + g.id + '"><span>' + g.e + "</span>" + g.name + "</button>"; }).join("") + '</div><p class="muted" id="ginfo" style="min-height:22px">' + (sel ? genre(sel).info : "") + "</p></div>" +
      '<button class="btn block sun lg" id="go">Start my 20 minute timer ⏱️</button><div style="height:10px"></div><button class="btn block ghost" id="already">I already read for 20 minutes today</button>';
    wireBack(function () { go("reading"); });
    $$(".genre").forEach(function (b) { b.addEventListener("click", function () { sel = b.getAttribute("data-g"); $$(".genre").forEach(function (x) { x.classList.toggle("on", x === b); }); $("#ginfo").textContent = genre(sel).info; }); });
    var start = function (mins) {
      if (!sel) { toast("Pick what kind of book it is"); return; }
      var o = { title: $("#title").value.trim().slice(0, 60), genre: sel };
      if (mins) { o.mins = mins; return go("readThink", o); }
      go("readTimer", o);
    };
    on("#go", "click", function () { start(0); });
    on("#already", "click", function () { start(20); });
  };
  VIEWS.readTimer = function (o) {
    var total = 20 * 60, used = 0, runStart = Date.now(), paused = false, timer = null;
    $app.innerHTML = '<div class="readtimer"><div class="bookanim">📖</div><h2>Read your book!</h2><p class="muted">Put the screen down. I\'ll say when 20 minutes are up.</p>' +
      '<div class="bigtimer" id="tm">20:00</div><div class="row"><button class="btn ghost lg" id="pause" style="flex:1">Pause ⏸️</button><button class="btn ghost lg" id="stop" style="flex:1">Finish ✓</button></div></div>';
    function elapsed() { return used + (paused ? 0 : (Date.now() - runStart) / 1000); }
    function tick() {
      var el = $("#tm"); if (!el) return clearInterval(timer);
      var left = Math.max(0, total - elapsed());
      el.textContent = fmtSecs(left);
      if (left <= 0) { clearInterval(timer); speak("Time's up! Brilliant reading!", 0.95); done(20); }
    }
    function done(mins) { clearInterval(timer); o.mins = mins; go("readThink", o); }
    timer = setInterval(tick, 500);
    on("#pause", "click", function () {
      if (paused) { paused = false; runStart = Date.now(); $("#pause").textContent = "Pause ⏸️"; }
      else { used = elapsed(); paused = true; $("#pause").textContent = "Keep reading ▶"; }
    });
    on("#stop", "click", function () {
      var m = Math.floor(elapsed() / 60);
      if (m < 20 && !confirm("You've read for " + m + " minutes. Finish now?")) return;
      done(m);
    });
  };
  function sentenceChecks(t) {
    t = t.trim();
    return { cap: /^[A-Z]/.test(t), stop: /[.!?]$/.test(t), join: /\b(because|so|and|but)\b/i.test(t) };
  }
  VIEWS.readThink = function (o) {
    var r = readState(), g = o.genre, word = r.log.length % 2 === 1;
    var qs = g === "fact" || g === "news" ? FACT_Q : g === "poem" ? POEM_Q : FICTION_Q, q = qs[r.log.length % qs.length];
    var h = topbar("🤔 Thinking time", false) + '<div class="card center"><p class="big2">⏱️ ' + o.mins + " minutes of reading! ⭐</p></div>";
    if (word) {
      h += '<div class="card"><h3>🕵️ Word detective</h3><p>Find a word in your book you didn\'t know. Look it up in a <b>dictionary</b> (or ask a grown-up).</p>' +
        '<label>My new word</label><input id="w1" maxlength="30"><label style="margin-top:10px">What it means</label><input id="w2" maxlength="120"></div>';
    } else {
      h += '<div class="card"><h3>💭 ' + esc(q) + "</h3><p class=\"muted\">Write a sentence. Try to use <b>because</b>, <b>so</b> or <b>and</b>.</p>" +
        '<textarea id="ans" rows="3" placeholder="I think … because …"></textarea><div class="checks" id="checks"></div></div>';
    }
    h += '<button class="btn block sun" id="save">Save ✓</button><div style="height:10px"></div><button class="btn block ghost" id="told">I told a grown-up instead 🗣️</button>';
    $app.innerHTML = h;
    var paint = function () {
      var c = sentenceChecks($("#ans").value);
      $("#checks").innerHTML = [[c.cap, "Capital letter"], [c.stop, "Full stop"], [c.join, "because / so / and"]].map(function (x) { return '<span class="ck ' + (x[0] ? "on" : "") + '">' + (x[0] ? "✓ " : "○ ") + x[1] + "</span>"; }).join("");
    };
    if (!word) { on("#ans", "input", paint); paint(); }
    function finish(entry) {
      entry.date = today(); entry.title = o.title; entry.genre = g; entry.mins = o.mins;
      r.log.push(entry); if (r.log.length > 120) r.log.shift();
      var d = dayRec(); d.readMins = (d.readMins || 0) + o.mins; if (d.readMins >= 20) d.read = true;
      S.prog.stars = (S.prog.stars || 0) + 3 + (entry.badges || 0);
      save(true);
      var wk = goalCount("read");
      $app.innerHTML = topbar("Reading done! 📚", false) + '<div class="card center"><div class="celebrate">📚</div><h2>Super reader!</h2><p>' + genre(g).e + " " + genre(g).name + " stamp in your passport! 🛂</p>" + (dayGoalsMet() && !dayEgg().hatched ? '<p class="big2">🥚 Today\'s egg is ready to hatch!</p>' : "") + "</div>" +
        '<div class="card"><div class="goalrow"><span>📚 This week</span><span class="gdots">' + dotsHtml(Math.min(wk, 5), 5) + "</span></div></div>" +
        '<button class="btn block sun" id="hm">Home</button>';
      on("#hm", "click", function () { go("home", { weekly: true }); });
    }
    on("#told", "click", function () { finish({ q: word ? "Word detective" : q, a: "(told a grown-up)" }); });
    on("#save", "click", function () {
      if (word) {
        var w1 = $("#w1").value.trim(), w2 = $("#w2").value.trim();
        if (!w1) return toast("Write your new word, or tap 'I told a grown-up'");
        return finish({ q: "Word detective", a: w1 + (w2 ? ": " + w2 : "") });
      }
      var t = $("#ans").value.trim(); if (!t) return toast("Write a sentence, or tap 'I told a grown-up'");
      var c = sentenceChecks(t);
      if ((!c.cap || !c.stop) && !o.nudged) { o.nudged = true; return toast("Check: capital letter at the start and full stop at the end! Then tap Save."); }
      finish({ q: q, a: t, badges: (c.cap ? 1 : 0) + (c.stop ? 1 : 0) + (c.join ? 1 : 0) });
    });
  };

  // ---------- screen time: 45 minutes a day with regular breaks ----------
  var SCREEN = { lastAct: Date.now(), idle: 0, since: 0, saved: 0, warned: "" };
  var NO_COUNT = { screenBreak: 1, screenDone: 1, readTimer: 1, hwBreak: 1 };
  var NO_GATE = { screenBreak: 1, screenDone: 1, readTimer: 1 };
  var WEEKLY_VIEWS = { spellStart: 1, spellDone: 1, trickyStart: 1, numbers: 1, book: 1, tt: 1, ttFamily: 1, ttRun: 1, island: 1, stop: 1, stopQ: 1, reading: 1, readSetup: 1, readTimer: 1, readThink: 1, weekHatch: 1 };
  // Days a grown-up has switched screen time off (no limit, no breaks), from homework.js
  function screenOff() { return (window.SCREEN_TIME_OFF || []).indexOf(today()) >= 0; }
  function screenSet() { var s = (S.prog && S.prog.settings) || {}; return { limit: s.screenLimit || 45, every: s.breakEvery || 15 }; }
  function screenUsed() { var r = S.prog && S.prog.days[today()]; return Math.floor(((r && r.screen) || 0) / 60); }
  ["pointerdown", "keydown", "touchstart"].forEach(function (ev) { document.addEventListener(ev, function () { SCREEN.lastAct = Date.now(); }, true); });
  setInterval(function () {
    if (S.role !== "child" || !S.prog || screenOff()) return;
    var active = document.visibilityState === "visible" && Date.now() - SCREEN.lastAct < 90000;
    if (!active || NO_COUNT[S.view]) { SCREEN.idle += 5; if (SCREEN.idle >= 300) SCREEN.since = 0; return; }
    SCREEN.idle = 0;
    var d = dayRec(); d.screen = (d.screen || 0) + 5; SCREEN.since += 5;
    if (Date.now() - SCREEN.saved > 60000) { SCREEN.saved = Date.now(); save(); }
    if (S.view === "home" && S.breakDue) go("home");
  }, 5000);
  function screenGate(view) {
    if (S.role !== "child" || !S.prog || NO_GATE[view] || !VIEWS[view]) return null;
    if (screenOff()) { S.breakDue = false; lsSet("ssg_break_until", null); return null; }
    if (+(lsGet("ssg_break_until") || 0) > Date.now()) return "screenBreak";
    if (S.breakDue) { S.breakDue = false; lsSet("ssg_break_until", String(Date.now() + 5 * 60000)); return "screenBreak"; }
    return null;
  }
  VIEWS.screenBreak = function (o) {
    var until = +(lsGet("ssg_break_until") || 0), timer = null;
    var ideas = ["🧃 Have a drink of water", "🤸 Do 10 star jumps", "🍎 Have a healthy snack", "🧘 Stretch up to the sky", "🪟 Look out of the window", "💃 Have a little dance"];
    $app.innerHTML = '<div class="readtimer"><div class="bookanim">🌈</div><h2>Break time!</h2><p>You finished a piece of work. Brilliant! Rest your eyes and move your body for 5 minutes.</p><p class="muted">After your break you can play games for 5 minutes 🎮</p>' +
      '<div class="bigtimer" id="tm">5:00</div><div class="steps" style="text-align:left">' + shuffle(ideas).slice(0, 3).map(function (x) { return "<div>" + x + "</div>"; }).join("") + '</div><div id="bk"></div></div>';
    speak("Break time! Rest your eyes and move your body.", 0.95);
    function tick() {
      var el = $("#tm"); if (!el) return clearInterval(timer);
      var left = Math.max(0, (until - Date.now()) / 1000);
      el.textContent = fmtSecs(left);
      if (left <= 0) {
        clearInterval(timer); lsSet("ssg_break_until", null); SCREEN.since = 0;
        el.textContent = "Ready! ⏰";
        $("#bk").innerHTML = '<button class="btn block sun lg" id="back2">I\'m back! ▶</button>';
        on("#back2", "click", function () { o && o.view ? go(o.view, o.arg) : go("home"); });
      }
    }
    timer = setInterval(tick, 500); tick();
  };
  VIEWS.screenDone = function () {
    var set = screenSet();
    $app.innerHTML = '<div class="readtimer"><div class="bookanim">🌙</div><h2>That\'s your screen time for today!</h2><p>You\'ve used your ' + set.limit + ' minutes. Brilliant work, ' + esc(S.child.name) + "!</p>" +
      '<p class="muted">Time to play, read a book or help in the kitchen. See you tomorrow! 👋</p>' +
      '<button class="btn block sun lg" id="read">📚 Reading timer</button><div style="height:10px"></div><button class="btn block ghost" id="out">Sign out</button>' +
      '<p class="muted" style="margin-top:14px;font-size:13px">Grown-ups: you can change the daily limit in the parent area.</p></div>';
    on("#read", "click", function () { go("reading"); });
    on("#out", "click", function () { signOut(); });
  };
  function screenMeter() {
    if (screenOff()) return '<div class="screenmeter"><span>⏱️ No screen timer today</span></div>';
    var set = screenSet(), used = Math.min(screenUsed(), set.limit);
    return '<div class="screenmeter"><span>⏱️ ' + used + " of " + set.limit + ' min today</span><div class="sm"><div style="width:' + used / set.limit * 100 + '%"></div></div></div>';
  }

  // ----- homework egg, pets and Pet Catch game -----
  var PETS = [
    { id: "dragon", name: "baby dragon", body: "#5cc48a", belly: "#d8f5c4", spot: "#3e9e69" },
    { id: "chick", name: "fluffy chick", body: "#ffd84d", belly: "#fff3b8", spot: "#f0b400" },
    { id: "dino", name: "little dino", body: "#4ea8de", belly: "#d5ecfa", spot: "#2f7fb3" },
    { id: "owl", name: "baby owl", body: "#b98a5e", belly: "#f1dfc6", spot: "#8a6038" },
    { id: "penguin", name: "baby penguin", body: "#3d4a5c", belly: "#ffffff", spot: "#9fb4c7" },
    { id: "unicorn", name: "baby unicorn", body: "#f3c6e8", belly: "#fff0fa", spot: "#d987c4" }
  ];
  function petFor(hwId) {
    var h = 0; for (var i = 0; i < hwId.length; i++) h = (h * 31 + hwId.charCodeAt(i)) >>> 0;
    return PETS[h % PETS.length];
  }
  function petById(id) { return PETS.find(function (p) { return p.id === id; }) || PETS[0]; }
  function creatureSvg(pet, size) {
    var b = pet.body, be = pet.belly, s = '<svg viewBox="0 0 100 100" width="' + (size || 100) + '" height="' + (size || 100) + '" xmlns="http://www.w3.org/2000/svg">';
    if (pet.id === "dragon") s += '<path d="M22 52 Q2 36 8 62 Q16 60 24 66 Z" fill="' + pet.spot + '"/><path d="M78 52 Q98 36 92 62 Q84 60 76 66 Z" fill="' + pet.spot + '"/>';
    if (pet.id === "penguin") s += '<ellipse cx="20" cy="62" rx="7" ry="16" fill="' + b + '" transform="rotate(20 20 62)"/><ellipse cx="80" cy="62" rx="7" ry="16" fill="' + b + '" transform="rotate(-20 80 62)"/>';
    if (pet.id === "chick" || pet.id === "owl") s += '<ellipse cx="22" cy="62" rx="8" ry="13" fill="' + pet.spot + '" transform="rotate(25 22 62)"/><ellipse cx="78" cy="62" rx="8" ry="13" fill="' + pet.spot + '" transform="rotate(-25 78 62)"/>';
    if (pet.id === "dino") s += '<path d="M38 28 L44 16 L50 27 L56 15 L62 28 Z" fill="' + pet.spot + '"/>';
    if (pet.id === "owl") s += '<path d="M28 34 L30 18 L42 30 Z M72 34 L70 18 L58 30 Z" fill="' + pet.spot + '"/>';
    if (pet.id === "dragon") s += '<path d="M36 30 L38 16 L45 28 Z M64 30 L62 16 L55 28 Z" fill="#ffd84d"/>';
    if (pet.id === "unicorn") s += '<path d="M46 28 L50 6 L54 28 Z" fill="#ffd84d" stroke="#e0b400" stroke-width="1"/><path d="M30 34 Q24 24 36 28 Z M70 34 Q76 24 64 28 Z" fill="' + pet.spot + '"/>';
    if (pet.id === "chick") s += '<path d="M46 24 Q50 12 54 24 Q58 14 58 26 Z" fill="' + pet.spot + '"/>';
    s += '<ellipse cx="50" cy="58" rx="30" ry="32" fill="' + b + '"/><ellipse cx="50" cy="66" rx="19" ry="21" fill="' + be + '"/>';
    s += '<circle cx="40" cy="48" r="' + (pet.id === "owl" ? 10 : 8) + '" fill="#fff"/><circle cx="60" cy="48" r="' + (pet.id === "owl" ? 10 : 8) + '" fill="#fff"/>';
    s += '<circle cx="41" cy="49" r="4.5" fill="#23303b"/><circle cx="61" cy="49" r="4.5" fill="#23303b"/><circle cx="42.5" cy="47" r="1.6" fill="#fff"/><circle cx="62.5" cy="47" r="1.6" fill="#fff"/>';
    s += '<ellipse cx="31" cy="60" rx="5" ry="3" fill="#ff9aa8" opacity=".7"/><ellipse cx="69" cy="60" rx="5" ry="3" fill="#ff9aa8" opacity=".7"/>';
    if (pet.id === "chick" || pet.id === "owl" || pet.id === "penguin") s += '<path d="M45 57 L55 57 L50 64 Z" fill="#ff9a3c"/>';
    else s += '<path d="M44 59 Q50 65 56 59" stroke="#23303b" stroke-width="2.2" fill="none" stroke-linecap="round"/>';
    s += '<ellipse cx="39" cy="90" rx="8" ry="4" fill="#ff9a3c"/><ellipse cx="61" cy="90" rx="8" ry="4" fill="#ff9a3c"/></svg>';
    return s;
  }
  function eggSvg(pet, stage, total) {
    var cracks = "";
    if (stage >= Math.ceil(total / 2)) cracks += '<path d="M30 60 L38 54 L44 62 L52 54" fill="none" stroke="#8a7a66" stroke-width="2.4" stroke-linejoin="round"/>';
    if (stage >= total - 1) cracks += '<path d="M52 54 L60 62 L66 52 L74 58" fill="none" stroke="#8a7a66" stroke-width="2.4" stroke-linejoin="round"/><path d="M44 62 L42 74 L50 80" fill="none" stroke="#8a7a66" stroke-width="2" stroke-linejoin="round"/>';
    if (stage >= total) cracks += '<path d="M60 62 L62 76 L56 86" fill="none" stroke="#8a7a66" stroke-width="2" stroke-linejoin="round"/>';
    return '<svg viewBox="0 0 100 120" class="egg" role="img" aria-label="An egg">' +
      '<ellipse cx="50" cy="114" rx="34" ry="5" fill="#000" opacity=".08"/>' +
      '<path d="M50 6 C78 6 92 50 92 74 C92 100 72 114 50 114 C28 114 8 100 8 74 C8 50 22 6 50 6Z" fill="#fffaf0" stroke="#e8dcc6" stroke-width="2"/>' +
      '<circle cx="34" cy="38" r="7" fill="' + pet.body + '"/><circle cx="64" cy="30" r="5" fill="' + pet.spot + '"/><circle cx="70" cy="84" r="9" fill="' + pet.body + '"/><circle cx="28" cy="92" r="5" fill="' + pet.spot + '"/><circle cx="56" cy="98" r="4" fill="' + pet.body + '"/>' +
      '<path d="M30 22 Q36 14 44 12" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".9"/>' + cracks + "</svg>";
  }
  function eggCard(hw, st, d, n) {
    var pet = petFor(hw.id), info = st.pet;
    if (info && info.hatched) {
      return '<div class="card center eggcard hatched"><div class="petbox">' + creatureSvg(pet, 130) + '</div><h2>' + esc(info.name || "My pet") + "</h2>" +
        '<p class="muted">Your ' + pet.name + " hatched because you finished all your homework! 🎉</p>" +
        '<button class="btn block sun" id="play">Play Pet Catch 🎮</button></div>';
    }
    var scale = (0.55 + 0.45 * d / n).toFixed(2);
    if (d === n) return '<div class="card center eggcard"><div class="eggbox wobble" style="--s:1">' + eggSvg(pet, d, n) + '</div><h2>Your egg is ready to hatch!</h2><button class="btn block sun" id="hatch">Hatch my egg 🐣</button></div>';
    return '<div class="card eggcard compact"><div class="eggbox ' + (d >= n - 1 ? "wobble" : "") + '" style="--s:' + scale + '">' + eggSvg(pet, d, n) + "</div>" +
      "<div><b>Your egg is growing!</b><br>" + (n - d === 1 ? "Just <b>1</b> more job and it will hatch! 👀" : "Finish <b>" + (n - d) + "</b> more jobs on paper to hatch it.") +
      '<div class="eggdots">' + Array.apply(null, Array(n)).map(function (_, i) { return '<span class="' + (i < d ? "on" : "") + '"></span>'; }).join("") + "</div></div></div>";
  }
  VIEWS.hatch = function (hwId) {
    var hw = hwById(hwId), st = hwState(hwId), pet = petFor(hwId), n = hwMissions(hw).length, taps = 0;
    function renderEgg() {
      $app.innerHTML = topbar("Hatching! 🐣", true) +
        '<div class="card center"><p class="muted">Tap the egg to help it hatch!</p><button class="eggtap ' + (taps ? "shake" : "") + '" id="egg" aria-label="Tap the egg">' + eggSvg(pet, n + taps, n) + "</button>" +
        '<div class="eggdots big">' + [0, 1, 2].map(function (i) { return '<span class="' + (i < taps ? "on" : "") + '"></span>'; }).join("") + "</div></div>";
      wireBack(function () { go("hwHub", hwId); });
      on("#egg", "click", function () {
        taps++;
        if (taps < 3) return renderEgg();
        reveal();
      });
    }
    function reveal() {
      $app.innerHTML = topbar("Hatched! 🎉", false) +
        '<div class="card center"><div class="confetti">🎉 ✨ ⭐ ✨ 🎉</div><div class="petbox pop">' + creatureSvg(pet, 160) + "</div>" +
        "<h2>It's a " + pet.name + "!</h2><p>What will you call your new pet?</p>" +
        '<input id="pname" maxlength="16" placeholder="Pet\'s name" style="text-align:center">' +
        '<div style="height:12px"></div><button class="btn block sun" id="save">That\'s its name! ✓</button></div>';
      speak("Hooray! It's a " + pet.name + "!", 0.95);
      setTimeout(function () { var i = $("#pname"); if (i) i.focus(); }, 300);
      on("#save", "click", function () {
        var nm = $("#pname").value.trim().slice(0, 16) || "Sparkle";
        st.pet = { kind: pet.id, name: nm, hatched: today() };
        S.prog.stars = (S.prog.stars || 0) + 10;
        save(true);
        go("hwAllDone", hwId);
      });
    }
    renderEgg();
  };
  VIEWS.hwBreak = function (hwId) {
    var left = 5 * 60, timer = null;
    var ideas = ["🧃 Have a drink of water", "🤸 Do 10 star jumps", "🍎 Eat a healthy snack", "🧘 Stretch up to the sky", "🐱 Say hello to someone at home"];
    $app.innerHTML = topbar("Break time ☕", true) +
      '<div class="card center"><div class="celebrate">☕</div><h2>Have a 5 minute break!</h2><div class="bigtimer" id="tm">5:00</div>' +
      '<div class="steps" style="text-align:left">' + shuffle(ideas).slice(0, 3).map(function (x) { return "<div>" + x + "</div>"; }).join("") + "</div>" +
      '<div style="height:12px"></div><button class="btn block" id="back2">I\'m ready for the next job →</button></div>';
    function stop() { if (timer) clearInterval(timer); timer = null; }
    timer = setInterval(function () {
      var el = $("#tm"); if (!el) return stop();
      left--; el.textContent = Math.floor(left / 60) + ":" + ("0" + left % 60).slice(-2);
      if (left <= 0) { stop(); SCREEN.since = 0; el.textContent = "Time's up! ⏰"; speak("Break over! Ready for your next job?", 0.95); }
    }, 1000);
    wireBack(function () { stop(); go("hwHub", hwId); });
    on("#back2", "click", function () { stop(); go("hwHub", hwId); });
  };
  VIEWS.hwAllDone = function (hwId) {
    var hw = hwById(hwId), p = hwState(hwId).pet || {}, pet = petById(p.kind);
    $app.innerHTML = topbar("Homework done! 🎉", false) +
      '<div class="card center"><div class="confetti">🎉 ✨ ⭐ ✨ 🎉</div><div class="petbox">' + creatureSvg(pet, 120) + "</div>" +
      "<h2>" + esc(p.name || "Your pet") + " is in your album!</h2><p><b>" + esc(hw.title) + "</b> is all done. It's in your ✅ Done list now.</p></div>" +
      '<div class="card center"><h2>Do you want to do your weekly practice now?</h2><p class="muted">Spellings, tricky words, book quiz and number families.</p>' +
      '<button class="btn block sun" id="yes">Yes, let\'s go! 🌟</button><div style="height:10px"></div>' +
      '<button class="btn block ghost" id="play">Play with ' + esc(p.name || "my pet") + ' first 🎮</button><div style="height:10px"></div>' +
      '<button class="btn block ghost" id="no">Not now</button></div>';
    speak("Do you want to do your weekly practice now?", 0.95);
    on("#yes", "click", function () { go("home", { weekly: true }); });
    on("#no", "click", function () { go("home"); });
    on("#play", "click", function () { go("arcade", { pet: pet.id, name: p.name || "My pet" }); });
  };
  VIEWS.album = function () {
    var pets = myPets(), waiting = homeworkToDo();
    $app.innerHTML = topbar("🐣 My pet album", true) +
      '<p class="center muted" style="margin:-6px 0 12px">Hatch a pet every day: do your spellings, times tables and reading! Homework weeks hatch pets too.</p>' +
      '<div class="album">' + pets.map(function (p, i) {
        var hw = hwById(p.hw);
        return '<button class="albumcard" data-i="' + i + '">' + creatureSvg(petById(p.kind), 84) + "<b>" + esc(p.name) + "</b><small>" + esc(petById(p.kind).name) + "<br>" + esc(hw ? hw.title : "Daily egg · " + niceDate(p.day)) + "</small></button>";
      }).join("") + waiting.map(function (hw) {
        var d = hwDoneCount(hw, (S.prog.hw || {})[hw.id]), n = hwMissions(hw).length;
        return '<div class="albumcard egg">' + eggSvg(petFor(hw.id), d, n) + "<b>?</b><small>" + d + " of " + n + " jobs<br>" + esc(hw.title) + "</small></div>";
      }).join("") + (dayEgg().hatched ? "" : '<div class="albumcard egg">' + eggSvg(petFor("day-" + today()), DAILY.filter(function (g) { return dailyDone(g.k); }).length, DAILY.length) + "<b>?</b><small>Today's egg<br>" + DAILY.filter(function (g) { return dailyDone(g.k); }).length + " of 3 done</small></div>") + "</div>" +
      (pets.length ? '<p class="muted center">Tap a pet to play games with it 🎮</p>' : "");
    wireBack(function () { go("home"); });
    $$(".albumcard[data-i]").forEach(function (b) {
      b.addEventListener("click", function () { var p = pets[+b.getAttribute("data-i")]; go("arcade", { pet: p.kind, name: p.name }); });
    });
  };
  function myPets() {
    var out = [];
    (window.HOMEWORK || []).forEach(function (hw) { var st = (S.prog.hw || {})[hw.id]; if (st && st.pet && st.pet.hatched) out.push({ hw: hw.id, kind: st.pet.kind, name: st.pet.name, when: st.pet.hatched }); });
    Object.keys(S.prog.dayEggs || {}).forEach(function (d) { var e = S.prog.dayEggs[d]; if (e.hatched) out.push({ day: d, kind: e.kind, name: e.name, when: e.hatched }); });
    return out.sort(function (a, b) { return a.when < b.when ? 1 : -1; });
  }
  function petsStrip() {
    var pets = myPets();
    if (!pets.length) return "";
    return '<div class="card"><h3>🐾 My pets</h3><div class="petstrip">' + pets.map(function (p, i) {
      return '<button class="petchip" data-i="' + i + '">' + creatureSvg(petById(p.kind), 56) + "<span>" + esc(p.name) + "</span></button>";
    }).join("") + '</div><p class="muted" style="margin-top:6px">Tap a pet to play Pet Catch.</p></div>';
  }
  function wirePetsStrip() {
    var pets = myPets();
    $$(".petchip").forEach(function (b) {
      b.addEventListener("click", function () { var p = pets[+b.getAttribute("data-i")]; go("petGame", { pet: p.kind, name: p.name, back: function () { go("home"); } }); });
    });
  }

  VIEWS.petGame = function (o) {
    var pet = petById(o.pet);
    $app.innerHTML = topbar("Pet Catch 🎮", true) +
      '<div class="gamehud"><span id="score">⭐ 0</span><span id="lives">❤️❤️❤️</span><span class="muted">Best ' + (S.prog.petBest || 0) + "</span></div>" +
      '<div class="gamewrap"><canvas id="cv"></canvas><div class="gameover" id="ov"><div class="petbox">' + creatureSvg(pet, 96) + "</div><h2>Help " + esc(o.name) + " catch the treats!</h2>" +
      '<p>⭐ = 1 point &nbsp; 🍓 = 2 points &nbsp; 💎 = 5 points<br>Dodge the 🪨 rocks!</p><p class="muted">Drag or tap left and right. Arrow keys work too.</p><button class="btn sun" id="start">Start! ▶</button></div></div>';
    wireBack(function () { stop(); o.back(); });
    var cv = $("#cv"), wrap = cv.parentNode, ctx2 = cv.getContext("2d");
    var W = wrap.clientWidth, H = Math.min(520, Math.max(380, window.innerHeight - 190)), dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px"; ctx2.scale(dpr, dpr);
    var img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(creatureSvg(pet, 100));
    var PW = 70, px = W / 2, target = W / 2, items = [], score = 0, lives = 3, running = false, t0 = 0, lastSpawn = 0, raf = null, flash = 0;
    var KINDS = [["⭐", 1, 52], ["🍓", 2, 24], ["💎", 5, 6], ["🪨", -1, 18]];
    function pickKind() { var r = Math.random() * 100, acc = 0; for (var i = 0; i < KINDS.length; i++) { acc += KINDS[i][2]; if (r < acc) return KINDS[i]; } return KINDS[0]; }
    function stop() { running = false; if (raf) cancelAnimationFrame(raf); document.removeEventListener("keydown", onKey); }
    function onKey(e) {
      if (!document.body.contains(cv)) return stop();
      if (e.key === "ArrowLeft") { target = Math.max(PW / 2, target - 40); e.preventDefault(); }
      if (e.key === "ArrowRight") { target = Math.min(W - PW / 2, target + 40); e.preventDefault(); }
    }
    document.addEventListener("keydown", onKey);
    function setTarget(e) { var r = cv.getBoundingClientRect(); target = Math.max(PW / 2, Math.min(W - PW / 2, e.clientX - r.left)); }
    cv.addEventListener("pointerdown", function (e) { setTarget(e); });
    cv.addEventListener("pointermove", function (e) { if (e.buttons || e.pointerType === "touch") setTarget(e); });
    cv.style.touchAction = "none";
    function hud() { $("#score").textContent = "⭐ " + score; $("#lives").textContent = "❤️".repeat(lives) + "🤍".repeat(3 - lives); }
    function draw(ts) {
      ctx2.clearRect(0, 0, W, H);
      var g = ctx2.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#ddeefa"); g.addColorStop(1, "#fff8ec");
      ctx2.fillStyle = g; ctx2.fillRect(0, 0, W, H);
      ctx2.fillStyle = "#bfe3b4"; ctx2.fillRect(0, H - 22, W, 22);
      ctx2.font = "30px sans-serif"; ctx2.textAlign = "center"; ctx2.textBaseline = "middle";
      items.forEach(function (it) { ctx2.fillText(it.k[0], it.x, it.y); });
      if (flash > 0) { ctx2.globalAlpha = 0.5; }
      if (img.complete) ctx2.drawImage(img, px - PW / 2, H - 22 - PW + 6, PW, PW);
      ctx2.globalAlpha = 1;
    }
    function frame(ts) {
      if (!running) return;
      if (!document.body.contains(cv)) return stop();
      var el = (ts - t0) / 1000, speed = 2.2 + Math.min(5, el / 12), every = Math.max(380, 950 - el * 14);
      if (ts - lastSpawn > every) { lastSpawn = ts; items.push({ k: pickKind(), x: 20 + Math.random() * (W - 40), y: -20, v: speed * (0.8 + Math.random() * 0.5) }); }
      px += (target - px) * 0.25;
      var top = H - 22 - PW + 18;
      items = items.filter(function (it) {
        it.y += it.v;
        if (it.y > top && it.y < H - 20 && Math.abs(it.x - px) < PW / 2 + 6) {
          if (it.k[1] < 0) { lives--; flash = 30; } else score += it.k[1];
          hud(); return false;
        }
        return it.y < H + 30;
      });
      if (flash > 0) flash--;
      draw(ts);
      if (lives <= 0) return over();
      raf = requestAnimationFrame(frame);
    }
    function over() {
      stop();
      var best = S.prog.petBest || 0, isBest = score > best;
      if (isBest) { S.prog.petBest = score; save(); }
      $("#ov").innerHTML = '<div class="petbox">' + creatureSvg(pet, 90) + "</div><h2>" + (isBest ? "New best score! 🏆" : "Great catching!") + '</h2><div class="score">' + score + "</div>" +
        '<p class="muted">Best: ' + Math.max(best, score) + '</p><div class="row" style="justify-content:center"><button class="btn sun" id="again">Play again ↻</button><button class="btn ghost" id="done">Done</button></div>';
      $("#ov").style.display = "flex";
      on("#again", "click", start);
      on("#done", "click", function () { o.back(); });
    }
    function start() {
      items = []; score = 0; lives = 3; px = target = W / 2; flash = 0; hud();
      $("#ov").style.display = "none";
      running = true; document.addEventListener("keydown", onKey);
      raf = requestAnimationFrame(function (ts) { t0 = ts; lastSpawn = ts; frame(ts); });
    }
    on("#start", "click", start);
    img.onload = function () { draw(0); };
    draw(0);
  };

  // ================= Game time: 5 minutes for each piece of work =================
  var PLAY_SECS = 300, GAME_VIEWS = { gSlice: 1, gBubble: 1, gHop: 1, gMatch: 1, petGame: 1 };
  function playSources() {
    var out = [], t = today(), d = S.prog.days[t] || {};
    (window.HOMEWORK || []).forEach(function (hw) {
      var st = (S.prog.hw || {})[hw.id] || {};
      hwMissions(hw).forEach(function (m) { if (onPaper(hw, st[m.id], m.id)) out.push(["hw:" + hw.id + ":" + m.id, m.title]); });
    });
    if (homeworkLeft().length) return out;
    [["spell", "Spellings"], ["tricky", "Tricky words"], ["nums", "Number families"], ["tt", "Times tables"], ["read", "Reading"]].forEach(function (k) {
      if (d[k[0]] && !(d[k[0]] && d[k[0]].credited)) out.push(["d:" + t + ":" + k[0], k[1]]);
    });
    ((S.prog.path || {}).log || []).forEach(function (e, i) { if (e.pass && e.date === t) out.push(["path:" + i, "Maths Island stop"]); });
    return out;
  }
  function playState() {
    var p = S.prog.play;
    if (!p) { p = S.prog.play = { bank: 0, log: {} }; playSources().forEach(function (s) { p.log[s[0]] = 1; }); save(); }
    return p;
  }
  function earnCheck() {
    if (S.role !== "child" || !S.prog) return 0;
    var p = playState(), got = playSources().filter(function (s) { return !p.log[s[0]]; });
    if (!got.length) return 0;
    got.forEach(function (s) { p.log[s[0]] = today(); });
    p.bank = (p.bank || 0) + PLAY_SECS * got.length;
    if (!screenOff()) S.breakDue = true;
    save(true);
    setTimeout(function () { toast("🎮 +" + 5 * got.length + " minutes of game time for " + got.map(function (s) { return s[1]; }).join(", ") + "!"); }, 300);
    return got.length;
  }
  function playLeft() { return S.prog && S.prog.play ? Math.max(0, S.prog.play.bank || 0) : 0; }
  setInterval(function () {
    var badge = document.getElementById("playclock");
    if (!badge) { badge = document.createElement("div"); badge.id = "playclock"; document.body.appendChild(badge); }
    var on = S.role === "child" && S.prog && GAME_VIEWS[S.view];
    badge.style.display = on ? "block" : "none";
    if (!on || document.visibilityState !== "visible") return;
    var p = playState(); p.bank = Math.max(0, (p.bank || 0) - 1);
    badge.textContent = "🎮 " + fmtSecs(p.bank) + " left";
    badge.className = p.bank <= 60 ? "low" : "";
    if (p.bank % 15 === 0) save();
    if (p.bank <= 0) { save(true); go("playOver"); }
  }, 1000);
  VIEWS.playOver = function () {
    $app.innerHTML = topbar("Game time's up! ⏰", false) + '<div class="card center"><div class="celebrate">⏰</div><h2>Game time\'s up!</h2>' +
      "<p>Brilliant playing! Finish another piece of work to earn <b>5 more minutes</b>:</p>" +
      (homeworkLeft().length ? '<div class="steps" style="text-align:left"><div>📝 Your next homework job, done on paper</div></div>' :
      '<div class="steps" style="text-align:left"><div>✏️ Today\'s spellings</div><div>⚡ Times tables</div><div>📚 Reading for 20 minutes</div><div>🏝️ A Maths Island stop</div><div>🎯 Tricky words or 🔢 number families</div></div>') +
      '<div style="height:12px"></div><button class="btn block sun" id="hm">Back home</button></div>';
    speak("Game time's up! Finish another piece of work to earn five more minutes.", 0.95);
    on("#hm", "click", function () { go("home"); });
  };

  // ================= Games arcade =================
  var GAMES = [
    { id: "slice", emoji: "🍉", name: "Fruit Slice", sub: "Swipe to slice the fruit. Miss the bombs!", colour: "coral" },
    { id: "bubble", emoji: "🫧", name: "Bubble Pop", sub: "Pop as many bubbles as you can in 45 seconds", colour: "sky" },
    { id: "hop", emoji: "🪽", name: "Pet Hop", sub: "Tap to fly your pet through the gaps", colour: "teal" },
    { id: "match", emoji: "🃏", name: "Memory Match", sub: "Find all the matching pairs", colour: "plum" },
    { id: "catch", emoji: "⭐", name: "Pet Catch", sub: "Catch the treats, dodge the rocks", colour: "sun" }
  ];
  function gameBest(id) { if (id === "catch") return S.prog.petBest || 0; return ((S.prog.gameBest || {})[id]) || 0; }
  function setGameBest(id, v, lowerIsBetter) {
    var old = gameBest(id), better = lowerIsBetter ? (!old || v < old) : v > old;
    if (!better) return false;
    if (id === "catch") S.prog.petBest = v; else { S.prog.gameBest = S.prog.gameBest || {}; S.prog.gameBest[id] = v; }
    save(); return true;
  }
  VIEWS.arcade = function (o) {
    o = o || {};
    var pets = myPets();
    if (!pets.length) {
      $app.innerHTML = topbar("🎮 Games", true) + '<div class="card center"><div class="celebrate">🥚</div><h2>Hatch a pet to unlock the games!</h2><p>Do your spellings, times tables and reading today to hatch today\'s egg.</p></div>';
      return wireBack(function () { go("home"); });
    }
    var cur = o.pet ? pets.find(function (p) { return p.kind === o.pet && p.name === o.name; }) || pets[0] : pets[0];
    var left = playLeft();
    $app.innerHTML = topbar("🎮 Games", true) +
      (left > 0 ? '<div class="card center playbank"><b>🎮 You have ' + fmtSecs(left) + " of game time</b><br><small class=\"muted\">Pick any game. The clock runs while you play.</small></div>" :
        '<div class="card center playbank locked"><div style="font-size:36px">🔒</div><b>Games are locked</b><p class="muted" style="margin:6px 0 0">' + (homeworkLeft().length ? "Finish a <b>homework job on paper</b> to earn <b>5 minutes</b>." : "Finish a piece of weekly practice to earn <b>5 minutes</b>: spellings, times tables, reading, a Maths Island stop, tricky words or number families.") + '</p></div>') +
      '<div class="card"><b>Play with:</b><div class="petpick">' + pets.map(function (p, i) {
        return '<button class="pp' + (p === cur ? " on" : "") + '" data-i="' + i + '">' + creatureSvg(petById(p.kind), 48) + "<small>" + esc(p.name) + "</small></button>";
      }).join("") + "</div></div>" +
      GAMES.map(function (g) {
        var b = gameBest(g.id);
        return '<button class="tile' + (left > 0 ? "" : " lockedtile") + '"' + (left > 0 ? "" : " disabled") + ' data-g="' + g.id + '"><div class="emoji bg-' + g.colour + '">' + g.emoji + '</div><div style="flex:1"><div class="t">' + g.name + '</div><div class="s">' + g.sub + "</div></div>" +
          (b ? '<span class="badge">🏆 ' + b + (g.id === "match" ? " moves" : "") + "</span>" : "") + "</button>";
      }).join("");
    wireBack(function () { go("home"); });
    $$(".pp").forEach(function (b) { b.addEventListener("click", function () { var p = pets[+b.getAttribute("data-i")]; go("arcade", { pet: p.kind, name: p.name }); }); });
    $$("[data-g]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-g"), back = function () { go("arcade", { pet: cur.kind, name: cur.name }); };
        var arg = { pet: cur.kind, name: cur.name, back: back };
        go({ slice: "gSlice", bubble: "gBubble", hop: "gHop", match: "gMatch", catch: "petGame" }[id], arg);
      });
    });
  };

  // Shared canvas set-up for the action games.
  function gameShell(o, title, introHtml) {
    var pet = petById(o.pet);
    $app.innerHTML = topbar(title, true) +
      '<div class="gamehud"><span id="score">⭐ 0</span><span id="lives"></span><span class="muted" id="bestlbl"></span></div>' +
      '<div class="gamewrap"><canvas id="cv"></canvas><div class="gameover" id="ov"><div class="petbox">' + creatureSvg(pet, 90) + "</div>" + introHtml + '<button class="btn sun" id="start">Start! ▶</button></div></div>';
    var cv = $("#cv"), wrap = cv.parentNode, c = cv.getContext("2d");
    var W = wrap.clientWidth, H = Math.min(540, Math.max(400, window.innerHeight - 190)), dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px"; c.scale(dpr, dpr);
    cv.style.touchAction = "none";
    var img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(creatureSvg(pet, 100));
    return { pet: pet, cv: cv, c: c, W: W, H: H, img: img };
  }
  function gameOver(o, id, score, label, lowerIsBetter, again) {
    var isBest = setGameBest(id, score, lowerIsBetter), best = gameBest(id);
    $("#ov").innerHTML = '<div class="petbox">' + creatureSvg(petById(o.pet), 90) + "</div><h2>" + (isBest ? "New best score! 🏆" : pick(["Great playing!", "Brilliant!", "So close!", "Well played!"])) + "</h2>" +
      '<div class="score">' + score + (label ? " " + label : "") + '</div><p class="muted">Best: ' + best + (label ? " " + label : "") + "</p>" +
      '<div class="row" style="justify-content:center"><button class="btn sun" id="again">Play again ↻</button><button class="btn ghost" id="done">Games</button></div>';
    $("#ov").style.display = "flex";
    on("#again", "click", again);
    on("#done", "click", o.back);
    speak(isBest ? "New best score!" : "Well played!", 0.95);
  }
  function hearts(n, max) { max = max || 3; return "❤️".repeat(Math.max(0, n)) + "🤍".repeat(Math.max(0, max - n)); }

  // ----- Fruit Slice -----
  VIEWS.gSlice = function (o) {
    var G = gameShell(o, "🍉 Fruit Slice", "<h2>Slice the fruit!</h2><p>Swipe your finger (or drag the mouse) across the fruit.<br>🍍 golden pineapple = 5 points<br>Don't slice the 💣 bombs!</p><p class=\"muted\">You have 5 hearts. You lose one for each bomb you slice or fruit you miss.</p>");
    var c = G.c, W = G.W, H = G.H, cv = G.cv;
    var FRUIT = ["🍉", "🍊", "🍎", "🍌", "🍓", "🥝", "🍑", "🍇", "🍋", "🥥"];
    var items = [], pieces = [], trail = [], pops = [], score = 0, lives = 5, running = false, raf = null, t0 = 0, lastSpawn = 0, flash = 0, down = false;
    $("#bestlbl").textContent = "Best " + gameBest("slice");
    function hud() { $("#score").textContent = "⭐ " + score; $("#lives").textContent = hearts(lives, 5); }
    function stop() { running = false; if (raf) cancelAnimationFrame(raf); }
    wireBack(function () { stop(); o.back(); });
    function launch(el) {
      var n = 1 + (Math.random() < Math.min(0.6, el / 60) ? 1 : 0) + (el > 30 && Math.random() < 0.3 ? 1 : 0);
      for (var i = 0; i < n; i++) {
        var r = Math.random(), kind = r < 0.12 + Math.min(0.1, el / 300) ? "bomb" : r > 0.95 ? "gold" : "fruit";
        var x = W * (0.2 + Math.random() * 0.6);
        items.push({ x: x, y: H + 30, vx: (W / 2 - x) / 90 + (Math.random() - 0.5) * 2, vy: -(H / 48 + Math.random() * 2.2), r: 26, rot: 0, vr: (Math.random() - 0.5) * 0.1,
          e: kind === "bomb" ? "💣" : kind === "gold" ? "🍍" : pick(FRUIT), kind: kind });
      }
    }
    function pt(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() }; }
    cv.addEventListener("pointerdown", function (e) { down = true; trail = [pt(e)]; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); });
    cv.addEventListener("pointermove", function (e) { if (!down && e.pointerType !== "mouse") return; if (!down && !e.buttons) return; var p = pt(e); trail.push(p); if (running) sliceAlong(trail[trail.length - 2], p); });
    window.addEventListener("pointerup", function () { down = false; });
    function segHit(a, b, it) {
      if (!a) return false;
      var dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((it.x - a.x) * dx + (it.y - a.y) * dy) / l2));
      var px = a.x + t * dx - it.x, py = a.y + t * dy - it.y;
      return px * px + py * py < it.r * it.r;
    }
    var swipeCount = 0, swipeTimer = 0;
    function sliceAlong(a, b) {
      items = items.filter(function (it) {
        if (!segHit(a, b, it)) return true;
        if (it.kind === "bomb") {
          lives--; flash = 24; hud(); pops.push({ x: it.x, y: it.y, t: "💥", life: 30 });
          if (navigator.vibrate) navigator.vibrate(120);
          return false;
        }
        var pts = it.kind === "gold" ? 5 : 1; score += pts; swipeCount++; swipeTimer = 12;
        pieces.push({ e: it.e, x: it.x - 6, y: it.y, vx: it.vx - 2.2, vy: it.vy - 1, rot: it.rot, vr: -0.12, side: 0 }, { e: it.e, x: it.x + 6, y: it.y, vx: it.vx + 2.2, vy: it.vy - 1, rot: it.rot, vr: 0.12, side: 1 });
        pops.push({ x: it.x, y: it.y - 20, t: "+" + pts, life: 30 });
        hud(); return false;
      });
    }
    function drawEmoji(e, x, y, rot, size, side) {
      c.save(); c.translate(x, y); c.rotate(rot); c.font = size + "px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      if (side != null) { c.beginPath(); c.rect(side ? 0 : -size, -size, size, size * 2); c.clip(); }
      c.fillText(e, 0, 0); c.restore();
    }
    function draw() {
      var g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#5b3a29"); g.addColorStop(1, "#8a5a3c");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = "rgba(0,0,0,.12)"; c.lineWidth = 2; for (var yy = 40; yy < H; yy += 60) { c.beginPath(); c.moveTo(0, yy); c.lineTo(W, yy + 8); c.stroke(); }
      if (flash > 0) { c.fillStyle = "rgba(255,80,80," + flash / 60 + ")"; c.fillRect(0, 0, W, H); }
      items.forEach(function (it) { drawEmoji(it.e, it.x, it.y, it.rot, 48); });
      pieces.forEach(function (p) { drawEmoji(p.e, p.x, p.y, p.rot, 48, p.side); });
      var now = performance.now(); trail = trail.filter(function (p) { return now - p.t < 140; });
      if (trail.length > 1) { c.strokeStyle = "rgba(255,255,255,.9)"; c.lineWidth = 6; c.lineCap = "round"; c.beginPath(); c.moveTo(trail[0].x, trail[0].y); trail.forEach(function (p) { c.lineTo(p.x, p.y); }); c.stroke(); }
      c.font = "bold 24px sans-serif"; c.textAlign = "center";
      pops.forEach(function (p) { c.globalAlpha = p.life / 30; c.fillStyle = "#fff"; c.fillText(p.t, p.x, p.y); c.globalAlpha = 1; });
    }
    function frame(ts) {
      if (!running) return; if (!document.body.contains(cv)) return stop();
      var el = (ts - t0) / 1000, every = Math.max(650, 1500 - el * 18);
      if (ts - lastSpawn > every) { lastSpawn = ts; launch(el); }
      var grav = H / 2600;
      items = items.filter(function (it) {
        it.x += it.vx; it.y += it.vy; it.vy += grav; it.rot += it.vr;
        if (it.y > H + 40 && it.vy > 0) { if (it.kind !== "bomb") { lives--; flash = 14; hud(); } return false; }
        return true;
      });
      pieces = pieces.filter(function (p) { p.x += p.vx; p.y += p.vy; p.vy += grav; p.rot += p.vr; return p.y < H + 60; });
      pops = pops.filter(function (p) { p.y -= 0.8; return --p.life > 0; });
      if (swipeTimer > 0 && --swipeTimer === 0) { if (swipeCount >= 3) { score += 2; pops.push({ x: W / 2, y: H / 3, t: "Combo! +2", life: 40 }); hud(); } swipeCount = 0; }
      if (flash > 0) flash--;
      draw();
      if (lives <= 0) { stop(); return gameOver(o, "slice", score, "", false, start); }
      raf = requestAnimationFrame(frame);
    }
    function start() {
      items = []; pieces = []; pops = []; score = 0; lives = 5; flash = 0; hud(); $("#ov").style.display = "none"; running = true;
      raf = requestAnimationFrame(function (ts) { t0 = ts; lastSpawn = ts - 1200; frame(ts); });
    }
    on("#start", "click", start);
    hud(); draw();
  };

  // ----- Bubble Pop -----
  VIEWS.gBubble = function (o) {
    var G = gameShell(o, "🫧 Bubble Pop", "<h2>Pop the bubbles!</h2><p>Tap the bubbles before they float away.<br>🌟 gold bubbles = 3 points<br>Find " + esc(o.name) + " in a bubble = 5 points!</p><p class=\"muted\">You have 45 seconds.</p>");
    var c = G.c, W = G.W, H = G.H, cv = G.cv, img = G.img;
    var IN = ["⭐", "🍓", "🎈", "🦋", "🍩", "🌸", "🐠", "🍭"];
    var bubbles = [], pops = [], score = 0, running = false, raf = null, t0 = 0, lastSpawn = 0, LEN = 45;
    $("#bestlbl").textContent = "Best " + gameBest("bubble");
    function hud(left) { $("#score").textContent = "⭐ " + score; $("#lives").textContent = "⏱️ " + Math.max(0, Math.ceil(left)) + "s"; }
    function stop() { running = false; if (raf) cancelAnimationFrame(raf); }
    wireBack(function () { stop(); o.back(); });
    cv.addEventListener("pointerdown", function (e) {
      if (!running) return;
      var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      for (var i = bubbles.length - 1; i >= 0; i--) {
        var b = bubbles[i];
        if ((b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) < (b.r + 6) * (b.r + 6)) {
          var pts = b.kind === "pet" ? 5 : b.kind === "gold" ? 3 : 1; score += pts;
          pops.push({ x: b.x, y: b.y, r: b.r, t: "+" + pts, life: 24 });
          bubbles.splice(i, 1); break;
        }
      }
    });
    function draw() {
      var g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#bfe6ff"); g.addColorStop(1, "#7cc4ef");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      bubbles.forEach(function (b) {
        c.beginPath(); c.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        c.fillStyle = b.kind === "gold" ? "rgba(255,214,90,.45)" : "rgba(255,255,255,.35)"; c.fill();
        c.lineWidth = 3; c.strokeStyle = b.kind === "gold" ? "#f5b400" : "rgba(255,255,255,.9)"; c.stroke();
        c.beginPath(); c.arc(b.x - b.r * 0.4, b.y - b.r * 0.4, b.r * 0.18, 0, Math.PI * 2); c.fillStyle = "rgba(255,255,255,.8)"; c.fill();
        if (b.kind === "pet") { if (img.complete) c.drawImage(img, b.x - b.r * 0.75, b.y - b.r * 0.75, b.r * 1.5, b.r * 1.5); }
        else { c.font = Math.round(b.r) + "px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(b.kind === "gold" ? "🌟" : b.e, b.x, b.y + 2); }
      });
      pops.forEach(function (p) {
        c.globalAlpha = p.life / 24; c.strokeStyle = "#fff"; c.lineWidth = 2;
        for (var k = 0; k < 8; k++) { var a = k * Math.PI / 4, d = p.r + (24 - p.life) * 1.5; c.beginPath(); c.moveTo(p.x + Math.cos(a) * p.r * 0.8, p.y + Math.sin(a) * p.r * 0.8); c.lineTo(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d); c.stroke(); }
        c.fillStyle = "#1f4e79"; c.font = "bold 22px sans-serif"; c.textAlign = "center"; c.fillText(p.t, p.x, p.y - p.r - 6); c.globalAlpha = 1;
      });
    }
    function frame(ts) {
      if (!running) return; if (!document.body.contains(cv)) return stop();
      var el = (ts - t0) / 1000, left = LEN - el, every = Math.max(260, 700 - el * 10);
      if (ts - lastSpawn > every) {
        lastSpawn = ts; var r = Math.random(), kind = r < 0.06 ? "pet" : r < 0.18 ? "gold" : "plain", rad = kind === "plain" ? 26 + Math.random() * 14 : 30;
        bubbles.push({ x: rad + Math.random() * (W - rad * 2), y: H + rad, r: rad, v: 1.3 + Math.random() * 1.2 + el / 30 + (kind !== "plain" ? 0.8 : 0), wob: Math.random() * 6, kind: kind, e: pick(IN) });
      }
      bubbles = bubbles.filter(function (b) { b.y -= b.v; b.x += Math.sin((ts / 400) + b.wob) * 0.6; return b.y > -b.r; });
      pops = pops.filter(function (p) { return --p.life > 0; });
      hud(left); draw();
      if (left <= 0) { stop(); return gameOver(o, "bubble", score, "", false, start); }
      raf = requestAnimationFrame(frame);
    }
    function start() {
      bubbles = []; pops = []; score = 0; $("#ov").style.display = "none"; running = true;
      raf = requestAnimationFrame(function (ts) { t0 = ts; lastSpawn = 0; frame(ts); });
    }
    on("#start", "click", start);
    hud(LEN); draw();
  };

  // ----- Pet Hop (fly through the gaps) -----
  VIEWS.gHop = function (o) {
    var G = gameShell(o, "🪽 Pet Hop", "<h2>Help " + esc(o.name) + " fly!</h2><p>Tap the screen (or press space) to flap up.<br>Fly through the gaps between the trees. Each gap = 1 point.</p>");
    var c = G.c, W = G.W, H = G.H, cv = G.cv, img = G.img;
    var y, vy, pipes, score, running = false, raf = null, last = 0, ground = H - 30, PS = 46, GAP = Math.max(165, H * 0.37);
    $("#bestlbl").textContent = "Best " + gameBest("hop");
    $("#lives").textContent = "";
    function stop() { running = false; if (raf) cancelAnimationFrame(raf); document.removeEventListener("keydown", onKey); }
    wireBack(function () { stop(); o.back(); });
    function flap() { if (running) vy = -5.8; }
    function onKey(e) { if (!document.body.contains(cv)) return stop(); if (e.key === " " || e.key === "ArrowUp") { e.preventDefault(); flap(); } }
    cv.addEventListener("pointerdown", flap);
    function draw() {
      var g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#9ed8ff"); g.addColorStop(1, "#e9f7ff"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = "rgba(255,255,255,.8)"; [[60, 70], [W - 90, 120], [W / 2, 50]].forEach(function (p) { c.beginPath(); c.arc(p[0], p[1], 22, 0, 7); c.arc(p[0] + 22, p[1] + 4, 18, 0, 7); c.arc(p[0] - 22, p[1] + 6, 16, 0, 7); c.fill(); });
      (pipes || []).forEach(function (p) {
        c.fillStyle = "#5cb85c"; c.fillRect(p.x, 0, 56, p.top); c.fillRect(p.x, p.top + GAP, 56, ground - p.top - GAP);
        c.fillStyle = "#3e8e41"; c.fillRect(p.x - 4, p.top - 16, 64, 16); c.fillRect(p.x - 4, p.top + GAP, 64, 16);
      });
      c.fillStyle = "#c8a165"; c.fillRect(0, ground, W, H - ground); c.fillStyle = "#8bc34a"; c.fillRect(0, ground, W, 8);
      if (img.complete) { c.save(); c.translate(W * 0.28, y); c.rotate(Math.max(-0.4, Math.min(0.6, vy / 12))); c.drawImage(img, -PS / 2, -PS / 2, PS, PS); c.restore(); }
      c.fillStyle = "#fff"; c.strokeStyle = "#1f4e79"; c.lineWidth = 5; c.font = "bold 40px sans-serif"; c.textAlign = "center";
      if (running) { c.strokeText(score, W / 2, 60); c.fillText(score, W / 2, 60); }
    }
    function frame(ts) {
      if (!running) return; if (!document.body.contains(cv)) return stop();
      vy += 0.27; y += vy;
      var speed = 2.1 + Math.min(1.5, score / 15);
      if (!pipes.length || pipes[pipes.length - 1].x < W - 240) pipes.push({ x: W + 10, top: 50 + Math.random() * (ground - GAP - 100), passed: false });
      var px = W * 0.28, hit = y > ground - PS / 2 + 4 || y < -20;
      pipes = pipes.filter(function (p) {
        p.x -= speed;
        if (!p.passed && p.x + 56 < px - PS / 2) { p.passed = true; score++; $("#score").textContent = "⭐ " + score; }
        if (px + PS / 2 - 8 > p.x && px - PS / 2 + 8 < p.x + 56 && (y - PS / 2 + 8 < p.top || y + PS / 2 - 8 > p.top + GAP)) hit = true;
        return p.x > -70;
      });
      draw();
      if (hit) { stop(); if (navigator.vibrate) navigator.vibrate(100); return gameOver(o, "hop", score, "", false, start); }
      raf = requestAnimationFrame(frame);
    }
    function start() {
      y = H / 2; vy = -4; pipes = []; score = 0; $("#score").textContent = "⭐ 0"; $("#ov").style.display = "none"; running = true;
      document.addEventListener("keydown", onKey);
      raf = requestAnimationFrame(frame);
    }
    on("#start", "click", start);
    y = H / 2; vy = 0; pipes = []; score = 0; img.onload = draw; draw();
  };

  // ----- Memory Match -----
  VIEWS.gMatch = function (o) {
    var faces = shuffle(STICKERS.map(function (s) { return s[0]; })).slice(0, 7).concat(["PET"]);
    var deck = shuffle(faces.concat(faces)), open = [], matched = 0, moves = 0, lock = false, t0 = Date.now();
    var petImg = creatureSvg(petById(o.pet), 46);
    $app.innerHTML = topbar("🃏 Memory Match", true) +
      '<div class="gamehud"><span id="mv">Moves: 0</span><span id="pr">Pairs: 0 / 8</span><span class="muted">Best ' + (gameBest("match") ? gameBest("match") + " moves" : "–") + "</span></div>" +
      '<div class="memgrid">' + deck.map(function (f, i) { return '<button class="mem" data-i="' + i + '"><span class="back">❓</span><span class="front">' + (f === "PET" ? petImg : f) + "</span></button>"; }).join("") + "</div>" +
      '<p class="center muted">Tap two cards. If they match, they stay open! Find ' + esc(o.name) + " too.</p><div id=\"fin\"></div>";
    wireBack(o.back);
    $$(".mem").forEach(function (b) {
      b.addEventListener("click", function () {
        if (lock || b.classList.contains("flip") || b.classList.contains("done")) return;
        b.classList.add("flip"); open.push(b);
        if (open.length < 2) return;
        moves++; $("#mv").textContent = "Moves: " + moves;
        var a = open[0], d = open[1], same = deck[+a.getAttribute("data-i")] === deck[+d.getAttribute("data-i")];
        open = [];
        if (same) {
          a.classList.add("done"); d.classList.add("done"); matched++; $("#pr").textContent = "Pairs: " + matched + " / 8";
          if (matched === 8) {
            var isBest = setGameBest("match", moves, true), secs = Math.round((Date.now() - t0) / 1000);
            $("#fin").innerHTML = '<div class="card center"><div class="confetti">🎉 ✨ ⭐ ✨ 🎉</div><h2>' + (isBest ? "New best! 🏆" : "You found them all!") + "</h2><p><b>" + moves + " moves</b> in " + fmtSecs(secs) + '</p><div class="row" style="justify-content:center"><button class="btn sun" id="again">Play again ↻</button><button class="btn ghost" id="done">Games</button></div></div>';
            speak(isBest ? "New best!" : "You found them all!", 0.95);
            on("#again", "click", function () { go("gMatch", o); });
            on("#done", "click", o.back);
            setTimeout(function () { var f = $("#fin"); if (f) f.scrollIntoView({ behavior: "smooth" }); }, 100);
          }
        } else {
          lock = true;
          setTimeout(function () { a.classList.remove("flip"); d.classList.remove("flip"); lock = false; }, 850);
        }
      });
    });
  };

  // ----- streak surprises and sticker book -----
  var STREAKS = {
    spell: { name: "spelling", emoji: "✏️" },
    tricky: { name: "tricky words", emoji: "🎯" },
    nums: { name: "number families", emoji: "🔢" }
  };
  var STICKERS = [
    ["🦄", "Unicorn"], ["🐬", "Dolphin"], ["🦋", "Butterfly"], ["🌈", "Rainbow"], ["🍩", "Doughnut"], ["🚀", "Rocket"],
    ["🦖", "T-rex"], ["🐼", "Panda"], ["🌻", "Sunflower"], ["🍓", "Strawberry"], ["🎈", "Balloon"], ["🐙", "Octopus"],
    ["🦉", "Owl"], ["🐢", "Turtle"], ["🍉", "Watermelon"], ["⚽", "Football"], ["🎨", "Paints"], ["🧁", "Cupcake"],
    ["🐝", "Bee"], ["🦊", "Fox"], ["🌙", "Moon"], ["🪐", "Planet"], ["🐳", "Whale"], ["🦜", "Parrot"],
    ["🍦", "Ice cream"], ["🚲", "Bike"], ["🐞", "Ladybird"], ["🦔", "Hedgehog"], ["🎠", "Carousel"], ["🐧", "Penguin"]
  ];
  var GOLD = [["🏆", "Golden trophy"], ["👑", "Golden crown"], ["💎", "Super diamond"], ["🥇", "Gold medal"], ["🌟", "Superstar"], ["🐉", "Golden dragon"]];
  var MILESTONES = [3, 5, 7, 10, 14, 21, 30, 50, 75, 100];
  var EXTRAS = [
    ["😂", "Why did the teddy bear say no to pudding? Because she was stuffed!"],
    ["😂", "What do you call a sleeping dinosaur? A dino-snore!"],
    ["😂", "Why is 6 afraid of 7? Because 7, 8, 9!"],
    ["😂", "What has hands but can't clap? A clock!"],
    ["😂", "Why can't a bicycle stand up on its own? Because it's two-tyred!"],
    ["😂", "What do elves learn at school? The elf-abet!"],
    ["😂", "How do you make an octopus laugh? With ten-tickles!"],
    ["😂", "What did one plate say to the other? Lunch is on me!"],
    ["🤓", "Fun fact: a group of flamingos is called a flamboyance!"],
    ["🤓", "Fun fact: an octopus has three hearts!"],
    ["🤓", "Fun fact: butterflies taste things with their feet!"],
    ["🤓", "Fun fact: sea otters hold hands when they sleep so they don't float apart."],
    ["🤓", "Fun fact: bananas are berries, but strawberries aren't!"],
    ["🤓", "Fun fact: honey can stay good to eat for thousands of years."]
  ];
  function streakFor(key) {
    var d = today();
    if (!(S.prog.days[d] && S.prog.days[d][key])) d = addDays(d, -1);
    var n = 0;
    while (S.prog.days[d] && S.prog.days[d][key]) { n++; d = addDays(d, -1); }
    return n;
  }
  // Called when an activity is finished. Marks today and returns a surprise
  // the first time each day that a streak of 2 or more days is kept going.
  function giftCheck(key) {
    var d = dayRec();
    if (!d[key]) d[key] = true;
    d.gift = d.gift || {};
    if (d.gift[key]) return null;
    var st = streakFor(key);
    S.prog.bests = S.prog.bests || {};
    if (st > (S.prog.bests[key] || 0)) S.prog.bests[key] = st;
    if (st < 2) { save(); return { key: key, streak: st, none: true }; }
    d.gift[key] = 1; save();
    return { key: key, streak: st };
  }
  VIEWS.giftPack = function () {
    var list = S.prog.pendingGifts || [];
    if (!list.length) return go("home");
    var top = list.reduce(function (m, g) { return Math.max(m, g.streak); }, 0);
    $app.innerHTML = topbar("Streak surprises 🎁", true) +
      '<div class="card center"><div class="celebrate">🔥</div><h2>' + top + "-day " + STREAKS[list[0].key].name + " streak!</h2>" +
      "<p>You kept it going every day, so you've earned a surprise for each day. Tap a box to open it!</p>" +
      '<div class="giftrow">' + list.map(function (g, i) { return '<button class="giftbox small' + (MILESTONES.indexOf(g.streak) >= 0 ? " gold" : "") + '" data-i="' + i + '" aria-label="Day ' + g.streak + ' surprise">🎁<small>Day ' + g.streak + "</small></button>"; }).join("") + "</div></div>";
    wireBack(function () { go("home"); });
    $$(".giftbox[data-i]").forEach(function (b) {
      b.addEventListener("click", function () {
        var g = list.splice(+b.getAttribute("data-i"), 1)[0];
        S.prog.pendingGifts = list; save(true);
        go("surprise", { g: g, back: function () { go(list.length ? "giftPack" : "stickers", list.length ? undefined : { back: function () { go("home"); } }); } });
      });
    });
  };
  function giftButton(g) {
    if (!g) return "";
    if (g.none) return '<div class="tipbox" style="margin-top:12px">🔥 You started a <b>' + STREAKS[g.key].name + ' streak</b>! Come back tomorrow to keep it going, and a surprise 🎁 will be waiting.</div>';
    return '<button class="btn block gift" id="gift">🎁 Open your streak surprise!</button>';
  }
  function wireGift(g, back) { on("#gift", "click", function () { go("surprise", { g: g, back: back }); }); }
  VIEWS.surprise = function (o) {
    var g = o.g, S2 = STREAKS[g.key], mile = MILESTONES.indexOf(g.streak) >= 0;
    $app.innerHTML = topbar("Surprise! 🎁", false) +
      '<div class="card center"><p><b>🔥 ' + g.streak + " day " + S2.name + " streak!</b><br>You kept it going. Tap the box to open it!</p>" +
      '<button class="giftbox ' + (mile ? "gold" : "") + '" id="box" aria-label="Open the surprise">🎁</button></div>';
    on("#box", "click", function () {
      S.prog.stickers = S.prog.stickers || {};
      var have = S.prog.stickers, st;
      if (mile) st = pick(GOLD);
      else {
        var fresh = STICKERS.filter(function (s) { return !have[s[0]]; });
        st = fresh.length && Math.random() < 0.75 ? pick(fresh) : pick(STICKERS);
      }
      var isNew = !have[st[0]];
      have[st[0]] = (have[st[0]] || 0) + 1;
      var bonus = mile ? g.streak : 1;
      S.prog.stars = (S.prog.stars || 0) + bonus;
      var extra = pick(EXTRAS);
      save(true);
      $app.innerHTML = topbar("Surprise! 🎁", false) +
        '<div class="card center"><div class="confetti">🎉 ✨ ⭐ ✨ 🎉</div>' +
        '<div class="sticker big ' + (mile ? "gold" : "") + '">' + st[0] + "</div>" +
        "<h2>" + (mile ? "A golden sticker!" : isNew ? "A new sticker!" : "Another one!") + "</h2><p><b>" + st[1] + "</b> " + (isNew ? "is going in your sticker book." : "– you've got " + have[st[0]] + " now!") + "</p>" +
        (mile ? '<div class="tipbox">🏅 <b>' + g.streak + "-day streak!</b> That's amazing. +" + bonus + " bonus stars ⭐</div>" : '<p class="muted">+1 star ⭐</p>') +
        '<div class="extra">' + extra[0] + " " + esc(extra[1]) + "</div>" +
        '<div class="row" style="margin-top:14px"><button class="btn ghost" id="book" style="flex:1">📒 Sticker book</button><button class="btn" id="cont" style="flex:1">Continue →</button></div></div>';
      speak(mile ? "Wow! A golden sticker!" : isNew ? "A new sticker! " + st[1] : "Another " + st[1] + " sticker!", 0.95);
      on("#book", "click", function () { go("stickers", { back: o.back }); });
      on("#cont", "click", o.back);
    });
  };
  VIEWS.stickers = function (o) {
    var have = S.prog.stickers || {}, back = (o && o.back) || function () { go("home"); };
    var got = STICKERS.concat(GOLD).filter(function (s) { return have[s[0]]; }).length;
    var bests = S.prog.bests || {};
    $app.innerHTML = topbar("My sticker book 📒", true) +
      '<div class="card"><p>Keep a streak going for 2 days or more to win a sticker. Golden stickers come at 3, 5, 7, 10, 14, 21 and 30 days!</p>' +
      '<div class="chips">' + Object.keys(STREAKS).map(function (k) { return '<span class="chip">' + STREAKS[k].emoji + " " + STREAKS[k].name + ": 🔥 " + streakFor(k) + (bests[k] ? " (best " + bests[k] + ")" : "") + "</span>"; }).join("") + "</div></div>" +
      '<div class="card"><h3>Golden stickers</h3><div class="stickergrid">' + GOLD.map(function (s) { return stickerCell(s, have, true); }).join("") + "</div></div>" +
      '<div class="card"><h3>Stickers · ' + got + " of " + (STICKERS.length + GOLD.length) + '</h3><div class="stickergrid">' + STICKERS.map(function (s) { return stickerCell(s, have, false); }).join("") + "</div></div>";
    wireBack(back);
  };
  function stickerCell(s, have, gold) {
    var n = have[s[0]];
    return '<div class="sticker ' + (gold ? "gold " : "") + (n ? "" : "missing") + '" title="' + s[1] + '">' + (n ? s[0] : "?") + (n > 1 ? "<i>×" + n + "</i>" : "") + "</div>";
  }

  // ----- review: earlier weeks' spellings and maths keep coming back -----
  var _hwWords = null;
  function HW_WORDS() {
    if (_hwWords) return _hwWords;
    _hwWords = {};
    (window.HOMEWORK || []).forEach(function (hw) {
      var add = function (words, unit) {
        words.forEach(function (w) { var k = wordKey(w[0]); if (!_hwWords[k]) _hwWords[k] = { word: w[0], sentence: w[1], unit: unit, due: hw.due }; });
      };
      if (hw.spelling) add(hw.spelling.words, hw.id + ":spell");
      (hw.missions || []).forEach(function (m) { if (m.type === "spelling") add(m.words, hw.id + ":" + m.id); });
    });
    return _hwWords;
  }
  function hwSpellWords(hw) {
    var out = [];
    if (hw.spelling) out = out.concat(hw.spelling.words);
    (hw.missions || []).forEach(function (m) { if (m.type === "spelling") out = out.concat(m.words); });
    return out;
  }
  // Words from homework already handed in go straight into the review cycle
  // (she learned them on paper), spread over 3 days so no test is too long.
  function seedPastHomework() {
    var t = today(), changed = false, i = 0;
    (window.HOMEWORK || []).forEach(function (hw) {
      if (hw.due >= t) return;
      hwSpellWords(hw).forEach(function (w) {
        var k = wordKey(w[0]);
        if (S.prog.words[k]) { if (!S.prog.words[k].s) { S.prog.words[k].s = 1; changed = true; } return; }
        S.prog.words[k] = { w: w[0], b: 1, r: 0, x: 0, first: t, last: hw.due, due: addDays(t, i++ % 3), s: 1, sen: w[1] };
        changed = true;
      });
    });
    return changed;
  }
  // Up to 6 words from earlier homework, weakest first, for the weekly test.
  function reviewWords(hw, exclude) {
    var keys = [];
    (window.HOMEWORK || []).forEach(function (h) {
      if (h.due >= hw.due) return;
      hwSpellWords(h).forEach(function (w) { var k = wordKey(w[0]); if (exclude.indexOf(k) < 0 && keys.indexOf(k) < 0) keys.push(k); });
    });
    var score = function (k) { var e = S.prog.words[k]; return e ? e.b * 10 - e.x * 3 : 15; };
    return shuffle(keys).sort(function (a, b) { return score(a) - score(b); }).slice(0, 6);
  }

  var SKILLS = {
    moreless: { name: "1, 10 and 100 more or less", gen: function () {
      var n = rand(120, 880), d = pick([1, 10, 100]), more = Math.random() < 0.5, ans = more ? n + d : n - d;
      var place = { 1: "ones", 10: "tens", 100: "hundreds" }[d], digit = Math.floor(n / d) % 10;
      var cross = more ? digit === 9 : digit === 0;
      return { q: "What is <b>" + d + " " + (more ? "more" : "less") + "</b> than <b>" + n + "</b>?", answer: ans,
        explain: d + " " + (more ? "more" : "less") + " changes the <b>" + place + "</b>: " + n + " → " + ans + "." + (cross ? " The " + place + " went " + (more ? "past 9" : "below 0") + ", so the next column changed too!" : "") };
    } },
    bonds10: { name: "Number bonds × 10", gen: function () {
      var a = rand(1, 7), b = rand(1, 9 - a), c = a + b, v = rand(0, 3);
      var fact = "You know <b>" + a + " + " + b + " = " + c + "</b>. ";
      if (v === 0) return { q: fact + "So what is <b>" + a * 10 + " + " + b * 10 + "</b>?", answer: c * 10, explain: "Everything is 10 times bigger: " + a * 10 + " + " + b * 10 + " = " + c * 10 + "." };
      if (v === 1) return { q: fact + "So what is <b>" + c * 10 + " − " + a * 10 + "</b>?", answer: b * 10, explain: "If " + a * 10 + " + " + b * 10 + " = " + c * 10 + ", then " + c * 10 + " − " + a * 10 + " = " + b * 10 + "." };
      if (v === 2) return { q: fact + "So what is <b>" + a * 100 + " + " + b * 100 + "</b>?", answer: c * 100, explain: "100 times bigger: " + a * 100 + " + " + b * 100 + " = " + c * 100 + "." };
      var right = Math.random() < 0.4;
      var says = right ? a * 10 + " + " + b * 10 + " = " + c * 10 : a * 10 + " + " + b + " = " + c * 10;
      return { q: fact + "🐢 Tiny says <b>" + says + "</b>. Is Tiny correct?", opts: ["Yes, Tiny is right", "No, Tiny is wrong"], answer: right ? 0 : 1,
        explain: right ? "Yes! 10 times " + a + " is " + a * 10 + ", and 10 times " + b + " is " + b * 10 + "."
          : "No! " + a * 10 + " + " + b + " = " + (a * 10 + b) + ". Tiny should say " + a * 10 + " + " + b * 10 + " = " + c * 10 + "." };
    } },
    colsub: { name: "Column subtraction", gen: function () {
      var a, b;
      do { a = rand(300, 899); b = rand(101, a - 100); } while (!((a % 10 < b % 10) || (Math.floor(a / 10) % 10 < Math.floor(b / 10) % 10)));
      return { q: "Use the column method: <b>" + a + " − " + b + "</b> = ?", answer: a - b, explain: "Start with the ones, and exchange when the top number is smaller:", worked: colWorked(a, b), paper: true };
    } }
  };
  function colWorked(a, b) {
    var d = function (n) { return [n % 10, Math.floor(n / 10) % 10, Math.floor(n / 100) % 10]; };
    var top = d(a), bot = d(b), cur = top.slice(), ch = [0, 0, 0];
    for (var p = 0; p < 2; p++) {
      if (cur[p] < bot[p]) {
        if (cur[p + 1] === 0) { cur[p + 2]--; cur[p + 1] += 10; ch[p + 2] = ch[p + 1] = 1; }
        cur[p + 1]--; cur[p] += 10; ch[p + 1] = ch[p] = 1;
      }
    }
    var ans = d(a - b), cols = [2, 1, 0];
    return '<div class="colgrid small">' +
      cols.map(function (c) { return '<div class="ch c' + c + '">' + "OTH"[c] + "</div>"; }).join("") +
      cols.map(function (c) { return '<div class="cex">' + (ch[c] ? cur[c] : "") + "</div>"; }).join("") +
      cols.map(function (c) { return '<div class="ctop ' + (ch[c] ? "crossed" : "") + '">' + top[c] + "</div>"; }).join("") +
      cols.map(function (c, j) { return '<div class="cbot">' + (j === 0 ? '<span class="minus">−</span>' : "") + bot[c] + "</div>"; }).join("") +
      '<div class="cline"></div>' + cols.map(function (c) { return '<div class="cans filled">' + ans[c] + "</div>"; }).join("") + "</div>";
  }
  function reviewSkillsFor(hw) {
    var seen = {}, out = [];
    (window.HOMEWORK || []).filter(function (h) { return h.due < hw.due; }).sort(function (x, y) { return x.due < y.due ? 1 : -1; }).forEach(function (h) {
      (h.skills || []).forEach(function (k) { if (SKILLS[k] && !seen[k]) { seen[k] = 1; out.push({ key: k, from: h.due }); } });
    });
    return out;
  }
  function hwMissions(hw) { return (hw.missions || []).slice(); }
  // Extra practice that is not part of the paper homework.
  function hwBonus(hw) {
    return reviewSkillsFor(hw).length ? { id: "review", type: "review", emoji: "🔁", colour: "teal", title: "Remember these!", sub: "Bonus maths from earlier weeks", bonus: true } : null;
  }

  VIEWS.hw_review = function (ctx) {
    var skills = reviewSkillsFor(ctx.hw), ms = mState(ctx.hw.id, ctx.m.id);
    $app.innerHTML = mTop(ctx) +
      '<div class="card center"><div style="font-size:56px">🔁</div><h2>Remember these?</h2><p>Quick questions on maths from your earlier homework, with new numbers.</p>' +
      '<div class="steps" style="text-align:left">' + skills.map(function (s) { return '<div>🧠 <span style="font-weight:800">' + esc(SKILLS[s.key].name) + '</span><br><span class="muted">from homework due ' + niceDate(s.from) + "</span></div>"; }).join("") + "</div>" +
      (ms.done ? "<p><b>Last time: " + ms.score + " / " + ms.total + "</b></p>" : "") +
      '<button class="btn block" id="go">' + (ms.done ? "Have another go" : "Let's go!") + "</button></div>";
    backToHub(ctx);
    on("#go", "click", function () {
      var qs = [];
      for (var i = 0; i < 8; i++) { var s = skills[i % skills.length]; var q = SKILLS[s.key].gen(); q.skill = s.key; q.from = s.from; qs.push(q); }
      go("reviewQ", { ctx: ctx, qs: shuffle(qs), i: 0, score: 0 });
    });
  };
  VIEWS.reviewQ = function (o) {
    var ctx = o.ctx, q = o.qs[o.i];
    $app.innerHTML = mTop(ctx, "Question " + (o.i + 1) + " of " + o.qs.length) +
      '<div class="progressbar"><div style="width:' + (o.i / o.qs.length * 100) + '%"></div></div>' +
      '<div class="card"><span class="chip">🔁 ' + esc(SKILLS[q.skill].name) + '</span><h2 style="margin:14px 0">' + q.q + "</h2>" +
      (q.opts ? q.opts.map(function (t, i) { return '<button class="choice" data-i="' + i + '">' + esc(t) + "</button>"; }).join("")
        : (q.paper ? '<p class="muted">Work it out on paper first ✏️</p>' : "") + '<input id="ans" class="spellinput" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="?"><div style="height:12px"></div><button class="btn block" id="ok">Check ✓</button>') +
      '<div id="fb"></div></div>';
    wireBack(function () { go("hw_review", ctx); });
    function done(ok) {
      if (ok) o.score++;
      if (q.fact) { noteMiss(q.fact[0], q.fact[1], !ok); save(); }
      $("#fb").innerHTML = '<div class="feedback ' + (ok ? "good" : "bad") + '">' + (ok ? pick(["Yes! ⭐", "You remembered! 🧠", "Brilliant! 🌟"]) + "<br>" : "Not quite. The answer is <b>" + (q.opts ? esc(q.opts[q.answer]) : q.answer) + "</b>.<br>") +
        '<small style="font-weight:500">' + q.explain + "</small>" + (!ok && q.worked ? q.worked : "") + "</div>" +
        '<button class="btn block" id="next">' + (o.i + 1 < o.qs.length ? "Next →" : "See my score") + "</button>";
      var c = $("#ok"); if (c) c.remove();
      on("#next", "click", function () {
        if (o.i + 1 < o.qs.length) return go("reviewQ", { ctx: ctx, qs: o.qs, i: o.i + 1, score: o.score });
        finishMission(ctx, { score: o.score, total: o.qs.length }, o.score);
        missionDone(ctx, '<div class="score">' + o.score + " / " + o.qs.length + "</div><p>" +
          (o.score >= 7 ? "Your brain remembered loads! 🧠" : "Good try! These will come back next week too.") + "</p>");
      });
    }
    if (q.opts) {
      $$(".choice").forEach(function (b) {
        b.addEventListener("click", function () {
          var i = +b.getAttribute("data-i");
          $$(".choice").forEach(function (c, j) { c.disabled = true; if (j === q.answer) c.classList.add("right"); else if (j === i) c.classList.add("wrong"); });
          done(i === q.answer);
        });
      });
    } else {
      focusSoon("#ans");
      var check = function () { var v = $("#ans").value.trim(); if (v === "") return; $("#ans").disabled = true; done(parseInt(v, 10) === q.answer); };
      on("#ok", "click", check);
      on("#ans", "keydown", function (e) { if (e.key === "Enter") check(); });
    }
  };

  function colAddWorked(a, b) {
    var top = digits3(a), bot = digits3(b), ans = digits3(a + b), carry = [0, 0, 0];
    for (var p = 0; p < 2; p++) if (top[p] + bot[p] + carry[p] >= 10) carry[p + 1] = 1;
    var cols = [2, 1, 0], shown = function (c) { return (c === 2 && b < 100) || (c === 1 && b < 10) ? "" : bot[c]; };
    return '<div class="colgrid small">' +
      cols.map(function (c) { return '<div class="ch c' + c + '">' + "OTH"[c] + "</div>"; }).join("") +
      cols.map(function (c) { return '<div class="ctop">' + top[c] + "</div>"; }).join("") +
      cols.map(function (c, j) { return '<div class="cbot">' + (j === 0 ? '<span class="minus">+</span>' : "") + shown(c) + "</div>"; }).join("") +
      '<div class="cline"></div>' + cols.map(function (c) { return '<div class="cans filled">' + ans[c] + "</div>"; }).join("") +
      cols.map(function (c) { return '<div class="ccarry">' + (carry[c] || "") + "</div>"; }).join("") + "</div>";
  }
  SKILLS.coladd = { name: "Column addition", gen: function () {
    var a, b;
    do { a = rand(120, 880); b = rand(12, 98); } while (!((a % 10 + b % 10 >= 10) || (Math.floor(a / 10) % 10 + Math.floor(b / 10) % 10 >= 10)) || a + b > 999);
    return { q: "Use the column method: <b>" + a + " + " + b + "</b> = ?", answer: a + b, explain: "Start with the ones. If a column makes 10 or more, carry the 1:", worked: colAddWorked(a, b), paper: true };
  } };

  SKILLS.times = { name: "Times tables", gen: function () {
    var tricky = trickyFacts(20), a, b;
    if (tricky.length && Math.random() < 0.5) { var f = pick(tricky).split("×"); a = +f[0]; b = +f[1]; if (Math.random() < 0.5) { var t = a; a = b; b = t; } }
    else { a = rand(2, 12); b = rand(2, 12); }
    return { q: "<b>" + a + " × " + b + "</b> = ?", answer: a * b, explain: tipFor(a, b), fact: [a, b] };
  } };

  SKILLS.to100 = { name: "Make 100", gen: function () {
    var n; do { n = rand(12, 88); } while (!(n % 10));
    return { q: "<b>" + n + " + ? = 100</b>", answer: 100 - n, explain: "Jump to the next ten, then to 100:", worked: to100Explain(n) };
  } };

  SKILLS.estimate = { name: "Estimating", gen: function () {
    var a, b; do { a = rand(112, 689); b = rand(108, 299); } while (a % 100 === 50 || b % 100 === 50 || a + b > 999);
    return { q: "Estimate <b>" + a + " + " + b + "</b> (round each to the nearest 100)", answer: r100(a) + r100(b), explain: "Round to the nearest 100:", worked: "<p>" + a + " → " + r100(a) + ", " + b + " → " + r100(b) + ". " + r100(a) + " + " + r100(b) + " = <b>" + (r100(a) + r100(b)) + "</b> (exact: " + (a + b) + ")</p>" };
  } };
  SKILLS.arrays = { name: "Arrays", gen: function () {
    var t = pick([3, 4, 8]), n = rand(2, 9);
    return { q: "An array has <b>" + t + " rows of " + n + "</b>. How many dots?", answer: t * n, explain: "Rows × dots in each row:", worked: arraySvg(t, n) + "<p>" + t + " × " + n + " = <b>" + t * n + "</b></p>" };
  } };
  // ----- parent view of homework -----
  function parentHomework(p) {
    var hws = (window.HOMEWORK || []).filter(function (hw) { return !hw.done && daysUntil(hw.due) >= -21; });
    return hws.map(function (hw) {
      var st = (p.hw || {})[hw.id] || {};
      var rows = hwMissions(hw).map(function (m) {
        var ms = st[m.id] || {}, detail = "";
        if (m.type === "spelling" && ms.total) detail = "Test " + ms.score + "/" + ms.total + (ms.wrong && ms.wrong.length ? " · missed " + ms.wrong.join(", ") : "");
        if (m.type === "colsub") detail = Object.keys(ms.solved || {}).length + "/" + m.sums.length + " sums";
        if (m.type === "predict" && ms.sentences) detail = ms.sentences.map(function (t) { return "“" + esc(t) + "”"; }).join("<br>");
        if (m.type === "compass") detail = (ms.quiz != null ? "Quiz " + ms.quiz + "/8. " : "") + (ms.answers ? HUNT.map(function (c) { return c + ": " + (ms.answers[c] || "—"); }).join(", ") : "");
        if (m.type === "coladd") detail = Object.keys(ms.solved || {}).length + "/" + m.sums.length + " sums";
        if (m.type === "describe" && ms.paragraph) detail = "“" + esc(ms.paragraph) + "”";
        if (m.type === "estimate" && ms.total) detail = "Estimating practice " + ms.score + "/" + ms.total;
        if (m.type === "selfie" && ms.plan) detail = "Plan: " + esc([ms.plan.look, ms.plan.personality, ms.plan.talents, ms.plan.sim1, ms.plan.sim2, ms.plan.met1, ms.plan.met2].join(" · "));
        if (m.type === "family" && ms.family) detail = ms.family.map(function (f) { return esc(f.who) + ": " + f.words.join(", "); }).join(" · ");
        if (m.type === "istate" && ms.mine) detail = "“I feel " + esc(ms.mine.feel) + " when " + esc(ms.mine.when) + ". So can you please " + esc(ms.mine.ask) + ".”";
        if (m.type === "arrays" && ms.total) detail = "Array game " + ms.score + "/" + ms.total;
        if (m.type === "schoolmap" && ms.route) detail = "Route: " + ms.route.map(esc).join(" → ");
        if (m.type === "breathe" && ms.log) detail = ms.log.map(function (e) { return niceDate(e.d) + ": " + esc(e.when) + (e.how ? " (" + esc(e.how) + ")" : ""); }).join("<br>");
        if (m.type === "diary" && ms.resp) detail = esc(ms.resp) + " · " + Object.keys(ms.log || {}).length + " days" + Object.keys(ms.log || {}).sort().map(function (d) { return ms.log[d].note ? "<br>" + niceDate(d) + ": " + esc(ms.log[d].note) : ""; }).join("");
        if (m.type === "rocks") detail = (ms.sorted != null ? "Rock or not " + ms.sorted + "/10. " : "") + (ms.quiz != null ? "Families quiz " + ms.quiz + "/6. " : "") +
          (ms.list || []).map(function (r) { return esc(r.thing) + " – " + esc(r.rock); }).join(", ");
        if (m.type === "rights") detail = (ms.people || []).map(function (x) { return esc(x.who) + ": the right " + esc(RIGHTS[x.right][1]) + (x.why ? " (" + esc(x.why) + ")" : ""); }).join("<br>");
        if (m.type === "spelling" && ms.pairs != null) detail += (detail ? " · " : "") + "Which-one game " + ms.pairs + "/10";
        if (m.type === "times") detail = (ms.best != null ? "Practice best " + ms.best + "/20" : "") +
          ((p.tt && Object.keys(p.tt).length) ? "<br>Tricky: " + Object.keys(p.tt).sort(function (x, y) { return p.tt[y] - p.tt[x]; }).slice(0, 8).join(", ") : "");
        if (m.type === "handwriting") detail = ms.game != null ? "Letter game " + ms.game + "/8" : "";
        if (m.type === "stoneage" && ms.labelGame != null) detail = "Label game " + ms.labelGame + "/5";
        if (m.type === "commissioner") detail = (ms.plans || []).map(function (x) { return "I would " + esc(x.what) + " because " + esc(x.why) + "."; }).join("<br>") + (Object.keys(ms.talk || {}).length ? "<br>Family talk: " + Object.keys(ms.talk).length + "/3" : "");
        if (m.type === "to100" && ms.total) detail = "Make 100 practice " + ms.score + "/" + ms.total;
        if (m.type === "venn" && ms.total) detail = "Venn sort " + ms.score + "/" + ms.total;
        if (m.type === "poem" && ms.total) detail = "Poem game " + ms.score + "/" + ms.total;
        if (m.type === "review" && ms.total) detail = "Maths review " + ms.score + "/" + ms.total;
        if (m.type === "discuss") detail = Object.keys(ms.talked || {}).length + "/" + m.questions.length + " talked about" +
          Object.keys(ms.notes || {}).filter(function (k) { return ms.notes[k]; }).map(function (k) { return "<br>" + (+k + 1) + ". " + esc(ms.notes[k]); }).join("");
        return "<tr><td>" + m.emoji + '</td><td><b>' + esc(m.title) + "</b><br>" + (ms.done ? "📱 practised ✓" : "📱 not practised") + " · " + (isMarked(hw, m.id) ? "✏️ marked done by a grown-up ✓" : onPaper(hw, ms, m.id) ? "✏️ on paper ✓" : "✏️ not on paper yet") +
          (detail ? '<br><span class="muted">' + detail + "</span>" : "") + "</td></tr>";
      }).join("");
      return '<div class="card"><h3>📝 Homework: ' + esc(hw.title) + '</h3><p class="muted">' + dueText(hw.due) + " · " + hwDoneCount(hw, st) + "/" + hwMissions(hw).length + " jobs done on paper" +
        (st.pet && st.pet.hatched ? " · 🐣 hatched " + esc(st.pet.name) : "") + "</p><table>" + rows + "</table></div>";
    }).join("");
  }


  boot();
})();
