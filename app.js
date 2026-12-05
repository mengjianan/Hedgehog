/* Hedgehog 语感词库 — 纯原生单文件应用（无框架、无构建、无外部请求）
 * 数据结构: {version, updated, lists: [{id, lang, title, speech, words: [...]}]}
 * 词条 ref = listId + '/' + 词头，收藏/进度都按 ref 存
 */
(function () {
  'use strict';

  var DATA = null;
  var LISTS = [];
  var LIST = {}; // id -> list
  var IDX = {}; // "listId/w" -> {l, x}
  var ALL = []; // 扁平索引（跨语言搜索用）
  var TAGS = {}; // 场景标签：ref -> edu/tech/env/health/travel/work（#2 场景厅装全库）
  var TABLES = []; // 基础表 [{id, lang, title, sections}]
  var TBY = {}; // id -> table
  var GRAMMARS = []; // 语法翼楼 [{id, lang, title, rooms}]
  var PASSAGES = []; // 雅思阅读真题文章库 [{id, lang, title, paras, qs}]
  var SCRIPTS = []; // 雅思听力情景脚本库 [{id, lang, part, title, script, qs}]
  var GBY = {}; // id -> grammar wing
  var session = null; // 当前巡游 {queue:[ref], idx, good, bad, mode, kind, ...}
  var pickMode = 'lr'; // 选厅模式：lr 听认 / ls 跟读 / rw 读写（旧单动作模式已删，并入三复合）
  var wordNav = null; // 词页导航上下文：{ref, next, prev}（词头区上滑/↓=下一个，左滑=下一个/右滑=上一个，Enter=标认识）
  var sessionSize = lsGet('hedgehog:session-size', 10); // 每轮站数（#4 背词页可设）
  var autoNextSec = lsGet('hedgehog:auto-next', 0); // 自动下一题秒数：0=关（默认），5/10/15（批2 #1）
  var autoNextTimer = null;
  var sceneLang = 'all'; // 词库页场景厅语言筛选：all/en/ko/ja
  var listShown = 100; // 词库列表懒渲染：首屏 100，滚动加载更多
  var listShownFor = '';

  var LANG_NAME = { en: '英语', ko: '韩语', ja: '日语' };
  var APP_VER = 'v2026-12-05.3'; // 页脚版本号：看到它就知道手机跑的是哪版

  // 细线图标（韩系极简：不用 emoji）
  var ICON = {
    sound:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M17.8 6.8a7 7 0 0 1 0 10.4"/></svg>',
    star:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.6l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.4l-5.1 2.6 1.1-5.6-4.2-3.9 5.7-.7L12 3.6z"/></svg>',
    pen:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.12 2.12 0 0 0-3-3L5 17v3z"/><path d="M14.5 6.5l3 3"/></svg>',
    keyboard:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h12"/></svg>',
    mic:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18.5V21"/></svg>',
    play:
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
    pause:
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
    up:
      '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    down:
      '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>'
  };

  var PAPER_CLASSES = ['paper-grid', 'paper-lined', 'paper-blank'];

  function applyPaper(p) {
    var page = $('page');
    if (!page) return;
    PAPER_CLASSES.forEach(function (c) { page.classList.remove(c); });
    page.classList.add(PAPER_CLASSES.indexOf(p) >= 0 ? p : 'paper-grid');
  }

  function initPage() {
    var d = new Date();
    var days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var pd = $('pageDate');
    if (pd) {
      pd.textContent =
        d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + days[d.getDay()];
    }
    applyPaper(lsGet('hedgehog:paper', 'paper-grid'));
    var pb = $('paperBtn');
    if (pb) {
      pb.addEventListener('click', function () {
        var cur = lsGet('hedgehog:paper', 'paper-grid');
        var next = PAPER_CLASSES[(PAPER_CLASSES.indexOf(cur) + 1) % PAPER_CLASSES.length];
        lsSet('hedgehog:paper', next);
        applyPaper(next);
      });
    }
  }

  // ---------- 小工具 ----------
  var $ = function (id) { return document.getElementById(id); };
  var te = new TextEncoder();
  var td = new TextDecoder();

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function b64ToU8(s) {
    var bin = atob(s);
    var a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }

  // 续章同步写 Gitee 时需要 base64(UTF-8)；按 32KB 分段，续章攒多了 apply 也不会爆栈
  function b64U8(a) {
    var s = '';
    for (var i = 0; i < a.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
    }
    return btoa(s);
  }

  function lsGet(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) { return fallback; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  // ---------- 词库缓存（IndexedDB）----------
  // localStorage 只有 5MB，三语全量词库解密后装不下，大对象一律进 IDB
  var IDB_NAME = 'hedgehog';
  var idbDb = null;
  function idbOpen() {
    if (!idbDb) {
      idbDb = new Promise(function (resolve, reject) {
        var rq = indexedDB.open(IDB_NAME, 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('kv'); };
        rq.onsuccess = function () { resolve(rq.result); };
        rq.onerror = function () { reject(rq.error); };
      });
    }
    return idbDb;
  }
  function idbGet(key) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var rq = db.transaction('kv').objectStore('kv').get(key);
        rq.onsuccess = function () { resolve(rq.result || null); };
        rq.onerror = function () { reject(rq.error); };
      });
    });
  }
  function idbSet(key, val) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(val, key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }
  function idbDel(key) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').delete(key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function favs() { return lsGet('hedgehog:favs', []); }
  function known() { return lsGet('hedgehog:known', {}); }
  function isFav(ref) { return favs().indexOf(ref) !== -1; }

  function toggleFav(ref) {
    var list = favs();
    var i = list.indexOf(ref);
    if (i === -1) list.push(ref); else list.splice(i, 1);
    lsSet('hedgehog:favs', list);
    return i === -1;
  }

  function wordHref(e) {
    return '#/word/' + e.l.id + '/' + encodeURIComponent(e.x.w);
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function now() { return Date.now(); }
  var DAY_MS = 86400000;

  // ---------- 间隔重复（hedgehog:due = {ref: {s:阶段, d:到期毫秒}}） ----------
  var DUE_INTERVALS = [1, 3, 7, 15]; // 天

  function dueMap() { return lsGet('hedgehog:due', {}); }
  function saveDue(m) { lsSet('hedgehog:due', m); }

  function dueRefsNow() {
    var m = dueMap();
    return Object.keys(m).filter(function (ref) {
      return IDX[ref] && m[ref].d <= now();
    });
  }
  function listDueCount(l) {
    var m = dueMap();
    var t = now();
    return l.words.reduce(function (n, x) {
      var e = m[l.id + '/' + x.w];
      return n + (e && e.d <= t ? 1 : 0);
    }, 0);
  }
  // 学习结果入调度：good 晋级 1→3→7→15 天；bad 回炉明天再来
  function scheduleRef(ref, good) {
    var m = dueMap();
    if (good) {
      var s = m[ref] ? Math.min(m[ref].s + 1, DUE_INTERVALS.length - 1) : 0;
      m[ref] = { s: s, d: now() + DUE_INTERVALS[s] * DAY_MS };
    } else {
      m[ref] = { s: 0, d: now() + DAY_MS };
    }
    saveDue(m);
  }

  // ---------- 打卡格（hedgehog:stamps = {"YYYY-MM-DD": 轮数}） ----------
  function dateKey(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function logStamp() {
    var m = lsGet('hedgehog:stamps', {});
    var k = dateKey(new Date());
    m[k] = (m[k] || 0) + 1;
    lsSet('hedgehog:stamps', m);
  }
  // 连续天数：从今天（或昨天，今天还没打卡不算断）往前数连续有打卡的天数
  function streakDays() {
    var m = lsGet('hedgehog:stamps', {});
    var d = new Date();
    if (!m[dateKey(d)]) d.setDate(d.getDate() - 1);
    var n = 0;
    while (m[dateKey(d)]) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }
  // 本周完成度：本周（周一起）已打卡天数 / 7
  function weekRatio() {
    var m = lsGet('hedgehog:stamps', {});
    var d = new Date();
    var dow = (d.getDay() + 6) % 7;
    var monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow);
    var on = 0;
    for (var i = 0; i <= dow; i++) {
      var dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      if (m[dateKey(dt)]) on++;
    }
    return { on: on, total: 7 };
  }
  function weeklyHTML() {
    var m = lsGet('hedgehog:stamps', {});
    var names = ['一', '二', '三', '四', '五', '六', '日'];
    var d = new Date();
    var dow = (d.getDay() + 6) % 7; // 周一=0
    var monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow);
    var cells = '';
    for (var i = 0; i < 7; i++) {
      var dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      var n = m[dateKey(dt)] || 0;
      cells +=
        '<div class="wk-cell ' + (n ? 'on ' : '') + (i === dow ? 'today' : '') + '">' +
        '<em>' + names[i] + '</em><span>' + (n || '·') + '</span></div>';
    }
    return (
      '<div class="weekly"><p class="picker-h">本周打卡</p>' +
      '<div class="wk-row">' + cells + '</div></div>'
    );
  }

  // ---------- 拼写判定（英文精确；韩日接受本国字或罗马音） ----------
  function normText(s) {
    return String(s)
      .toLowerCase()
      .trim()
      .replace(/['’.\s\-_/·[\]]/g, '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
  }
  function checkSpelling(input, x) {
    if (!input) return false;
    var a = normText(input);
    if (!a) return false;
    if (a === normText(x.w)) return true;
    // 非 ASCII 目标（韩/日）：罗马音也算对（取 pron 中的拉丁片段）
    if (/[^\x00-\x7F]/.test(x.w)) {
      var lat = String(x.pron || '').match(/[a-zA-Z][a-zA-Z ōūēīāśń]*/);
      if (lat && normText(lat[0]) === a) return true;
    }
    return false;
  }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }

  // ---------- 密码解密（PBKDF2 -> AES-GCM） ----------
  // data/words.enc.gz：明文预压缩 + 双层 gzip（原 10.5MB → 3.1MB）。
  // 下载源链：国内代理优先（gh-proxy/ghfast）→ GitHub Pages 兜底，按字节数校验防串源；
  // 进度按同字节单位计算，不再超 100%。密文暂存 Cache Storage（按 ETag 指纹）。
  var ENC_CACHE = 'hedgehog-enc';
  var ENC_PATH = 'data/words.enc.gz';
  var ENC_SOURCES = [
    'https://gh-proxy.com/https://raw.githubusercontent.com/mengjianan/hedgehog/main/data/words.enc.gz',
    'https://ghfast.top/https://raw.githubusercontent.com/mengjianan/hedgehog/main/data/words.enc.gz',
    'data/words.enc.gz'
  ];
  function withTimeout(p, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('timeout')); }, ms);
      p.then(function (v) { clearTimeout(t); resolve(v); },
             function (e) { clearTimeout(t); reject(e); });
    });
  }
  function netErr(e) {
    var err = e instanceof Error ? e : new Error(String(e));
    err.net = true; // 标记网络失败：界面提示「网络太慢」而非「密码不对」
    return err;
  }

  // gzip 解压（浏览器 DecompressionStream）
  function gunzipBuf(buf) {
    return new Promise(function (resolve, reject) {
      if (typeof DecompressionStream === 'undefined') {
        var e = new Error('浏览器过旧无法解压词库，请更新 Chrome/Safari/Edge');
        e.friendly = true;
        reject(e);
        return;
      }
      try {
        var ds = new DecompressionStream('gzip');
        var stream = new Blob([buf]).stream().pipeThrough(ds);
        new Response(stream).arrayBuffer().then(resolve, reject);
      } catch (e2) { reject(e2); }
    });
  }

  // 文件字节 → {iv, data, z}（外壳 gunzip + JSON）
  function parseEncBytes(bytes) {
    return gunzipBuf(bytes).then(function (ab) {
      return JSON.parse(td.decode(ab));
    });
  }

  // 多源下载：每源最多 2 次尝试，失败/尺寸不符换下一源
  // expectSize 来自 GitHub HEAD（同文件字节数），尺寸不符视为串源/损坏
  function downloadEnc(onProgress, expectSize) {
    var srcIdx = 0;
    function trySource() {
      var url = ENC_SOURCES[srcIdx];
      var attempt = 0;
      function once() {
        attempt++;
        return fetch(url, { cache: 'no-store' }).then(function (res) {
          if (!res.ok) throw new Error('http ' + res.status);
          var total = expectSize || parseInt(res.headers.get('Content-Length'), 10) || 0;
          if (!res.body || typeof res.body.getReader !== 'function' || !total) {
            // 老浏览器不支持流式读取：整块拿，120 秒看门狗
            return withTimeout(res.arrayBuffer(), 120000).then(function (buf) {
              onProgress(buf.byteLength, total || buf.byteLength);
              if (expectSize && buf.byteLength !== expectSize) {
                var em = new Error('size mismatch'); em.srcFail = true; throw em;
              }
              return new Uint8Array(buf);
            });
          }
          var reader = res.body.getReader();
          var chunks = [], got = 0;
          function readChunk() {
            return new Promise(function (resolve, reject) {
              var t = setTimeout(function () {
                try { reader.cancel(); } catch (e) {}
                reject(new Error('enc read timeout'));
              }, 60000);
              reader.read().then(
                function (r) { clearTimeout(t); resolve(r); },
                function (e) { clearTimeout(t); reject(e); }
              );
            });
          }
          function loop() {
            return readChunk().then(function (r) {
              if (r.done) {
                // 尺寸不符且还有下一源 → 换源；最后一源接受（GCM 认证兜底）
                if (expectSize && got !== expectSize && srcIdx < ENC_SOURCES.length - 1) {
                  var em = new Error('size mismatch'); em.srcFail = true; throw em;
                }
                var out = new Uint8Array(got), off = 0;
                chunks.forEach(function (c) { out.set(c, off); off += c.length; });
                return out;
              }
              chunks.push(r.value); got += r.value.length;
              onProgress(got, total);
              return loop();
            });
          }
          return loop();
        }).catch(function (e) {
          if (e.srcFail) throw e; // 尺寸错直接换源，不在本源重试
          if (attempt < 2) {
            return new Promise(function (r) { setTimeout(r, 1000); }).then(once);
          }
          var se = new Error('source fail: ' + e.message); se.srcFail = true; throw se;
        });
      }
      return once().catch(function (e) {
        if (e.srcFail && srcIdx < ENC_SOURCES.length - 1) { srcIdx++; return trySource(); }
        throw netErr(e);
      });
    }
    return trySource();
  }

  // 取密文：HEAD 拿指纹+尺寸 → Cache 命中且指纹一致直接用；否则多源现下
  function loadEnc(onProgress) {
    return withTimeout(fetch('data/salt'), 30000).then(function (saltResp) {
      if (!saltResp.ok) throw new Error('salt missing');
      return withTimeout(saltResp.arrayBuffer(), 30000);
    }).then(function (saltBuf) {
      var salt = new Uint8Array(saltBuf);
      return withTimeout(fetch(ENC_PATH, { method: 'HEAD', cache: 'no-store' }), 30000)
        .then(function (head) {
          var et = head.ok ? (head.headers.get('ETag') || head.headers.get('Last-Modified')) : null;
          var size = head.ok ? (parseInt(head.headers.get('Content-Length'), 10) || 0) : 0;
          if (typeof caches === 'undefined') return { salt: salt, etag: et, size: size, bytes: null };
          return caches.open(ENC_CACHE).then(function (c) {
            return c.match(ENC_PATH).then(function (hit) {
              if (!hit) return null;
              var cet = hit.headers.get('ETag') || hit.headers.get('Last-Modified');
              // et 为空（HEAD 失败，如离线）时有缓存就用；否则指纹必须一致
              if (!et || (cet && cet === et)) {
                return withTimeout(hit.arrayBuffer(), 30000).then(function (ab) {
                  return { salt: salt, etag: et, size: size, bytes: new Uint8Array(ab) };
                });
              }
              return null;
            });
          }).catch(function () { return null; })
            .then(function (cached) { return cached || { salt: salt, etag: et, size: size, bytes: null }; });
        }).catch(function () {
          // HEAD 失败（离线等）：没有可靠指纹，直接走现下，成败由 downloadEnc 决定
          return { salt: salt, etag: null, size: 0, bytes: null };
        });
    }).then(function (ctx) {
      if (ctx.bytes) {
        onProgress(ctx.bytes.length, ctx.bytes.length); // 缓存命中：直接满格
        return parseEncBytes(ctx.bytes).then(function (blob) {
          return { salt: ctx.salt, etag: ctx.etag, blob: blob };
        });
      }
      return downloadEnc(onProgress, ctx.size).then(function (bytes) {
        // 暂存密文备输错密码重试（失败不影响解锁）
        if (ctx.etag && typeof caches !== 'undefined') {
          try {
            var store = new Response(bytes.slice(0), {
              headers: { 'Content-Type': 'application/gzip', 'ETag': ctx.etag }
            });
            caches.open(ENC_CACHE).then(function (c) { c.put(ENC_PATH, store); }).catch(function () {});
          } catch (e2) {}
        }
        return parseEncBytes(bytes).then(function (blob) {
          return { salt: ctx.salt, etag: ctx.etag, blob: blob };
        });
      });
    });
  }

  // onStage('download'|'decrypt') 驱动界面分段提示；onProgress(got, total) 汇报字节进度
  async function unlock(password, onStage, onProgress) {
    onStage('download');
    var ctx = await loadEnc(onProgress);
    onStage('decrypt');
    var blob = ctx.blob;
    var base = await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveKey']);
    var key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: ctx.salt, iterations: blob.iter, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    var plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToU8(blob.iv) },
      key,
      b64ToU8(blob.data)
    );
    // z:1 = 明文在加密前做过 gzip，需要再解一层
    var bankBuf = blob.z ? await gunzipBuf(plain) : plain;
    // 记下词库指纹：下次启动对比线上，词库更新过就要求重新解锁
    try {
      if (ctx.etag) localStorage.setItem('hedgehog:etag', ctx.etag);
    } catch (e) {}
    return JSON.parse(td.decode(bankBuf));
  }

  function setData(data) {
    DATA = data;
    TAGS = data.tags || {};
    LISTS = data.lists || [];
    LIST = {};
    IDX = {};
    ALL = [];
    LISTS.forEach(function (l) {
      LIST[l.id] = l;
      (l.words || []).forEach(function (x) {
        var ref = l.id + '/' + x.w;
        var e = { l: l, x: x, ref: ref };
        IDX[ref] = e;
        ALL.push(e);
      });
    });
    TABLES = data.tables || [];
    TBY = {};
    TABLES.forEach(function (t) { TBY[t.id] = t; });
    GRAMMARS = data.grammars || [];
    GBY = {};
    GRAMMARS.forEach(function (g) { GBY[g.id] = g; });
    PASSAGES = data.passages || []; // 雅思阅读真题文章库
    SCRIPTS = data.scripts || []; // 雅思听力情景脚本库
    // 图像钩子 / 助记 旁路表挂到词条上
    var hooks = data.hooks || {};
    LISTS.forEach(function (l) {
      (l.words || []).forEach(function (x) {
        var h = hooks[l.id + '/' + x.w];
        if (h) {
          x.img = h.img;
          x.mn = h.mn;
        }
      });
    });
  }

  var voicesCache = [];
  function loadVoices() {
    try { voicesCache = window.speechSynthesis.getVoices() || []; } catch (e) { voicesCache = []; }
  }
  if (window.speechSynthesis) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }
  function pickVoice(lang) {
    if (!voicesCache.length) loadVoices();
    var pref = String(lang || 'en').slice(0, 2).toLowerCase();
    for (var i = 0; i < voicesCache.length; i++) {
      var vl = String(voicesCache[i].lang || '').toLowerCase().replace('_', '-');
      if (vl.slice(0, 2) === pref) return voicesCache[i];
    }
    return null; // 没有匹配语言的语音：交给系统默认（可能无声，见说明）
  }

  var YOUDAO_LE = { en: 'en', ja: 'jap', ko: 'ko', zh: 'zh' };

  function toast(msg) {
    var t = $('toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.className = 'toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }

  // 发音：自动按语种路由——优先有道发音音频（英日韩真人级，国内可直连），
  // 拿不到（断网/接口挂）再回退系统 TTS（选设备里对应语言的语音包）
  // 原始文本发音（表格点读共用）：text=要读的内容，le=语言，label=提示词，e=词条（可选，失败时回退系统朗读）
  function playAudio(text, le, label, e) {
    var url =
      'https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(text) + '&le=' + le;
    var a = new Audio();
    a.preload = 'auto';
    a.src = url;
    var settled = false;
    a.addEventListener('canplay', function () {
      // 不显示单词：听辨/听认场景弹词等于泄题
      if (!settled) { settled = true; toast('▶'); }
    });
    a.addEventListener('error', function () {
      if (!settled) { settled = true; toast('发音源不可用'); }
      if (e) speakTTS(e);
    });
    var p = a.play();
    if (p && p.catch) {
      p.catch(function () {
        if (!settled) { settled = true; toast('播放被拦，再点一次试试'); }
        if (e) speakTTS(e);
      });
    }
  }

  function speak(ref) {
    var e = IDX[ref];
    if (!e) return;
    playAudio(e.x.w, YOUDAO_LE[e.l.lang] || 'en', e.x.w, e);
  }

  function speakTTS(e) {
    if (!window.speechSynthesis) return;
    var u = new SpeechSynthesisUtterance(e.x.w);
    u.lang = e.l.speech || 'en-US';
    var v = pickVoice(u.lang);
    if (v) u.voice = v;
    else if (e.l.lang && e.l.lang !== 'en') {
      toast('本机无' + (LANG_NAME[e.l.lang] || '') + '语音包（系统朗读会无声）');
    }
    u.rate = 0.9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    // iOS/Safari 有时念完前一句就卡住：300ms 后兜底 resume
    setTimeout(function () {
      try { if (window.speechSynthesis.speaking) window.speechSynthesis.resume(); } catch (err) {}
    }, 300);
  }

  var lastAutoRef = null; // 自动朗读去重：同一词页内交互不重复播

  function pendingCount(l) {
    var k = known();
    return l.words.filter(function (x) { return !k[l.id + '/' + x.w]; }).length;
  }

  function isScene(l) { return l.group === 'scene'; }
  function coreLists() { return LISTS.filter(function (l) { return !isScene(l); }); }
  function sceneLists() { return LISTS.filter(isScene); }
  function isLit(l) { return l.words.length > 0 && pendingCount(l) === 0; }

  // 场景厅词条 = 同语言同主题的全库标签词（#2 选A：贴切才归类）+ 场景厅原精选词，按词形去重
  function sceneEntries(l) {
    var topic = (l.id.split('-').pop() || '').toLowerCase();
    var out = [], seen = {};
    (l.words || []).forEach(function (x) {
      seen[x.w] = 1;
      out.push({ l: l, x: x, ref: l.id + '/' + x.w });
    });
    ALL.forEach(function (e) {
      if (e.l.lang === l.lang && TAGS[e.ref] === topic && !seen[e.x.w]) {
        seen[e.x.w] = 1;
        out.push(e);
      }
    });
    return out;
  }

  // ---------- 视图：首页（门厅搜索 + 快捷入口） ----------
  // 进度可视化（批5 B）：掌握词数 / 连续天数 / 本周完成度
  function homeProgressHTML() {
    var mastered = 0;
    var k = known();
    Object.keys(k).forEach(function (ref) { if (k[ref]) mastered++; });
    var streak = streakDays();
    var wk = weekRatio();
    var wkPct = Math.round((wk.on / wk.total) * 100);
    return (
      '<div class="home-prog" role="group" aria-label="学习进度">' +
      '<div class="hp-cell"><b>' + mastered + '</b><span>掌握词数</span></div>' +
      '<div class="hp-cell"><b>' + streak + '</b><span>连续天数</span></div>' +
      '<div class="hp-cell"><b>' + wkPct + '%</b><span>本周 ' + wk.on + '/' + wk.total + ' 天</span></div>' +
      '</div>'
    );
  }

  function viewHome() {
    var coreWords = coreLists().reduce(function (n, l) { return n + l.words.length; }, 0);
    var scenes = sceneLists();
    var litCount = scenes.filter(isLit).length;
    var dueAll = dueRefsNow().length;
    var halls =
      '<div class="halls">' +
      '<a class="hall hall-link" href="#/categories">' +
      '<span class="k">HALL</span><b>词库</b><small>核心词 ' + coreWords + ' · 场景厅</small></a>' +
      '<a class="hall hall-link" href="#/study">' +
      '<span class="k">TOUR</span><b>背词</b><small>巡游与复习</small></a>' +
      '<a class="hall hall-link" href="#/tables">' +
      '<span class="k">STUDY</span><b>基础表</b><small>词根 · 音表</small></a>' +
      '<a class="hall hall-link" href="#/grammar">' +
      '<span class="k">GRAMMAR</span><b>语法</b><small>三语语法宫</small></a>' +
      '<a class="hall hall-link" href="#/exam">' +
      '<span class="k">EXAM</span><b>考场</b><small>JLPT / TOPIK / IELTS 仿真卷</small></a>' +
      '<a class="hall hall-link" href="#/favorites">' +
      '<span class="k">CABINET</span><b>收藏</b><small>' + favs().length + ' 件</small></a>' +
      '</div>';
    return (
      '<div class="hero">' +
      '<img class="sticker hero-sticker" src="icons/sticker-hog.svg" alt="" />' +
      '<h2>语感宫殿</h2>' +
      '<p class="sub">学习走宫殿 · 查询走门厅</p>' +
      '<div class="search-row"><input id="q" type="search" placeholder="门厅搜索：abolish / 마음 / 環境" autocomplete="off" /></div>' +
      '</div>' +
      '<div class="results" id="results"></div>' +
      homeProgressHTML() +
      halls +
      '<div class="data-row">' +
      '<button class="mini-btn" data-act="export-data">导出进度</button>' +
      '<button class="mini-btn" data-act="import-data">导入进度</button>' +
      '<button class="mini-btn" data-act="refresh-words">刷新词库</button>' +
      '<button class="mini-btn" data-act="api-cfg">API 配置' + (relayKey() ? ' · 已填' : '') + '</button>' +
      '<input type="file" id="importFile" accept=".json,application/json" hidden />' +
      '</div>' +
      (API_OPEN ? apiCfgHTML() : '') +
      '<div class="home-stat">场景厅 <b>' + litCount + '/' + scenes.length + '</b> 已点亮' +
      (dueAll ? ' · ↻ <b>' + dueAll + '</b> 待复习' : '') + '</div>' +
      '<p class="footnote">Hedgehog · 语感宫殿 · ' + APP_VER + '</p>'
    );
  }

  function renderResults(q) {
    var box = $('results');
    if (!box) return;
    q = q.trim().toLowerCase();
    // 搜索出结果时首页让出「一屏」约束，改回可滚，避免结果被 overflow:hidden 裁掉
    document.body.classList.toggle('has-results', !!q);
    if (!q) { box.innerHTML = ''; return; }
    var hits = ALL.filter(function (e) {
      return (
        e.x.w.toLowerCase().indexOf(q) !== -1 ||
        (e.x.zh || '').indexOf(q) !== -1 ||
        (e.x.sense || '').toLowerCase().indexOf(q) !== -1 ||
        (e.x.pron || '').toLowerCase().indexOf(q) !== -1
      );
    });
    if (!hits.length) {
      box.innerHTML = '<div class="empty">没找到「' + esc(q) + '」</div>';
      return;
    }
    box.innerHTML = hits
      .map(function (e) {
        return (
          '<a class="result" href="' + wordHref(e) + '">' +
          '<b>' + esc(e.x.w) + '</b><i>' + esc(e.x.pron) + '</i>' +
          '<span>' + esc(e.x.zh) + '</span>' +
          '<em class="lang-tag lang-' + e.l.lang + '">' + (LANG_NAME[e.l.lang] || e.l.lang) + '</em></a>'
        );
      })
      .join('');
  }

  // ---------- 视图：词库 / 列表 / 详情 ----------
  function viewCategories() {
    var wordCards = coreLists().map(function (l) {
      var pend = pendingCount(l);
      return (
        '<a class="card cat-card lang-' + l.lang + '" href="#/categories/' + l.id + '">' +
        '<span><b>' + esc(l.title) + '</b><small>' +
        (LANG_NAME[l.lang] || l.lang) + ' · ' + l.words.length + ' 词 · 待学 ' + pend +
        '</small></span><span>→</span></a>'
      );
    }).join('');
    var mini = function (title, en, meta, href, lang) {
      return (
        '<a class="mini-card' + (lang ? ' lang-' + lang : '') + '" href="' + href + '">' +
        '<span class="en">' + esc(en) + '</span>' +
        '<b>' + esc(title) + '</b>' +
        '<small>' + meta + '</small></a>'
      );
    };
    var sceneChips =
      '<div class="filter-chips">' +
      [['all', '全部'], ['en', '英语'], ['ko', '韩语'], ['ja', '日语']]
        .map(function (p) {
          return (
            '<button class="fchip' + (sceneLang === p[0] ? ' on' : '') +
            '" data-act="scene-filter" data-lang="' + p[0] + '">' + p[1] + '</button>'
          );
        })
        .join('') +
      '</div>';
    var sceneCards = sceneLists()
      .filter(function (l) { return sceneLang === 'all' || l.lang === sceneLang; })
      .map(function (l) {
        var es = sceneEntries(l); // 全库该场景词（#2）
        var total = es.length;
        var k = known();
        var mastered = es.filter(function (e) { return k[e.ref]; }).length;
        var dc = listDueCount(l);
        return mini(
          l.title,
          l.enName || '',
          total + ' 词 · ' + (isLit(l) ? '● 已点亮' : mastered + '/' + total) + (dc ? ' · ↻' + dc : ''),
          '#/categories/' + l.id,
          l.lang
        );
      })
      .join('');
    return (
      '<h2>词库</h2>' + modeSegHTML() + wordCards +
      '<h2 class="group-h">场景厅</h2>' + sceneChips +
      '<div class="wordlist">' + sceneCards + '</div>'
    );
  }

  function viewList(listId) {
    var l = LIST[listId];
    if (!l) return viewCategories();
    if (isScene(l)) return viewRoom(l);
    // 懒渲染：整页 5,500+ 词块会卡 1-3 秒，首屏 100 +「加载更多」
    if (listShownFor !== listId) { listShownFor = listId; listShown = 100; }
    var shown = l.words.slice(0, listShown);
    var chips = shown
      .map(function (x) {
        return (
          '<a class="word-chip" href="#/word/' + l.id + '/' + encodeURIComponent(x.w) + '">' +
          '<b>' + esc(x.w) + '</b><small>' + esc(x.zh) + '</small></a>'
        );
      })
      .join('');
    var more = l.words.length > listShown
      ? '<button class="mini-btn" data-act="list-more">加载更多（已显示 ' + shown.length + '/' + l.words.length + '）</button>'
      : '';
    return (
      '<a class="back-link" href="#/categories">← 词库</a>' +
      '<h2>' + esc(l.title) + '</h2>' +
      '<div class="wordlist">' + chips + '</div>' + more
    );
  }

  // 场景厅房间页（展位号 + 陈设钩子）
  function viewRoom(l) {
    // 场景厅 = 全库该场景标签词 + 原精选词（#2 选A），同样懒渲染
    if (listShownFor !== 'room:' + l.id) { listShownFor = 'room:' + l.id; listShown = 100; }
    var entries = sceneEntries(l);
    var total = entries.length;
    var k = known();
    var mastered = entries.filter(function (e) { return k[e.ref]; }).length;
    var lit = isLit(l);
    var dc = listDueCount(l);
    var chips = entries.slice(0, listShown)
      .map(function (e, i) {
        return (
          '<a class="word-chip" href="#/word/' + e.l.id + '/' + encodeURIComponent(e.x.w) + '">' +
          '<span class="slot">No.' + (i + 1) + ' 展台</span>' +
          '<b>' + esc(e.x.w) + '</b><small>' + esc(e.x.zh) + '</small></a>'
        );
      })
      .join('');
    var more = entries.length > listShown
      ? '<button class="mini-btn" data-act="list-more">加载更多（已显示 ' + Math.min(listShown, entries.length) + '/' + total + '）</button>'
      : '';
    return (
      '<a class="back-link" href="#/home">← 宫殿总图</a>' +
      '<div class="room-head lang-' + l.lang + '">' +
      '<span class="room-en">' + esc(l.enName || l.title) + '</span>' +
      '<h2>' + esc(l.title) + '</h2>' +
      '<span class="prog' + (lit ? ' on' : '') + '">' +
      (lit ? '● 已点亮' : '○ 未点亮') + ' · ' + mastered + '/' + total +
      (dc ? ' · <span class="due-b">↻ ' + dc + ' 待复习</span>' : '') +
      '</span></div>' +
      '<div class="dress">' + esc(l.dress || '') + '</div>' +
      '<div class="wordlist">' + chips + '</div>' + more +
      '<p class="footnote">走完整厅点亮房间 · 点词进详情看宫殿地址</p>'
    );
  }

  // 构词解剖：扫描词根词缀表，找出这个单词里藏着的已知语素（零人工，纯计算）
  function morphemesOf(w) {
    var t = TBY['en-roots'];
    if (!t) return [];
    var low = w.toLowerCase();
    var out = [];
    (t.sections || []).forEach(function (s) {
      var kind = /前缀/.test(s.title) ? '前缀' : /后缀/.test(s.title) ? '后缀' : '词根';
      (s.rows || []).forEach(function (r) {
        String(r.form || '')
          .split('/')
          .forEach(function (f0) {
            var f = f0.trim().toLowerCase().replace(/[①②]/g, '');
            if (f.length < 2) return;
            var hit = '';
            if (kind === '前缀' && low.indexOf(f) === 0 && low.length > f.length) hit = '前缀';
            else if (kind === '后缀' && low.length > f.length + 2 && low.lastIndexOf(f) === low.length - f.length) hit = '后缀';
            else if (kind === '词根' && low.indexOf(f) !== -1 && low.length > f.length) hit = '词根';
            if (hit && out.length < 5 && !out.some(function (o) { return o.f === f; })) {
              out.push({ f: f, m: r.meaning, kind: hit });
            }
          });
      });
    });
    return out;
  }

  function viewWord(listId, w) {
    var e = IDX[listId + '/' + w];
    if (!e) {
      return (
        '<a class="back-link" href="#/categories">← 词库</a>' +
        '<div class="empty"><img class="sticker sticker-sm" src="icons/sticker-hog.svg" alt="" />' +
        '<div>词库里还没有「' + esc(w) + '」</div></div>'
      );
    }
    var x = e.x;
    var l = e.l;
    var fav = isFav(e.ref);
    var ex = (x.ex || [])
      .map(function (it) {
        return '<div class="ex"><div class="en">' + esc(it.en) + '</div><div class="zh">' + esc(it.zh) + '</div></div>';
      })
      .join('');
    var collo = (x.collo || [])
      .map(function (c) { return '<span>' + esc(c) + '</span>'; })
      .join('');
    var addr = '';
    if (isScene(l)) {
      var slotNo = l.words.indexOf(x) + 1;
      addr =
        '<div class="locus-addr"><i>PALACE ADDRESS</i> ' +
        esc(l.title) + ' · No.' + slotNo + ' 展台</div>';
    }
    var hookSec = '';
    if (x.img || x.mn) {
      hookSec =
        '<div class="entry-section"><span class="entry-label">记忆钩子</span>' +
        (x.img ? '<p class="hook-img">' + esc(x.img) + '</p>' : '') +
        (x.mn ? '<p class="hook-mn">' + esc(x.mn) + '</p>' : '') +
        '</div>';
    }
    var morphSec = '';
    if (l.lang === 'en') {
      var mm = morphemesOf(x.w);
      if (mm.length) {
        morphSec =
          '<div class="entry-section"><span class="entry-label">构词解剖</span><div class="collo">' +
          mm
            .map(function (o) {
              return '<span><b>' + esc(o.f) + '</b> ' + esc(o.m) + '（' + o.kind + '）</span>';
            })
            .join('') +
          '</div></div>';
      }
    }
    var sents = lsGet('hedgehog:sentences', {});
    var sentSec =
      '<div class="entry-section"><span class="entry-label">造句本 · 我的例句</span>' +
      '<div class="sent-box">' +
      '<textarea id="sentInput" rows="2" placeholder="用这个词造一个你自己的句子…">' +
      esc(sents[e.ref] || '') +
      '</textarea>' +
      '<button class="btn ghost" data-act="save-sent" data-ref="' + esc(e.ref) + '">保存</button>' +
      '<span class="sent-hint" id="sentHint"></span>' +
      '</div></div>';
    var idxW = l.words.indexOf(x);
    var nextX = l.words[(idxW + 1) % l.words.length];
    var prevX = l.words[(idxW - 1 + l.words.length) % l.words.length];
    var nextBtn =
      '<div class="word-foot">' +
      '<a class="btn ghost" href="#/word/' + l.id + '/' + encodeURIComponent(prevX.w) + '">' +
      '← 上一个：' + esc(prevX.w) + '</a>' +
      '<a class="btn ghost" href="#/word/' + l.id + '/' + encodeURIComponent(nextX.w) + '">' +
      '下一个：' + esc(nextX.w) + ' →</a></div>';
    return (
      '<a class="back-link" href="#/categories/' + l.id + '">← ' + esc(l.title) + '</a>' +
      '<div class="table-actions above-card">' +
      '<button class="btn ghost" data-act="fpad-toggle">' + ICON.pen + ' 手写板</button>' +
      '</div>' +
      '<div class="card lang-card lang-' + l.lang + '">' +
      '<div class="word-head">' +
      '<h2>' + esc(x.w) + '</h2>' +
      '<span class="ipa">' + esc(x.pron) + '</span>' +
      '<span class="pos">' + esc(x.pos) + '</span>' +
      '<em class="lang-tag lang-' + l.lang + '">' + (LANG_NAME[l.lang] || l.lang) + '</em>' +
      '<button class="icon-btn" data-act="speak" data-ref="' + esc(e.ref) + '" title="发音">' + ICON.sound + '</button>' +
      '<button class="icon-btn star' + (fav ? ' on' : '') + '" data-act="star" data-ref="' + esc(e.ref) + '" title="收藏">' + ICON.star + '</button>' +
      '</div>' +
      '<p class="zh-line">' + esc(x.zh) + '</p>' + addr +
      '<div class="entry-section"><span class="entry-label">词感</span><p>' + esc(x.sense) + '</p></div>' +
      '<div class="entry-section"><span class="entry-label">中式误区</span><p class="trap">' + esc(x.trap) + '</p></div>' +
      hookSec +
      '<div class="entry-section"><span class="entry-label">高频搭配</span><div class="collo">' + collo + '</div></div>' +
      morphSec +
      '<div class="entry-section"><span class="entry-label">例句</span><div class="ex-list">' + ex + '</div></div>' +
      sentSec +
      '</div>' + nextBtn
    );
  }

  // ---------- 视图：巡游（背词的宫殿化） ----------
  function minimapHTML() {
    var stops = session.queue
      .map(function (_, i) {
        // done：已过站或已判过（回看再判不重复计数，见 recordStudy）
        var cls = i < session.idx || (session.judged && session.judged[i])
          ? 'done' : i === session.idx ? 'cur' : '';
        return '<span class="stop ' + cls + '" data-act="minimap-go" data-i="' + i +
          '" title="回看第 ' + (i + 1) + ' 站">' + (i + 1) + '</span>';
      })
      .join('<span class="seg"></span>');
    return '<div class="minimap">' + stops + '</div>';
  }

  function pickBtn(l) {
    // 出发卡与词库页场景厅卡片同款 mini-card（en/b/small 三行，lang 左边线）；按全库该场景词算待学数（#2）
    var pend;
    if (isScene(l)) {
      var k = known();
      pend = sceneEntries(l).filter(function (e) { return !k[e.ref]; }).length;
    } else {
      pend = pendingCount(l);
    }
    var dc = listDueCount(l);
    var sub = isScene(l)
      ? isLit(l)
        ? '● 已点亮'
        : pend + ' 词待学 · 走完点灯'
      : pend
        ? '待学 ' + pend + ' 词'
        : '已全会 · 可复习';
    if (dc) sub += ' · ↻' + dc + ' 待复习';
    var en = isScene(l)
      ? (l.enName || '')
      : String(l.id || '').toUpperCase().replace(/-/g, ' ');
    return (
      '<button class="mini-card lang-' + l.lang + '" ' +
      'data-act="start-study" data-kind="normal" data-list="' + l.id + '">' +
      '<span class="en">' + esc(en) + '</span>' +
      '<b>' + esc(l.title.replace(/（.*?）/, '')) + '</b>' +
      '<small>' + sub + '</small></button>'
    );
  }

  // 跟读卡片：播发音 → 录自己 → 回放对比 → 自评（录音回放后即弃，不落盘；跟读模式第二步复用）
  function shadowCardHTML(e, ref) {
    var st = session.shState || 'idle'; // idle 待跟读 / rec 录音中 / done 回放对比
    var base =
      '<div class="card study-card shadow">' +
      '<div class="spell-hint">听发音 → 按住跟读 → 回放对比</div>' +
      '<div class="sw">' + esc(e.x.w) + '</div>' +
      '<div class="sipa">' + esc(e.x.pron) + ' · ' + esc(e.x.zh) + '</div>' +
      '<div class="spell-tools">' +
      '<button class="icon-btn" data-act="speak" data-ref="' + esc(ref) + '">' + ICON.sound + '</button>' +
      '<span class="tour-slot">先听原声</span></div>';
    if (st === 'idle') {
      return base +
        '<div class="study-actions">' +
        '<button class="btn" data-act="sh-record">' + ICON.mic + ' 开始录音跟读</button>' +
        '</div>' +
        '<button class="btn ghost" data-act="blur" style="width:100%;margin-top:8px">先跳过（模糊）</button>' +
        '</div>';
    }
    if (st === 'rec') {
      return base +
        '<div class="study-actions"><span class="tour-slot">● 录音中… 说这个词</span></div>' +
        '<button class="btn" data-act="sh-stop" style="width:100%;margin-top:10px">⏹ 停止并回放</button>' +
        '</div>';
    }
    // done：回放对比 + 自评
    var pronHtml = '';
    if (pronOn() && pronAvailable() && session.pronText != null) {
      var said = session.pronText;
      var hit = pronMatch(e.x.w, said);
      pronHtml =
        '<div class="pron-line' + (hit ? ' ok' : '') + '">' +
        '🗣 识别：<b>' + (said ? esc(said) : '（没听清）') + '</b>' +
        (hit ? ' ✓ 接近原词' : ' · 再试一次？') + '</div>';
    }
    return base + pronHtml +
      '<div class="spell-tools"><span class="tour-slot">' + ICON.sound + ' 回放你的跟读，和原声对比</span></div>' +
      '<div class="study-actions">' +
      '<button class="btn ghost" data-act="sh-play">' + ICON.play + ' 再听我的</button>' +
      '<button class="btn ghost" data-act="sh-again">重录</button>' +
      '</div>' +
      '<div class="study-actions">' +
      '<button class="btn ghost" data-act="blur">✗ 模糊</button>' +
      '<button class="btn" data-act="good">✓ 对了</button>' +
      '</div>' +
      pronToggleHTML() +
      '</div>';
  }

  // 发音评分开关（默认关；开启提示联网）
  function pronToggleHTML() {
    if (!pronAvailable()) return '<p class="pron-off">本机浏览器不支持发音识别</p>';
    var on = pronOn();
    return (
      '<button class="pron-toggle' + (on ? ' on' : '') + '" data-act="pron-toggle">' +
      '发音评分：' + (on ? '开 · 会联网（音频发 Google）' : '关') +
      '</button>'
    );
  }

  // 搭配跟读卡片：播整个搭配短语 → 录自己跟读整块 → 回放对比 → 自评
  var shRec = null;   // MediaRecorder 实例
  var shChunks = [];  // 录音片段
  var shURL = null;   // 回放 blob URL（回放后即弃）
  var shStream = null; // 麦克风流（stop 兜底释放，防浏览器一直显示在录音）
  // 是否安装版打开（iOS Safari 的 standalone + 安卓 PWA 的 display-mode；navigator.standalone 安卓上永远 undefined）
  function isPWA() {
    return navigator.standalone === true ||
      !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }
  // 查浏览器对本站麦克风权限的真实状态（granted/prompt/denied），只在失败路径用来细化提示。
  // 必须 try/catch：不少安卓浏览器 permissions.query 对 microphone 同步抛 TypeError，会把整个点击处理链炸掉（按钮静默无反应）
  function micPermState() {
    try {
      if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve('unknown');
      return Promise.resolve(navigator.permissions.query({ name: 'microphone' }))
        .then(function (st) { return (st && st.state) || 'unknown'; })
        .catch(function () { return 'unknown'; });
    } catch (err) { return Promise.resolve('unknown'); }
  }
  // 麦克风帮助浮层：快捷方式/安装版/微信内打开打不开麦克风时的一键出路。
  // 桌面图标快捷方式和安装版的录音权限与 Chrome 分开且网页无法代授权 → 唯一可靠解法是拉起 Chrome
  function micEnvLine() {
    var ua = navigator.userAgent;
    var where = /MicroMessenger/.test(ua) ? '微信内打开'
      : /QQBrowser|MQQBrowser/.test(ua) ? 'QQ浏览器'
      : /HuaweiBrowser/.test(ua) ? '华为浏览器'
      : /MiuiBrowser|XiaoMi/.test(ua) ? '小米浏览器'
      : /UCBrowser|UBrowser/.test(ua) ? 'UC浏览器'
      : /Edg\//.test(ua) ? 'Edge'
      : /Chrome\//.test(ua) ? 'Chrome'
      : /Safari\//.test(ua) ? 'Safari' : '浏览器';
    return '当前：' + where + (isPWA() ? '（安装版）' : '') +
      ' · 麦克风接口：' + (navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? '有' : '无') +
      ' · HTTPS：' + (window.isSecureContext ? '是' : '否');
  }
  function micHelp() {
    var old = $('micHelp');
    if (old) old.remove();
    var android = /Android/i.test(navigator.userAgent);
    var d = document.createElement('div');
    d.id = 'micHelp';
    d.className = 'mic-help';
    d.innerHTML =
      '<div class="mic-help-card">' +
      '<h3>这里打不开麦克风</h3>' +
      '<p class="mic-env">' + micEnvLine() + '</p>' +
      '<p>桌面图标快捷方式、安装版、微信等 App 里打开时，录音权限和 Chrome 是分开的，网页没法替你授权。</p>' +
      (android ? '<button class="primary" id="micChrome">用 Chrome 打开本站（推荐）</button>' : '') +
      '<button id="micSteps">看手动授权步骤</button>' +
      '<button id="micClose">关闭</button>' +
      '</div>';
    document.body.appendChild(d);
    var cb = $('micChrome');
    if (cb) cb.addEventListener('click', function () {
      // Android intent 深链拉起 Chrome 打开本站；没装 Chrome 走 fallback（系统浏览器打开）
      location.href = 'intent://' + location.host + location.pathname +
        '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' +
        encodeURIComponent(location.origin + location.pathname) + ';end';
    });
    $('micSteps').addEventListener('click', function () {
      alert('手动授权步骤（前提：在 Chrome 浏览器里打开本站）：\n\n1. 浏览器打开：点地址栏锁图标 → 网站设置 → 麦克风 → 允许\n\n2. 桌面图标（安装版）：长按图标 → 应用信息 → 权限 → 麦克风 → 允许');
    });
    $('micClose').addEventListener('click', function () { d.remove(); });
  }
  function shRecord() {
    try {
      if (!window.isSecureContext && location.hostname !== 'localhost') { toast('非 HTTPS 环境无法录音 · 请用 https:// 打开'); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        // 内核浏览器/快捷方式常见：整个录音接口都没有 → 直接给出路
        if (/Android/i.test(navigator.userAgent)) { micHelp(); } else { toast('本机不支持录音'); }
        return;
      }
      // 必须在点击的同步链路里直接调 getUserMedia：放进 promise 回调会丢用户手势，部分浏览器直接静默拒绝
      startRec();
    } catch (err) {
      toast('录音启动异常：' + ((err && err.name) || err)); // 兜底：任何同步异常不再静默
    }
  }
  // 安卓部分设备 isTypeSupported 撒谎（声称支持但 start 抛错）→ 逐个格式尝试，全挂退回默认
  function makeRecorder(stream) {
    // 构造 + start 一起试：安卓部分机型 isTypeSupported 撒谎（构造过、start 抛 TypeError）→ 该格式整体跳过
    function tryStart(mime) {
      var rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      rec.start();
      return rec;
    }
    var cands = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', ''];
    for (var i = 0; i < cands.length; i++) {
      try {
        if (cands[i] && (!window.MediaRecorder || !MediaRecorder.isTypeSupported || !MediaRecorder.isTypeSupported(cands[i]))) continue;
        return { rec: tryStart(cands[i]), mime: cands[i] };
      } catch (err) {} // 该格式构造或 start 失败 → 试下一个（最后的 '' = 平台默认格式）
    }
    return null;
  }
  function startRec() {
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      // 成功回调里的异常不会进下面的失败回调（会静默 unhandledrejection：浏览器在录、界面不动）→ 整体兜底
      try {
        shChunks = [];
        var mk = makeRecorder(stream);
        if (!mk) {
          stream.getTracks().forEach(function (t) { t.stop(); });
          toast('录音格式不受支持 · 请换 Chrome 浏览器');
          return;
        }
        var chosenMime = mk.mime;
        shRec = mk.rec;
        shStream = stream; // 流单独跟踪（MediaRecorder.stream 新版 Chrome 只读，赋值抛 TypeError）
        shRec.ondataavailable = function (ev) { if (ev.data && ev.data.size) shChunks.push(ev.data); };
        shRec.onstop = function () {
          if (shURL) URL.revokeObjectURL(shURL);
          shURL = URL.createObjectURL(new Blob(shChunks, { type: chosenMime || 'audio/webm' }));
          try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (er) {}
          shStream = null;
          if (session) { session.shState = 'done'; route(); }
        };
        // 发音评分（默认关）：并行跑 SpeechRecognition 识别你说的内容
        if (pronOn() && pronAvailable()) {
          var cur = IDX[session.queue[session.idx]];
          session.pronText = null;
          pronStart((cur && cur.l.speech) || 'en-US');
        }
        if (session) { session.shState = 'rec'; route(); }
      } catch (er2) {
        // 中途失败：释放麦克风（否则浏览器一直显示在录音），给出可行动的提示
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (er3) {}
        shRec = null;
        shStream = null;
        toast('录音启动失败：' + ((er2 && er2.name) || er2) + (er2 && er2.message ? '（' + String(er2.message).slice(0, 60) + '）' : '') + ' · 再点一次试试');
      }
    }, function (err) {
      // 分错误类型给针对性提示（手机上失败常不是「拒绝」而是权限/占用/PWA 分权）
      var n = err && err.name;
      if (n === 'NotAllowedError') {
        if (/Android/i.test(navigator.userAgent)) {
          // 安卓：快捷方式/安装版/内核浏览器权限都和 Chrome 分开，统一给出路浮层（含一键跳 Chrome）
          micHelp();
        } else {
          toast('麦克风被拒 · 点地址栏锁图标→网站设置→麦克风→允许后重试');
        }
      } else if (n === 'NotFoundError') {
        toast('找不到麦克风设备 · 请确认麦克风可用（没插耳机/没被占用）');
      } else if (n === 'NotReadableError' || n === 'AbortError') {
        toast('麦克风被占用 · 请关掉正在录音的 App（微信语音/电话）再试');
      } else if (n === 'SecurityError') {
        toast('非 HTTPS 环境无法录音 · 请用 https:// 打开本站');
      } else if (isPWA() && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
        toast('iOS「添加到主屏幕」的 PWA 有录音 bug · 请在 Safari 浏览器里打开本站再录音');
      } else {
        toast('录音启动失败：' + (n || '未知错误') + ' · 可重试或换个浏览器');
      }
    });
  }
  function shStop() {
    pronStop(); // 关发音识别（若开了）
    if (shRec && shRec.state !== 'inactive') {
      shRec.stop(); // 正常路径：onstop 里收尾并释放流
      shRec = null;
    } else if (shStream) {
      // 卡死兜底：没有活跃 recorder 但流还开着（浏览器仍显示在录音）→ 直接释放
      try { shStream.getTracks().forEach(function (t) { t.stop(); }); } catch (er) {}
      shStream = null;
    }
  }
  function shPlay() {
    if (!shURL) { toast('还没有录音'); return; }
    var a = new Audio(shURL);
    a.play().catch(function () { toast('回放失败，再点一次'); });
  }
  function shDispose() {
    if (shURL) { URL.revokeObjectURL(shURL); shURL = null; }
    if (shStream) { // 换站时若流还开着（录音中断跳站），强制释放麦克风
      try { shStream.getTracks().forEach(function (t) { t.stop(); }); } catch (er) {}
      shStream = null;
    }
    shChunks = [];
  }

  // ---------- 发音评分（Web Speech API，默认关；开启会联网，音频发给 Google）----------
  var pronRec = null, pronText = '', pronEnded = false;
  function pronOn() { return lsGet('hedgehog:pron', false) === true; }
  function setPron(v) { lsSet('hedgehog:pron', !!v); }
  function pronAvailable() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }
  // 开始识别（与录音并行，录完用 transcript 比对）
  function pronStart(lang) {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    try {
      pronRec = new SR();
      pronRec.lang = lang || 'en-US';
      pronRec.interimResults = false;
      pronRec.maxAlternatives = 3;
      pronText = ''; pronEnded = false;
      pronRec.onresult = function (ev) {
        var r = ev.results && ev.results[0];
        if (r && r[0]) pronText = r[0].transcript || '';
      };
      pronRec.onerror = function () { pronEnded = true; pronText = ''; };
      pronRec.onend = function () { pronEnded = true; if (session) { session.pronText = pronText; route(); } };
      pronRec.start();
    } catch (err) { pronEnded = true; }
  }
  function pronStop() {
    if (pronRec) { try { pronRec.stop(); } catch (err) {} pronRec = null; }
  }
  // 比对发音：转写里是否含目标词（忽略大小写/空格）
  function pronMatch(target, said) {
    if (!target || !said) return false;
    var t = target.toLowerCase().replace(/[^a-z0-9À-ɏ぀-ヿ가-힯]/g, '');
    var s = said.toLowerCase().replace(/[^a-z0-9À-ɏ぀-ヿ가-힯]/g, '');
    if (!t || !s) return false;
    if (s.indexOf(t) >= 0) return true;
    // 词根近似：目标前 60% 前缀出现在转写里也算接近
    var head = t.slice(0, Math.max(3, Math.floor(t.length * 0.6)));
    return s.indexOf(head) >= 0;
  }

  // （旧「听力/拼写/书写/搭配」单动作卡片已删：动作并入三复合模式 compositeCardHTML）

  // 三复合模式（批2 A）：听认 lr（盲听→看词感）/ 跟读 ls（听→录音对比）/ 读写 rw —— 两动作串联，最后一个词一次判
  function compositeCardHTML(e, ref) {
    var m = session.mode;
    var step = session.cpStep || 0;
    if (m === 'rw') {
      // 先写后读（用户定序）：写（键盘/手写板）→ 读（看真词）→ 判
      if (step >= 1) { // 读：对答案，读一读 → 判
        return (
          '<div class="card study-card">' +
          '<div class="spell-hint">对答案：读一读这个词</div>' +
          '<div class="sw">' + esc(e.x.w) + '</div>' +
          '<div class="sipa">' + esc(e.x.pron) + ' · ' + esc(e.x.zh) + '</div>' +
          '<div class="study-actions">' +
          '<button class="icon-btn" data-act="speak" data-ref="' + esc(ref) + '">' + ICON.sound + '</button>' +
          '</div>' +
          '<div class="study-actions">' +
          '<button class="btn ghost" data-act="blur">✗ 模糊</button>' +
          '<button class="btn" data-act="good">✓ 认识</button>' +
          '</div></div>'
        );
      }
      // 写（step 0）：键盘输入 或 手写板（可切换），写完去「读」页一起判
      var pad = session.rwPad || 'kb';
      var padSeg =
        '<div class="seg-ctl">' +
        '<button type="button" class="seg tiny' + (pad === 'kb' ? ' on' : '') +
        '" data-act="rw-pad" data-pad="kb">' + ICON.keyboard + ' 键盘</button>' +
        '<button type="button" class="seg tiny' + (pad === 'hw' ? ' on' : '') +
        '" data-act="rw-pad" data-pad="hw">' + ICON.pen + ' 手写板</button>' +
        '</div>';
      if (pad === 'hw') {
        if (session.wmCompare) { // 手写完 → 与答案并排比对 → 去读
          return (
            '<div class="card study-card write">' +
            '<div class="wm-compare">' +
            '<figure class="wm-ours"><figcaption>你写的</figcaption>' +
            (session.wmShot ? '<img src="' + session.wmShot + '" alt="我的书写" />' : '') +
            '</figure>' +
            '<figure class="wm-model"><figcaption>正确答案</figcaption>' +
            '<div class="write-model">' + esc(e.x.w) + '</div>' +
            '<div class="sipa">' + esc(e.x.pron) + '</div>' +
            '</figure></div>' +
            '<div class="spell-zh">' + esc(e.x.zh) + '</div>' +
            '<div class="study-actions">' +
            '<button class="btn" data-act="cp-next">读一读 → 判</button>' +
            '</div></div>'
          );
        }
        return (
          '<div class="card study-card write">' +
          '<div class="spell-hint">先写：看中文，凭记忆手写这个词</div>' +
          '<div class="spell-zh">' + esc(e.x.zh) + '</div>' +
          '<div class="spell-tools">' +
          '<button class="icon-btn" data-act="speak" data-ref="' + esc(ref) + '">' + ICON.sound + '</button>' +
          '<span class="tour-slot">听发音可选 · 写完点比对</span></div>' +
          padSeg +
          '<canvas id="rwCanvas" width="720" height="300"></canvas>' +
          '<div class="cb-tools">' +
          '<button class="btn" data-act="rw-done">写好了 · 比对</button>' +
          '<button class="btn ghost" data-act="rw-clear">清一下</button>' +
          '</div></div>'
        );
      }
      if (!session.spellChecked) { // 键盘默写：检查只判对错，答案在「读」页揭晓
        return (
          '<div class="card study-card spell">' +
          '<div class="spell-hint">先写：看中文，写出这个词</div>' +
          '<div class="spell-zh">' + esc(e.x.zh) + '</div>' +
          '<div class="spell-tools">' +
          '<button class="icon-btn" data-act="speak" data-ref="' + esc(ref) + '">' + ICON.sound + '</button>' +
          '<span class="tour-slot">可先听发音</span></div>' +
          padSeg +
          '<div class="spell-row">' +
          '<input id="cpSpellInput" type="text" autocomplete="off" autocapitalize="none" ' +
          'autocorrect="off" spellcheck="false" placeholder="输入单词" />' +
          '<button class="btn" data-act="cp-check">检查</button>' +
          '</div></div>'
        );
      }
      return ( // 键盘检查完 → 去读页对答案
        '<div class="card study-card spell">' +
        '<div class="spell-result ' + (session.spellOk ? 'ok' : 'err') + '">' +
        (session.spellOk ? '✓ 写对了' : '✗ 不对') + '</div>' +
        '<div class="study-actions">' +
        '<button class="btn" data-act="cp-next">对答案 → 读</button>' +
        '</div></div>'
      );
    }
    // lr / ls 第一步：听（自动播一次，可重播，不显示文字）
    if (step === 0) {
      if (session.cpListened !== session.idx) {
        session.cpListened = session.idx;
        setTimeout(function () { speak(ref); }, 150);
      }
      return (
        '<div class="card study-card">' +
        '<div class="spell-hint">' + (m === 'lr' ? '先听发音（不看文字）' : '先听原声，准备跟读') + '</div>' +
        '<div class="spell-tools">' +
        '<button class="icon-btn" data-act="speak" data-ref="' + esc(ref) + '">' + ICON.sound + '</button>' +
        '<span class="tour-slot">听清了再继续 · 可重播</span></div>' +
        '<div class="study-actions">' +
        '<button class="btn" data-act="cp-next">' +
        (m === 'lr' ? '听完了 → 看词感' : '听完了 → 开始跟读') + '</button>' +
        '</div></div>'
      );
    }
    if (m === 'lr') { // 听认第二步：看词感 → 判
      var collo = (e.x.collo || []).map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('');
      return (
        '<div class="card study-card">' +
        '<div class="sw">' + esc(e.x.w) + '</div>' +
        '<div class="sipa">' + esc(e.x.pron) + ' · ' + esc(e.x.zh) + '</div>' +
        '<div class="study-back">' +
        '<div class="entry-section"><span class="entry-label">词感</span><p style="text-align:left">' + esc(e.x.sense) + '</p></div>' +
        '<div class="entry-section"><span class="entry-label">搭配</span><div class="collo">' + collo + '</div></div>' +
        '</div>' +
        '<div class="study-actions">' +
        '<button class="btn ghost" data-act="blur">✗ 模糊</button>' +
        '<button class="btn" data-act="good">✓ 认识</button>' +
        '</div></div>'
      );
    }
    // ls 第二步：跟读（复用 shadow 录音基础设施，done 后自带 good/blur 一起判）
    return shadowCardHTML(e, ref);
  }

  // 三复合模式切换（公共）：背词页选厅处 / 巡游进行中 / 词库页 / 日用角闪卡 共用，改 pickMode 全局同步
  function modeSegHTML() {
    return '<div class="seg-ctl">' +
      '<button type="button" class="seg' + (pickMode === 'lr' ? ' on' : '') +
      '" data-act="set-mode" data-mode="lr">听认</button>' +
      '<button type="button" class="seg' + (pickMode === 'ls' ? ' on' : '') +
      '" data-act="set-mode" data-mode="ls">跟读</button>' +
      '<button type="button" class="seg' + (pickMode === 'rw' ? ' on' : '') +
      '" data-act="set-mode" data-mode="rw">读写</button>' +
      '</div>';
  }

  function studyScreen() {
    if (!session || session.kind === 'kinder') { // 日用角进行中：回背词页显示选厅（防 kinder 队列当巡游词渲染）
      var dueN = dueRefsNow().length;
      var modeSeg = modeSegHTML();
      // 入口卡一行 4 个小框（紧凑，不带描述行）
      var cards = '<div class="entry-row">';
      if (dueN) {
        cards +=
          '<button class="entry-card review" data-act="start-study" data-kind="review">' +
          '<b>今日复习</b><small>↻' + Math.min(dueN, sessionSize) + ' 站</small></button>';
      }
      cards +=
        '<button class="entry-card" data-act="start-study" data-kind="mix">' +
        '<b>串门混考</b><small>抽' + sessionSize + '站</small></button>' +
        '<a class="entry-card" href="#/quiz"><b>小测验</b><small>混合出题</small></a>' +
        '<a class="entry-card" href="#/copybook"><b>练字本</b><small>写写贴贴</small></a>' +
        '</div>';
      // 日用角入口（#7）：物件闪卡 + 地道对话 + 阅读，数据没到先显示读取中
      var dailyRow =
        '<p class="picker-h">日用角 · 物件 · 对话 · 阅读 · 新闻 · 背诵</p>' +
        '<div class="entry-row three">' +
        '<a class="entry-card" href="#/daily/obj"><b>物件</b><small>' +
        (KINDER ? KINDER.cats.length + '类 ' +
          KINDER.cats.reduce(function (n, c) { return n + c.words.length; }, 0) + '词'
          : '读取中…') + '</small></a>' +
        '<a class="entry-card" href="#/daily/dlg"><b>对话</b><small>' +
        (DIALOGUES ? DIALOGUES.dialogues.length + '段 · 当地 ' +
          DIALOGUES.dialogues.filter(function (x) { return x.region === 'jp'; }).length + ' 段带句式' : '读取中…') +
        '</small></a>' +
        '<a class="entry-card" href="#/daily/read"><b>阅读</b><small>' +
        (READING ? READING.books.length + ' 本 · 英日韩' : '读取中…') +
        '</small></a>' +
        '</div>' +
        '<div class="entry-row two">' +
        '<a class="entry-card" href="#/daily/news"><b>新闻</b><small>' +
        (NEWS && NEWS.langs && NEWS.langs.en ? '三语各 10 条 · 每日' : '读取中…') +
        '</small></a>' +
        '<a class="entry-card" href="#/daily/recite"><b>背诵</b><small>' +
        (RECITE ? '必修课文 · 三语四级' : '读取中…') +
        '</small></a>' +
        '</div>';
      var scenes = sceneLists().filter(function (l) {
        return sceneLang === 'all' || l.lang === sceneLang;
      });
      var cores = coreLists();
      var groups = '';
      if (sceneLists().length) {
        // 语言筛选 chips（与词库页共用 sceneLang 状态与 scene-filter 动作）
        var sceneChips =
          '<div class="filter-chips">' +
          [['all', '全部'], ['en', '英语'], ['ko', '韩语'], ['ja', '日语']]
            .map(function (p) {
              return (
                '<button class="fchip' + (sceneLang === p[0] ? ' on' : '') +
                '" data-act="scene-filter" data-lang="' + p[0] + '">' + p[1] + '</button>'
              );
            })
            .join('') +
          '</div>';
        groups +=
          '<p class="picker-h">场景厅 · 巡游点灯</p>' + sceneChips +
          '<div class="wordlist">' + scenes.map(pickBtn).join('') + '</div>';
      }
      if (cores.length) {
        groups +=
          '<p class="picker-h">词库</p>' +
          '<div class="wordlist">' + cores.map(pickBtn).join('') + '</div>';
      }
      // 设置行：每轮站数 + 自动下一题合并一行（提示小字去掉防爆行）
      var sizeRow =
        '<div class="size-row">' +
        '<span>每轮 <input id="sizeInput" type="number" min="5" max="100" step="1" value="' +
        sessionSize + '" /> 站</span>' +
        '<span class="opt-auto">自动下一题 ' +
        [[0, '关'], [5, '5秒'], [10, '10秒'], [15, '15秒']].map(function (p) {
          return '<button type="button" class="seg tiny' + (autoNextSec === p[0] ? ' on' : '') +
            '" data-act="set-auto-next" data-sec="' + p[0] + '">' + p[1] + '</button>';
        }).join('') +
        '</span></div>';
      return (
        '<h2>巡游</h2>' +
        '<p class="sub">先选模式，再选出发点 · 每轮 ' + sessionSize + ' 站 · 进度存在本机</p>' +
        weeklyHTML() +
        sizeRow +
        modeSeg + cards + dailyRow + groups
      );
    }
    if (session.idx >= session.queue.length) {
      var doneList = session.listId ? LIST[session.listId] : null;
      var banner;
      if (session.kind === 'review') {
        banner = '<div class="lit-banner">↻ 今日复习完成 · ' + session.queue.length + ' 站</div>';
      } else if (session.kind === 'mix') {
        banner = '<div class="lit-banner">✦ 串门混考完成 · ' + session.queue.length + ' 站</div>';
      } else if (doneList && isLit(doneList)) {
        banner = '<div class="lit-banner">✦ ' + esc(doneList.title) + ' 已点亮</div>';
      } else {
        banner = '';
      }
      return (
        '<h2>巡游</h2>' +
        '<div class="card study-done">' + banner +
        '<img class="sticker" src="icons/sticker-hog.svg" alt="" />' +
        '<div class="stamp">完成</div>' +
        '<p>本轮完成：认识 <b>' + session.good + '</b> · 模糊 <b>' + session.bad + '</b></p>' +
        '<div class="study-actions">' +
        '<button class="btn" data-act="study-home">再巡一轮</button>' +
        '<a class="btn ghost" href="#/home" style="text-align:center">回总图</a>' +
        '</div></div>'
      );
    }
    var ref = session.queue[session.idx];
    var e = IDX[ref];
    var l = e.l;
    var pct = Math.round((session.idx / session.queue.length) * 100);
    var kindLabel =
      session.kind === 'review' ? '今日复习' : session.kind === 'mix' ? '串门混考' : '巡游中';
    var head =
      '<h2>巡游</h2>' +
      '<div class="study-meta"><span>' + kindLabel + ' · ' + esc(l.title.replace(/（.*?）/, '')) +
      ' · 第 ' + (session.idx + 1) + '/' + session.queue.length + ' 站</span>' +
      '<span><button class="mini-btn" data-act="study-home">✕ 退出重选</button>' +
      ' 认识 ' + session.good + ' · 模糊 ' + session.bad + '</span></div>' +
      modeSegHTML() + // 学习中可切听认/跟读/读写（当前站回第0步）
      '<p class="swipe-tip">' + ICON.up + ' 判分页上滑=认识 · ' + ICON.down + ' 下滑=模糊 · 点小地图方块回看单词</p>' +
      minimapHTML() +
      '<div class="progress"><i style="width:' + pct + '%"></i></div>';

    // 只剩三复合模式（旧认卡/听力/跟读/搭配/拼写/书写单动作模式已删）
    return head + compositeCardHTML(e, ref);
  }

  // 判分页判定：good/blur 按钮出现的状态（滑动手势/自动下一题只在此触发）
  function atJudgeStep() {
    if (!session) return false;
    if (session.mode === 'lr') return (session.cpStep || 0) >= 1;
    if (session.mode === 'rw') return (session.cpStep || 0) >= 1; // 先写后读：读页即判分页
    if (session.mode === 'ls') return session.shState === 'done';
    return false;
  }

  // 开一轮：kind = normal(按厅) / review(今日到期) / mix(串门混考)
  function startSession(opts) {
    var refs = [];
    var k = known();
    var N = sessionSize; // 每轮站数（#4 可设置）
    if (opts.kind === 'review') {
      refs = shuffle(dueRefsNow()).slice(0, N);
    } else if (opts.kind === 'mix') {
      var m = dueMap();
      var t = now();
      var pool = ALL.filter(function (e) {
        return !k[e.ref] || (m[e.ref] && m[e.ref].d <= t);
      }).map(function (e) { return e.ref; });
      refs = shuffle(pool).slice(0, N);
    } else {
      var l = LIST[opts.listId];
      if (!l) return false;
      var fresh = [];
      var rev = [];
      // 场景厅学全库该场景词（#2 与词库一致）；普通词表学本表
      var entries = isScene(l)
        ? sceneEntries(l)
        : l.words.map(function (x) { return { ref: l.id + '/' + x.w }; });
      entries.forEach(function (e) {
        (k[e.ref] ? rev : fresh).push(e.ref);
      });
      refs = fresh.slice(0, N);
      if (refs.length < N) refs = fresh.concat(rev).slice(0, N);
    }
    if (!refs.length) return false;
    session = {
      queue: refs,
      idx: 0,
      good: 0,
      bad: 0,
      mode: opts.mode || 'lr',
      kind: opts.kind || 'normal',
      listId: opts.listId || null,
      spellChecked: false,
      spellOk: false,
      wmCompare: false,
      wmShot: null,
      rwPad: lsGet('hedgehog:rw-pad', 'kb'), // 读写模式书写方式：kb 键盘 / hw 手写板
      logged: false,
      cpStep: 0,
      cpListened: null,
      judged: {}, // 已判过的站（小地图回看再判不重复计对错）
    };
    return true;
  }

  // 记录一站的结果：认识→掌握+间隔晋级；模糊→退出掌握+明天回访
  // 回看再判：掌握状态照常更新，但本轮对错计数只记首次（minimap 回看不刷爆 good/bad）
  function recordStudy(good) {
    var ref = session.queue[session.idx];
    var k = known();
    if (good) {
      k[ref] = 1;
    } else {
      delete k[ref];
    }
    if (!session.judged) session.judged = {};
    if (!session.judged[session.idx]) {
      session.judged[session.idx] = true;
      if (good) session.good++;
      else session.bad++;
    }
    lsSet('hedgehog:known', k);
    scheduleRef(ref, good);
  }

  function advanceSession() {
    session.idx++;
    session.spellChecked = false;
    session.spellOk = false;
    session.wmCompare = false;
    session.wmShot = null;
    session.shState = 'idle';
    session.cpStep = 0; // 复合模式：换站回第一步
    session.cpListened = null;
    shDispose(); // 跟读录音即弃：换站时释放 blob
    if (session.idx >= session.queue.length && !session.logged) {
      session.logged = true;
      logStamp();
    }
  }

  // ---------- 日用角（#7）：日用物件闪卡 + 地道对话 ----------
  // 内容：data/kinder.json（10 类 146 词三语版：英+IPA/日+假名/韩+罗马音，原创整理）、data/dialogues.json（25 段原创对话）
  // 词库命中的物件挂词条（有道发音+词感+真 ref 进间隔复习），未命中的内置释义+系统朗读
  var KINDER = null; // {cats:[{id,title,img,words:[...]}]}
  var DIALOGUES = null; // {dialogues:[{id,grp,title,en,lines:[{who,en,zh,ja,ko}]}]}
  var READING = null; // {books:[{id,lang,title,titleZh,cast,beats,chapters:[{n,title,passages:[{text,zh}]}]}]}
  var ZHBOOKS = []; // 用户导入的中文书：只存本机 IDB（read-books），不进仓库
  var NEWS = null; // {updated:'2026-11-30',langs:{en:[{t,src,url,sum,pub,tag}],ja:[],ko:[]}} 由 scripts/fetch_news.py 生成
  var RECITE = null; // {updated,note,levels:[{id,name}],langs:{en:{lessons:[{id,level,no,title,titleZh,scene,paras:[{t,zh}],words:[{t,zh}],exprs:[{t,zh}]}],patterns:[{id,level,cat,items}],chunks:[{id,level,topic,items}]}}} 手写录入
  var KMAP = null; // 词库英文头词 → 词条（懒建一次）
  fetch('data/kinder.json').then(function (r) { return r.json(); })
    .then(function (d) { KINDER = d; route(); }).catch(function () {});
  fetch('data/dialogues.json').then(function (r) { return r.json(); })
    .then(function (d) { DIALOGUES = d; route(); }).catch(function () {});
  fetch('data/reading.json').then(function (r) { return r.json(); })
    .then(function (d) { READING = d; route(); }).catch(function () {});
  fetch('data/news.json').then(function (r) { return r.json(); })
    .then(function (d) { NEWS = d; route(); }).catch(function () {});
  fetch('data/recite.json').then(function (r) { return r.json(); })
    .then(function (d) { RECITE = d; route(); }).catch(function () {});
  genPull().then(function (n) { if (n) route(); }).catch(function () {});
  idbGet('read-books').then(function (l) {
    if (l && l.length) { ZHBOOKS = l; route(); }
  }).catch(function () {});

  function kmap() {
    if (!KMAP) {
      KMAP = {};
      for (var i = 0; i < ALL.length; i++) {
        var e = ALL[i];
        if (!e.l || e.l.lang !== 'en') continue;
        var key = String(e.x.w || '').toLowerCase();
        if (key && !KMAP[key]) KMAP[key] = e;
      }
    }
    return KMAP;
  }

  // 日用角并轨巡游 session（kind='kinder'）：三复合模式步骤/判分门槛/自动下一题/
  // 录音 sh-*/手写板/打卡全部复用巡游机制，不再单独维护一套状态
  function kinderOn() { return !!(session && session.kind === 'kinder'); }
  function kw() { return kinderOn() ? session.kinderWords[session.idx] : null; }

  function startKinder(catId) {
    if (!KINDER) return false;
    var cat = null;
    KINDER.cats.forEach(function (c) { if (c.id === catId) cat = c; });
    if (!cat) return false;
    var m = kmap();
    var words = cat.words.map(function (x) {
      var e = m[String(x.w).toLowerCase()] || null;
      return {
        w: x.w, pron: x.pron, ja: x.ja, jaPron: x.jaPron, ko: x.ko, koPron: x.koPron,
        zh: x.zh, ex: x.ex, exZh: x.exZh, exJa: x.exJa, exKo: x.exKo,
        ref: e ? e.ref : 'kinder/en/' + catId + '/' + x.w, // 内置词假 ref：只计本轮，不进复习（due 要求 IDX 命中）
        e: e
      };
    });
    session = {
      kind: 'kinder',
      queue: words.map(function (w) { return w.ref; }), // recordStudy 走队列 ref
      kinderWords: words, // 三语数据与 queue 同步下标
      catId: catId, cat: cat,
      idx: 0, good: 0, bad: 0, judged: {}, logged: false,
      mode: pickMode, // 与背词页共用听认/跟读/读写
      // 步骤字段与巡游同名 → advanceSession/小地图清理逻辑统一复用
      spellChecked: false, spellOk: false, wmCompare: false, wmShot: null,
      rwPad: lsGet('hedgehog:rw-pad', 'kb'),
      cpStep: 0, cpListened: null, shState: 'idle'
    };
    return true;
  }

  // 单语朗读：行尾喇叭按 data-lang 读英/日/韩（有道失败自动转系统 TTS）
  function kinderSay(lang) {
    var w = kw();
    if (!w) return;
    if (lang === 'ja') {
      playAudio(w.ja, 'jap', w.ja, { x: { w: w.ja }, l: { speech: 'ja-JP', lang: 'ja' } });
    } else if (lang === 'ko') {
      playAudio(w.ko, 'ko', w.ko, { x: { w: w.ko }, l: { speech: 'ko-KR', lang: 'ko' } });
    } else {
      playAudio(w.w, 'en', w.w, w.e || { x: { w: w.w }, l: { speech: 'en-US', lang: 'en' } });
    }
  }

  // 三语连播：英→日→韩，有道顺序接龙，单条失败跳下一条
  function kinderSayAll() {
    var w = kw();
    if (!w) return;
    var steps = [{ t: w.w, le: 'en' }, { t: w.ja, le: 'jap' }, { t: w.ko, le: 'ko' }];
    var i = 0;
    function next() {
      if (i >= steps.length) return;
      var s = steps[i++];
      var a = new Audio('https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(s.t) + '&le=' + s.le);
      a.addEventListener('ended', next);
      a.addEventListener('error', next);
      var p = a.play();
      if (p && p.catch) p.catch(next);
    }
    toast('▶');
    next();
  }

  // 对话单句朗读：按语种取译文（en / ja / ko），有道优先，失败转系统 TTS
  function sayDlgText(text, lang) {
    var l = lang === 'ja' || lang === 'ko' ? lang : 'en';
    if (!text) return;
    var sp = l === 'ja' ? 'ja-JP' : l === 'ko' ? 'ko-KR' : 'en-US';
    playAudio(text, YOUDAO_LE[l], text, { x: { w: text }, l: { speech: sp, lang: l } });
  }

  function dlgLineSay(ln, lang) {
    if (!ln) return;
    var l = lang === 'ja' || lang === 'ko' ? lang : 'en';
    sayDlgText(ln[l] || ln.en, l);
  }

  // 对话整段朗读：按语种顺序连播（有道），单条失败转系统 TTS 念完再走下一句
  function dlgSayAll(d, lang) {
    if (!d || !d.lines || !d.lines.length) return;
    var l = lang === 'ja' || lang === 'ko' ? lang : 'en';
    var le = YOUDAO_LE[l] || 'en';
    var sp = l === 'ja' ? 'ja-JP' : l === 'ko' ? 'ko-KR' : 'en-US';
    var i = 0;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    toast('▶');
    function next() {
      if (i >= d.lines.length) return;
      var ln = d.lines[i++];
      var text = ln[l] || ln.en;
      var fell = false;
      var fallback = function () {
        if (fell) return;
        fell = true;
        if (!window.speechSynthesis) { next(); return; }
        var u = new SpeechSynthesisUtterance(text);
        u.lang = sp;
        var v = pickVoice(sp);
        if (v) u.voice = v;
        u.rate = 0.9;
        u.onend = next;
        u.onerror = next;
        window.speechSynthesis.speak(u);
      };
      var a = new Audio('https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(text) + '&le=' + le);
      a.addEventListener('ended', next);
      a.addEventListener('error', fallback);
      var p = a.play();
      if (p && p.catch) p.catch(fallback);
    }
    next();
  }

  function dlgReadMap() { return lsGet('hedgehog:kinder-dlg', {}); }

  function curDlg() {
    var m = /^#\/daily\/dlg\/([^/]+)$/.exec(location.hash);
    if (!m || !DIALOGUES) return null;
    var id = decodeURIComponent(m[1]);
    var d = null;
    DIALOGUES.dialogues.forEach(function (x) { if (x.id === id) d = x; });
    return d;
  }

  function dlgDone(id) {
    var m = dlgReadMap();
    var first = !m[id];
    if (first) {
      m[id] = 1;
      lsSet('hedgehog:kinder-dlg', m);
      logStamp(); // 读完一段=打卡一轮（只记首次）
    }
    var list = (DIALOGUES && DIALOGUES.dialogues) || [];
    var i = -1;
    list.forEach(function (d, j) { if (d.id === id) i = j; });
    if (i >= 0 && i + 1 < list.length) location.hash = '#/daily/dlg/' + list[i + 1].id;
    else location.hash = '#/daily/dlg';
    toast(first ? '✓ 已读 · 打卡 +1' : '✓ 已读');
  }

  // ---------- 固定句式：{id,cat,region,src:[对话id],en,zh,ja,ko,items:[{en,zh,ja,ko}]}，槽位写作 {0} ----------
  function frameList() { return (DIALOGUES && DIALOGUES.frames) || []; }

  function frameById(fid) {
    var r = null;
    frameList().forEach(function (f) { if (f.id === fid) r = f; });
    return r;
  }

  function frameFill(tpl, w) {
    return String(tpl || '').replace(/\{0\}/g, w == null ? '___' : w);
  }

  // 空槽显示为下划线；答对后填成高亮词
  function frameHTML(tpl, w) {
    return esc(tpl).replace(/\{0\}/g, w == null ? '<span class="slot">___</span>' : '<b class="fill">' + esc(String(w)) + '</b>');
  }

  function frameLog() { return lsGet('hedgehog:dlg-frame', {}); }

  function frameDone(fid) {
    var m = frameLog(), k = dateKey(new Date());
    if (m[fid] === k) { toast('今天练过这句了 · 换一句吧'); return; }
    m[fid] = k;
    lsSet('hedgehog:dlg-frame', m);
    logStamp();
    toast('✓ 练完一句 · 打卡 +1');
  }

  // ---------- 视图：日用角·物件 ----------
  function viewDailyObj(catId) {
    var back0 = '<a class="back-link" href="#/study">← 巡游</a>';
    if (!KINDER) return back0 + '<h2>日用角 · 物件</h2><p class="sub">词表读取中…</p>';
    if (!catId) {
      var k = known();
      var m = kmap();
      var cards = KINDER.cats.map(function (c) {
        var done = 0;
        c.words.forEach(function (x) {
          var e = m[String(x.w).toLowerCase()];
          if (e && k[e.ref]) done++;
        });
        return '<a class="kd-cat" href="#/daily/obj/' + c.id + '">' +
          '<img src="' + c.img + '" alt="" />' +
          '<b>' + esc(c.title) + '</b>' +
          '<small>' + c.words.length + ' 词' + (done ? ' · 已认 ' + done : '') + '</small></a>';
      }).join('');
      return back0 +
        '<h2>日用角 · 物件</h2>' +
        '<p class="sub">母语者日常会撞见的东西 · ' + KINDER.cats.length + ' 类 ' +
        KINDER.cats.reduce(function (n, c) { return n + c.words.length; }, 0) + ' 词</p>' +
        '<div class="kd-cats">' + cards + '</div>';
    }
    var back = '<a class="back-link" href="#/daily/obj">← 物件</a>';
    if (!kinderOn() || session.catId !== catId) {
      if (!startKinder(catId)) return back + '<h2>日用角</h2><p class="sub">没有这个类别</p>';
    }
    var cat = session.cat;
    if (session.idx >= session.queue.length) {
      return back +
        '<h2>日用角 · ' + esc(cat.title) + '</h2>' +
        '<div class="card study-done">' +
        '<img class="sticker" src="icons/sticker-hog.svg" alt="" />' +
        '<div class="stamp">完成</div>' +
        '<p>本轮：认识 <b>' + session.good + '</b> · 模糊 <b>' + session.bad + '</b></p>' +
        '<div class="study-actions">' +
        '<button class="btn" data-act="kinder-restart" data-cat="' + cat.id + '">再来一轮</button>' +
        '<a class="btn ghost" href="#/daily/obj">回物件</a>' +
        '</div></div>';
    }
    var n = session.kinderWords.length;
    var pct = Math.round((session.idx / n) * 100);
    // 模式切换（与背词页共用 pickMode）：进行中切换 → 同步本 session 并回第0步
    return back +
      '<h2>日用角 · ' + esc(cat.title) + '</h2>' +
      '<div class="study-meta"><span>第 ' + (session.idx + 1) + '/' + n + ' 件</span>' +
      '<span>认识 ' + session.good + ' · 模糊 ' + session.bad + '</span></div>' +
      modeSegHTML() +
      (atJudgeStep() ? '<p class="swipe-tip">' + ICON.up + ' 上滑=认识 · ' + ICON.down + ' 下滑=模糊</p>' : '') +
      '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
      kinderCardHTML();
  }

  // 日用角闪卡：按 mode 走三复合流程（步骤字段挂 session，与巡游共用判分/自动下一题/手势）
  function kinderCardHTML() {
    var w = kw();
    if (!w) return '';
    var m = session.mode || 'lr';
    var step = session.cpStep || 0;
    var slug = w.w.toLowerCase().replace(/\s+/g, '-');
    var img = '<img class="kd-img" src="icons/kw/' + slug + '.svg" alt="" ' +
      'onerror="this.style.display=\'none\'" />';
    var knownBadge = known()[w.ref] ? '<span class="kd-known">已认识</span>' : '';
    var sayBtn = function (lang) {
      return '<button class="mini-btn" data-act="kinder-say" data-lang="' + lang +
        '" title="朗读">' + ICON.sound + '</button>';
    };
    // 三语同卡：英+IPA / 日+假名读音 / 韩+罗马音，行尾各带喇叭
    var rows =
      '<div class="kd-row"><span class="kd-lang">EN</span><span class="kd-t">' + esc(w.w) + '</span>' +
      '<span class="kd-p">' + esc(w.pron || '') + '</span>' + sayBtn('en') + '</div>' +
      '<div class="kd-row"><span class="kd-lang">日</span><span class="kd-t">' + esc(w.ja) + '</span>' +
      '<span class="kd-p">' + esc(w.jaPron || '') + '</span>' + sayBtn('ja') + '</div>' +
      '<div class="kd-row"><span class="kd-lang">韩</span><span class="kd-t">' + esc(w.ko) + '</span>' +
      '<span class="kd-p">' + esc(w.koPron || '') + '</span>' + sayBtn('ko') + '</div>';
    // 例句四语对齐（同一句的翻译）：EN/日/韩/中 全用词表数据
    var exs = '<div class="kd-exs">' +
      [['EN', w.ex], ['日', w.exJa], ['韩', w.exKo], ['中', w.exZh]]
        .filter(function (p) { return p[1]; })
        .map(function (p) { return '<p><b class="kd-el">' + p[0] + '</b>' + esc(p[1]) + '</p>'; })
        .join('') + '</div>';
    var core = img + '<div class="kd-rows">' + rows + '</div>' +
      '<div class="kd-zh">' + esc(w.zh) + knownBadge + '</div>';
    var full = core + exs;
    var judgeBtns =
      '<div class="study-actions">' +
      '<button class="btn ghost" data-act="blur">✗ 模糊</button>' +
      '<button class="btn" data-act="good">✓ 认识</button>' +
      '</div>';
    var sayAllBtn =
      '<div class="study-actions">' +
      '<button class="btn ghost" data-act="kinder-say-all">' + ICON.sound + ' 听三语</button>' +
      '</div>';

    // ---------- 读写：先写（图+中文提示默写英文）后读 → 判 ----------
    if (m === 'rw') {
      if (step >= 1) { // 读页：完整卡 → 判
        return '<div class="card study-card kinder-card">' + full + sayAllBtn + judgeBtns + '</div>';
      }
      var pad = session.rwPad || 'kb';
      var padSeg =
        '<div class="seg-ctl">' +
        '<button type="button" class="seg tiny' + (pad === 'kb' ? ' on' : '') +
        '" data-act="rw-pad" data-pad="kb">' + ICON.keyboard + ' 键盘</button>' +
        '<button type="button" class="seg tiny' + (pad === 'hw' ? ' on' : '') +
        '" data-act="rw-pad" data-pad="hw">' + ICON.pen + ' 手写板</button>' +
        '</div>';
      var prompt =
        '<div class="spell-hint">先写：看中文和图，写出英文词</div>' +
        img +
        '<div class="spell-zh">' + esc(w.zh) + '</div>' +
        '<div class="spell-tools">' + sayBtn('en') +
        '<span class="tour-slot">可先听发音</span></div>' +
        padSeg;
      if (pad === 'hw') {
        if (session.wmCompare) { // 手写完 → 与答案并排比对 → 去读
          return '<div class="card study-card kinder-card write">' +
            '<div class="wm-compare">' +
            '<figure class="wm-ours"><figcaption>你写的</figcaption>' +
            (session.wmShot ? '<img src="' + session.wmShot + '" alt="我的书写" />' : '') +
            '</figure>' +
            '<figure class="wm-model"><figcaption>正确答案</figcaption>' +
            '<div class="write-model">' + esc(w.w) + '</div>' +
            '<div class="sipa">' + esc(w.pron || '') + '</div>' +
            // 三语对齐：正确答案补日/韩（EN 已是大字范字）
            '<div class="kd-rows">' +
            '<div class="kd-row"><span class="kd-lang">日</span><span class="kd-t">' + esc(w.ja) + '</span>' +
            '<span class="kd-p">' + esc(w.jaPron || '') + '</span>' + sayBtn('ja') + '</div>' +
            '<div class="kd-row"><span class="kd-lang">韩</span><span class="kd-t">' + esc(w.ko) + '</span>' +
            '<span class="kd-p">' + esc(w.koPron || '') + '</span>' + sayBtn('ko') + '</div>' +
            '</div>' +
            '</figure></div>' +
            '<div class="spell-zh">' + esc(w.zh) + '</div>' +
            '<div class="study-actions">' +
            '<button class="btn" data-act="cp-next">读一读 → 判</button>' +
            '</div></div>';
        }
        return '<div class="card study-card kinder-card write">' + prompt +
          '<canvas id="rwCanvas" width="720" height="300"></canvas>' +
          '<div class="cb-tools">' +
          '<button class="btn" data-act="rw-done">写好了 · 比对</button>' +
          '<button class="btn ghost" data-act="rw-clear">清一下</button>' +
          '</div></div>';
      }
      if (!session.spellChecked) { // 键盘默写：检查只判对错，答案在读页揭晓
        return '<div class="card study-card kinder-card spell">' + prompt +
          '<div class="spell-row">' +
          '<input id="cpSpellInput" type="text" autocomplete="off" autocapitalize="none" ' +
          'autocorrect="off" spellcheck="false" placeholder="输入英文单词" />' +
          '<button class="btn" data-act="cp-check">检查</button>' +
          '</div></div>';
      }
      return '<div class="card study-card kinder-card spell">' +
        '<div class="spell-result ' + (session.spellOk ? 'ok' : 'err') + '">' +
        (session.spellOk ? '✓ 写对了' : '✗ 不对') + '</div>' +
        '<div class="study-actions">' +
        '<button class="btn" data-act="cp-next">对答案 → 读</button>' +
        '</div></div>';
    }

    // ---------- 第0步：听（听认/跟读共用）—— 图保留、只藏文字 ----------
    if (step === 0) {
      if (session.cpListened !== session.idx) {
        session.cpListened = session.idx;
        // 听认：英→日→韩各读一遍；跟读只给英文原声
        setTimeout(function () { m === 'lr' ? kinderSayAll() : kinderSay('en'); }, 150);
      }
      return '<div class="card study-card kinder-card">' + img +
        '<div class="spell-hint">' +
        (m === 'lr' ? '先听三语（英→日→韩） · 看图猜词' : '先听原声，准备跟读') + '</div>' +
        '<div class="spell-tools">' + sayBtn('en') +
        (m === 'lr' ? '<button class="mini-btn" data-act="kinder-say-all" title="英日韩连播">' +
          ICON.sound + '三语</button>' : '') +
        '<span class="tour-slot">听清了再继续 · 可重播</span></div>' +
        '<div class="study-actions">' +
        '<button class="btn" data-act="cp-next">' +
        (m === 'lr' ? '听完了 → 看词' : '听完了 → 开始跟读') + '</button>' +
        '</div></div>';
    }

    // ---------- 听认：看完整卡 → 判 ----------
    if (m === 'lr') {
      return '<div class="card study-card kinder-card">' + full + sayAllBtn + judgeBtns + '</div>';
    }

    // ---------- 跟读：日用角样式（图+三语+录音控件），动作复用 sh-* ----------
    return kinderShadowHTML(w, core);
  }

  // 跟读卡（日用角样式）：录音三态 idle/rec/done，动作与巡游共用
  function kinderShadowHTML(w, core) {
    var st = session.shState || 'idle';
    var head = '<div class="card study-card kinder-card shadow">' +
      '<div class="spell-hint">听发音 → 按住跟读 → 回放对比</div>' + core;
    if (st === 'idle') {
      return head +
        '<div class="study-actions">' +
        '<button class="btn" data-act="sh-record">' + ICON.mic + ' 开始录音跟读</button>' +
        '</div>' +
        '<button class="btn ghost" data-act="blur" style="width:100%;margin-top:8px">先跳过（模糊）</button>' +
        '</div>';
    }
    if (st === 'rec') {
      return head +
        '<div class="study-actions"><span class="tour-slot">● 录音中… 说这个词</span></div>' +
        '<button class="btn" data-act="sh-stop" style="width:100%;margin-top:10px">⏹ 停止并回放</button>' +
        '</div>';
    }
    // done：回放对比 + 自评
    var pronHtml = '';
    if (pronOn() && pronAvailable() && session.pronText != null) {
      var said = session.pronText;
      var hit = pronMatch(w.w, said);
      pronHtml =
        '<div class="pron-line' + (hit ? ' ok' : '') + '">' +
        '🗣 识别：<b>' + (said ? esc(said) : '（没听清）') + '</b>' +
        (hit ? ' ✓ 接近原词' : ' · 再试一次？') + '</div>';
    }
    return head + pronHtml +
      '<div class="spell-tools"><span class="tour-slot">' + ICON.sound + ' 回放你的跟读，和原声对比</span></div>' +
      '<div class="study-actions">' +
      '<button class="btn ghost" data-act="sh-play">' + ICON.play + ' 再听我的</button>' +
      '<button class="btn ghost" data-act="sh-again">重录</button>' +
      '</div>' +
      '<div class="study-actions">' +
      '<button class="btn ghost" data-act="blur">✗ 模糊</button>' +
      '<button class="btn" data-act="good">✓ 对了</button>' +
      '</div>' +
      pronToggleHTML() +
      '</div>';
  }

  // ---------- 视图：日用角·对话 ----------
  function dlgCard(d, read) {
    var tag = d.grp === 'work' ? 'WORK' : 'DAILY';
    return '<a class="mini-card dlg-card" href="#/daily/dlg/' + d.id + '">' +
      '<span class="en">' + tag + '</span>' +
      '<b>' + esc(d.title) + (read[d.id] ? ' ✓' : '') + '</b>' +
      '<small>' + esc(d.en) + ' · ' + d.lines.length + ' 句</small></a>';
  }

  function viewDailyDlg(id) {
    var back0 = '<a class="back-link" href="#/study">← 巡游</a>';
    if (!DIALOGUES) return back0 + '<h2>日用角 · 对话</h2><p class="sub">对话读取中…</p>';
    var list = DIALOGUES.dialogues;
    if (!id) {
      var read = dlgReadMap();
      // 按场景归类，组序取首次出现顺序；职场固定压最后
      var cats = [];
      list.forEach(function (d) {
        var c = d.grp === 'work' ? '职场（重点）' : (d.cat || '其他');
        if (cats.indexOf(c) < 0) cats.push(c);
      });
      cats.sort(function (a, b) {
        return /^职场/.test(a) - /^职场/.test(b);
      });
      var body = cats.map(function (c) {
        var arr = list.filter(function (d) { return (d.grp === 'work' ? '职场（重点）' : (d.cat || '其他')) === c; });
        return '<p class="picker-h">' + c + ' · ' + arr.length + ' 段</p>' +
          '<div class="wordlist">' + arr.map(function (d) { return dlgCard(d, read); }).join('') + '</div>';
      }).join('');
      return back0 +
        '<h2>日用角 · 对话</h2>' +
        '<p class="sub">当地真会撞上的场景，每段附固定句式。点句子朗读 · 读完打卡 · 共 ' + list.length + ' 段</p>' +
        '<a class="mini-card dlg-card" href="#/daily/dlg/frames">' +
        '<span class="en">FRAME</span><b>固定句式 · 换词跟读</b>' +
        '<small>抽出来的句子骨架 + 3 个替换词 · ' + frameList().length + ' 组</small></a>' +
        body;
    }
    var d = null;
    list.forEach(function (x) { if (x.id === id) d = x; });
    if (!d) return back0 + '<h2>日用角 · 对话</h2><p class="sub">没有这段对话</p>';
    var isRead = !!dlgReadMap()[d.id];
    var lines = d.lines.map(function (ln, i) {
      var say = function (lang, label) {
        return '<button class="mini-btn" data-act="dlg-say" data-i="' + i + '" data-lang="' + lang +
          '" title="朗读' + label + '">' + label + '</button>';
      };
      return '<div class="dlg-line ' + (ln.who === 'A' ? 'who-a' : 'who-b') + '">' +
        '<div class="dlg-bub">' +
        '<p class="dlg-en">' + esc(ln.en) + '</p>' +
        '<p class="dlg-tr"><b class="kd-el">日</b>' + esc(ln.ja || '') + '</p>' +
        '<p class="dlg-tr"><b class="kd-el">韩</b>' + esc(ln.ko || '') + '</p>' +
        '<p class="dlg-tr"><b class="kd-el">中</b>' + esc(ln.zh) + '</p>' +
        '</div>' +
        '<div class="dlg-says">' + say('en', '英') + say('ja', '日') + say('ko', '韩') + '</div>' +
        '</div>';
    }).join('');
    var frames = (d.frames || []).map(function (fid) {
      var f = frameById(fid);
      if (!f) return '';
      return '<a class="frame-row" href="#/daily/dlg/f/' + f.id + '">' +
        '<b>' + esc(f.cat) + '</b>' +
        '<span class="frame-tpl">' + frameHTML(f[frameLang()]) + '</span>' +
        '<small>' + esc(frameFill(f.zh)) + '</small></a>';
    }).join('');
    return '<a class="back-link" href="#/daily/dlg">← 对话</a>' +
      '<h2>' + esc(d.title) + '</h2>' +
      '<p class="sub">' + esc(d.en) + ' · ' + d.lines.length + ' 句' + (isRead ? ' · ✓ 已读' : '') + '</p>' +
      '<div class="dlg-box">' + lines + '</div>' +
      (frames ? '<p class="picker-h">固定句式 · 换词跟读</p><div class="frame-list">' + frames + '</div>' : '') +
      '<div class="dlg-playall">听整段' +
      '<button class="mini-btn" data-act="dlg-say-all" data-lang="en" title="整段朗读英语">英</button>' +
      '<button class="mini-btn" data-act="dlg-say-all" data-lang="ja" title="整段朗读日语">日</button>' +
      '<button class="mini-btn" data-act="dlg-say-all" data-lang="ko" title="整段朗读韩语">韩</button>' +
      '</div>' +
      '<div class="study-actions">' +
      '<button class="btn" data-act="dlg-done" data-id="' + d.id + '">' +
      (isRead ? '下一段 →' : '✓ 读完了') + '</button>' +
      '</div>';
  }

  function viewDlgFrames() {
    var back0 = '<a class="back-link" href="#/daily/dlg">← 对话</a>';
    var fs = frameList();
    if (!fs.length) return back0 + '<h2>固定句式</h2><p class="sub">句式读取中…</p>';
    var lang = frameLang();
    var cats = {};
    fs.forEach(function (f) { (cats[f.cat] = cats[f.cat] || []).push(f); });
    return back0 + '<h2>固定句式 · 换词跟读</h2>' +
      '<p class="sub">每句都有定死的骨架和可换的词。选词前先看中文想说什么，点对的那个。</p>' +
      '<div class="frame-says"><span>练习语言</span>' + frameLangBtns() + '</div>' +
      Object.keys(cats).map(function (c) {
        return '<p class="picker-h">' + esc(c) + '</p><div class="frame-list">' +
          cats[c].map(function (f) {
            return '<a class="frame-row" href="#/daily/dlg/f/' + f.id + '">' +
              '<span class="frame-tpl">' + frameHTML(f[lang]) + '</span>' +
              '<small>' + esc(frameFill(f.zh)) + '</small></a>';
          }).join('') + '</div>';
      }).join('');
  }

  var FRAME_RUN = { fid: '', idx: 0, lang: '', ok: false };

  // 跟读语言：选过就记住（总览和练习页共用），没选过默认日语
  function frameLang() { return FRAME_RUN.lang || lsGet('hedgehog:frame-lang', '') || 'ja'; }

  function frameLangBtns() {
    var cur = frameLang(), fid = FRAME_RUN.fid || '';
    return [['en', '英'], ['ja', '日'], ['ko', '韩']].map(function (p) {
      return '<button class="mini-btn' + (cur === p[0] ? ' on' : '') +
        '" data-act="dlg-frame-lang" data-lang="' + p[0] + '" data-fid="' + fid + '">' + p[1] + '</button>';
    }).join('');
  }

  function viewDlgFrame(fid) {
    var f = frameById(fid);
    if (!f) return '<a class="back-link" href="#/daily/dlg">← 对话</a><h2>固定句式</h2><p class="sub">没有这句</p>';
    if (FRAME_RUN.fid !== fid) { FRAME_RUN.fid = fid; FRAME_RUN.idx = 0; FRAME_RUN.ok = false; }
    var idx = FRAME_RUN.idx, lang = frameLang();
    var tgt = f.items[idx] || f.items[0];
    var src = null;
    (DIALOGUES.dialogues || []).forEach(function (d) { if (d.id === f.src[0]) src = d; });
    var practiced = frameLog()[fid] === dateKey(new Date());
    var start = (idx + 1) % f.items.length;
    var order = f.items.map(function (x, i) { return (start + i) % f.items.length; });
    var chips = order.map(function (i) {
      var it = f.items[i];
      return '<button class="frame-chip" data-act="dlg-chip" data-id="' + fid + '" data-i="' + i + '">' +
        '<b>' + esc(it[lang] || it.en) + '</b><small>' + esc(it.zh) + '</small></button>';
    }).join('');
    var nextLabel = idx + 1 < f.items.length ? '换一个词 →' : '✓ 练完这句';
    return '<a class="back-link" href="#/daily/dlg/' + (src ? src.id : '') + '">← ' +
      esc(src ? src.title : '对话') + '</a>' +
      '<h2>' + esc(f.cat) + ' · 固定句式</h2>' +
      '<p class="sub">第 ' + (idx + 1) + ' / ' + f.items.length + ' 个词 · 想说：' + esc(tgt.zh) +
      (practiced ? ' · 今天已练（不再打卡）' : '') + '</p>' +
      '<div class="frame-card">' +
      '<p class="frame-big">' + frameHTML(f[lang], FRAME_RUN.ok ? tgt[lang] : null) + '</p>' +
      '<p class="frame-zh">' + frameHTML(f.zh, FRAME_RUN.ok ? tgt.zh : null) + '</p>' +
      '<div class="frame-says"><span>听</span>' + frameLangBtns() + '</div>' +
      '</div>' +
      '<p class="picker-h">选一个词填进去</p>' +
      '<div class="frame-chips">' + chips + '</div>' +
      (FRAME_RUN.ok
        ? '<div class="study-actions"><button class="btn" data-act="dlg-frame-next" data-id="' + fid + '">' + nextLabel + '</button></div>'
        : '<p class="sub frame-tip">点错不要紧，晃一下而已，再选。</p>');
  }

  // ---------- 视图：日用角·阅读 ----------
  var READ_LANG = { en: '英', ja: '日', ko: '韩', zh: '中' };

  function readDoneMap() { return lsGet('hedgehog:kinder-read', {}); }
  function readGenMap() { return lsGet('hedgehog:kinder-read-gen', {}); }

  // ---------- 续章多端同步 ----------
  // 读走本站 data/reading-gen.json（随镜像发布，各端都能读）；写走 Gitee API（仓库私有，
  // 本机存一个私人令牌）。合并只加不删，所以离线端/过期镜像都盖不掉别人的续章。
  var SYNC = {
    owner: 'wuxiejiameng123',
    repo: 'hedgehog',
    path: 'data/reading-gen.json',
    branch: 'main',
    api: 'https://gitee.com/api/v5/repos/'
  };

  function genToken() { return lsGet('hedgehog:gitee', ''); }

  // 老续章没有 id，用标题+首段算个稳定键，避免同一章重复合并
  function genKey(c) {
    return c.id || (String(c.title || '') + '|' + String(((c.passages || [])[0] || {}).text || ''));
  }

  function genMerge(remote) {
    if (!remote || typeof remote !== 'object') return 0;
    var local = readGenMap(), added = 0;
    Object.keys(remote).forEach(function (bid) {
      if (!/^[a-z0-9-]+$/i.test(bid)) return;
      var l = local[bid] || (local[bid] = []);
      var seen = {};
      l.forEach(function (c) { seen[genKey(c)] = 1; });
      (remote[bid] || []).forEach(function (c) {
        if (!c || !(c.passages || []).length) return;
        var k = genKey(c);
        if (seen[k]) return;
        seen[k] = 1;
        l.push({ id: c.id || '', t: c.t || 0, title: c.title, passages: c.passages });
        added++;
      });
    });
    if (added) lsSet('hedgehog:kinder-read-gen', local);
    return added;
  }

  function genPull() {
    return fetch('data/reading-gen.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) {
        if (r.status === 404) return 0;
        if (!r.ok) throw new Error('拉取失败 ' + r.status);
        return r.json().then(genMerge);
      });
  }

  function giteeReq(url, opt) {
    return fetch(url, opt).then(function (r) {
      return r.text().then(function (t) {
        if (!r.ok) {
          if (r.status === 401 || r.status === 403) throw new Error('Gitee 令牌无效或没有仓库写权限');
          throw new Error('Gitee ' + r.status + ' · ' + t.replace(/\s+/g, ' ').slice(0, 100));
        }
        try { return JSON.parse(t); } catch (e) { return {}; }
      });
    });
  }

  function syncErrMsg(e) {
    var m = (e && e.message) || String(e);
    return /Failed to fetch|NetworkError|Load failed/i.test(m) ? '网络不通或被浏览器拦了' : m;
  }

  // 先拉并集再整份写回：别端刚续的章不会被盖掉
  function syncPush() {
    var tk = genToken();
    if (!tk) return Promise.resolve('off');
    var base = SYNC.api + SYNC.owner + '/' + SYNC.repo + '/contents/' + SYNC.path;
    return Promise.resolve().then(function () {
      return genPull().catch(function () {});
    }).then(function () {
      return giteeReq(base + '?ref=' + SYNC.branch + '&access_token=' + encodeURIComponent(tk))
        .then(function (j) { return j.sha || ''; })
        .catch(function () { return ''; });
    }).then(function (sha) {
      var payload = {
        access_token: tk,
        branch: SYNC.branch,
        message: 'read: 续章同步 ' + new Date().toISOString().slice(0, 10),
        content: b64U8(te.encode(JSON.stringify(readGenMap())))
      };
      if (sha) payload.sha = sha;
      return giteeReq(base, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function () { return 'ok'; });
    });
  }

  // 静态章节 + 续写章节（续章走 data/reading-gen.json 多端同步）
  // 续章按生成时间排；编号每次读取时重排，合并进来的外部章节不会和静态章撞号
  function bookChapters(b) {
    var gen = (readGenMap()[b.id] || []).slice().sort(function (x, y) {
      return (x.t || 0) - (y.t || 0) || String(genKey(x)).localeCompare(String(genKey(y)));
    });
    var list = (b.chapters || []).concat(gen);
    list.forEach(function (c, i) { c.n = i + 1; });
    return list;
  }

  function findBook(id) {
    var found = null;
    if (READING) READING.books.forEach(function (b) { if (b.id === id) found = b; });
    if (!found) ZHBOOKS.forEach(function (b) { if (b.id === id) found = b; });
    return found;
  }

  // 逐段朗读：整段原文走有道，失败转系统 TTS（长句只能靠 TTS 兜底）
  function readSay(text, lang) {
    var l = lang === 'ja' || lang === 'ko' || lang === 'zh' ? lang : 'en';
    if (!text) return;
    var sp = l === 'ja' ? 'ja-JP' : l === 'ko' ? 'ko-KR' : l === 'zh' ? 'zh-CN' : 'en-US';
    playAudio(text, YOUDAO_LE[l], text.trim().slice(0, 12) + '…',
      { x: { w: text }, l: { speech: sp, lang: l } });
  }

  function readDone(bookId, chN) {
    var b = findBook(bookId);
    if (!b) return;
    var m = readDoneMap();
    var done = m[bookId] || {};
    var first = !done[chN];
    if (first) {
      done[chN] = 1;
      m[bookId] = done;
      lsSet('hedgehog:kinder-read', m);
      logStamp(); // 读完一章=打卡一轮（只记首次）
    }
    var list = bookChapters(b);
    var nextC = list.filter(function (c) { return !done[c.n]; })[0];
    route(); // 重绘：本按钮转灰、章标题打勾
    toast(first ? '✓ 本章已读 · 打卡 +1' : '✓ 已读');
    if (nextC) {
      var el = $('readCh' + nextC.n);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      location.hash = '#/daily/read';
    }
  }

  function viewDailyRead(bookId) {
    var back0 = '<a class="back-link" href="#/study">← 巡游</a>';
    if (!READING && !ZHBOOKS.length) return back0 + '<h2>日用角 · 阅读</h2><p class="sub">书架读取中…</p>';
    var books = (READING && READING.books) || [];
    if (!bookId) {
      var done0 = readDoneMap();
      var card = function (b) {
        var chs = bookChapters(b);
        var d = done0[b.id] || {};
        var readN = chs.filter(function (c) { return d[c.n]; }).length;
        var all = chs.length && readN >= chs.length;
        return '<a class="mini-card read-card" href="#/daily/read/' + b.id + '">' +
          '<span class="en">' + (READ_LANG[b.lang] || '') + ' · ' + chs.length + ' 章</span>' +
          '<b>' + esc(b.title) + (all ? ' ✓' : '') + '</b>' +
          '<small>' + esc(b.titleZh || '') + (readN ? ' · 已读 ' + readN + '/' + chs.length : '') +
          '</small>' +
          (b.blurb ? '<em class="read-blurb">' + esc(b.blurb) + '</em>' : '') +
          '</a>';
      };
      var sec = function (lang, label) {
        var g = books.filter(function (b) { return b.lang === lang; });
        if (!g.length) return '';
        return '<p class="picker-h">' + label + ' · ' + g.length + ' 本</p>' +
          '<div class="wordlist">' + g.map(card).join('') + '</div>';
      };
      var zhSec = '';
      if (ZHBOOKS.length) {
        zhSec = '<p class="picker-h">中文导入 · ' + ZHBOOKS.length + ' 本</p>' +
          '<div class="wordlist">' + ZHBOOKS.map(function (b) {
            var t = trTotal(b);
            var d = done0[b.id] || {};
            var readN = (b.chapters || []).filter(function (c) { return d[c.n]; }).length;
            return '<a class="mini-card read-card" href="#/daily/read/' + b.id + '">' +
              '<span class="en">中文 · ' + (b.chapters || []).length + ' 章</span>' +
              '<b>' + esc(b.title) + '</b>' +
              '<small>' + (t.done >= t.total ? '三语已齐' : '已译 ' + t.done + '/' + t.total) +
              (readN ? ' · 已读 ' + readN + '/' + (b.chapters || []).length : '') +
              '</small></a>';
          }).join('') + '</div>';
      }
      return back0 +
        '<h2>日用角 · 阅读</h2>' +
        '<p class="sub">逐段读 · 点原文朗读 · 一段一章地攒</p>' +
        (genToken() ? '<div class="study-actions">' +
          '<button class="btn ghost" data-act="gen-sync">☁ 同步续章</button></div>' : '') +
        sec('en', '英语') + sec('ja', '日语') + sec('ko', '韩语') + zhSec +
        '<button class="mini-card read-card read-add" data-act="read-import">' +
        '<span class="en">＋ 中→英日韩</span><b>导入中文书</b>' +
        '<small>.txt / .md · 只留本机 · 自动翻译</small></button>' +
        impHTML();
    }
    var b = findBook(bookId);
    if (!b) return back0 + '<h2>日用角 · 阅读</h2><p class="sub">没有这本书</p>';
    var chs = bookChapters(b);
    var done = readDoneMap()[b.id] || {};
    var readN = chs.filter(function (c) { return done[c.n]; }).length;
    var cast = (b.cast || []).map(function (p) {
      return '<span class="read-cast">' + esc(p.name) + ' · ' + esc(p.zh) +
        (p.age ? ' · ' + p.age : '') + '</span>';
    }).join('');
    var lang = b.imported ? readLang(b) : b.lang;
    var chHtml = chs.map(function (c) {
      var isRead = !!done[c.n];
      var ps = (c.passages || []).map(function (p) {
        var tr = b.imported ? (p.tr || {})[lang] : '';
        var txt = b.imported ? (tr || p.text) : p.text;
        var pl = b.imported ? (tr ? lang : 'zh') : b.lang;
        var zh = b.imported ? (tr ? p.text : '未译 · 点下面「继续翻译」') : (p.zh || '');
        return '<p class="read-p" data-act="read-say" data-lang="' + pl + '" ' +
          'title="点一下朗读">' + esc(txt) + '</p>' +
          (zh ? '<p class="read-zh">' + esc(zh) + '</p>' : '');
      }).join('');
      return '<section class="read-ch" id="readCh' + c.n + '">' +
        '<h3>第 ' + c.n + ' 章 · ' + esc(c.title) + (isRead ? ' <span class="read-ok">✓</span>' : '') + '</h3>' +
        ps +
        '<div class="study-actions">' +
        '<button class="btn' + (isRead ? ' ghost' : '') + '" data-act="read-done" data-id="' + b.id +
        '" data-ch="' + c.n + '">' + (isRead ? '再读一遍记 ✓' : '✓ 本章读完') + '</button>' +
        '</div></section>';
    }).join('');
    var head = b.imported
      ? '<p class="sub">中文 · 已译 ' + trTotal(b).done + '/' + trTotal(b).total +
        ' · ' + chs.length + ' 章 · 已读 ' + readN + '/' + chs.length + '</p>' +
        '<div class="seg-ctl read-langs">' + (b.langs || ['en', 'ja', 'ko']).map(function (l) {
          return '<button type="button" class="seg' + (l === lang ? ' on' : '') +
            '" data-act="read-lang" data-id="' + b.id + '" data-lang="' + l + '">' +
            READ_LANG[l] + '译</button>';
        }).join('') + '</div>'
      : '<p class="sub">' + esc(b.titleZh || '') + ' · ' + (READ_LANG[b.lang] || '') +
        ' · ' + chs.length + ' 章 · 已读 ' + readN + '/' + chs.length + '</p>';
    return '<a class="back-link" href="#/daily/read">← 书架</a>' +
      '<h2>' + esc(b.title) + '</h2>' +
      head +
      (b.blurb ? '<p class="read-lead">' + esc(b.blurb) + '</p>' : '') +
      (cast ? '<div class="read-casts">' + cast + '</div>' : '') +
      (b.imported ? trPanel(b) : '') +
      '<div class="read-box">' + chHtml + '</div>' +
      (b.imported
        ? '<div class="study-actions">' +
          '<button class="btn" data-act="tr-run" data-id="' + b.id + '">↔ 继续翻译</button>' +
          '<button class="btn ghost" data-act="imp-del" data-id="' + b.id + '">删除这本书</button>' +
          '</div>'
        : '<div class="study-actions">' +
          '<button class="btn ghost" data-act="read-next" data-id="' + b.id + '">✎ 续一章</button>' +
          '</div>' + readGenHTML(b) + genSyncNote(b));
  }

  // ---------- 视图：日用角 · 新闻 ----------
  // 数据由 scripts/fetch_news.py 在本地抓（三语各 10 条，含娱乐），随推送发布；浏览器不直连外部源
  function newsLang() {
    var l = lsGet('hedgehog:news-lang', 'en');
    return READ_LANG_NAME[l] ? l : 'en';
  }

  function newsTime(pub) {
    var d = new Date(pub);
    if (!pub || isNaN(d.getTime())) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function viewDailyNews() {
    var back0 = '<a class="back-link" href="#/study">← 巡游</a>';
    var head = back0 + '<h2>日用角 · 新闻</h2>';
    if (!NEWS) {
      return head + '<p class="sub">新闻还没生成 · 跑一次 scripts/fetch_news.py 再推一次</p>';
    }
    var lang = newsLang();
    var list = (NEWS.langs || {})[lang] || [];
    var stale = 0;
    if (NEWS.updated) {
      var t0 = new Date(NEWS.updated + 'T00:00:00').getTime();
      var now0 = new Date(); now0.setHours(0, 0, 0, 0);
      stale = Math.round((now0.getTime() - t0) / 864e5);
    }
    return head +
      '<p class="sub news-date">数据截至 ' + esc(NEWS.updated || '?') + ' · ' + list.length + ' 条 · 每日更新' +
      (stale >= 2 ? ' · 已 ' + stale + ' 天没更新' : '') + '</p>' +
      '<div class="seg-ctl news-langs">' + ['en', 'ja', 'ko'].map(function (l) {
        return '<button type="button" class="seg' + (l === lang ? ' on' : '') +
          '" data-act="news-lang" data-lang="' + l + '">' + READ_LANG_NAME[l] + '</button>';
      }).join('') + '</div>' +
      (list.length
        ? '<div class="news-list">' + list.map(function (n, i) {
          return '<section class="news-item">' +
            '<p class="news-top"><span class="news-n">' + (i + 1) + '</span>' +
            (n.tag ? '<span class="news-tag">' + esc(n.tag) + '</span>' : '') +
            '<span class="news-src">' + esc(n.src || '') + '</span>' +
            '<span class="news-time">' + newsTime(n.pub) + '</span></p>' +
            '<h3 class="news-t">' + esc(n.t) + '</h3>' +
            (n.sum ? '<p class="news-sum">' + esc(n.sum) + '</p>' : '') +
            '<p class="news-act"><button class="news-b" data-act="news-say" data-i="' + i +
            '">🔊 朗读</button>' +
            '<a class="news-b" href="' + esc(n.url) + '" target="_blank" rel="noopener">原站 →</a></p>' +
            '</section>';
        }).join('') + '</div>'
        : '<p class="sub">这个语种今天没拿到条目</p>');
  }

  // ---------- 视图：日用角 · 背诵 ----------
  // 内容：data/recite.json（新概念式课文，三语各 4 级 × 4 课，各级词汇递加；另 6 组句式 + 4 组词块，手写录入，不抓不生成）
  function reciteLang() {
    var l = lsGet('hedgehog:recite-lang', 'en');
    return READ_LANG_NAME[l] ? l : 'en';
  }

  function reciteState() {
    var s = lsGet('hedgehog:recite', {});
    return s && typeof s === 'object' ? s : {};
  }

  function reciteInfo(id) {
    var r = reciteState()[id];
    if (!r || !r.n) return '未背';
    var d = new Date(r.t);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    var days = Math.floor((Date.now() - r.t) / 864e5);
    return '背过 ' + r.n + ' 次 · 上次 ' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
      (days >= 3 ? ' · 待复习' : '');
  }

  function reciteMark(id) {
    var s = reciteState();
    s[id] = { n: ((s[id] || {}).n || 0) + 1, t: Date.now() };
    lsSet('hedgehog:recite', s);
    route();
    toast('记下了 · 第 ' + s[id].n + ' 次');
  }

  // 遮住法：hide 每词/每句只留第一个字，init 只留第一个字，full 全显
  function reciteMask(text, lang, mode) {
    if (mode === 'full') return text;
    function dot(w) {
      return mode === 'init' ? w.charAt(0) : w.charAt(0) + w.slice(1).replace(/./g, '·');
    }
    if (lang === 'ja') { // 日语没有词间空格，按句遮
      return text.replace(/[^。！？.!?\n]+[。！？.!?]?/g, function (s) {
        var body = s.replace(/[。！？.!?]$/, '');
        return dot(body) + s.slice(body.length);
      });
    }
    return text.replace(/[^\s。！？.!?、，,…—"'“”‘’()]+/g, dot);
  }

  function reciteLevel(id) {
    var lvs = (RECITE || {}).levels || [];
    for (var i = 0; i < lvs.length; i++) if (lvs[i].id === id) return lvs[i].name;
    return '';
  }

  // 连读分隔：日语不加空格，否则听感断句
  function reciteSayAllText(list, lang) {
    return list.map(function (p) { return p.t; }).join(lang === 'ja' ? '' : ' ');
  }

  function reciteCard(id) {
    var langs = (RECITE || {}).langs || {};
    for (var l in langs) {
      if (!READ_LANG_NAME[l]) continue;
      var es = langs[l].lessons || [];
      for (var i = 0; i < es.length; i++) if (es[i].id === id) return es[i];
    }
    return null;
  }

  function reciteSayBtn(text, lang, label) {
    return '<button class="recite-b" data-act="recite-say" data-lang="' + lang +
      '" data-t="' + esc(text) + '">' + (label || '🔊') + '</button>';
  }

  function viewDailyRecite() {
    var head = '<a class="back-link" href="#/study">← 巡游</a><h2>日用角 · 背诵</h2>';
    if (!RECITE) {
      return head + '<p class="sub">背诵内容还没到 · 检查 data/recite.json</p>';
    }
    var lang = reciteLang();
    var box = ((RECITE.langs || {})[lang]) || {};
    var lessons = box.lessons || [], patterns = box.patterns || [], chunks = box.chunks || [];
    var done = 0;
    lessons.forEach(function (e) { if (reciteInfo(e.id) !== '未背') done++; });
    return head +
      '<p class="sub">分级课文 ' + lessons.length + ' 课 · 已背 ' + done + ' 课 · 句式 ' +
      patterns.length + ' 组 · 词块 ' + chunks.length + ' 组 · 入门到进阶逐级加词</p>' +
      '<div class="seg-ctl recite-langs">' + ['en', 'ja', 'ko'].map(function (l) {
        return '<button type="button" class="seg' + (l === lang ? ' on' : '') +
          '" data-act="recite-lang" data-lang="' + l + '">' + READ_LANG_NAME[l] + '</button>';
      }).join('') + '</div>' +
      '<p class="picker-h">课文 · 背下来</p>' +
      (RECITE.levels || []).map(function (lv) {
        var ls = lessons.filter(function (e) { return e.level === lv.id; });
        if (!ls.length) return '';
        return '<p class="recite-lv">' + esc(lv.name) + '<small>' + ls.length + ' 课</small></p>' +
          '<div class="recite-essays">' + ls.map(function (e) {
            var info = reciteInfo(e.id);
            return '<a class="recite-card' + (info === '未背' ? '' : ' done') +
              '" href="#/daily/recite/' + encodeURIComponent(e.id) + '">' +
              '<span class="recite-badge">' + esc(lv.name + ' · 第' + e.no + '课') + '</span>' +
              '<b>' + esc(e.title) + '</b><small>' + esc(e.titleZh) + '</small>' +
              '<span class="recite-st">' + esc(info) + '</span></a>';
          }).join('') + '</div>';
      }).join('') +
      '<p class="picker-h">常用句式 · 套着用</p>' +
      patterns.map(function (p) {
        return '<section class="recite-block"><h3>' + esc(p.cat) + '</h3>' +
          p.items.map(function (it) {
            return '<div class="recite-line">' +
              '<p class="recite-t">' + esc(it.t) + '</p>' +
              '<p class="recite-zh">' + esc(it.zh) + '</p>' +
              reciteSayBtn(it.t, lang) + '</div>';
          }).join('') + '</section>';
      }).join('') +
      '<p class="picker-h">词块 · 背熟就出口</p>' +
      chunks.map(function (c) {
        return '<section class="recite-block"><h3>' + esc(c.topic) + '</h3>' +
          c.items.map(function (it) {
            return '<div class="recite-line"><p class="recite-t">' + esc(it.t) +
              ' <span class="recite-zh">' + esc(it.zh) + '</span></p>' +
              reciteSayBtn(it.t, lang) + '</div>';
          }).join('') + '</section>';
      }).join('');
  }

  function viewDailyReciteEssay(id) {
    var e = reciteCard(id);
    var head = '<a class="back-link" href="#/daily/recite">← 背诵</a>';
    if (!e) return head + '<h2>日用角 · 背诵</h2><p class="sub">这篇没找到</p>';
    var lang = e.id.slice(0, 2);
    if (!READ_LANG_NAME[lang]) lang = reciteLang();
    var mode = lsGet('hedgehog:recite-mode', 'hide');
    if (['hide', 'init', 'full'].indexOf(mode) < 0) mode = 'hide';
    var says = function (p) { return reciteSayBtn(p.t, lang); };
    return head + '<h2 class="recite-title">' + esc(e.title) + '</h2>' +
      '<p class="sub">' + esc(reciteLevel(e.level) + ' · 第' + e.no + '课') + ' · ' +
      esc(e.scene) + ' · ' + esc(e.titleZh) + ' · ' + esc(reciteInfo(e.id)) + '</p>' +
      '<div class="seg-ctl recite-modes">' +
      [['hide', '遮原文'], ['init', '首字母'], ['full', '全文']].map(function (p) {
        return '<button type="button" class="seg' + (p[0] === mode ? ' on' : '') +
          '" data-act="recite-mode" data-mode="' + p[0] + '">' + p[1] + '</button>';
      }).join('') + '</div>' +
      '<p class="picker-h">本课新词</p>' +
      (e.words || []).map(function (x) {
        return '<div class="recite-line"><p class="recite-t">' + esc(x.t) +
          '</p><p class="recite-zh">' + esc(x.zh) + '</p>' + reciteSayBtn(x.t, lang) + '</div>';
      }).join('') +
      '<p class="picker-h">课文 · 读出声音</p>' +
      '<div class="recite-paras">' + e.paras.map(function (p, i) {
        return '<div class="recite-para"><p class="recite-p">' +
          esc(reciteMask(p.t, lang, mode)) + '</p>' + says(p) +
          '<small class="recite-n">' + (i + 1) + '</small></div>';
      }).join('') + '</div>' +
      (e.exprs && e.exprs.length
        ? '<p class="picker-h">本课句式</p>' +
          e.exprs.map(function (x) {
            return '<div class="recite-line"><p class="recite-t">' + esc(x.t) +
              '</p><p class="recite-zh">' + esc(x.zh) + '</p>' + reciteSayBtn(x.t, lang) + '</div>';
          }).join('')
        : '') +
      '<p class="picker-h">中文对照</p>' +
      e.paras.map(function (p) { return '<p class="recite-zh">' + esc(p.zh) + '</p>'; }).join('') +
      '<div class="recite-acts">' +
      '<button class="btn ghost" data-act="recite-say-all" data-id="' + esc(e.id) + '">🔊 听全文</button>' +
      '<button class="btn" data-act="recite-mark" data-id="' + esc(e.id) + '">✓ 背下来</button></div>';
  }

  // ---------- 阅读续章：浏览器直连中转站生成，只存本机 ----------
  var READ_GEN = { book: '', busy: false, ask: false, dir: '', err: '' };
  var API_OPEN = false;
  var READ_LANG_NAME = { en: '英语', ja: '日语', ko: '韩语' };

  // 接口配置：一条 JSON 存本机，旧的「只存 key 裸串」自动当 key 用
  // 默认 8000：kimi-k3 这类推理模型光思考就要几千 token，2500 会全被思考吃掉、正文空返
  var RELAY_DEF = { url: 'https://eazydata.org/v1/messages', key: '', model: 'glm-5', max: '8000' };

  function relayCfg() {
    var v = lsGet('hedgehog:relay', '');
    var o = v && typeof v === 'object' ? v : { key: v || '' };
    return {
      url: o.url || RELAY_DEF.url,
      key: o.key || '',
      model: o.model || RELAY_DEF.model,
      max: o.max || RELAY_DEF.max
    };
  }

  function relayKey() { return relayCfg().key; }

  // 填到 /v1 也能用：自动补 /chat/completions
  function relayUrl(u) {
    u = String(u || '').trim().replace(/\/+$/, '');
    return /\/v1$/.test(u) ? u + '/chat/completions' : u;
  }
  // 以 /messages 结尾按 Anthropic 协议发，其余按 OpenAI 协议发
  function relayFmt(u) { return /\/messages$/.test(u) ? 'anthropic' : 'openai'; }

  function apiField(id, label, type, val, ph) {
    return '<label class="api-f">' + label +
      '<input id="' + id + '" type="' + type + '" autocomplete="off" spellcheck="false" ' +
      'placeholder="' + ph + '" value="' + esc(val) + '" /></label>';
  }

  function apiCfgHTML() {
    var c = relayCfg();
    return '<div class="api-cfg">' +
      '<p class="read-gen-tip">生成接口 · 只存本机，只用于「✎ 续一章」</p>' +
      apiField('apiUrl', '接口地址', 'url', c.url, 'https://api.moonshot.cn/v1') +
      apiField('apiKey', 'API Key', 'password', c.key, 'sk-…') +
      apiField('apiModel', '模型', 'text', c.model, 'kimi-k3') +
      apiField('apiMax', '最大 token', 'number', c.max, '8000') +
      '<div class="spell-row"><button class="btn" data-act="api-save">保存</button>' +
      '<button class="btn ghost" data-act="api-test">试一下</button></div>' +
      '<p class="api-test" id="apiTestOut">只填到 /v1 也行，会自动补 /chat/completions</p>' +
      (c.key ? '<button class="mini-btn" data-act="api-clear">删掉配置</button>' : '') +
      '<p class="read-gen-tip">续章多端同步 · Gitee 私人令牌（只存本机 · 生成后自动写回，各端都能看到）</p>' +
      apiField('giteeTok', 'Gitee 令牌', 'password', genToken(), 'Gitee → 设置 → 私人令牌') +
      '<div class="spell-row"><button class="btn ghost" data-act="gitee-save">保存同步令牌</button>' +
      (genToken() ? '<button class="mini-btn" data-act="gitee-clear">删掉令牌</button>' : '') + '</div>' +
      '</div>';
  }

  function apiEnterSave(ev) {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    var sv = document.querySelector('[data-act="api-save"]');
    if (sv) sv.click();
  }

  function relayPost(cfg, body) {
    var anthropic = cfg.fmt === 'anthropic';
    function send(ctype) {
      return fetch(cfg.url, {
        method: 'POST',
        headers: anthropic
          ? {
              'content-type': 'application/json',
              'x-api-key': cfg.key,
              'anthropic-version': '2023-06-01',
              'anthropic-dangerous-direct-browser-access': 'true'
            }
          : { 'content-type': ctype, authorization: 'Bearer ' + cfg.key },
        body: JSON.stringify(body)
      });
    }
    // OpenAI 兼容站两头堵：Moonshot 的预检只放行单个自定义头，application/json 会连着
    // content-type 一起进预检被掐断（fetch 直接 reject，请求没出去）；eazydata 这种 new-api
    // 网关反过来只认 application/json，text/plain 会被当空 body、报「模型名称不能为空」。
    // 所以先按 json 发，被掐断才退回 text/plain 重试一次。
    var p = anthropic
      ? send('application/json')
      : send('application/json').catch(function () { return send('text/plain;charset=UTF-8'); });
    return p.then(function (r) {
      return r.text().then(function (t) {
        if (!r.ok) throw new Error('接口 ' + r.status + ' · ' + t.replace(/\s+/g, ' ').slice(0, 120));
        try { return JSON.parse(t); } catch (e) { throw new Error('返回不是 JSON · ' + t.slice(0, 80)); }
      });
    });
  }

  function relayText(j, fmt) {
    if (fmt === 'openai') {
      var msg = (((j.choices || [])[0] || {}).message) || {};
      // 推理模型（kimi-k3 等）token 不够时正文为空，答案只剩在 reasoning_content 里
      return String(msg.content || msg.reasoning_content || '');
    }
    return (j.content || []).map(function (c) { return c.text || ''; }).join('');
  }

  // 'length' = 被 max_tokens 截断；推理模型多半是思考把额度吃光了
  function relayFinish(j, fmt) {
    if (fmt === 'openai') return String((((j.choices || [])[0] || {}).finish_reason) || '');
    return String(j.stop_reason || '');
  }

  function relayErrMsg(e) {
    var m = (e && e.message) || String(e);
    return /Failed to fetch|NetworkError|Load failed/i.test(m)
      ? '请求没发出去：接口地址不对，或被浏览器 CORS 拦了'
      : m;
  }

  function readGenHTML(b) {
    if (READ_GEN.book !== b.id) return '';
    var h = '<div class="read-gen">';
    if (READ_GEN.busy) {
      h += '<p class="read-gen-tip">生成中… 推理模型可能要一两分钟，先别离开这一页</p>';
    } else if (READ_GEN.ask) {
      if (!relayKey()) {
        h += '<p class="read-gen-tip">还没配 API key · 去首页「API 配置」填一次（只存本机）</p>';
      } else {
        h += '<p class="read-gen-tip">接下来想看什么方向？（留空就顺着原文写）</p>' +
          '<div class="spell-row"><input id="readDirInput" type="text" autocomplete="off" ' +
          'placeholder="例：雨夜重逢，谁都没先开口" value="' + esc(READ_GEN.dir) + '" />' +
          '<button class="btn" data-act="read-gen-go" data-id="' + b.id + '">生成</button></div>';
      }
      h += '<button class="mini-btn" data-act="read-gen-off">取消</button>';
    }
    if (READ_GEN.err) h += '<p class="read-gen-err">' + esc(READ_GEN.err) + '</p>';
    return h + '</div>';
  }

  function genSyncNote(b) {
    var n = (readGenMap()[b.id] || []).length;
    if (!n) return '';
    return genToken()
      ? '<p class="sub">续章 ' + n + ' 章 · 多端同步已开</p>'
      : '<p class="sub">续章 ' + n + ' 章 · 只存本机（首页配 Gitee 令牌可多端同步）</p>';
  }

  function readGenPrompt(b, dir) {    var chs = bookChapters(b);
    var last = chs[chs.length - 1];
    var tail = last ? last.passages.map(function (p) { return p.text; }).join(' ') : '';
    var cast = (b.cast || []).map(function (p) {
      return p.name + '（' + p.zh + (p.age ? '，' + p.age + '岁' : '') + '）' + (p.role ? '：' + p.role : '');
    }).join('\n');
    var ln = READ_LANG_NAME[b.lang] || '';
    var unit = b.lang === 'ja' ? '日文字' : b.lang === 'ko' ? '韩文字' : '英文单词';
    return '给一部' + ln + '原创双男主短篇续写下一章。\n' +
      '书名：' + b.title + ' / ' + (b.titleZh || '') + '\n' +
      '人物：\n' + cast + '\n' +
      '全书情感线：' + (b.beats || []).join('；') + '\n' +
      '上一章内容（截尾）：' + tail.slice(-1200) + '\n' +
      (dir ? '这一章的方向（读者指定，必须照着写）：' + dir + '\n' : '') +
      '要求：写第 ' + (chs.length + 1) + ' 章，3 段，每段 90–130 个' + unit + '；' +
      '两个人都在场，情绪克制、酸涩，亲密动作多但尺度止于暗示；延续同一叙述腔调，不要总结前情。\n' +
      '只输出 JSON，不要解释、不要代码块：' +
      '{"title":"章节标题（用' + ln + '）","passages":[{"text":"本章原文","zh":"对应中文"}]}';
  }

  function readParseChapter(txt) {
    var s = String(txt || '').replace(/```[a-z]*/gi, '');
    var a = s.indexOf('{'), z = s.lastIndexOf('}');
    if (a < 0 || z <= a) throw new Error('返回不是 JSON');
    var j = JSON.parse(s.slice(a, z + 1));
    var ps = (j.passages || []).filter(function (p) { return p && p.text && p.zh; })
      .map(function (p) { return { text: String(p.text).trim(), zh: String(p.zh).trim() }; });
    if (!ps.length) throw new Error('返回里没有段落');
    return { title: String(j.title || '续章').trim().slice(0, 40), passages: ps.slice(0, 4) };
  }

  function readNext(id) {
    if (READ_GEN.busy) return;
    var b = findBook(id);
    if (!b) return;
    READ_GEN.book = id;
    READ_GEN.ask = true;
    READ_GEN.dir = '';
    READ_GEN.err = '';
    route();
    var inp = $('readDirInput');
    if (inp) {
      inp.focus();
      inp.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        var go = $('readDirInput') && document.querySelector('[data-act="read-gen-go"]');
        if (go) go.click();
      });
    }
  }

  function genChapter(b, dir) {
    READ_GEN.book = b.id;
    READ_GEN.ask = false;
    READ_GEN.busy = true;
    READ_GEN.err = '';
    route();
    var cfg = relayCfg();
    cfg.url = relayUrl(cfg.url);
    cfg.fmt = relayFmt(cfg.url);
    relayPost(cfg, {
      model: cfg.model,
      max_tokens: parseInt(cfg.max, 10) || 8000,
      messages: [{ role: 'user', content: readGenPrompt(b, dir) }]
    }).then(function (j) {
      var ch;
      try {
        ch = readParseChapter(relayText(j, cfg.fmt));
      } catch (e) {
        if (relayFinish(j, cfg.fmt) === 'length') {
          throw new Error('token 被截断了：推理模型（kimi-k3 这类）光思考就要几千 token，' +
            '正文还没开始写额度就用完了 · 去首页「API 配置」把「最大 token」调到 8000 以上');
        }
        throw e;
      }
      var gen = readGenMap();
      var list = gen[b.id] || [];
      ch.n = bookChapters(b).length + 1;
      ch.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      ch.t = Date.now();
      list.push(ch);
      gen[b.id] = list;
      lsSet('hedgehog:kinder-read-gen', gen);
      READ_GEN.busy = false;
      READ_GEN.book = '';
      route();
      var el = $('readCh' + ch.n);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      syncPush().then(function (r) {
        toast('✓ 第 ' + ch.n + ' 章已续上' +
          (r === 'ok' ? ' · 已同步到云端' : ' · 仅本机（首页可配同步令牌）'));
        if (r === 'ok') route();
      }).catch(function (e) {
        toast('✓ 第 ' + ch.n + ' 章已续上 · 同步失败：' + syncErrMsg(e));
      });
    }).catch(function (e) {
      READ_GEN.busy = false;
      READ_GEN.ask = true; // 留在方向面板，改一句就能重试
      READ_GEN.err = '续写失败：' + relayErrMsg(e);
      route();
    });
  }

  // ---------- 中文书导入 + 自动翻译（浏览器内置 Translator → MyMemory 免费接口）----------
  // 导入的书只进 IDB `read-books`；译文逐段挂在段落上，再读不重译
  var IMP = { open: false, name: '', title: '', chapters: null, langs: { en: 1, ja: 1, ko: 1 }, err: '' };
  var TRJ = { id: '', busy: false, done: 0, total: 0, err: '', engine: '' };
  var TR_ENGINE = {}, TR_CH = {}, TR_P = {};

  function saveBooks() { return idbSet('read-books', ZHBOOKS); }

  function trTotal(b) {
    var total = 0, done = 0;
    var langs = b.langs || ['en', 'ja', 'ko'];
    (b.chapters || []).forEach(function (c) {
      (c.passages || []).forEach(function (p) {
        langs.forEach(function (l) { total++; if (p.tr && p.tr[l]) done++; });
      });
    });
    return { done: done, total: total };
  }

  function readLang(b) {
    var av = b.langs || ['en', 'ja', 'ko'];
    var l = lsGet('hedgehog:read-lang:' + b.id, av[0]);
    return av.indexOf(l) >= 0 ? l : av[0];
  }

  // 章节头：第X章 / Chapter N / markdown 标题
  var IMP_HEAD = /^\s*(第\s*[一二三四五六七八九十百千零〇0-9]{1,6}\s*[章节回卷部篇]|Chapter\s+\d+|[#＃]{1,3}\s*\S)/i;

  function impParse(text, name) {
    var lines = String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
    var chs = [], cur = null, n = 0;
    lines.forEach(function (raw) {
      var t = raw.trim();
      if (!t) return;
      if (IMP_HEAD.test(t)) {
        cur = { n: chs.length + 1, title: t.replace(/^[#＃]{1,3}\s*/, '').slice(0, 30), passages: [] };
        chs.push(cur);
        return;
      }
      if (!cur) { cur = { n: 1, title: '开头', passages: [] }; chs.push(cur); }
      while (t.length > 800) { cur.passages.push({ text: t.slice(0, 400), tr: {} }); t = t.slice(400); }
      cur.passages.push({ text: t, tr: {} });
      n++;
    });
    chs = chs.filter(function (c) { return c.passages.length; });
    if (!chs.length) throw new Error('没读到正文');
    if (chs.length === 1 && chs[0].passages.length > 12) {
      var all = chs[0].passages, out = [];
      for (var i = 0; i < all.length; i += 8) {
        out.push({ n: out.length + 1, title: '第 ' + (out.length + 1) + ' 部分', passages: all.slice(i, i + 8) });
      }
      chs = out;
    }
    chs.forEach(function (c, i) { c.n = i + 1; });
    return { chapters: chs, paras: n };
  }

  function impHTML() {
    if (!IMP.open && !IMP.chapters) return '';
    var h = '<div class="read-gen read-imp">';
    if (!IMP.chapters) {
      h += '<p class="read-gen-tip">选一个中文 .txt / .md 文件（只留本机，不上传）</p>' +
        '<input id="readImportFile" type="file" accept=".txt,.md,.markdown,text/plain" />';
    } else {
      h += '<p class="read-gen-tip">' + esc(IMP.name) + '</p>' +
        '<div class="spell-row"><input id="impTitle" type="text" value="' + esc(IMP.title) +
        '" placeholder="书名" /></div>' +
        '<div class="seg-ctl imp-langs">' + ['en', 'ja', 'ko'].map(function (l) {
          return '<button type="button" class="seg' + (IMP.langs[l] ? ' on' : '') +
            '" data-act="imp-lang" data-lang="' + l + '">' + READ_LANG[l] + '译</button>';
        }).join('') + '</div>' +
        '<div class="spell-row">' +
        '<button class="btn" data-act="imp-go">开始翻译并导入</button>' +
        '<button class="btn ghost" data-act="imp-cancel">取消</button></div>';
    }
    if (IMP.err) h += '<p class="read-gen-err">' + esc(IMP.err) + '</p>';
    return h + '</div>';
  }

  function trPanel(b) {
    var t = trTotal(b);
    var h = '<div class="read-gen">';
    if (TRJ.id === b.id && TRJ.busy) {
      h += '<p class="read-gen-tip">翻译中 <b id="trProgN">' + TRJ.done + '/' + TRJ.total + '</b>' +
        ' · 引擎 ' + TRJ.engine + '</p>' +
        '<div class="tr-bar"><i id="trBar" style="width:' +
        Math.round(TRJ.done * 100 / Math.max(1, TRJ.total)) + '%"></i></div>';
    } else if (t.done >= t.total) {
      h += '<p class="read-gen-tip">三语都齐了 · 点句朗读、上面切换语种看对照</p>';
    } else if (t.done) {
      h += '<p class="read-gen-tip">还有 ' + (t.total - t.done) + ' 段没译 · 点下面接着译</p>';
    } else {
      h += '<p class="read-gen-tip">还没译 · 点下面开始（先本机内置引擎，不行退免费接口）</p>';
    }
    if (TRJ.id === b.id && TRJ.err) h += '<p class="read-gen-err">' + esc(TRJ.err) + '</p>';
    return h + '</div>';
  }

  function trProg() {
    var n = $('trProgN'), bar = $('trBar');
    if (n) n.textContent = TRJ.done + '/' + TRJ.total;
    if (bar) bar.style.width = Math.round(TRJ.done * 100 / Math.max(1, TRJ.total)) + '%';
  }

  function withTimeout(p, ms, fallback) {
    return Promise.race([Promise.resolve(p), new Promise(function (r) {
      setTimeout(function () { r(fallback); }, ms);
    })]);
  }

  function trEngine(lang) {
    if (TR_ENGINE[lang]) return Promise.resolve(TR_ENGINE[lang]);
    if (TR_P[lang]) return TR_P[lang];
    var T = self.Translator;
    if (!T || !T.create) { TR_ENGINE[lang] = 'mm'; return Promise.resolve('mm'); }
    var q = T.availability
      ? T.availability({ sourceLanguage: 'zh', targetLanguage: lang })
      : T.available ? T.available({ sourceLanguage: 'zh', targetLanguage: lang })
      : Promise.resolve('unavailable');
    var chain = Promise.resolve(q).then(function (a) {
      if (a === 'unavailable') return 'mm';
      return T.create({ sourceLanguage: 'zh', targetLanguage: lang });
    }).then(function (t) {
      if (!t || !t.translate) return 'mm';
      TR_CH[lang] = t;
      return 'chrome';
    }).catch(function () { return 'mm'; });
    // 模型首次下载要几十秒，超时给到 60s；同一语种共用一个在途 Promise
    TR_P[lang] = withTimeout(chain, 60000, 'mm').then(function (eng) {
      TR_ENGINE[lang] = eng;
      return eng;
    });
    return TR_P[lang];
  }

  // MyMemory 单条上限 500 字符，按句拼到 480 以内，长段不再被腰斩
  function trMm(text, lang) {
    var lp = 'zh-CN|' + lang;
    var segs = text.match(/[^。！？!?；;\n]+[。！？!?；;\n]*/g) || [text];
    var parts = [], cur = '';
    segs.forEach(function (s) {
      while (s.length > 480) {
        if (cur) { parts.push(cur); cur = ''; }
        parts.push(s.slice(0, 480));
        s = s.slice(480);
      }
      if (cur.length + s.length > 480) { parts.push(cur); cur = s; }
      else cur += s;
    });
    if (cur) parts.push(cur);
    return parts.reduce(function (p, x) {
      return p.then(function (acc) {
        return fetch('https://api.mymemory.translated.net/get?q=' +
          encodeURIComponent(x) + '&langpair=' + encodeURIComponent(lp))
          .then(function (r) { return r.json(); })
          .then(function (j) {
            var s = j && j.responseData && j.responseData.translatedText;
            if (!s || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(s)) throw new Error('免费接口被限流了');
            acc.push(String(s).trim());
            return acc;
          });
      });
    }, Promise.resolve([])).then(function (a) { return a.join(' '); });
  }

  function trChunk(list, lang, eng) {
    if (eng === 'chrome') {
      return Promise.all(list.map(function (x) { return TR_CH[lang].translate(x); }))
        .then(function (a) { return a.map(function (s) { return String(s || '').trim(); }); });
    }
    return list.reduce(function (p, x) {
      return p.then(function (acc) {
        return trMm(x, lang).then(function (s) { acc.push(s); return acc; });
      });
    }, Promise.resolve([]));
  }

  function trRun(b) {
    if (TRJ.busy) return;
    var langs = b.langs || ['en', 'ja', 'ko'];
    var groups = [];
    langs.forEach(function (l) {
      var items = [];
      (b.chapters || []).forEach(function (c) {
        (c.passages || []).forEach(function (p) {
          if (!(p.tr || {})[l]) items.push(p);
        });
      });
      if (items.length) groups.push({ lang: l, items: items });
    });
    if (!groups.length) { toast('选中的语种都译完了'); return; }
    var total = 0;
    groups.forEach(function (g) { total += g.items.length; });
    TRJ = { id: b.id, busy: true, done: 0, total: total, err: '', engine: '准备中' };
    // 内置引擎要用户手势才肯下载模型，先把每个语种都叫起来（在途 Promise 共享）
    groups.forEach(function (g) { trEngine(g.lang); });
    route();
    var gi = 0;
    function nextGroup() {
      if (gi >= groups.length) {
        TRJ.busy = false;
        TRJ.engine = '';
        saveBooks().then(function () {
          route();
          toast('✓ 全书译完 · 三语对照已就绪');
        });
        return;
      }
      var g = groups[gi++];
      trEngine(g.lang).then(function (eng) {
        TRJ.engine = eng === 'chrome' ? '本机' : '免费';
        route();
        var i = 0;
        function nextChunk() {
          if (!TRJ.busy || TRJ.id !== b.id) return;
          var chunk = g.items.slice(i, i + 1);
          if (!chunk.length) return nextGroup();
          i += chunk.length;
          trChunk(chunk.map(function (p) { return p.text; }), g.lang, eng).then(function (outs) {
            chunk.forEach(function (p, k) {
              if (outs[k]) { p.tr = p.tr || {}; p.tr[g.lang] = outs[k]; }
              TRJ.done++;
            });
            trProg();
            if (TRJ.done % 12 === 0) return saveBooks().then(nextChunk);
            nextChunk();
          }).catch(function (e) {
            TRJ.busy = false;
            TRJ.err = '翻译中断：' + ((e && e.message) || e) + '（已译的留着，再点「继续翻译」接着来）';
            saveBooks().then(route);
          });
        }
        nextChunk();
      });
    }
    nextGroup();
  }

  function impGo() {
    var ti = $('impTitle');
    var title = ((ti && ti.value) || IMP.title || '').trim().slice(0, 40) || '未命名';
    var langs = ['en', 'ja', 'ko'].filter(function (l) { return IMP.langs[l]; });
    if (!langs.length) { IMP.err = '至少选一个语种'; route(); return; }
    var b = {
      id: 'zh-' + Date.now().toString(36),
      imported: true,
      lang: 'zh',
      langs: langs,
      title: title,
      titleZh: title,
      chapters: IMP.chapters
    };
    ZHBOOKS.push(b);
    IMP = { open: false, name: '', title: '', chapters: null, langs: { en: 1, ja: 1, ko: 1 }, err: '' };
    saveBooks().then(function () {
      location.hash = '#/daily/read/' + b.id;
      trRun(b);
    }).catch(function () { toast('保存失败：本机存储满了？'); });
  }

  function impFile(file) {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) { IMP.err = '文件太大（上限 4MB）'; route(); return; }
    var rd = new FileReader();
    rd.onload = function () {
      var txt;
      try {
        txt = new TextDecoder('utf-8', { fatal: true }).decode(rd.result); // 繁体/简体 txt 多是 UTF-8
      } catch (e1) {
        txt = new TextDecoder('gb18030').decode(rd.result); // 老 GBK 文件兜底
      }
      try {
        var got = impParse(txt, file.name);
        IMP.chapters = got.chapters;
        IMP.name = file.name + ' · ' + got.paras + ' 段 · ' + got.chapters.length + ' 章';
        IMP.title = file.name.replace(/\.[^.]+$/, '').slice(0, 40);
        IMP.err = '';
        route();
      } catch (err3) {
        IMP.err = '读不了：' + ((err3 && err3.message) || err3);
        route();
      }
    };
    rd.onerror = function () { IMP.err = '文件读不出来'; route(); };
    rd.readAsArrayBuffer(file);
  }

  // ---------- 视图：收藏 ----------
  function viewFavorites() {
    var list = favs().map(function (ref) { return IDX[ref]; }).filter(Boolean);
    if (!list.length) {
      return (
        '<h2>我的收藏</h2>' +
        '<div class="empty"><img class="sticker sticker-sm" src="icons/sticker-hog.svg" alt="" />' +
        '<div>还没有收藏。在词页点 ★ 收藏</div></div>'
      );
    }
    var chips = list
      .map(function (e) {
        return (
          '<a class="word-chip" href="' + wordHref(e) + '">' +
          '<b>' + esc(e.x.w) + '</b><small>' + esc(e.x.zh) + '</small></a>'
        );
      })
      .join('');
    return '<h2>我的收藏</h2><div class="wordlist">' + chips + '</div>';
  }

  // ---------- 视图：语法翼楼 ----------
  function totalPoints(g) {
    return (g.rooms || []).reduce(function (n, r) { return n + (r.points || []).length; }, 0);
  }

  function viewGrammarHub() {
    var cards = GRAMMARS.map(function (g) {
      return (
        '<a class="card cat-card lang-' + g.lang + '" href="#/grammar/' + g.id + '">' +
        '<span><b>' + esc(g.title) + '</b><small>' + esc(g.enName || '') +
        ' · ' + (g.rooms || []).length + ' 宫室 · ' + totalPoints(g) + ' 点</small></span>' +
        '<span>→</span></a>'
      );
    }).join('');
    var have = {};
    GRAMMARS.forEach(function (g) { have[g.lang] = true; });
    var soon = '';
    [['ko', '韩语语法翼楼'], ['ja', '日语语法翼楼']].forEach(function (p) {
      if (!have[p[0]]) {
        soon +=
          '<div class="card cat-card" style="opacity:.65;margin-top:12px">' +
          '<span><b>' + p[1] + '</b><small>建設中</small></span><span>Coming</span></div>';
      }
    });
    return (
      '<h2>语法翼楼</h2>' +
      '<p class="sub">一条走廊走完宫室，就是背语法的顺序</p>' +
      cards + soon
    );
  }

  function viewGrammarWing(gid) {
    var g = GBY[gid];
    if (!g) return viewGrammarHub();
    var rooms = (g.rooms || [])
      .map(function (r, i) {
        return (
          '<a class="room lit" href="#/grammar/' + gid + '/' + r.id + '">' +
          '<span class="door" aria-hidden="true"></span>' +
          '<span class="lit-dot">ROOM No.' + (i + 1) + '</span>' +
          '<div class="room-en">' + esc(r.enName || '') + '</div>' +
          '<h4>' + esc(r.name) + '</h4>' +
          '<div class="room-meta">' + (r.points || []).length + ' 个语法点 · ' +
          esc(r.summary || '') + '</div></a>'
        );
      })
      .join('');
    return (
      '<a class="back-link" href="#/grammar">← 语法翼楼</a>' +
      '<div class="room-head"><span class="room-en">' + esc(g.enName || '') +
      '</span><h2>' + esc(g.title) + '</h2></div>' +
      '<div class="floor">' + rooms + '</div>' +
      '<p class="footnote">按号走完宫室 · 每点先回想再展开</p>'
    );
  }

  function viewGrammarRoom(gid, rid) {
    var g = GBY[gid];
    var r = g && (g.rooms || []).filter(function (x) { return x.id === rid; })[0];
    if (!r) return viewGrammarWing(gid);
    var no = g.rooms.indexOf(r) + 1;
    var pts = (r.points || [])
      .map(function (p, i) {
        var formulaSec =
          p.formula && !/—/.test(p.formula)
            ? '<span class="lbl">公式</span><span class="formula">' + esc(p.formula) + '</span>'
            : '';
        var exSec = (p.ex || [])
          .map(function (e0) {
            return '<div class="ex"><b>' + esc(e0.en) + '</b><small>' + esc(e0.zh) + '</small></div>';
          })
          .join('');
        return (
          '<details class="pt"><summary><span class="n">' + (i + 1) + '.</span> ' +
          esc(p.t) + '</summary><div class="body">' +
          '<span class="lbl">核心语感</span>' + esc(p.core) +
          formulaSec +
          '<span class="lbl">例句</span>' + exSec +
          '<span class="lbl">中式误区</span><div class="trap">' + esc(p.trap) + '</div>' +
          '</div></details>'
        );
      })
      .join('');
    return (
      '<a class="back-link" href="#/grammar/' + gid + '">← ' + esc(g.title) + '</a>' +
      '<div class="room-head"><span class="room-en">ROOM No.' + no +
      (r.enName ? ' · ' + esc(r.enName) : '') + '</span><h2>' + esc(r.name) + '</h2></div>' +
      '<p class="sub">' + esc(r.summary || '') + '</p>' + pts
    );
  }

  // ---------- 视图：练字本（画板 + 贴图册） ----------
  function viewCopybook() {
    var items = lsGet('hedgehog:copybook', []);
    var gallery = items.length
      ? '<div class="cb-gallery">' +
        items
          .map(function (it, i) {
            return (
              '<figure class="cb-item">' +
              '<img src="' + it.img + '" alt="练字" />' +
              '<figcaption>' + new Date(it.t).toLocaleDateString() + '</figcaption>' +
              '<button class="cb-del" data-act="cb-del" data-i="' + i + '" title="删除">×</button>' +
              '</figure>'
            );
          })
          .join('') +
        '</div>'
      : '<div class="empty">画点什么贴进来，这里就是你的练字页</div>';
    return (
      '<a class="back-link" href="#/study">← 巡游</a>' +
      '<h2>练字本</h2>' +
      '<p class="sub">用笔在下面写（字、词、涂鸦都行）· 贴进本子存本机 · 最多 20 张</p>' +
      '<div class="card cb-card">' +
      '<canvas id="cbCanvas" width="720" height="360"></canvas>' +
      '<div class="cb-tools">' +
      '<button class="btn" data-act="cb-save">贴进本子</button>' +
      '<button class="btn ghost" data-act="cb-clear">清空画板</button>' +
      '<span class="sent-hint" id="cbHint"></span>' +
      '</div></div>' +
      gallery
    );
  }

  // 就地清空画板（不整页重渲染，避免跳回顶部）
  function clearPad(id) {
    var cv = $(id);
    if (!cv) return;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#fdfbf4';
    ctx.fillRect(0, 0, cv.width, cv.height);
  }

  // 画板绑定（防重复绑：页面画板每次渲染是新元素天然不重复；悬浮板是常驻元素要 _bound 挡）
  function bindDraw(cv) {
    if (!cv || cv._bound) return;
    cv._bound = true;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#fdfbf4';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = '#3c3a36';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var drawing = false;
    var last = null;
    function pos(ev) {
      var r = cv.getBoundingClientRect();
      return {
        x: ((ev.clientX - r.left) * cv.width) / r.width,
        y: ((ev.clientY - r.top) * cv.height) / r.height,
      };
    }
    cv.addEventListener('pointerdown', function (ev) {
      drawing = true;
      last = pos(ev);
      cv.setPointerCapture(ev.pointerId);
    });
    cv.addEventListener('pointermove', function (ev) {
      if (!drawing) return;
      var p = pos(ev);
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      last = p;
    });
    ['pointerup', 'pointercancel'].forEach(function (t) {
      cv.addEventListener(t, function () { drawing = false; });
    });
  }
  function initCanvas() {
    bindDraw($('cbCanvas') || $('rwCanvas') || $('twCanvas'));
    bindDraw($('fpadCanvas')); // 悬浮手写板常驻 body，_bound 保证只绑一次
    bindPadResize(); // 画板调高把手（每次渲染新把手要重绑，_bound 挡重复）
  }

  // ---------- 悬浮手写板：开关 / 标题栏拖动（位置记住）----------
  function fpadPos() { return lsGet('hedgehog:fpad-pos', null); } // {x,y} left/top
  function fpadApplyPos() {
    var el = $('fpad'), p = fpadPos();
    if (!el || !p) return;
    // 夹在视口内（窗口变小后旧位置不越界）
    var x = Math.max(4, Math.min(p.x, window.innerWidth - el.offsetWidth - 4));
    var y = Math.max(4, Math.min(p.y, window.innerHeight - el.offsetHeight - 4));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
  }
  function fpadShow() {
    var el = $('fpad');
    if (!el) return;
    el.hidden = false;
    var fh = lsGet('hedgehog:boxh-fpad', 0); // 恢复记住的板高
    el.style.height = fh ? Math.min(fh, window.innerHeight - 100) + 'px' : '';
    var fw = lsGet('hedgehog:boxw-fpad', 0); // 恢复记住的板宽
    el.style.width = fw ? Math.max(180, Math.min(fw, window.innerWidth - 16)) + 'px' : '';
    fpadApplyPos(); // 有存的位置用存的；没有则保持 CSS 默认右下
    bindDraw($('fpadCanvas'));
  }
  function fpadHide() {
    var el = $('fpad');
    if (el) el.hidden = true;
  }
  function fpadToggle() {
    var el = $('fpad');
    if (!el) return;
    if (el.hidden) fpadShow();
    else fpadHide();
  }
  (function bindFpadDrag() {
    var bar = $('fpadBar');
    if (!bar) return;
    var drag = null;
    bar.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest('button')) return; // 按钮不触发拖动
      var el = $('fpad');
      var r = el.getBoundingClientRect();
      drag = { dx: ev.clientX - r.left, dy: ev.clientY - r.top };
      bar.setPointerCapture(ev.pointerId);
      el.classList.add('dragging');
    });
    bar.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      var el = $('fpad');
      var x = ev.clientX - drag.dx;
      var y = ev.clientY - drag.dy;
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    });
    ['pointerup', 'pointercancel'].forEach(function (t) {
      bar.addEventListener(t, function () {
        if (!drag) return;
        drag = null;
        var el = $('fpad');
        el.classList.remove('dragging');
        var r = el.getBoundingClientRect();
        lsSet('hedgehog:fpad-pos', { x: Math.round(r.left), y: Math.round(r.top) });
      });
    });
    $('fpadClear').addEventListener('click', function () { clearPad('fpadCanvas'); });
    $('fpadClose').addEventListener('click', fpadHide);
  })();
  // 画板高度调节把手：拖动改容器高度，存 localStorage（内嵌 twBox / 悬浮 fpad 通用）
  function bindPadResize() {
    document.querySelectorAll('.pad-resize').forEach(function (h) {
      if (h._bound) return;
      h._bound = true;
      var box = $(h.getAttribute('data-box'));
      if (!box) return;
      // 水平把手（data-axis=x，悬浮板画布左右两缘）：对侧边缘为锚改宽度
      if (h.getAttribute('data-axis') === 'x') {
        var side = h.getAttribute('data-side') === 'left' ? 'left' : 'right';
        var keyW = 'hedgehog:boxw-' + h.getAttribute('data-box');
        h.addEventListener('pointerdown', function (ev) {
          ev.preventDefault();
          var sx = ev.clientX;
          var r0 = box.getBoundingClientRect();
          var w0 = r0.width;
          var maxW = side === 'left'
            ? r0.right - 8 // 右缘固定：左缘最多拖到视口左边 8px
            : window.innerWidth - r0.left - 8; // 左缘固定：右缘最多到视口右边
          function clampW(v) { return Math.max(180, Math.min(v, maxW)); }
          function mv(e2) {
            var w = side === 'left'
              ? clampW(w0 - (e2.clientX - sx)) // 向左拖 = 加宽
              : clampW(w0 + (e2.clientX - sx)); // 向右拖 = 加宽
            box.style.width = w + 'px';
            box.style.right = 'auto';
            box.style.left = Math.round(side === 'left' ? r0.right - w : r0.left) + 'px';
          }
          function up() {
            h.removeEventListener('pointermove', mv);
            h.removeEventListener('pointerup', up);
            lsSet(keyW, Math.round(box.getBoundingClientRect().width));
            if (box.id === 'fpad') { // 宽度拖动可能归一化了定位，位置一并记住
              var r = box.getBoundingClientRect();
              lsSet('hedgehog:fpad-pos', { x: Math.round(r.left), y: Math.round(r.top) });
            }
          }
          h.setPointerCapture(ev.pointerId);
          h.addEventListener('pointermove', mv);
          h.addEventListener('pointerup', up);
        });
        return;
      }
      var key = 'hedgehog:boxh-' + h.getAttribute('data-box');
      h.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        var sy = ev.clientY;
        var sh = box.getBoundingClientRect().height;
        function clamp(v) { return Math.max(100, Math.min(v, window.innerHeight - 120)); }
        function mv(e2) { box.style.height = clamp(sh + (e2.clientY - sy)) + 'px'; }
        function up() {
          h.removeEventListener('pointermove', mv);
          h.removeEventListener('pointerup', up);
          lsSet(key, Math.round(clamp(box.getBoundingClientRect().height)));
        }
        h.setPointerCapture(ev.pointerId);
        h.addEventListener('pointermove', mv);
        h.addEventListener('pointerup', up);
      });
    });
  }

  // 书阁：基础表入口页
  function viewTablesHub() {
    var cards = TABLES.map(function (t) {
      return (
        '<a class="mini-card lang-' + t.lang + '" href="#/tables/' + t.id + '">' +
        '<span class="en">' + esc(String(t.id || '').toUpperCase().replace(/-/g, ' ')) + '</span>' +
        '<b>' + esc(t.title) + '</b>' +
        '<small>' + esc(t.subtitle || '') + '</small></a>'
      );
    }).join('');
    return (
      '<h2>基础表</h2>' +
      '<p class="sub">词根 · 韩语音表 · 日语五十音</p>' +
      '<div class="wordlist">' + cards + '</div>'
    );
  }

  // 三张基础表页首「构成」导览（三段式）：文字怎么构成 → 词语怎么组合 → 句子怎么看
  // 让人先明白这张表在语言结构里的位置（原创，卡片复用 rule-card 样式）
  var TABLE_INTRO = {
    'en-roots': [
      { title: '文字怎么构成', note: '路线：文字 → 词 → 句子。三段看完，这张表在语言里的位置就清楚了。',
        cards: [
          { name: '26 个字母', desc: '英语是拼音文字：字母本身只表音、不表义，26 个字母（大小写两种写法）就是全部书写材料。', ex: 'a b c … z ／ A B C … Z' },
          { name: '字母拼成单词', desc: '字母按读音依次拼成单词，辅音元音交替出现——基本做到看到就会读、听到就会写。', ex: 'cat = c + a + t ／ sun = s + u + n' }
        ] },
      { title: '词语怎么组合',
        cards: [
          { name: '词根 = 核心义', desc: '词根是一族词共用的意义块，多来自拉丁语、希腊语；换掉前后缀就生出一串新词——这就是本表的主体。', ex: 'port 搬运 → transport 运输 / export 出口 / import 进口' },
          { name: '词缀 = 方向与词性', desc: '前缀加在词根前，管方向与肯定否定（re-、un-、trans-）；后缀加在词根后，管词性（-tion 名词、-able 形容词、-ize 动词）。', ex: 're- 再/回 · un- 不 · -tion（名词）· -able（能…的）' },
          { name: '虚词把词串成词组', desc: '词和词不裸着连——冠词、介词、连词是粘合剂，把实词串成词组；读词组先抓实词（名动形），虚词顺带读。', ex: 'a cup of tea ／ in the morning' }
        ] },
      { title: '句子怎么看',
        cards: [
          { name: '先抓主干', desc: '英语语序固定：主语 + 谓语（+ 宾语）。读句子先圈出名词和动词，主谓宾一拉，句意就出来一半。', ex: 'The cat sat on the mat. → 猫 · 坐 · 垫子上' },
          { name: '修饰挂后边', desc: '形容词贴在名词前；介词短语、从句都挂在名词或动词后面往右展开——先跳过它们抓主干，再回头补细节。', ex: 'the book on the desk → 桌上那本书' },
          { name: '时态看动词', desc: '时间信息全压在动词变形里：动词一变，句子的时态就定了——读句子盯住动词形态。', ex: 'go → went → will go（原形→过去→将来）' }
        ] }
    ],
    'ko-letters': [
      { title: '文字怎么构成', note: '路线：文字 → 词 → 句子。三段看完，这张表在语言里的位置就清楚了。',
        cards: [
          { name: '子音 + 母音', desc: '韩文是表音文字：14 个基本子音、10 个基本母音，加上派生形式就是本表的辅音 19、元音 21。', ex: '辅音 19 · 元音 21（本表所列）' },
          { name: '拼成方块字', desc: '一个韩字 = 一个音节块：先写初声（子音），再写中声（母音），拼进同一个方格，顺序从左到右、从上到下。', ex: '한 = ㅎ + ㅏ + ㄴ' },
          { name: '收音（받침）', desc: '音节末尾可以再挂一个子音当收音：27 种写法只发 7 个代表音（ㄱ·ㄷ·ㅂ·ㅁ·ㄴ·ㄹ·ㅇ）。', ex: '책（书）· 읽다（读）' }
        ] },
      { title: '词语怎么组合',
        cards: [
          { name: '方块字排队成词', desc: '词由几个方块字按音节排成，字与字之间分写留空格——一个词就是一串能直接读出来的音节。', ex: '학교 = 학 + 교（学校）· 한글 = 한 + 글' },
          { name: '词尾标身份', desc: '韩语词靠词尾表明身份：名词以 -이다（是）收尾，动词形容词以 -다 系收尾——看到句尾就知道这是什么词。', ex: '책이다（是书）· 먹다（吃）' },
          { name: '助词贴成分', desc: '实词后面贴助词，标出它在句中的角色：은/는 主题、을/를 宾语、에/에서 地点——助词是词与词的接口。', ex: '나는 책을 읽는다 → 我（主题）· 书（宾语）· 读' }
        ] },
      { title: '句子怎么看',
        cards: [
          { name: '动词在最后', desc: '韩语语序是主语 + 宾语 + 谓语（SOV）：动作压在句尾，读句子先憋住，看到最后的动词才落锤。', ex: '나는 밥을 먹는다 → 我 · 饭 · 吃（我吃饭）' },
          { name: '顺着助词切块', desc: '读法：先把助词圈出来（은/을/에/에서），助词前面的实词自动归位成主题、宾语、地点——块顺下来句意就出来了。', ex: '학교에 간다 → 学校（+에）· 去（去学校）' },
          { name: '读出声带走音变', desc: '收音连读的 8 条音变在句子里才真正发生：单字念和在词里念不一样——读出声，字面与发音的差就顺了。', ex: '좋다 → [조타]（好）' }
        ] }
    ],
    'ja-letters': [
      { title: '文字怎么构成', note: '路线：文字 → 词 → 句子。三段看完，这张表在语言里的位置就清楚了。',
        cards: [
          { name: '三种文字并用', desc: '汉字表意（词干多用它），平假名表音（和语词、词尾、助词），片假名表音（外来语、拟声词、强调）。', ex: '山（漢字）· やま（仮名）· コーヒー（カタカナ）' },
          { name: '假名 = 音节字', desc: '一个假名念一个音节；平假名与片假名一一对应，只是写法一圆一方。', ex: 'あ = ア ／ か = カ' },
          { name: '五十音 = 清音表', desc: '假名按「行 × 段」排表：行是辅音（か行…），段是元音（あ段…お段），交叉出清音 46 个。', ex: 'か行 = か き く け こ' },
          { name: '再生浊音拗音', desc: '在清音上加符号或拼小假名：浊音（か→が）、半浊音（は→ぱ）、拗音（き+ゃ=きゃ）、拨音（ん），拼出全部假名。', ex: 'が · ぱ · きゃ · ん' }
        ] },
      { title: '词语怎么组合',
        cards: [
          { name: '汉字 + 假名混排', desc: '词干用汉字，词尾接假名（送假名）——汉字承载意思，假名管变化；汉字不会读就看旁边的注音。', ex: '食べる（吃）= 食（词干）+ べる（词尾）' },
          { name: '助词贴词后', desc: '词和词靠助词串起来：は 主题、が 主语、を 宾语、に/で 地点——助词黏在实词后面标成分。', ex: '私は学校に行く → 我-主题 · 学校 · 去' },
          { name: '动词词尾变一切', desc: '时态、否定、礼貌全压在动词词尾上：同一个词尾一变，句子的时间和语气就变了。', ex: '食べる → 食べない（不吃）→ 食べた（吃了）' }
        ] },
      { title: '句子怎么看',
        cards: [
          { name: '动词收尾', desc: '日语语序是主语 + 宾语 + 谓语（SOV）：动作压在最后，读到句尾才知道「做什么」。', ex: '私は パンを 買う → 我 · 面包 · 买（我买面包）' },
          { name: '按助词切块', desc: '读句子的方法：沿助词（は/を/に/で）切块——每块一个成分，块顺下来，句意自然浮出来。', ex: '学校で 日本語を 習う → 在学校 · 日语 · 学' },
          { name: '汉字夹着读', desc: '句子里漢字と仮名混排：汉字读音看振りがな、或记音读训读，片假名外来语直接按音读——三种文字轮流切换。', ex: 'これを ください → 这个 · 请给我' }
        ] }
    ]
  };

  // ---------- 基础表顺序播放：按页内格子顺序连播，一个音读两遍、音间隔2秒；
  // 再点=暂停、再点=继续（离开本表自动停；有道源失败转系统 TTS，不刷屏） ----------
  var tblPlay = null; // {tid, items:[{t,le}], i, rep, timer, cur, paused}

  function tblPlayBtnHTML() {
    if (tblPlay && tblPlay.paused) return ICON.play + ' 继续';
    if (tblPlay) return ICON.pause + ' 暂停';
    return ICON.play + ' 播放';
  }
  function tblPlaySyncBtn() {
    var b = document.querySelector('[data-act="tbl-play"]');
    if (b) b.innerHTML = tblPlayBtnHTML();
  }
  // 正在读的格子高亮（环+呼吸）并滚进视野——解决「不知道读到哪了」；暂停保留高亮=停在哪
  function tblPlayHL(el) {
    var prev = document.querySelector('.play-hl');
    if (prev) prev.classList.remove('play-hl');
    if (el) {
      el.classList.add('play-hl');
      try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
    }
  }
  function tblPlayTTS(t, le) {
    if (!window.speechSynthesis) return;
    var ja = le === 'jap';
    var ko = le === 'ko';
    speakTTS({
      x: { w: t },
      l: { speech: ja ? 'ja-JP' : ko ? 'ko-KR' : 'en-US', lang: ja ? 'ja' : ko ? 'ko' : 'en' }
    });
  }
  function tblPlayStep() {
    if (!tblPlay || tblPlay.paused) return;
    var it = tblPlay.items[tblPlay.i];
    tblPlayHL(it.el);
    var a = new Audio();
    var done = false;
    function settle(fail) { // ended/error/play拒绝 三路互斥收口
      if (done) return;
      done = true;
      if (fail) tblPlayTTS(it.t, it.le);
      if (!tblPlay || tblPlay.paused) return;
      tblPlay.rep++;
      if (tblPlay.rep >= 2) { tblPlay.rep = 0; tblPlay.i++; } // 一个读两遍
      tblPlay.timer = setTimeout(tblPlayStep, 2000); // 音与音间隔2秒
    }
    a.addEventListener('ended', function () { settle(false); });
    a.addEventListener('error', function () { settle(true); });
    tblPlay.cur = a;
    a.src = 'https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(it.t) + '&le=' + it.le;
    var pr = a.play();
    if (pr && pr.catch) pr.catch(function () { settle(true); });
  }
  function tblPlayStop() {
    if (!tblPlay) return;
    if (tblPlay.timer) clearTimeout(tblPlay.timer);
    if (tblPlay.cur) { try { tblPlay.cur.pause(); } catch (e) {} }
    tblPlayHL(null); // 停止/播完/离开 → 清高亮
    tblPlay = null;
    tblPlaySyncBtn();
  }
  function tblPlayStart() {
    var items = [];
    document.querySelectorAll('.table-section [data-say]').forEach(function (el) {
      var t = el.getAttribute('data-say');
      if (t) items.push({ t: t, le: el.getAttribute('data-le') || 'en', el: el });
    });
    if (!items.length) { toast('这页没有可朗读的格子'); return; }
    tblPlay = {
      tid: location.hash.replace(/^#\/tables\//, ''),
      items: items, i: 0, rep: 0, timer: null, cur: null, paused: false
    };
    tblPlayStep();
    tblPlaySyncBtn();
  }
  function tblPlayToggle() {
    if (!tblPlay) { tblPlayStart(); return; }
    if (tblPlay.paused) { // 继续：从当前（第几遍/第几个）接着走
      tblPlay.paused = false;
      tblPlayStep();
    } else { // 暂停：掐表 + 掐当前音
      tblPlay.paused = true;
      if (tblPlay.timer) { clearTimeout(tblPlay.timer); tblPlay.timer = null; }
      if (tblPlay.cur) { try { tblPlay.cur.pause(); } catch (e) {} tblPlay.cur = null; }
    }
    tblPlaySyncBtn();
  }

  // ---------- 视图：基础表 ----------
  function viewTable(id) {
    var t = TBY[id];
    if (!t) return viewTablesHub();
    // 页首三段导览：文字怎么构成 → 词语怎么组合 → 句子怎么看，最后进表格
    var introHtml = (TABLE_INTRO[id] || []).map(function (sec) {
      return renderSection({ type: 'rules', title: sec.title, note: sec.note, cards: sec.cards }, t.lang);
    }).join('');
    var body = (t.sections || []).map(function (sec) { return renderSection(sec, t.lang); }).join('');
    return (
      '<a class="back-link" href="#/tables">← 基础表</a>' +
      '<div class="table-head lang-' + t.lang + '">' +
      '<h2>' + esc(t.title) + '</h2>' +
      '<em class="lang-tag lang-' + t.lang + '">' + (LANG_NAME[t.lang] || t.lang) + '</em>' +
      '<p class="sub">' + esc(t.subtitle || '') + '</p>' +
      '<div class="table-actions">' +
      '<a class="btn" href="#/tables/' + esc(id) + '/practice">开始练习</a>' +
      '<button class="btn ghost" data-act="fpad-toggle">' + ICON.pen + ' 抄写</button>' +
      '<button class="btn ghost" data-act="tbl-play">' + tblPlayBtnHTML() + '</button>' +
      '</div>' +
      '</div>' + introHtml + body +
      '<p class="footnote">Hedgehog · 基础表 · 内容全部原创</p>'
    );
  }

  // ---------- 基础表练习（词根/韩语字母/五十音）----------
  var tableQuiz = null; // {tid, qs, qi, good, bad, picked}

  function buildTableQuiz(t, mode) {
    var items = [];
    (t.sections || []).forEach(function (s) {
      if (s.type === 'grid') {
        (s.rows || []).forEach(function (r) {
          if (!r[0] || !r[2]) return;
          items.push({ speak: r[0], display: r[0], alt: String(r[2]).split('/')[0].trim(), tip: r[3] || '' });
        });
      } else if (s.type === 'matrix') {
        (s.rows || []).forEach(function (r) {
          (r.cells || []).forEach(function (c) {
            if (!c || c === '・') return;
            var p = String(c).split('·');
            if (!p[0] || !p[2]) return;
            items.push({ speak: p[0], display: p[0], alt: p[2], tip: '' });
          });
        });
      } else if (s.type === 'morphemes') {
        (s.rows || []).forEach(function (r) {
          if (!r.form || !r.meaning) return;
          items.push({ speak: null, display: r.form, alt: r.meaning, tip: (r.examples || [])[0] || '' });
        });
      }
    });
    if (items.length < 4) return [];
    var qs = [];
    var used = {};
    function pickItem() {
      var g = 0, it;
      do { it = items[Math.floor(Math.random() * items.length)]; g++; } while (used[displayKey(it)] && g < items.length * 3);
      used[displayKey(it)] = 1;
      return it;
    }
    function displayKey(it) { return it.display + '|' + it.alt; }
    function distract(correct, pool, valFn) {
      var seen = {}, out = [], g = 0;
      while (out.length < 3 && g < pool.length * 3) {
        var c = pool[Math.floor(Math.random() * pool.length)];
        var v = valFn(c);
        if (!v || v === correct || seen[v]) { g++; continue; }
        seen[v] = 1; out.push(v); g++;
      }
      return out;
    }
    var nQ = Math.min(10, items.length);
    // 默写模式（手写作答，比对+自评）：听音默写 / 看义默写轮换
    if (mode === 'write') {
      for (var wi = 0; wi < nQ; wi++) {
        var wit = pickItem();
        var wkind = wi % 2 === 0 ? 'listen' : 'read';
        if (wkind === 'listen' && wit.speak) {
          qs.push({ type: '听音默写', write: true, hint: true, stem: '听发音，写下你听到的字',
            say: wit.speak, le: t.lang, answer: wit.display, tip: wit.tip });
        } else if (wit.alt && wit.display) {
          // 看义默写：不给 say（表里 speak===display，播音=直接泄答案）
          qs.push({ type: '看义默写', write: true, stem: wit.alt, answer: wit.display, tip: wit.tip });
        } else if (wit.speak) {
          qs.push({ type: '听音默写', write: true, hint: true, stem: '听发音，写下你听到的字',
            say: wit.speak, le: t.lang, answer: wit.display, tip: wit.tip });
        }
      }
      return qs;
    }
    for (var i = 0; i < nQ; i++) {
      var it = pickItem();
      var kind = i % 2 === 0 ? 'listen' : 'read';
      if (kind === 'listen' && it.speak) {
        // 听发音 → 选字母/假名
        var opts = distract(it.display, items, function (x) { return x.display; })
          .map(function (v) { return { t: v, ok: false }; });
        opts.push({ t: it.display, ok: true });
        qs.push({ type: '听音选字', stem: '听发音，选出对应的字母 / 假名', hint: true, say: it.speak, le: t.lang, options: shuffle(opts), tip: it.tip });
      } else if (it.alt && it.display) {
        // 看字母/词根 → 选读音/含义（或反向）
        var rev = Math.random() < 0.3 && it.speak;
        var correct = rev ? it.display : it.alt;
        var pool2 = items.filter(function (x) { return x.alt !== it.alt; });
        var opts2 = distract(correct, pool2, function (x) { return rev ? x.display : x.alt; })
          .map(function (v) { return { t: v, ok: false }; });
        opts2.push({ t: correct, ok: true });
        qs.push({
          type: rev ? '看读音选字' : (it.speak ? '看字选读音' : '看词缀选含义'),
          stem: rev ? it.alt : it.display, say: rev ? null : it.speak, le: t.lang,
          options: shuffle(opts2), tip: it.tip
        });
      }
    }
    return qs;
  }

  function viewTablePractice(id) {
    var t = TBY[id];
    if (!t) return viewTablesHub();
    if (!tableQuiz || tableQuiz.tid !== id) {
      var qm0 = lsGet('hedgehog:tbl-mode', 'choice');
      tableQuiz = { tid: id, mode: qm0, qs: buildTableQuiz(t, qm0), qi: 0, good: 0, bad: 0, picked: -1, hwShot: null };
    }
    var q = tableQuiz.qs[tableQuiz.qi];
    if (!q) return viewTablesHub();
    var mode = tableQuiz.mode || 'choice';
    // 进题自动播发音：每题（含切模式重建后）自动播一次；喇叭按钮保留可手动重播
    if (q.say && tableQuiz.spoken !== tableQuiz.qi + ':' + mode) {
      tableQuiz.spoken = tableQuiz.qi + ':' + mode;
      setTimeout(function () { playAudio(q.say, LE_FOR[q.le] || 'ko', q.say); }, 150);
    }
    var modeSeg =
      '<div class="seg-ctl">' +
      '<button type="button" class="seg' + (mode === 'choice' ? ' on' : '') +
      '" data-act="tbl-mode" data-mode="choice">选择题</button>' +
      '<button type="button" class="seg' + (mode === 'write' ? ' on' : '') +
      '" data-act="tbl-mode" data-mode="write">默写</button>' +
      '</div>';
    var head =
      '<a class="back-link" href="#/tables/' + esc(id) + '">← ' + esc(t.title) + '</a>' +
      '<h2>练习 · ' + esc(t.title) + '</h2>' +
      '<div class="study-meta"><span>第 ' + (tableQuiz.qi + 1) + '/' + tableQuiz.qs.length + ' 题 · ' + esc(q.type) + '</span>' +
      '<span>对 ' + tableQuiz.good + ' · 错 ' + tableQuiz.bad + '</span></div>' +
      modeSeg +
      '<div class="progress"><i style="width:' + Math.round((tableQuiz.qi / tableQuiz.qs.length) * 100) + '%"></i></div>';
    if (!tableQuiz.qs.length) {
      return head + '<div class="card study-card"><p>表数据不足以出题。</p></div>';
    }
    var backBtn = '<a class="btn ghost" href="#/tables/' + esc(id) + '">回表格</a>';
    var nextDone =
      (tableQuiz.qi + 1 >= tableQuiz.qs.length
        ? '<button class="btn" data-act="tbl-done">完成本轮</button>'
        : '<button class="btn" data-act="tbl-next">下一题</button>');

    // ---- 默写（手写作答：出题 → 比对 → 自评）----
    if (q.write) {
      if (tableQuiz.picked >= 0) { // 自评完 → 结果 + 下一题
        fpadHide();
        return head +
          '<div class="card study-card">' +
          '<p class="lit-banner" style="text-align:center">' +
          (tableQuiz.picked === 1 ? '✓ 答对' : '✗ 不对 · 正确答案：<b>' + esc(q.answer) + '</b>') + '</p>' +
          (q.tip ? '<p class="table-note">' + esc(q.tip) + '</p>' : '') +
          '<div class="study-actions">' + nextDone + backBtn + '</div>' +
          '</div>';
      }
      if (tableQuiz.hwShot) { // 比对页：你写的 vs 正确答案 → 自评
        fpadHide();
        return head +
          '<div class="card study-card write">' +
          '<div class="wm-compare">' +
          '<figure class="wm-ours"><figcaption>你写的</figcaption>' +
          '<img src="' + tableQuiz.hwShot + '" alt="我的书写" /></figure>' +
          '<figure class="wm-model"><figcaption>正确答案</figcaption>' +
          '<div class="write-model">' + esc(q.answer) + '</div></figure>' +
          '</div>' +
          (q.tip ? '<p class="table-note">' + esc(q.tip) + '</p>' : '') +
          '<div class="study-actions">' +
          '<button class="btn ghost" data-act="tbl-judge" data-good="0">✗ 再练</button>' +
          '<button class="btn" data-act="tbl-judge" data-good="1">✓ 对了</button>' +
          '</div></div>';
      }
      fpadHide(); // 默写用手写板=卡片内固定区（背词读写同款），不用悬浮板
      var twH = lsGet('hedgehog:boxh-twBox', 160); // 手写板高度（可拖把手调，记住）
      return head +
        '<div class="card study-card">' +
        (q.say ? '<button class="icon-btn" data-say="' + esc(q.say) + '" data-le="' + esc(LE_FOR[q.le] || 'ko') + '">' + ICON.sound + '</button>' : '') +
        '<div class="' + (q.hint ? 'spell-hint' : 'sw') + '">' + esc(q.stem) + '</div>' +
        (q.hint ? '' : '<div class="spell-hint">看含义，在手写板上写下对应的字</div>') +
        '<div class="tw-box" id="twBox" style="height:' + twH + 'px">' +
        '<canvas id="twCanvas" width="720" height="300"></canvas>' +
        '</div>' +
        '<div class="pad-resize" data-box="twBox" title="上下拖动调节手写板高度"></div>' +
        '<div class="study-actions">' +
        '<button class="btn" data-act="tbl-check">写好了 · 比对</button>' +
        backBtn +
        '</div></div>';
    }

    // ---- 选择题（原逻辑）----
    var opts = q.options.map(function (o, idx) {
      var cls = 'exam-opt';
      if (tableQuiz.picked === idx) cls += o.ok ? ' right' : ' wrong';
      else if (tableQuiz.picked >= 0 && o.ok) cls += ' reveal';
      return '<button class="' + cls + '" data-act="tbl-pick" data-i="' + idx + '"' +
        (tableQuiz.picked >= 0 ? ' disabled' : '') + '>' + esc(o.t) + '</button>';
    }).join('');
    var body =
      '<div class="card study-card">' +
      (q.say ? '<button class="icon-btn" data-say="' + esc(q.say) + '" data-le="' + esc(LE_FOR[q.le] || 'ko') + '">' + ICON.sound + '</button>' : '') +
      // 提示句（hint）用 spell-hint 小字；真题干（字母/假名/词根）用 sw 大字
      '<div class="' + (q.hint ? 'spell-hint' : 'sw') + '">' + esc(q.stem) + '</div>' +
      '<div class="exam-opts">' + opts + '</div>' +
      (tableQuiz.picked >= 0
        ? '<p class="lit-banner" style="text-align:center">' + (q.options[tableQuiz.picked] && q.options[tableQuiz.picked].ok ? '✓ 答对' : '✗ 答错 · 正确答案：' + esc((q.options.filter(function (o) { return o.ok; })[0] || {}).t || '')) + '</p>' +
          (q.tip ? '<p class="table-note">' + esc(q.tip) + '</p>' : '')
        : '') +
      '<div class="study-actions">' +
      (tableQuiz.picked >= 0 ? nextDone : '') +
      backBtn +
      '</div></div>';
    return head + body;
  }

  var LE_FOR = { ja: 'jap', ko: 'ko', en: 'en' };
  function sayable(c, lang) {
    var t = String(c || '').trim();
    if (!t || t.length > 2) return null;
    if (lang === 'ja' && /^[぀-ヿー]$|^[ぁ-んァ-ン]$|^[ぁ-ん]{1,2}$|^[ァ-ン]{1,2}$/.test(t)) return t;
    if (lang === 'ko' && /^[ㄱ-ㅎㅏ-ㅣ가-힣]{1,2}$/.test(t)) return t;
    return null;
  }

  function renderSection(s, lang) {
    var note = s.note ? '<p class="table-note">' + esc(s.note) + '</p>' : '';
    var inner = '';
    if (s.type === 'morphemes') {
      inner =
        '<div class="morph-list">' +
        s.rows.map(function (r) {
          return (
            '<div class="card morph-row">' +
            '<div class="morph-top"><b class="morph-form" data-say="' + esc(r.form) + '" data-le="en">' + esc(r.form) + '</b>' +
            '<span class="morph-mean">' + esc(r.meaning) + '</span></div>' +
            '<div class="morph-ex">' +
            (r.examples || []).map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') +
            '</div></div>'
          );
        }).join('') +
        '</div>';
    } else if (s.type === 'grid') {
      var sayGrid = '';
      inner =
        '<div class="table-wrap"><table class="data-table"><thead><tr>' +
        s.columns.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') +
        '</tr></thead><tbody>' +
        s.rows.map(function (r) {
          return (
            '<tr>' +
            r.map(function (c, i) {
              var sy = lang ? sayable(c, lang) : null;
              if (sy) sayGrid = '1';
              var sayAttr = sy
                ? ' class="sayable" data-say="' + esc(sy) + '" data-le="' + (LE_FOR[lang] || 'ko') + '"'
                : '';
              return i === 0
                ? '<th scope="row"' + sayAttr + '>' + esc(c) + '</th>'
                : '<td' + sayAttr + '>' + esc(c) + '</td>';
            }).join('') +
            '</tr>'
          );
        }).join('') +
        '</tbody></table></div><p class="scroll-hint">← 左右滑动查看完整表格 →</p>' +
        (sayGrid ? '<p class="table-note">点字母 / 音节即可发音</p>' : '');
    } else if (s.type === 'matrix') {
      inner =
        '<div class="table-wrap"><table class="matrix-table"><thead><tr>' +
        '<th class="corner">' + esc(s.colHead || '') + '</th>' +
        s.cols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') +
        '</tr></thead><tbody>' +
        s.rows.map(function (r) {
          return (
            '<tr><th scope="row">' + esc(r.label) + '</th>' +
            r.cells.map(function (c) {
              if (c === '・') return '<td class="blank">・</td>';
              var p = c.split('·');
              return (
                '<td class="sayable" data-say="' + esc(p[0]) + '" data-le="' + (LE_FOR[lang] || 'jap') + '">' +
                '<b>' + esc(p[0]) + '</b>' +
                (p[1] ? '<i>' + esc(p[1]) + '</i>' : '') +
                (p[2] ? '<small>' + esc(p[2]) + '</small>' : '') +
                '</td>'
              );
            }).join('') +
            '</tr>'
          );
        }).join('') +
        '</tbody></table></div>' +
        '<p class="scroll-hint">← 左右滑动查看完整表格 →</p>' +
        '<p class="table-note">点格子即可发音（读假名）</p>' +
        (s.footnote ? '<p class="table-note">' + esc(s.footnote) + '</p>' : '');
    } else if (s.type === 'rules') {
      inner =
        '<div class="rule-grid">' +
        s.cards.map(function (c) {
          return (
            '<div class="card rule-card"><h4>' + esc(c.name) + '</h4>' +
            '<p>' + esc(c.desc) + '</p>' +
            (c.ex ? '<div class="rule-ex">' + esc(c.ex) + '</div>' : '') +
            '</div>'
          );
        }).join('') +
        '</div>';
    }
    return (
      '<section class="table-section"><h3>' + esc(s.title) + '</h3>' +
      note + inner + '</section>'
    );
  }

  // ---------- 小测验（#/quiz）：巡游词库抽题混合练习，无倒计时无标尺（批2 #4后半） ----------
  var quiz = null; // {qs, qi, results:[bool], picked, checked, spellVal, spoken, logged}
  var quizSize = lsGet('hedgehog:quiz-size', 10); // 题数可自定义（默认 10）

  function buildQuiz(n) {
    var pool = ALL.filter(function (e) { return e.x.w && e.x.zh; });
    if (pool.length < 4) return [];
    var picks = shuffle(pool).slice(0, n);
    var allWords = pool.map(function (e) { return e.x; });
    var qs = [];
    picks.forEach(function (e, i) {
      var kind = ['meaning', 'listen', 'spell'][i % 3]; // 三题型轮换混合
      if (kind === 'spell') {
        qs.push({ kind: 'spell', ref: e.ref, stem: e.x.zh, w: e.x.w, le: e.l.lang });
        return;
      }
      var dis = pickDis3(e.x, e.l.words, {}, e.l.id, function (x) { return x.zh; });
      if (dis.length < 3) dis = pickDis3(e.x, allWords, {}, null, function (x) { return x.zh; });
      if (dis.length < 3) return;
      qs.push({
        kind: kind, ref: e.ref, le: e.l.lang,
        stem: kind === 'listen' ? '听发音，选出正确的词义' : e.x.w,
        spoken: kind === 'listen' ? e.x.w : null,
        options: optSet(e.x.zh, dis)
      });
    });
    return qs;
  }

  function quizSpellOk(q, val) {
    return String(val || '').trim().toLowerCase() === String(q.w || '').trim().toLowerCase();
  }

  function viewQuiz() {
    if (!quiz) {
      return (
        '<a class="back-link" href="#/study">← 巡游</a>' +
        '<h2>小测验</h2>' +
        '<p class="sub">从词库抽题 · 词汇辨义 / 听辨 / 拼写混合 · 无倒计时无标尺</p>' +
        '<div class="size-row">题数 <input id="quizSizeInput" type="number" min="5" max="50" step="1" value="' +
        quizSize + '" /> 题 <small>5~50，改完自动生效</small></div>' +
        '<div class="study-actions"><button class="btn" data-act="quiz-begin">开始测验（' +
        quizSize + ' 题）</button></div>'
      );
    }
    if (quiz.qi >= quiz.qs.length) { // 成绩单
      var wrongs = [];
      quiz.qs.forEach(function (q, i) {
        if (!quiz.results[i]) {
          var okT = q.kind === 'spell' ? q.w : ((q.options || []).filter(function (o) { return o.ok; })[0] || {}).t || '';
          wrongs.push('<div class="rev-row wrong"><b>' + (i + 1) + '.</b>' +
            '<span class="rev-stem">' + esc(q.kind === 'spell' ? q.stem : q.stem) +
            (q.spoken ? ' <button class="mini-btn" data-say="' + esc(q.spoken) +
              '" data-le="' + esc(YOUDAO_LE[q.le] || 'en') + '">' + ICON.sound + '</button>' : '') +
            '</span><span class="rev-ok">正确 ' + esc(okT) + '</span></div>');
        }
      });
      var doneN = quiz.results.filter(Boolean).length;
      return (
        '<a class="back-link" href="#/study">← 巡游</a>' +
        '<h2>小测验 · 成绩单</h2>' +
        '<div class="card exam-result">' +
        '<div class="exam-score">' + doneN + '<small>/' + quiz.qs.length + ' 题正确</small></div>' +
        '<p class="exam-passline">对 ' + doneN + ' · 错 ' + (quiz.qs.length - doneN) + '</p>' +
        (wrongs.length ? '<details class="exam-review" open><summary>错题 ' + wrongs.length + ' 题</summary>' +
          wrongs.join('') + '</details>' : '') +
        '<div class="study-actions">' +
        '<button class="btn" data-act="quiz-again">再来一轮</button>' +
        '<a class="btn ghost" href="#/study">回巡游</a>' +
        '</div></div>'
      );
    }
    var q = quiz.qs[quiz.qi];
    // 听辨题进题自动播（每题只播一次；移动端可能需再点 🔊）
    if (q.kind === 'listen' && quiz.spoken !== quiz.qi) {
      quiz.spoken = quiz.qi;
      setTimeout(function () {
        playAudio(q.spoken, YOUDAO_LE[q.le] || 'en', q.spoken, IDX[q.ref]);
      }, 150);
    }
    var head =
      '<a class="back-link" href="#/study">← 巡游（进度不保存）</a>' +
      '<h2>小测验</h2>' +
      '<div class="study-meta"><span>第 ' + (quiz.qi + 1) + '/' + quiz.qs.length + ' 题</span>' +
      '<span>对 ' + quiz.results.filter(Boolean).length + ' · 错 ' +
      quiz.results.filter(function (r) { return r === false; }).length + '</span></div>' +
      '<div class="progress"><i style="width:' +
      Math.round((quiz.qi / quiz.qs.length) * 100) + '%"></i></div>';
    var body;
    if (q.kind === 'spell') {
      var sv = quiz.checked ? esc(quiz.spellVal) : '';
      var lname = LANG_NAME[q.le] || '英语';
      body =
        '<div class="card study-card">' +
        '<div class="spell-hint">看中文，用' + lname + '写出这个词</div>' +
        '<div class="sw">' + esc(q.stem) + '</div>' +
        '<div class="spell-row">' +
        '<input id="quizSpell" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" ' +
        'placeholder="输入' + lname + '单词" value="' + sv + '"' + (quiz.checked ? ' disabled' : '') + ' />' +
        (quiz.checked ? '' : '<button class="btn" data-act="quiz-spell-check">检查</button>') +
        '</div>' +
        (quiz.checked
          ? '<p class="lit-banner" style="text-align:center">' +
            (quiz.results[quiz.qi] ? '✓ 答对' : '✗ 不对 · 正确答案：<b>' + esc(q.w) + '</b>') + '</p>'
          : '') +
        quizNav() +
        '</div>';
    } else {
      var opts = (q.options || []).map(function (o, idx) {
        var cls = 'exam-opt';
        if (quiz.picked === idx) cls += o.ok ? ' right' : ' wrong';
        else if (quiz.checked && o.ok) cls += ' reveal';
        return '<button class="' + cls + '" data-act="quiz-pick" data-i="' + idx + '"' +
          (quiz.checked ? ' disabled' : '') + '>' + esc(o.t) + '</button>';
      }).join('');
      body =
        '<div class="card study-card">' +
        (q.spoken
          ? '<button class="icon-btn" data-say="' + esc(q.spoken) +
            '" data-le="' + esc(YOUDAO_LE[q.le] || 'en') + '">' + ICON.sound + '</button>'
          : '') +
        '<div class="' + (q.kind === 'listen' ? 'spell-hint' : 'sw') + '">' + esc(q.stem) + '</div>' +
        '<div class="exam-opts">' + opts + '</div>' +
        (quiz.checked
          ? '<p class="lit-banner" style="text-align:center">' +
            (quiz.results[quiz.qi] ? '✓ 答对' : '✗ 答错') + '</p>'
          : '') +
        quizNav() +
        '</div>';
    }
    return head + body;
  }

  function quizNav() {
    if (!quiz.checked) return '';
    return '<div class="study-actions">' +
      (quiz.qi + 1 >= quiz.qs.length
        ? '<button class="btn" data-act="quiz-next">看成绩</button>'
        : '<button class="btn" data-act="quiz-next">下一题</button>') +
      '</div>';
  }

  // ---------- 路由 ----------
  // ---------- 考场（仿真卷 + 本机真题卷） ----------
  // 双仿真卷：JLPT N1 / TOPIK II（题型按真题结构、题目原创）；倒计时/答题卡/成绩换算/错题入复习。
  // 真题不入库（版权）：经「导入真题卷」存本机 IndexedDB（#②）。
  var exam = null;
  var examTimerId = null;
  var examType = 'jlpt-n1';
  var examPapers = null;       // 本机导入的真题卷（IndexedDB，不进仓库）
  var examPapersLoading = false;
  // 雅思 raw→band 官方换算近似（40 题制，听力/阅读共用；部分组卷按比例折算）
  var IELTS_BAND = [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5], [2, 2], [0, 0]];
  function ieltsBandFromRaw(raw40) {
    for (var i = 0; i < IELTS_BAND.length; i++) if (raw40 >= IELTS_BAND[i][0]) return IELTS_BAND[i][1];
    return 0;
  }
  function fillOk(q, a) { // 填空题判分：文本精确匹配（忽略大小写/首尾空格）
    if (!q.fill || typeof a !== 'string') return false;
    var t = a.trim().toLowerCase();
    return !!t && q.fill.accept.some(function (x) { return x.toLowerCase() === t; });
  }
  // 仿真卷 = 原创题按真题结构组卷（可入库）；真题卷 = 本机导入（版权，不入库）。
  // 成绩按各考试自己的标尺显示（JLPT 180 / TOPIK 300 / IELTS band 9），导入卷只报对错数。
  var EXAM_TYPES = {
    'jlpt-n1': {
      name: 'JLPT N1 仿真卷', grammarLang: 'ja', speech: 'ja-JP', scale: 180, pass: 100,
      sections: [
        { key: 'kanji', title: '文字・語彙 · 漢字読み', qn: 20, minutes: 15, note: '看汉字词选正确读音' },
        { key: 'context', title: '文字・語彙 · 文脈規定', qn: 20, minutes: 20, note: '句中挖空，选最贴切的词' },
        { key: 'meaning', title: '文字・語彙 · 意味規定', qn: 15, minutes: 10, note: '选词语的正确中文义' },
        { key: 'grammar', title: '文法', qn: 20, minutes: 20, note: '选出句子所用的语法形式' },
        { key: 'read-s', title: '読解 · 短文', qn: 4, minutes: 8, note: '1篇 · 内容理解・指示語理解' },
        { key: 'read-m', title: '読解 · 中文', qn: 5, minutes: 10, note: '1篇 · 内容理解・理由' },
        { key: 'read-l', title: '読解 · 長文', qn: 6, minutes: 15, note: '1篇 · 統合理解・主旨把握' },
        { key: 'listen', title: '聴解 · 即時応答', qn: 20, minutes: 15, note: '听发音选词义（可重播）' }
      ] // 110 题 · 113 分钟（真题顺序：文字語彙→文法→読解→聴解）
    },
    'topik-ii': {
      name: 'TOPIK II 仿真卷', grammarLang: 'ko', speech: 'ko-KR', scale: 300, pass: 120,
      sections: [
        { key: 'l-s', title:'듣기 · 대화', qn: 3, minutes: 8, note: '对话整段朗读 · 内容 이해' },
        { key: 'l-l', title:'듣기 · 안내・독백', qn: 3, minutes: 7, note: '独白/公告整段朗读 · 内容 이해' },
        { key: 'v-mean', title:'어휘 · 뜻 고르기', qn: 25, minutes: 20, note: '看词选正确的中文义' },
        { key: 'v-ctx', title:'어휘 · 문맥 채우기', qn: 25, minutes: 30, note: '句中挖空，选最贴切的词' },
        { key: 'g-form', title:'문법 · 연결어미', qn: 20, minutes: 25, note: '选出句子所用的语法形式' },
        { key: 'r-s', title:'읽기 · 단문', qn: 3, minutes: 6, note: '1篇 짧은 글 · 내용 이해・주제 파악' },
        { key: 'r-m', title:'읽기 · 중문', qn: 4, minutes: 8, note: '1편 중간 글 · 내용 이해・빈칸 추론' },
        { key: 'r-order', title:'읽기 · 순서 배열・문장 삽입', qn: 3, minutes: 7, note: '문맥 순서 ・ 빈칸에 들어갈 문장' },
        { key: 'w1', title:'쓰기 · 51번 完成型①', qn: 1, minutes: 10, note: '문장 완성（자동判分）' },
        { key: 'w2', title:'쓰기 · 52번 完成型②', qn: 1, minutes: 10, note: '문장 완성（자동判分）' },
        { key: 'w3', title:'쓰기 · 53번 论述', qn: 1, minutes: 25, note: '200~300자，自评' }
      ] // 113 题位 · 176 分钟（≈真题结构：듣기+어휘+문법+읽기+쓰기）· 近似满分 300、3급参考线 120
    },
    'ielts': {
      name: 'IELTS 仿真卷', grammarLang: 'en', speech: 'en-GB', scale: 9, pass: 6.5,
      sections: [
        { key: 'l1', title: 'Listening · Part 1 日常对话', qn: 10, minutes: 7, note: '情景对话整段朗读 · 填表+选择' },
        { key: 'l2', title: 'Listening · Part 2 场景独白', qn: 10, minutes: 8, note: '场景独白整段朗读 · 填表+选择' },
        { key: 'l3', title: 'Listening · Part 3 学术讨论', qn: 10, minutes: 8, note: '师生讨论整段朗读 · 选择+填空' },
        { key: 'l4', title: 'Listening · Part 4 学术讲座', qn: 10, minutes: 7, note: '讲座整段朗读 · 填空+选择' },
        { key: 'r1', title: 'Reading · Passage 1', qn: 13, minutes: 20, note: '真题文章 + 判断/配对标题/填空/选择' },
        { key: 'r2', title: 'Reading · Passage 2', qn: 13, minutes: 20, note: '真题文章 + 判断/配对标题/填空/选择' },
        { key: 'r3', title: 'Reading · Passage 3', qn: 13, minutes: 20, note: '真题文章 + 判断/配对标题/填空/选择' },
        { key: 'w1', title: 'Writing · Task 1 图表描述', qn: 1, minutes: 20, note: '150 词+，机打，不判分自评' },
        { key: 'w2', title: 'Writing · Task 2 议论文', qn: 1, minutes: 40, note: '250 词+，机打，不判分自评' }
      ] // 客观题 80 · 90 分钟 + 写作 2 题 60 分钟 · band 0~9 按客观题折算
    }
  };
  // 雅思写作原创题库（题干为文字数据描述——仿真练习用，不配真图表）；批改不可自动，考后自评
  var IELTS_WRITING = {
    w1: [ // Task 1：150 词+
      'The table below shows the percentage of households owning a car in three countries between 2000 and 2020. Country A: 15%, 28%, 41%, 55%. Country B: 88%, 89%, 91%, 92%. Country C: 48%, 52%, 58%, 62%. Summarise the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words.',
      'The chart below shows changes in the number of students enrolled in four subjects at a university over five years. Science: 1200, 1150, 1080, 1020, 980. Arts: 800, 850, 900, 980, 1050. Business: 600, 720, 860, 950, 1100. Engineering: 900, 880, 870, 860, 870. Summarise the main features and make comparisons. Write at least 150 words.',
      'The table below gives information about the number of tourists visiting a European city from four regions in 2010 and 2020. Europe: 2.1m, 2.4m. Asia: 0.8m, 1.9m. Americas: 1.2m, 1.1m. Africa & Middle East: 0.3m, 0.7m. Summarise the information and make comparisons where relevant. Write at least 150 words.',
      'The chart below shows the average daily minutes spent on three types of media by age groups in a country. 16-24: TV 45, social media 190, print 15. 25-44: TV 80, social media 120, print 30. 45-64: TV 130, social media 60, print 55. 65+: TV 190, social media 25, print 80. Summarise the main features. Write at least 150 words.',
      'The table below shows water consumption (litres per person per day) in five countries and how it is used. Country X: total 400 (home 150, farm 200, factory 50). Country Y: total 300 (home 100, farm 150, factory 50). Country Z: total 500 (home 200, farm 220, factory 80). Country W: total 250 (home 90, farm 120, factory 40). Country V: total 350 (home 130, farm 160, factory 60). Summarise the information. Write at least 150 words.',
      'The chart below shows the number of public libraries in a city and visitor numbers (millions per year) from 2005 to 2025. Libraries: 42, 40, 36, 33, 30. Visitors: 5.2, 4.8, 4.1, 3.9, 4.5. Summarise the main features and comment on possible reasons for the changes. Write at least 150 words.',
      'The bar chart compares the proportion of men and women in full-time employment in five occupational categories. Doctors: 55% men, 45% women. Nursing: 12% men, 88% women. Teaching: 38% men, 62% women. Engineering: 87% men, 13% women. Law: 49% men, 51% women. Summarise the information by selecting and reporting the main features. Write at least 150 words.',
      'The line graph shows the number of cars sold in three European countries between 2010 and 2024. Country P: 800k, 850k, 760k, 900k, 1.05m. Country Q: 600k, 540k, 500k, 620k, 700k. Country R: 450k, 470k, 480k, 460k, 440k. Summarise the main features and make comparisons where relevant. Write at least 150 words.',
      'The pie charts show how households in a country spent their income in 2005 and 2025. 2005: housing 32%, food 24%, transport 15%, entertainment 8%, savings 21%. 2025: housing 38%, food 14%, transport 11%, entertainment 15%, savings 22%. Summarise the information. Write at least 150 words.',
      'The table below shows the percentage of the population living in urban areas in five Asian countries in 1990 and 2025. Country J: 62%, 84%. Country K: 45%, 71%. Country L: 30%, 55%. Country M: 70%, 88%. Country N: 22%, 48%. Summarise the main features and make comparisons. Write at least 150 words.',
      'The chart below shows the main sources of electricity in a country in 2010 and 2025. 2010: coal 55%, gas 20%, nuclear 15%, wind and solar 5%, hydro 5%. 2025: coal 28%, gas 22%, nuclear 18%, wind and solar 25%, hydro 7%. Summarise the information and comment on the most significant changes. Write at least 150 words.',
      'The table below compares the amount of rubbish produced per person per week (kilograms) in four towns in 2010 and 2024, along with the percentage recycled. Town A: 14kg 8% → 11kg 34%. Town B: 16kg 6% → 13kg 41%. Town C: 10kg 12% → 9kg 48%. Town D: 18kg 5% → 15kg 27%. Summarise the main features. Write at least 150 words.',
      'The line graph compares the average number of hours spent online per day by people in three age groups between 2000 and 2025. Ages 16-24: 1.5h, 3.0h, 5.5h, 7.0h. Ages 35-49: 1.0h, 2.2h, 3.8h, 5.0h. Ages 60+: 0.3h, 0.8h, 1.9h, 3.5h. Summarise the main features and make comparisons. Write at least 150 words.',
      'The chart below shows the number of international students at a university in 2010, 2018 and 2025 by region of origin. Europe: 4,200, 5,100, 5,600. Asia: 2,800, 6,300, 9,400. Africa: 900, 1,600, 2,700. Americas: 1,300, 1,500, 1,700. Summarise the main features. Write at least 150 words.',
      'The diagram below shows the process by which recycled paper is produced, in seven stages beginning with collection and ending with the sale of new paper products. Summarise the information by selecting and reporting the main features, and describe the steps in detail. Write at least 150 words.',
      'The table below shows the number of visitors to three museums in a city and their entrance fees in 2015 and 2025. Museum X: 1.2m visitors, free → 0.8m visitors, free. Museum Y: 0.6m visitors, £8 → 1.1m visitors, £12. Museum Z: 0.9m visitors, £5 → 0.5m visitors, £10. Summarise the main features and make comparisons. Write at least 150 words.',
      'The bar chart compares the percentage of people in four age groups who did voluntary work in 2000 and 2022. Ages 18-24: 12%, 24%. Ages 25-44: 18%, 22%. Ages 45-64: 25%, 30%. Ages 65+: 30%, 35%. Summarise the information. Write at least 150 words.',
      'The chart below shows the average price of a first-night ticket for three types of entertainment in a city between 2005 and 2025, adjusted for inflation. Cinema: £5, £6, £7, £9. Theatre: £12, £15, £19, £26. Concert: £18, £22, £28, £38. Summarise the main features and make comparisons. Write at least 150 words.',
      'The table below shows the number of bicycles and cars registered in four European cities in 2010 and 2024, together with the kilometres of dedicated cycle lanes. City 1: bikes 120k→310k, cars 480k→420k, lanes 45km→190km. City 2: bikes 80k→150k, cars 350k→370k, lanes 20km→75km. City 3: bikes 200k→260k, cars 500k→460k, lanes 60km→140km. City 4: bikes 40k→130k, cars 290k→250k, lanes 10km→85km. Summarise the main features. Write at least 150 words.',
      'The diagram below illustrates two ways of producing electricity: a traditional coal-fired power station and a wind farm, showing the main components of each system. Compare the two methods by selecting and reporting the main features of both. Write at least 150 words.'
    ],
    w2: [ // Task 2：250 词+
      'Some people believe that universities should focus on preparing students for employment, while others think their main role is to advance knowledge. Discuss both views and give your own opinion.',
      'In many cities, cycling is encouraged as a green transport choice. What are the advantages and disadvantages of this policy for ordinary residents?',
      'Some people think that children should start learning a foreign language at primary school, while others believe it should begin later. Discuss both views and give your opinion.',
      'Nowadays more people work from home than ever before. Is this a positive or negative development for employees and employers?',
      'Governments spend a lot of money on the arts (music, theatre, museums) rather than on public services like hospitals and schools. To what extent do you agree or disagree that arts funding should be reduced?',
      'Some people argue that strict laws are the only way to reduce traffic accidents, while others think education and better road design matter more. Discuss both views and give your opinion.',
      'In many countries, the gap between the rich and the poor is widening. What problems does this cause, and what measures can governments take to reduce it?',
      'Some people believe that international travel makes people more tolerant, while others say it has little effect on attitudes. Discuss both views and give your own opinion.',
      'Many young people today choose to delay marriage and children until their thirties or later. What are the reasons for this trend, and is it positive or negative for society?',
      'With the development of artificial intelligence, some people worry that machines will replace most human jobs. To what extent do you agree or disagree that governments should prepare for mass job losses?',
      'Some people think that remote learning will completely replace classroom teaching in the future, while others believe the two should be combined. Discuss both views and give your own opinion.',
      'Many historic buildings are pulled down to make way for modern offices and flats. What problems does this cause, and what can be done to protect old buildings?',
      'Some people argue that parents should be legally responsible for the behaviour of their children. To what extent do you agree or disagree?',
      'In most countries, the recycling rate remains low. Why is this so, and what measures could increase the amount of waste people recycle?',
      'Some people prefer to eat in restaurants, while others prefer home-cooked meals. What are the reasons for each choice, and which do you think is better for family life?',
      'Governments should make public transport free rather than invest in new roads. To what extent do you agree or disagree with this view?',
      'Some people believe that violent films and video games cause violent behaviour in society. Others think the connection is exaggerated. Discuss both views and give your opinion.',
      'In the past, students studied hard to gain knowledge; nowadays they mainly study to pass exams. What are the reasons for this change, and is it a positive or negative development?',
      'Some people think that space exploration is a waste of money, while others believe it benefits humanity in many ways. Discuss both views and give your own opinion.',
      'Traffic congestion is a growing problem in big cities. What are the causes of this problem, and what measures could be taken to reduce it?',
      'Some people think that job satisfaction is more important than job security, while others believe that a stable job is essential. Discuss both views and give your own opinion.',
      'Nowadays museums and art galleries are offering more digital access to their collections. Is this a positive or negative development for the preservation of culture?',
      'Many people today suffer from stress caused by work. What are the causes of this problem, and what can employers and employees do to reduce stress at work?',
      'Some people believe that foreign tourists should pay more for their visits than local residents do. To what extent do you agree or disagree?',
      'Children nowadays spend less time playing outdoors than in the past. What are the reasons for this change, and what effects does it have on their health and development?',
      'Some people think that zoos should be closed because animals suffer in captivity, while others believe zoos play an important role in conservation. Discuss both views and give your opinion.',
      'In the digital age, newspapers and print media are disappearing. Is this a positive or negative development for society?',
      'Some people prefer to live in the countryside, while others prefer city life. What are the advantages of each, and where would you prefer to live?',
      'Many companies now allow their employees to work four days a week instead of five. Is this a positive or negative development for workers and employers?',
      'Some people think that governments should ban dangerous sports, while others believe individuals should be free to choose what they do. Discuss both views and give your own opinion.'
    ]
  };
  // TOPIK 쓰기 题库：51/52번 = 문장 완성（选正确词尾/连接，自动判分）；53번 = 论述（自评）
  var TOPIK_WRITING = {
    w1: [ // 51번：完成型①（连接词尾）
      { stem: '비가 오는데도 공원에서 운동하(           ).', answer: '는 사람이 많아요' },
      { stem: '주말에 시간이 있으면 박물관에 가(        ).', answer: '서 구경하고 싶어요' },
      { stem: '한국어를 공부할수록 재미(        ).', answer: '있어졌어요' },
      { stem: '어제 친구를 만나(        ) 영화를 봤습니다.', answer: '서 같이' },
      { stem: '약속 시간을 잊(        ) 동생에게 물어봤어요.', answer: '어서' }
    ],
    w2: [ // 52번：完成型②（语法填空）
      { stem: '시간이 없어서 아침을 안 먹(        ).', answer: '었어요' },
      { stem: '지갑을 놓고 (       ) 다시 집에 돌아왔습니다.', answer: '와서' },
      { stem: '이 일은 혼자 하(        ) 힘들 거예요.', answer: '기엔' },
      { stem: '부모님께 전화(        ) 드리려고 해요.', answer: '드리' },
      { stem: '책을 빌리려고 도서관에 (        ).', answer: '갔어요' }
    ],
    w3: [ // 53번：论述（200~300자，自评）
      '요즘 젊은 사람들이 결혼을 늦게 하거나 하지 않는 경우가 늘고 있습니다. 그 이유가 무엇이라고 생각합니까? 200자 이상 300자 이하로 쓰십시오.',
      '도시에서 살면서 가장 불편한 점은 무엇이며, 그것을 해결할 방법은 무엇이라고 생각합니까? 200자 이상 300자 이하로 쓰십시오.',
      '스마트폰 사용 시간이 늘어난 것이 우리 삶에 어떤 좋은 점과 나쁜 점을 가져왔습니까? 200자 이상 300자 이하로 쓰십시오.',
      '환경을 지키기 위해 우리가 일상생활에서 할 수 있는 일은 무엇이라고 생각합니까? 200자 이상 300자 이하로 쓰십시오.',
      '일주일에 하루 쉬다가 이틀을 쉬게 된다면 그 시간을 어떻게 보내겠습니까? 200자 이상 300자 이하로 쓰십시오.'
    ]
  };
  var examSels = {};
  Object.keys(EXAM_TYPES).forEach(function (k) {
    examSels[k] = {};
    EXAM_TYPES[k].sections.forEach(function (s) { examSels[k][s.key] = true; });
  });

  function examSpeechLang() {
    var t = EXAM_TYPES[exam ? exam.typeKey : examType];
    return (t && t.speech) || 'ja-JP';
  }

  function examSpeak(text) {
    if (!window.speechSynthesis) return;
    var u = new SpeechSynthesisUtterance(text);
    u.lang = examSpeechLang();
    var v = pickVoice(u.lang);
    if (v) u.voice = v;
    u.rate = 0.9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    setTimeout(function () {
      try { if (window.speechSynthesis.speaking) window.speechSynthesis.resume(); } catch (err) {}
    }, 300);
  }

  function exPick(arr, n, used, keyFn) {
    var out = [], guard = 0;
    while (out.length < n && guard++ < arr.length * 4) {
      var it = arr[Math.floor(Math.random() * arr.length)];
      var k = keyFn(it);
      if (!k || used[k]) continue;
      used[k] = 1;
      out.push(it);
    }
    return out;
  }

  function optSet(correct, distractors) {
    var opts = [{ t: correct, ok: true }];
    distractors.forEach(function (d) { opts.push({ t: d, ok: false }); });
    return shuffle(opts);
  }

  // 干扰项三级抽样：同词性 → 同场景 → 随机（词库题专用；返回 3 个干扰值字符串，不含正确项）
  function pickDis3(correctW, all, used, lid, fieldFn) {
    var out = [];
    var correctVal = fieldFn(correctW);
    function take(pool) {
      var tries = 0;
      while (out.length < 3 && tries++ < pool.length * 3 + 9) {
        var it = pool[Math.floor(Math.random() * pool.length)];
        if (!it) break;
        var k = fieldFn(it);
        if (!k || k === correctVal || used[k] || out.indexOf(k) >= 0) continue;
        used[k] = 1;
        out.push(k);
      }
    }
    // ① 同词性
    take(all.filter(function (x) { return x.pos === correctW.pos; }));
    // ② 同场景（TAGS 按 listid/word 映射）
    if (out.length < 3 && lid && correctW.w) {
      var sc = TAGS[lid + '/' + correctW.w];
      if (sc) take(all.filter(function (x) { return TAGS[lid + '/' + x.w] === sc; }));
    }
    // ③ 随机兜底
    if (out.length < 3) take(all);
    return out.slice(0, 3);
  }

  // 组卷：typeKey 选试卷，sel 选板块
  function buildPaper(typeKey, sel) {
    var spec = EXAM_TYPES[typeKey];
    if (!spec) return null;
    // 词表按考试：ielts 用 ielts-core，topik 用 topik-core，jlpt 用 jlpt-core
    var wordList = typeKey === 'ielts' ? (LIST['ielts-core'] || LIST['jlpt-core'])
      : typeKey === 'topik-ii' ? (LIST['topik-core'] || LIST['jlpt-core'])
      : (LIST['jlpt-core'] || LIST['topik-core']);
    if (!wordList) return null;
    var all = wordList.words;
    var kanjiW = all.filter(function (x) { return /[一-鿿]/.test(x.w); });
    var ctxW = all.filter(function (x) {
      return (x.ex || []).some(function (e) { return e.en && x.w && e.en.indexOf(x.w) >= 0; });
    });
    var gpts = [];
    (DATA.grammars || []).forEach(function (g) {
      if (g.lang !== spec.grammarLang) return;
      (g.rooms || []).forEach(function (r) { (r.points || []).forEach(function (p) { gpts.push(p); }); });
    });
    if (!all.length || !gpts.length) return null;

    // 雅思阅读：文章库洗牌副本，r1/r2/r3 依次 splice 取（三篇互不重复）
    var passPool = [];
    // 雅思听力：各 Part 脚本洗牌副本，l1~l4 各抽一篇（情景脚本真题型）
    var scriptPool = {};
    // JLPT 読解 / TOPIK 읽기：按 kind 分池，各板块抽一篇（kind 对应板块后缀）
    var readPool = { s: [], m: [], l: [] };
    if (typeKey === 'ielts') {
      PASSAGES.forEach(function (p) { if (p.lang === 'en') passPool.push(p); });
      passPool = shuffle(passPool);
      ['l1', 'l2', 'l3', 'l4'].forEach(function (k) {
        scriptPool[k] = shuffle(SCRIPTS.filter(function (s) { return s.lang === 'en' && s.part === k; }));
      });
    }
    if (typeKey === 'topik-ii') {
      // TOPIK 듣기 장문：l-s（대화）/ l-l（안내・독백）两个脚本池，各抽一篇
      ['l-s', 'l-l'].forEach(function (k) {
        scriptPool[k] = shuffle(SCRIPTS.filter(function (s) { return s.lang === 'ko' && s.part === k; }));
      });
    }
    if (typeKey === 'jlpt-n1') {
      PASSAGES.forEach(function (p) {
        if (p.lang === 'ja' && readPool[p.kind]) readPool[p.kind].push(p);
      });
      ['s', 'm', 'l'].forEach(function (k) { readPool[k] = shuffle(readPool[k]); });
    }
    if (typeKey === 'topik-ii') {
      PASSAGES.forEach(function (p) {
        if (p.lang === 'ko' && readPool[p.kind]) readPool[p.kind].push(p);
      });
      ['s', 'm', 'l'].forEach(function (k) { readPool[k] = shuffle(readPool[k]); });
    }
    var secs = [];
    spec.sections.forEach(function (s) {
      if (!sel[s.key]) return;
      var qs = [];
      var secPassage = null;
      var secScript = null;
      var i;
      if ((typeKey === 'ielts' || typeKey === 'topik-ii') && scriptPool[s.key] && scriptPool[s.key].length) {
        // 听力真题型：抽一篇情景脚本（整段朗读一次），题挂脚本上（选择/填空）
        var scp = scriptPool[s.key].shift();
        secScript = { title: scp.title, text: scp.script };
        (scp.qs || []).forEach(function (pq) {
          qs.push({ type: pq.type, stem: pq.stem, options: pq.options || [], fill: pq.fill || null, num: !!pq.num, ref: null });
        });
      } else if (s.key === 'read-s' || s.key === 'read-m' || s.key === 'read-l' ||
                 s.key === 'r-s' || s.key === 'r-m' || s.key === 'r-order') {
        // JLPT 読解 / TOPIK 읽기 真题型：按 kind 抽一篇（内容理解/빈칸/순서/삽입/주제），题挂文章上
        var rk = s.key === 'r-order' ? 'l' : // TOPIK r-order 复用 l（순서/삽입）池
          (s.key === 'r-s' ? 's' : s.key === 'r-m' ? 'm' : s.key.slice(5)); // JLPT read-s/m/l 与 TOPIK r-s/r-m
        var rPool = readPool[rk] || [];
        if (rPool.length) {
          var rpg = rPool.splice(0, 1)[0];
          secPassage = { title: rpg.title, paras: rpg.paras };
          (rpg.qs || []).forEach(function (pq) {
            qs.push({ type: pq.type, stem: pq.stem, options: pq.options || [], num: true, ref: null });
          });
        }
      } else if (s.key === 'kanji') {
        var usedW = {};
        for (i = 0; i < s.qn; i++) {
          var usedOpt = {};
          var cand = exPick(kanjiW.length ? kanjiW : all, 1, usedW, function (x) { return x.w; })[0];
          if (!cand) break;
          var correct = cand.pron.split(' / ')[0];
          var dis = pickDis3(cand, all, usedOpt, wordList.id, function (x) { return x.pron.split(' / ')[0]; });
          if (dis.length < 3) break;
          qs.push({ type: '漢字読み', stem: cand.w, options: optSet(correct, dis), ref: wordList.id + '/' + cand.w });
        }
      } else if (s.key === 'context' || s.key === 'v-ctx') {
        var poolC = ctxW.length ? ctxW : all;
        var usedC = {};
        for (i = 0; i < s.qn; i++) {
          var usedOptC = {};
          var c = exPick(poolC, 1, usedC, function (x) { return x.w; })[0];
          if (!c) break;
          var sent = null;
          (c.ex || []).forEach(function (e) { if (!sent && e.en && c.w && e.en.indexOf(c.w) >= 0) sent = e.en; });
          if (!sent) continue;
          var stem = sent.split(c.w).join('（　）');
          var disC = pickDis3(c, all, usedOptC, wordList.id, function (x) { return x.w; });
          if (disC.length < 3) break;
          qs.push({ type: s.key === 'v-ctx' ? '문맥 채우기' : '文脈規定', stem: stem, options: optSet(c.w, disC), ref: wordList.id + '/' + c.w });
        }
      } else if (s.key === 'meaning' || s.key === 'v-mean') {
        var usedM = {};
        for (i = 0; i < s.qn; i++) {
          var usedOptM = {};
          var m = exPick(all, 1, usedM, function (x) { return x.w; })[0];
          if (!m) break;
          var disM = pickDis3(m, all, usedOptM, wordList.id, function (x) { return x.zh; });
          if (disM.length < 3) break;
          qs.push({
            type: s.key === 'v-mean' ? '뜻 고르기' : '意味規定',
            stem: m.w + '（' + m.pron.split(' / ')[0] + '）',
            options: optSet(m.zh, disM), ref: wordList.id + '/' + m.w
          });
        }
      } else if (s.key === 'grammar' || s.key === 'g-form') {
        if (spec.grammarLang === 'ja') {
          // JLPT 文法真题型：整序（点带 ord 4 片段）+ 誤用訂正（点带 err 错例），各半；无该字段的点退回公式选择
          var usedOrd = {}, usedErr = {};
          var nJum = Math.ceil(s.qn / 2);
          for (i = 0; i < s.qn; i++) {
            var gpt;
            if (i < nJum) { // 整序：片段 ①-④ 打乱显示，选项 = 4 种排序（num ①②③④样式）
              var candJ = exPick(gpts.filter(function (p) { return p.ord; }), 1, usedOrd, function (p) { return p.t; })[0];
              if (!candJ) { gpt = exPick(gpts, 1, usedOrd, function (p) { return p.t; })[0]; if (!gpt) break; }
              if (candJ) {
                var frags = candJ.ord;
                var disp = shuffle(frags.slice()); // 显示序（乱序）
                var stemJ = '次の文を正しい語順に並べよ。';
                var fragHtml = disp.map(function (f, fi) { return '①②③④'[fi] + '「' + f + '」'; }).join(' ');
                // 正确排序：按 frags 原序在 disp 中的位置（+1 转题号）
                var correctSeq = frags.map(function (f) { return disp.indexOf(f) + 1; });
                var correctStr = correctSeq.map(function (n) { return '①②③④'[n - 1]; }).join('→');
                var seqs = [correctStr], tries = 0;
                while (seqs.length < 4 && tries++ < 40) { // 3 个干扰排序（相邻交换生成，贴近真题）
                  var a = correctSeq.slice(), swapAt = Math.floor(Math.random() * 3);
                  var tmp = a[swapAt]; a[swapAt] = a[swapAt + 1]; a[swapAt + 1] = tmp;
                  var sStr = a.map(function (n) { return '①②③④'[n - 1]; }).join('→');
                  if (seqs.indexOf(sStr) < 0) seqs.push(sStr);
                }
                qs.push({ type: '文法・語順整序', stem: stemJ + ' ' + fragHtml, num: true,
                  options: shuffle(seqs.map(function (s, si) { return { t: s, ok: si === 0 }; })), ref: null });
                continue;
              }
            } else { // 誤用訂正：给错句，4 个修正选 1
              var candE = exPick(gpts.filter(function (p) { return p.err; }), 1, usedErr, function (p) { return p.t; })[0];
              if (!candE) { // 无 err 点时退回原「公式选择」
                var g1 = exPick(gpts, 1, usedErr, function (p) { return p.t; })[0];
                if (!g1 || !(g1.ex && g1.ex[0] && g1.ex[0].en) || !g1.formula) break;
                var disG2 = exPick(gpts, 3, {}, function (p) {
                  return p.t === g1.t || p.formula === g1.formula ? null : p.formula;
                }).map(function (p) { return p.formula; });
                if (disG2.length < 3) break;
                qs.push({ type: '文法', stem: g1.ex[0].en, num: true, options: optSet(g1.formula, disG2), ref: null });
                continue;
              }
              var disG3 = exPick(gpts.filter(function (p) { return p.err && p.err !== candE.err; }), 3, {}, function (p) {
                return p.err.wrong === candE.err.wrong ? null : p.err.wrong;
              }).map(function (p) { return p.err.wrong; });
              qs.push({ type: '文法・誤用訂正', num: true,
                stem: '文中の誤りを改正せよ。「' + candE.err.wrong + '」',
                options: optSet(candE.err.fixes, disG3.length === 3 ? disG3 : ['正しい形', 'そのままでよい', '文全体の書き換え']), ref: null });
              continue;
            }
            gpt = gpt || null; // 兜底（正常走不到）
            void gpt;
            var g2 = exPick(gpts, 1, {}, function (p) { return p.t; })[0];
            if (!g2 || !(g2.ex && g2.ex[0] && g2.ex[0].en) || !g2.formula) break;
            var disG4 = exPick(gpts, 3, {}, function (p) {
              return p.t === g2.t || p.formula === g2.formula ? null : p.formula;
            }).map(function (p) { return p.formula; });
            if (disG4.length < 3) break;
            qs.push({ type: '文法', stem: g2.ex[0].en, num: true, options: optSet(g2.formula, disG4), ref: null });
          }
        } else { // 韩语：沿用连接词尾公式选择
          var usedG = {};
          for (i = 0; i < s.qn; i++) {
            var usedOptG = {};
            var g1 = exPick(gpts, 1, usedG, function (p) { return p.t; })[0];
            if (!g1 || !(g1.ex && g1.ex[0] && g1.ex[0].en) || !g1.formula) continue;
            var disG = exPick(gpts, 3, usedOptG, function (p) {
              return p.t === g1.t || p.formula === g1.formula ? null : p.formula;
            }).map(function (p) { return p.formula; });
            if (disG.length < 3) break;
            qs.push({
              type: spec.grammarLang === 'ko' ? '연결어미' : '文法',
              stem: g1.ex[0].en, options: optSet(g1.formula, disG), ref: null
            });
          }
        }
      } else if (s.key === 'listen' || s.key === 'l-word') {
        var usedL = {};
        for (i = 0; i < s.qn; i++) {
          var usedOptL = {};
          var l1 = exPick(all, 1, usedL, function (x) { return x.w; })[0];
          if (!l1) break;
          var spoken = s.key === 'l-word' || !(l1.collo && l1.collo[0]) ? l1.w : l1.collo[0];
          var disL = pickDis3(l1, all, usedOptL, wordList.id, function (x) { return x.zh; });
          if (disL.length < 3) break;
          qs.push({
            type: '聴解・即時応答', stem: spoken, spoken: spoken,
            options: optSet(l1.zh, disL), ref: wordList.id + '/' + l1.w
          });
        }
      } else if (s.key === 'l-cont' || s.key === 'l1' || s.key === 'l2' || s.key === 'l4') {
        // 听句子选中文义：TOPIK 내용 파악 / 雅思 Listening Part 1·2·4
        var usedLC = {};
        for (i = 0; i < s.qn; i++) {
          var usedOptLC = {};
          var l2 = exPick(all, 1, usedLC, function (x) { return x.w; })[0];
          if (!l2) break;
          var sents = (l2.ex || []).filter(function (e) { return e.en && e.zh; });
          if (!sents.length) continue;
          var pick = sents[0];
          var disLC = pickDis3({ pos: l2.pos, w: l2.w, zh: pick.zh }, all, usedOptLC, wordList.id, function (x) { return x.zh; });
          if (disLC.length < 3) break;
          // 雅思听力（l1/l2/l4）不把原文打上屏幕（否则看着句子选中文不用听）；原文存 raw，交卷后解析区才显示
          qs.push({
            type: s.key === 'l-cont' ? '내용 파악' : '听句选义',
            stem: s.key === 'l-cont' ? pick.en : '听句子，选出正确的中文意思',
            spoken: pick.en, raw: s.key === 'l-cont' ? null : pick.en,
            options: optSet(pick.zh, disLC), ref: wordList.id + '/' + l2.w
          });
        }
      } else if (typeKey === 'topik-ii' && (s.key === 'w1' || s.key === 'w2' || s.key === 'w3')) {
        // TOPIK 쓰기：51/52번 = 完成型（选项选正确词尾，自动判分）；53번 = 论述（自评）
        if (s.key === 'w3') { // 53번 论述
          var w3pool = TOPIK_WRITING.w3;
          if (w3pool && w3pool.length) {
            qs.push({ type: '쓰기 · 53번 论述（200~300자）',
              stem: w3pool[Math.floor(Math.random() * w3pool.length)],
              writing: true, options: [], ref: null });
          }
        } else { // 51/52번 完成型：正确项 + 3 干扰（从 anderen 题的 answer 借）
          var wPool = TOPIK_WRITING[s.key];
          var usedW = {};
          for (i = 0; i < Math.max(s.qn, 1); i++) {
            var wq = exPick(wPool, 1, usedW, function (x) { return x.stem; })[0];
            if (!wq) break;
            var disW = exPick(wPool, 3, {}, function (x) {
              return x.answer === wq.answer ? null : x.answer;
            }).map(function (x) { return x.answer; });
            if (disW.length < 3) break;
            qs.push({
              type: s.key === 'w1' ? '쓰기 · 51번 完成型①' : '쓰기 · 52번 完成型②',
              stem: wq.stem, num: true, options: optSet(wq.answer, disW), ref: null
            });
          }
        }
      } else if (s.key === 'w1' || s.key === 'w2') {
        // IELTS 写作：抽一道原创题；无选项，机打作文，不判分自评
        var wPool2 = IELTS_WRITING[s.key];
        if (wPool2 && wPool2.length) {
          qs.push({
            type: s.key === 'w1' ? 'Task 1 图表描述（150 词+）' : 'Task 2 议论文（250 词+）',
            stem: wPool2[Math.floor(Math.random() * wPool2.length)],
            writing: true, options: [], ref: null
          });
        }
      } else if (s.key === 'l3') {
        // 雅思听力填空：听整句选空格词（朗读完整句）
        var poolR = ctxW.length ? ctxW : all;
        var usedFill = {};
        for (i = 0; i < s.qn; i++) {
          var fw = exPick(poolR, 1, usedFill, function (x) { return x.w; })[0];
          if (!fw) break;
          var fsent = null;
          (fw.ex || []).forEach(function (e) { if (!fsent && e.en && fw.w && e.en.indexOf(fw.w) >= 0) fsent = e.en; });
          if (!fsent) continue;
          var disF = exPick(all, 3, {}, function (x) {
            return x.w === fw.w ? null : x.w;
          }).map(function (x) { return x.w; });
          if (disF.length < 3) break;
          qs.push({
            type: '选词填空', stem: fsent.split(fw.w).join('（　）'),
            spoken: fsent, raw: fsent, // 完整句（含答案词），交卷后解析区显示
            options: optSet(fw.w, disF), ref: wordList.id + '/' + fw.w
          });
        }
      } else if (typeKey === 'ielts' && (s.key === 'r1' || s.key === 'r2' || s.key === 'r3')) {
        // 雅思阅读真题型：从文章库随机抽一篇（三篇互不重复），判断/配对标题/填空/选择挂在文章上
        if (passPool.length) {
          var pg = passPool.splice(Math.floor(Math.random() * passPool.length), 1)[0];
          secPassage = { title: pg.title, paras: pg.paras };
          (pg.qs || []).forEach(function (pq) {
            qs.push({
              type: pq.type, stem: pq.stem, options: pq.options || [], plain: !!pq.plain,
              fill: pq.fill || null, ref: null
            });
          });
        }
      }
      if (qs.length) secs.push({ key: s.key, title: s.title, minutes: s.minutes, qs: qs, passage: secPassage, script: secScript });
    });
    if (!secs.length) return null;
    var totalQ = secs.reduce(function (n, s) { return n + s.qs.length; }, 0);
    var totalMin = secs.reduce(function (n, s) { return n + s.minutes; }, 0);
    var objQ = 0; // 客观题数（写作不判分，band 只按客观题折算）
    secs.forEach(function (s) { s.qs.forEach(function (q) { if (!q.writing) objQ++; }); });
    return {
      typeKey: typeKey, name: spec.name,
      scale: spec.scale || 0, pass: spec.pass || 0, band: spec.scale === 9, // IELTS 用 band 0~9
      secs: secs, totalQ: totalQ, totalMin: totalMin, objQ: objQ,
      secIdx: 0, qi: 0,
      answers: secs.map(function (s) { return s.qs.map(function () { return -1; }); }),
      texts: secs.map(function (s) { return s.qs.map(function () { return ''; }); }), // 写作用
      deadline: Date.now() + totalMin * 60000,
      phase: 'run', spoken: null
    };
  }

  function examCur() { return exam.secs[exam.secIdx]; }
  function examCurQ() { return examCur().qs[exam.qi]; }
  function examRemaining() { return Math.max(0, Math.round((exam.deadline - Date.now()) / 1000)); }

  function examPersist() {
    try {
      var copy = {};
      for (var k in exam) { if (k !== 'timerId') copy[k] = exam[k]; }
      lsSet('hedgehog:exam', copy);
    } catch (e) {}
  }

  function examFinish() {
    if (!exam || exam.phase !== 'run') return;
    exam.phase = 'result';
    exam.result = exam.secs.map(function (s, si) {
      if (s.qs.length && s.qs[0].writing) { // 写作板块：报字数，不判分不入错题
        var et = (exam.texts && exam.texts[si] && exam.texts[si][0]) || '';
        var ewc = et.trim() ? et.trim().split(/\s+/).length : 0;
        return { title: s.title, qn: 1, correct: 0, scaled: 0, words: ewc };
      }
      var correct = 0;
      s.qs.forEach(function (q, qi) {
        var a = exam.answers[si][qi];
        // 判分：填空按文本匹配，选择按选项 ok
        var ok = q.fill ? fillOk(q, a) : (a >= 0 && q.options[a] && q.options[a].ok);
        if (ok) correct++;
        if (!ok && q.ref) { // 错题（含未答）进复习队列
          exam.wrongRefN = (exam.wrongRefN || 0) + 1;
          try {
            scheduleRef(q.ref, false);
            var k = known();
            if (k[q.ref]) { delete k[q.ref]; lsSet('hedgehog:known', k); }
          } catch (e) {}
        }
      });
      // 板块折分先占位 0，下面按客观题总分统一重算（写作板块保持 0）
      return { title: s.title, qn: s.qs.length, correct: correct, scaled: 0 };
    });
    // 板块折分重算：每板块 correct/该场客观题总数 × 总分
    var objTotal = 0;
    exam.secs.forEach(function (s, si) {
      if (s.qs.length && s.qs[0].writing) return;
      objTotal += exam.result[si].correct;
    });
    var objCount = exam.secs.reduce(function (n, s) {
      return n + ((s.qs.length && s.qs[0].writing) ? 0 : s.qs.length);
    }, 0);
    exam.result.forEach(function (r, si) {
      if (r.words != null) return;
      r.scaled = exam.scale ? Math.round((r.correct / (objCount || 1)) * exam.scale * 10) / 10 : 0;
    });
    exam.wrongN = exam.result.reduce(function (n, r) { return r.words != null ? n : n + (r.qn - r.correct); }, 0);
    exam.correctN = objTotal;
    exam.objQ = objCount;
    if (exam.band) { // 雅思：官方 raw→band 换算表（40 题制，部分组卷按比例折算）
      exam.approx = ieltsBandFromRaw((exam.correctN / (objCount || 1)) * 40);
    } else if (exam.scale) { // JLPT/TOPIK 按卷标尺换算
      exam.approx = Math.round((exam.correctN / (objCount || 1)) * exam.scale * 10) / 10;
    }
    try { localStorage.removeItem('hedgehog:exam'); } catch (e) {}
    if (examTimerId) { clearInterval(examTimerId); examTimerId = null; }
    route();
    window.scrollTo(0, 0); // 交卷进成绩单，回顶
  }

  function examTick() {
    if (!exam || exam.phase !== 'run') {
      if (examTimerId) { clearInterval(examTimerId); examTimerId = null; }
      return;
    }
    var el = $('examTimer');
    var rem = examRemaining();
    if (el) {
      var m = Math.floor(rem / 60), s = rem % 60;
      el.textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }
    if (rem <= 0) examFinish();
  }

  function examStartTimer() {
    if (examTimerId) clearInterval(examTimerId);
    examTimerId = setInterval(examTick, 1000);
    examTick();
  }

  function importHtml() {
    if (examPapers === null) return '<p class="picker-h">真题卷（本机导入）</p><p class="sub">读取中…</p>';
    var papers = examPapers || [];
    return (
      '<p class="picker-h">真题卷（本机导入 · 仅存你的浏览器，不上传不入库）</p>' +
      (papers.length
        ? papers.map(function (p) {
            return '<div class="entry-card import-row">' +
              '<span><b>' + esc(p.name) + '</b><small>' + p.totalQ + ' 题 · ' + p.totalMin + ' 分钟</small></span>' +
              '<span class="import-acts">' +
              '<button class="mini-btn" data-act="exam-begin-import" data-id="' + esc(String(p.id)) + '">开始</button>' +
              '<button class="mini-btn" data-act="exam-del-import" data-id="' + esc(String(p.id)) + '">删除</button>' +
              '</span></div>';
          }).join('')
        : '<p class="sub">还没有导入的真题卷</p>') +
      '<div class="exam-import"><button class="btn ghost" data-act="exam-pick-file">📥 导入真题卷（.json）</button>' +
      '<small class="import-tip">用 tools/exam-pdf2json.py 从真题 PDF 在本机转换</small>' +
      '<input type="file" id="examImportFile" accept=".json,application/json" hidden /></div>'
    );
  }

  // 校验导入卷：每题恰一个正确选项
  function validateExamPaper(p) {
    if (!p || !Array.isArray(p.secs) || !p.secs.length) return '缺少 secs';
    var total = 0, i, j, k;
    for (i = 0; i < p.secs.length; i++) {
      var sec = p.secs[i];
      if (!Array.isArray(sec.qs) || !sec.qs.length) return '板块缺题目';
      for (j = 0; j < sec.qs.length; j++) {
        var q = sec.qs[j];
        if (typeof q.stem !== 'string' || !q.stem) return '题干缺失';
        if (!Array.isArray(q.options) || q.options.length < 2) return '选项不足';
        var okN = 0;
        for (k = 0; k < q.options.length; k++) {
          if (typeof q.options[k].t !== 'string' || !q.options[k].t) return '选项文本缺失';
          if (q.options[k].ok) okN++;
        }
        if (okN !== 1) return '每题须恰好 1 个正确选项';
        total++;
      }
    }
    if (!total) return '没有题目';
    p.totalQ = total;
    if (!p.minutes || p.minutes < 1) p.minutes = 60;
    p.totalMin = p.minutes;
    return '';
  }

  function examScreen() {
    if (!exam) exam = lsGet('hedgehog:exam', null);
    if (!exam || !exam.secs || exam.phase === 'setup') {
      if (examPapers === null && !examPapersLoading) {
        examPapersLoading = true;
        idbGet('exam-papers').then(function (ps) {
          examPapers = ps || []; examPapersLoading = false; route();
        }, function () { examPapers = []; examPapersLoading = false; route(); });
      }
      // 试卷选择 + 板块勾选
      var typeCards = Object.keys(EXAM_TYPES).map(function (k) {
        var t = EXAM_TYPES[k];
        var on = examType === k;
        return (
          '<button class="entry-card exam-type' + (on ? ' on' : '') + '" data-act="exam-pick-type" data-key="' + k + '">' +
          '<b>' + t.name + '</b>' +
          '<small>' + t.sections.reduce(function (n, s) { return n + s.qn; }, 0) + ' 题 · ' +
          t.sections.reduce(function (n, s) { return n + s.minutes; }, 0) + ' 分钟</small></button>'
        );
      }).join('');
      var cur = EXAM_TYPES[examType];
      var cards = cur.sections.map(function (s) {
        var on = examSels[examType][s.key];
        return (
          '<button class="entry-card exam-sec' + (on ? ' on' : '') + '" data-act="exam-toggle" data-key="' + s.key + '">' +
          '<b>' + s.title + '</b>' +
          '<small>' + s.qn + ' 题 · ' + s.minutes + ' 分钟 · ' + s.note + '</small></button>'
        );
      }).join('');
      var onKeys = cur.sections.filter(function (s) { return examSels[examType][s.key]; });
      var tq = onKeys.reduce(function (n, s) { return n + s.qn; }, 0);
      var tm = onKeys.reduce(function (n, s) { return n + s.minutes; }, 0);
      return (
        '<h2>考场</h2>' +
        '<p class="sub">仿真卷为原创题（按真题题型结构） · 成绩按各考试标尺换算</p>' +
        '<p class="picker-h">仿真卷（原创题 · 按真题题型）</p>' + typeCards +
        '<p class="picker-h">选择板块 · ' + esc(cur.name) + '</p>' + cards +
        '<div class="exam-start"><button class="btn" data-act="exam-begin"' + (tq ? '' : ' disabled') + '>' +
        '开始考试（' + tq + ' 题 · ' + tm + ' 分钟）</button></div>' +
        '<p class="footnote">倒计时中途刷新不丢 · 仿真卷错题自动进复习队列</p>'
      );
    }
    if (exam.phase === 'result') {
      var rows = (exam.result || []).map(function (r) {
        if (r.words != null) { // 写作板块：报字数自评
          return '<div class="exam-row"><span>' + esc(r.title) + '</span>' +
            '<span>' + r.words + ' 词</span><span>自评</span></div>';
        }
        return '<div class="exam-row"><span>' + esc(r.title) + '</span>' +
          '<span>' + r.correct + '/' + r.qn + '</span>' +
          (exam.scale ? '<span>折 ' + r.scaled + ' 分</span>' : '') + '</div>';
      }).join('');
      var pass = exam.scale ? exam.approx >= exam.pass : 0;
      var scoreHtml = exam.scale
        ? exam.approx + '<small>/' + exam.scale + (exam.band ? ' band' : ' 近似分') + '</small>'
        : exam.correctN + '<small>/' + exam.totalQ + ' 题正确</small>';
      var passHtml = exam.scale
        ? (exam.band
            ? '<p class="exam-passline">' + esc(exam.name || '') + ' · 总分按正确率折算 band · ' +
              (pass ? '常见留学线 ' + exam.pass + ' 以上 ✓' : '常见留学线 ' + exam.pass + '，还差 ' + Math.round((exam.pass - exam.approx) * 2) / 2 + ' band') + '</p>'
            : '<p class="exam-passline">' + esc(exam.name || '') + ' · 参考合格线 ' + exam.pass + ' · ' +
              (pass ? '达标线以上 ✓' : '距合格线还差 ' + Math.round((exam.pass - exam.approx) * 10) / 10 + ' 分') + '</p>')
        : '<p class="exam-passline">' + esc(exam.name || '') + ' · 真题卷按对错计分，无换算标尺</p>';
      // 逐题解析（默认折叠）：听力原文 raw 此时才出现；错题行标出正确答案；写作显示作文全文
      var revBase = 0;
      var review = exam.secs.map(function (s, si) {
        var revRows = s.qs.map(function (q, qi) {
          var no = '<b>' + (revBase + qi + 1) + '.</b>';
          if (q.writing) {
            var myEssay = (exam.texts && exam.texts[si] && exam.texts[si][qi]) || '';
            var mwc = myEssay.trim() ? myEssay.trim().split(/\s+/).length : 0;
            return '<div class="rev-row rev-essay">' + no +
              '<span class="rev-stem">' + esc(q.stem) +
              '<div class="rev-myessay">' + (myEssay ? esc(myEssay) : '（未写）') + '</div>' +
              '</span><span class="rev-pick">' + mwc + ' 词 · 自评</span></div>';
          }
          var a = exam.answers[si][qi];
          var ok = q.fill ? fillOk(q, a) : (a >= 0 && q.options[a] && q.options[a].ok);
          var okT = '', yourT;
          if (q.fill) { // 填空：显示正确词 vs 你填的词
            okT = q.fill.accept.join(' / ');
            yourT = typeof a === 'string' && a.trim() ? a : '未答';
          } else {
            q.options.forEach(function (o) { if (o.ok) okT = o.t; });
            yourT = a >= 0 && q.options[a] ? q.options[a].t : '未答';
          }
          return '<div class="rev-row' + (ok ? '' : ' wrong') + '">' + no +
            '<span class="rev-stem">' + esc(q.raw || q.stem) +
            (q.spoken ? ' <button class="mini-btn" data-act="exam-rev-play" data-si="' + si + '" data-qi="' + qi + '">' + ICON.sound + '</button>' : '') +
            '</span>' +
            '<span class="rev-pick">你选 ' + esc(yourT) + (ok ? ' ✓' : '') + '</span>' +
            (ok ? '' : '<span class="rev-ok">正确 ' + esc(okT) + '</span>') +
            '</div>';
        }).join('');
        revBase += s.qs.length;
        // 听力脚本板块：解析区板块头显示整段脚本 + 重播（考中不显示的原文此时出现）
        var revScript = s.script
          ? '<div class="rev-script"><span class="rev-script-t">' + esc(s.script.title) +
            ' <button class="mini-btn" data-act="exam-rev-script" data-si="' + si + '">' + ICON.sound + ' 重播</button></span>' +
            '<p>' + esc(s.script.text) + '</p></div>'
          : '';
        return '<div class="rev-sec"><b>' + esc(s.title) + '</b>' + revScript + revRows + '</div>';
      }).join('');
      return (
        '<h2>考场 · 成绩单</h2>' +
        '<div class="card exam-result">' +
        '<div class="exam-score' + (pass ? ' pass' : '') + '">' + scoreHtml + '</div>' +
        passHtml +
        rows +
        '<div class="exam-total">总正确 ' + exam.correctN + '/' + (exam.objQ || exam.totalQ) +
        (exam.objQ && exam.objQ !== exam.totalQ ? '（客观题）' : '') +
        ' · 错 ' + exam.wrongN +
        (exam.imported ? '（真题卷 · 错题不自动入复习）'
          : exam.wrongRefN ? '（' + exam.wrongRefN + ' 题错词已进复习）' : '（已进复习队列）') + '</div>' +
        '<details class="exam-review"><summary>解析 · 逐题对照（含听力原文）</summary>' + review + '</details>' +
        '<div class="study-actions">' +
        '<button class="btn" data-act="exam-again">再战一场</button>' +
        '<button class="btn ghost" data-act="exam-reset">换一份卷</button>' +
        '</div></div>'
      );
    }
    // 考试中
    if (examTimerId == null) examStartTimer();
    var sec = examCur();
    var q = examCurQ();
    var ans = exam.answers[exam.secIdx][exam.qi];
    if (sec.script) { // 听力脚本板块：进板块第一题自动朗读整段（题干不显示脚本）
      if (exam.qi === 0 && exam.spoken !== 'sec-' + exam.secIdx) {
        exam.spoken = 'sec-' + exam.secIdx;
        setTimeout(function () { examSpeak(sec.script.text); }, 150);
      }
    } else if (q.spoken && exam.spoken !== exam.secIdx + '-' + exam.qi) {
      exam.spoken = exam.secIdx + '-' + exam.qi;
      setTimeout(function () { examSpeak(q.spoken); }, 150);
    }
    var qNo = 0, i;
    for (i = 0; i < exam.secIdx; i++) qNo += exam.secs[i].qs.length;
    qNo += exam.qi + 1;
    var opts = (q.writing || q.fill) ? '' : q.options.map(function (o, idx) {
      var cls = 'exam-opt';
      if (ans === idx) cls += o.ok ? ' right' : ' wrong';
      else if (ans >= 0 && o.ok) cls += ' reveal';
      return '<button class="' + cls + '" data-act="exam-pick" data-i="' + idx + '">' +
        (q.plain ? '' : '<em>' + (q.num ? '①②③④'[idx] : 'ABCD'[idx]) + '</em>') + esc(o.t) + '</button>';
    }).join('');
    var off = 0;
    var sheet = exam.secs.map(function (s, si) {
      var base = off; off += s.qs.length;
      return '<div class="exam-sheet-sec"><b>' + esc(s.title.split(' · ').pop()) + '</b>' +
        s.qs.map(function (q2, qi) {
          var a = exam.answers[si][qi];
          var hasText = (q2.writing || q2.fill) && typeof a === 'string' && a.trim() ||
            q2.writing && exam.texts && exam.texts[si] && (exam.texts[si][qi] || '').trim();
          // 答题卡着色：答对=绿(done)，答错=红(wrong)，未答=白；写作自评不判错
          var cls = 'sheet-no' + (si === exam.secIdx && qi === exam.qi ? ' cur' : '');
          if (q2.writing) { if (hasText) cls += ' done'; }
          else if (q2.fill) { if (hasText) cls += fillOk(q2, a) ? ' done' : ' wrong'; }
          else if (a >= 0) { cls += (q2.options && q2.options[a] && q2.options[a].ok) ? ' done' : ' wrong'; }
          return '<button class="' + cls + '" data-act="exam-goto" data-si="' + si + '" data-qi="' + qi + '">' +
            (base + qi + 1) + '</button>';
        }).join('') + '</div>';
    }).join('');
    var lastSec = exam.secIdx === exam.secs.length - 1;
    var lastQ = exam.qi === exam.secs[exam.secIdx].qs.length - 1;
    var mid;
    if (q.writing) { // 写作：机打作文 + 实时字数（输入不整页重渲染，防丢焦点）
      var etxt = (exam.texts && exam.texts[exam.secIdx] && exam.texts[exam.secIdx][exam.qi]) || '';
      var ewc = etxt.trim() ? etxt.trim().split(/\s+/).length : 0;
      mid =
        '<textarea id="examEssay" class="exam-essay" spellcheck="false" ' +
        'placeholder="在此机打作文。不自动判分，交卷后可回看自评。">' + esc(etxt) + '</textarea>' +
        '<div class="exam-wc" id="examWc">已写 ' + ewc + ' 词</div>';
    } else if (q.fill) { // 填空（句子填空/真题卷填空）：直接输入单词，交卷判分
      var fval = typeof ans === 'string' ? ans : '';
      mid = '<input id="examFill" class="exam-fill" type="text" autocomplete="off" ' +
        'autocapitalize="none" spellcheck="false" placeholder="输入单词" value="' + esc(fval) + '" />';
    } else {
      mid = '<div class="exam-opts">' + opts + '</div>';
    }
    var passHtml = '';
    if (sec.passage) { // 雅思阅读真题型：文章置顶（分段标号，可滚动）
      passHtml = '<div class="exam-passage">' +
        '<b>' + esc(sec.passage.title) + '</b>' +
        sec.passage.paras.map(function (t, pi) {
          return '<p><em>' + 'ABCDEFGH'[pi] + '.</em> ' + esc(t) + '</p>';
        }).join('') + '</div>';
    }
    return (
      '<div class="exam-head">' +
      '<span class="exam-secname">' + esc(sec.title) + '</span>' +
      '<span class="exam-timer" id="examTimer">--:--</span>' +
      '<button class="mini-btn" data-act="exam-exit">✕ 交卷退出</button>' +
      '</div>' +
      '<div class="exam-prog"><span>第 ' + qNo + '/' + exam.totalQ + ' 题</span>' +
      '<span>' + (exam.secIdx + 1) + '/' + exam.secs.length + ' 板块</span></div>' +
      '<div class="exam-two">' +
      '<div class="exam-main">' +
      passHtml +
      '<div class="card exam-card">' +
      '<div class="exam-qtype">' + esc(q.type) + '</div>' +
      '<div class="exam-stem">' + esc(q.stem) +
      ((q.spoken || sec.script) ? ' <button class="mini-btn" data-act="exam-replay">🔁 重播</button>' : '') +
      '</div>' +
      mid +
      '<div class="exam-nav">' +
      '<button class="btn ghost" data-act="exam-prev"' +
      (exam.qi === 0 && exam.secIdx === 0 ? ' disabled' : '') + '>上一题</button>' +
      '<button class="btn" data-act="exam-next">' + (lastSec && lastQ ? '交卷' : '下一题') + '</button>' +
      '</div></div>' +
      '</div>' +
      '<div class="exam-sheet">' + sheet + '</div>' +
      '</div>'
    );
  }

  var lastRouteHash = null; // 区分「换页」与「页内重渲染」：后者不滚顶，防选卷/勾板块时页面颤动

  function dlgRoute(parts) {
    if (parts[2] === 'f') return parts[3] ? viewDlgFrame(parts[3]) : viewDlgFrames();
    return parts[2] === 'frames' ? viewDlgFrames() : viewDailyDlg(parts[2] || '');
  }

  function route() {
    if (!DATA) return;
    // 离开当前基础表（换页/换表/进练习）→ 顺序播放自动停
    if (tblPlay && location.hash !== '#/tables/' + tblPlay.tid) tblPlayStop();
    wordNav = null; // 默认非词页；词页分支里重新赋值
    var h = location.hash.replace(/^#\/?/, '');
    var pageChanged = h !== lastRouteHash;
    lastRouteHash = h;
    var parts = h.split('/');
    var name = parts[0] || 'home';
    var nav = name;
    var view = $('view');

    if (name === 'word') {
      var listId = parts[1] || '';
      var w = decodeURIComponent(parts.slice(2).join('/'));
      view.innerHTML = viewWord(listId, w);
      nav = 'categories';
      // 词页导航上下文：词头区上滑/↓ 键=下一个词，左滑=下一个/右滑=上一个，Enter=标认识
      var curW = IDX[listId + '/' + w];
      if (curW) {
        var wi = curW.l.words.indexOf(curW.x);
        var wlen = curW.l.words.length;
        var wnext = curW.l.words[(wi + 1) % wlen];
        var wprev = curW.l.words[(wi - 1 + wlen) % wlen];
        wordNav = {
          ref: curW.ref,
          next: '#/word/' + curW.l.id + '/' + encodeURIComponent(wnext.w),
          prev: '#/word/' + curW.l.id + '/' + encodeURIComponent(wprev.w)
        };
      } else wordNav = null;
    } else if (name === 'categories') {
      view.innerHTML = parts[1] ? viewList(parts[1]) : viewCategories();
      nav = 'categories';
    } else if (name === 'tables') {
      if (parts[2] === 'practice') view.innerHTML = viewTablePractice(parts[1]);
      else view.innerHTML = parts[1] ? viewTable(parts[1]) : viewTablesHub();
      nav = 'categories';
    } else if (name === 'grammar') {
      if (parts[2]) view.innerHTML = viewGrammarRoom(parts[1], parts[2]);
      else if (parts[1]) view.innerHTML = viewGrammarWing(parts[1]);
      else view.innerHTML = viewGrammarHub();
      nav = 'categories';
    } else if (name === 'exam') {
      view.innerHTML = examScreen();
      nav = 'study';
      // 考场专注模式：考试进行中隐藏本子装饰（螺旋/页眉/页码/活页孔），沉浸答题
      document.body.classList.toggle('exam-focus', !!(exam && exam.phase === 'run'));
    } else if (name === 'study') {
      view.innerHTML = studyScreen();
    } else if (name === 'daily') {
      nav = 'study'; // 日用角挂在背词标签下
      view.innerHTML = parts[1] === 'read'
        ? viewDailyRead(parts[2] ? decodeURIComponent(parts[2]) : '')
        : parts[1] === 'news' ? viewDailyNews()
        : parts[1] === 'recite'
          ? (parts[2] ? viewDailyReciteEssay(decodeURIComponent(parts[2])) : viewDailyRecite())
        : parts[1] === 'dlg' ? dlgRoute(parts) : viewDailyObj(parts[2] || '');
    } else if (name === 'quiz') {
      view.innerHTML = viewQuiz();
      nav = 'study';
    } else if (name === 'copybook') {
      view.innerHTML = viewCopybook();
      nav = 'study';
    } else if (name === 'favorites') {
      view.innerHTML = viewFavorites();
    } else {
      name = 'home';
      nav = 'home';
      view.innerHTML = viewHome();
    }
    // 离开考场即退出专注模式（隐藏本子装饰）
    if (name !== 'exam') document.body.classList.remove('exam-focus');
    // 首页标记（手机端固定一屏压缩的 CSS 作用域）
    document.body.classList.toggle('home-view', name === 'home');
    document.body.classList.toggle('api-open', name === 'home' && API_OPEN);
    if (name !== 'home') { document.body.classList.remove('has-results'); API_OPEN = false; }

    document.querySelectorAll('#nav a').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-nav') === nav);
    });
    var pnum = { home: 1, categories: 2, word: 2, tables: 3, study: 4, favorites: 5, grammar: 6, copybook: 7, exam: 4, quiz: 4, daily: 4 }[name] || 1;
    var pn = $('pageNum');
    if (pn) pn.textContent = '— ' + pnum + ' —';
    if (pageChanged) window.scrollTo(0, 0); // 只在真正换页时回顶；页内操作保持滚动位置

    // 进词详情自动朗读（同词不重复；需设备装有对应语言语音包）
    if (name === 'word' && parts[1] && parts[2]) {
      var aref = parts[1] + '/' + decodeURIComponent(parts.slice(2).join('/'));
      if (aref !== lastAutoRef && IDX[aref]) {
        lastAutoRef = aref;
        setTimeout(function () { speak(aref); }, 180);
      }
    }

    var q = $('q');
    if (q) {
      q.addEventListener('input', function () { renderResults(q.value); });
    }

    var qsi = $('quizSpell'); // 小测验拼写题：回车=检查
    if (qsi) {
      qsi.focus();
      qsi.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          var qb = document.querySelector('[data-act="quiz-spell-check"]');
          if (qb) qb.click();
        }
      });
    }

    var cpsi = $('cpSpellInput'); // 复合模式·读写：回车=检查
    if (cpsi) {
      cpsi.focus();
      cpsi.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          var cb = document.querySelector('[data-act="cp-check"]');
          if (cb) cb.click();
        }
      });
    }

    var fillEl = $('examFill'); // 填空题：输入存 answers（字符串），不整页重渲染防丢焦点
    if (fillEl) {
      fillEl.addEventListener('input', function () {
        if (!exam || exam.phase !== 'run') return;
        exam.answers[exam.secIdx][exam.qi] = fillEl.value;
        examPersist();
        var cur = document.querySelector('.sheet-no.cur');
        if (cur) cur.classList.toggle('done', !!fillEl.value.trim());
      });
    }

    var essay = $('examEssay'); // 写作题：输入存 exam.texts 并更新字数（不整页重渲染防丢焦点）
    if (essay) {
      essay.addEventListener('input', function () {
        if (!exam || exam.phase !== 'run') return;
        exam.texts = exam.texts || [];
        exam.texts[exam.secIdx] = exam.texts[exam.secIdx] || [];
        exam.texts[exam.secIdx][exam.qi] = essay.value;
        examPersist();
        var wcEl = $('examWc');
        if (wcEl) {
          var n = essay.value.trim() ? essay.value.trim().split(/\s+/).length : 0;
          wcEl.textContent = '已写 ' + n + ' 词';
        }
        // 答题卡标记：写满才算已答样式（页内局部改 class）
        var cur = document.querySelector('.sheet-no.cur');
        if (cur) cur.classList.toggle('done', !!essay.value.trim());
      });
    }

    initCanvas();

    // 自动下一题（批2 #1）：仅复合模式判分页（good/blur 出现）计时，到点自动判认识进站
    if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }
    if (autoNextSec > 0 && atJudgeStep() && session.idx < session.queue.length) {
      autoNextTimer = setTimeout(function () {
        if (!atJudgeStep()) return;
        recordStudy(true); // 自动判认识
        advanceSession();
        route();
      }, autoNextSec * 1000);
    }

    var ifile = $('importFile');
    if (ifile) {
      ifile.addEventListener('change', function () {
        var f = ifile.files && ifile.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var obj = JSON.parse(reader.result);
            var d = obj && obj.data;
            if (!d || typeof d !== 'object') throw new Error('bad');
            var n = 0;
            Object.keys(d).forEach(function (k) {
              if (k === 'hedgehog:data') return; // 词库缓存不走导入/导出，避免塞爆 localStorage
              if (k.indexOf('hedgehog:') === 0 && d[k] != null) {
                lsSet(k, d[k]);
                n++;
              }
            });
            if (!n) throw new Error('empty');
            alert('已导入 ' + n + ' 项进度，页面将刷新');
            location.reload();
          } catch (e) {
            alert('文件格式不对，导入失败');
          }
        };
        reader.readAsText(f);
      });
    }
  }

  // ---------- 判分页手势（只绑一次）：上滑=认识、下滑=模糊 ----------
  // 仅在复合模式判分页（good/blur 出现）生效；听/写进行中不启用
  var sw = { y0: 0, dy: 0, on: false, card: null };
  var SWIPE_TH = 80; // 阈值像素
  function swipeOK() {
    // 巡游与日用角并轨：只有模式的判分步能滑（听认/读写=第二步，跟读=录音完成）
    return atJudgeStep() && session.idx < session.queue.length;
  }
  $('view').addEventListener('touchstart', function (e) {
    if (!swipeOK() || e.touches.length !== 1) { sw.on = false; return; }
    var card = e.target.closest ? e.target.closest('.study-card') : null;
    if (!card) { sw.on = false; return; }
    sw.on = true;
    sw.card = card;
    sw.y0 = e.touches[0].clientY;
    sw.dy = 0;
    card.classList.remove('swipe-anim');
    card.classList.add('swiping');
  }, { passive: true });
  $('view').addEventListener('touchmove', function (e) {
    if (!sw.on || !sw.card) return;
    sw.dy = e.touches[0].clientY - sw.y0;
    if (Math.abs(sw.dy) < 8) return;
    if (e.cancelable) e.preventDefault(); // 拖动中锁页面滚动
    sw.card.style.transform = 'translateY(' + sw.dy + 'px)';
    sw.card.classList.toggle('swipe-up', sw.dy < 0);
    sw.card.classList.toggle('swipe-down', sw.dy > 0);
  }, { passive: false });
  $('view').addEventListener('touchend', function () {
    if (!sw.on || !sw.card) { sw.on = false; return; }
    var card = sw.card, dy = sw.dy;
    sw.on = false; sw.card = null;
    card.classList.add('swipe-anim');
    card.classList.remove('swipe-up', 'swipe-down');
    card.style.transform = '';
    if (Math.abs(dy) < SWIPE_TH) return; // 回弹，不判
    if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }
    recordStudy(dy < 0); // 上滑=认识，下滑=模糊（方向按用户定）——日用角 kinder session 同路
    advanceSession();
    route();
  });

  // ---------- 词页导航（只绑一次）：词头区上滑=下一个词；↓=下一个；Enter=标认识 ----------
  var wsw = { y0: 0, dy: 0, on: false, el: null };
  $('view').addEventListener('touchstart', function (e) {
    if (!wordNav || e.touches.length !== 1) { wsw.on = false; return; }
    var head = e.target.closest ? e.target.closest('.word-head') : null;
    if (!head) { wsw.on = false; return; } // 只在词头区劫持上滑，页面其他地方正常滚动
    wsw.on = true;
    wsw.el = head;
    wsw.y0 = e.touches[0].clientY;
    wsw.dy = 0;
  }, { passive: true });
  $('view').addEventListener('touchmove', function (e) {
    if (!wsw.on) return;
    wsw.dy = e.touches[0].clientY - wsw.y0;
    if (wsw.dy > -8) return; // 只认上滑（往下拉不管，留给页面回滚）
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  $('view').addEventListener('touchend', function () {
    if (!wsw.on) { return; }
    var dy = wsw.dy;
    wsw.on = false; wsw.el = null;
    if (dy > -SWIPE_TH || !wordNav) return; // 阈值内不跳
    location.hash = wordNav.next;
  });
  // ---------- 词页横向滑动（只绑一次）：左滑=下一个词，右滑=上一个词 ----------
  var hsw = { x0: 0, y0: 0, dx: 0, dy: 0, on: false, claim: false };
  $('view').addEventListener('touchstart', function (e) {
    if (!wordNav || e.touches.length !== 1) { hsw.on = false; return; }
    var t = e.target;
    // 手写板里划横线是书写、输入框里是光标操作，不劫持
    if (t && t.closest && t.closest('canvas, input, textarea')) { hsw.on = false; return; }
    hsw.on = true;
    hsw.claim = false;
    hsw.x0 = e.touches[0].clientX;
    hsw.y0 = e.touches[0].clientY;
    hsw.dx = 0;
    hsw.dy = 0;
  }, { passive: true });
  $('view').addEventListener('touchmove', function (e) {
    if (!hsw.on) return;
    hsw.dx = e.touches[0].clientX - hsw.x0;
    hsw.dy = e.touches[0].clientY - hsw.y0;
    if (!hsw.claim && Math.abs(hsw.dx) <= Math.abs(hsw.dy)) return; // 纵向占优→留给页面滚动
    hsw.claim = true; // 横向占优→本手势认领（一旦认领到结束都锁默认行为）
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  $('view').addEventListener('touchend', function () {
    if (!hsw.on) return;
    var dx = hsw.dx, dy = hsw.dy, claim = hsw.claim;
    hsw.on = false;
    hsw.claim = false;
    if (!claim || !wordNav) return;
    if (Math.abs(dx) < SWIPE_TH || Math.abs(dx) <= Math.abs(dy)) return; // 阈值内不跳
    location.hash = dx < 0 ? wordNav.next : wordNav.prev; // 左滑=下一个，右滑=上一个
  });
  document.addEventListener('keydown', function (ev) {
    if (!wordNav) return;
    var tag = ev.target && ev.target.tagName;
    // 不抢输入框/按钮的按键（按钮 Enter=点击自身）
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      location.hash = wordNav.next;
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      var k = known();
      if (k[wordNav.ref]) { toast('已是认识状态'); return; }
      k[wordNav.ref] = 1;
      lsSet('hedgehog:known', k);
      scheduleRef(wordNav.ref, true);
      toast('✓ 已标认识 · 明天回访');
    }
  });

  // ---------- 事件委托（只绑一次） ----------
  $('view').addEventListener('click', function (e) {
    // 表格点读：假名/字母格子
    var sayEl = e.target.closest('[data-say]');
    if (sayEl) {
      playAudio(
        sayEl.getAttribute('data-say'),
        sayEl.getAttribute('data-le') || 'ko',
        sayEl.getAttribute('data-say')
      );
      sayEl.classList.add('ping');
      setTimeout(function () { sayEl.classList.remove('ping'); }, 400);
      return;
    }
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    var ref = el.getAttribute('data-ref');

    if (act === 'speak') speak(ref);
    else if (act === 'star') {
      el.classList.toggle('on', toggleFav(ref));
    } else if (act === 'list-more') {
      listShown += 100;
      route();
    } else if (act === 'scene-filter') {
      sceneLang = el.getAttribute('data-lang') || 'all';
      route();
    } else if (act === 'exam-pick-type') {
      examType = el.getAttribute('data-key') || 'jlpt-n1';
      route();
    } else if (act === 'exam-toggle') {
      var ek = el.getAttribute('data-key');
      examSels[examType][ek] = !examSels[examType][ek];
      route();
    } else if (act === 'exam-begin') {
      exam = buildPaper(examType, examSels[examType]);
      if (exam) { examPersist(); route(); window.scrollTo(0, 0); } // 阶段切换（选卷→考试）回顶
    } else if (act === 'exam-pick') {
      if (!exam || exam.phase !== 'run') return;
      exam.answers[exam.secIdx][exam.qi] = parseInt(el.getAttribute('data-i'), 10);
      examPersist();
      route();
    } else if (act === 'exam-next') {
      if (!exam || exam.phase !== 'run') return;
      var cs = examCur();
      if (exam.qi < cs.qs.length - 1) exam.qi++;
      else if (exam.secIdx < exam.secs.length - 1) { exam.secIdx++; exam.qi = 0; }
      else { examFinish(); return; }
      examPersist();
      route();
    } else if (act === 'exam-prev') {
      if (!exam || exam.phase !== 'run') return;
      if (exam.qi > 0) exam.qi--;
      else if (exam.secIdx > 0) { exam.secIdx--; exam.qi = exam.secs[exam.secIdx].qs.length - 1; }
      examPersist();
      route();
    } else if (act === 'exam-goto') {
      if (!exam || exam.phase !== 'run') return;
      exam.secIdx = parseInt(el.getAttribute('data-si'), 10);
      exam.qi = parseInt(el.getAttribute('data-qi'), 10);
      route();
    } else if (act === 'exam-replay') {
      if (exam && exam.phase === 'run') {
        var rq2 = examCurQ();
        examSpeak(rq2.spoken || (examCur().script ? examCur().script.text : '') || '');
      }
    } else if (act === 'exam-rev-play') { // 成绩单解析区重播单题音频
      if (exam && exam.phase === 'result') {
        var rsi = parseInt(el.getAttribute('data-si'), 10), rqi = parseInt(el.getAttribute('data-qi'), 10);
        var rq = exam.secs[rsi] && exam.secs[rsi].qs[rqi];
        if (rq && rq.spoken) examSpeak(rq.spoken);
      }
    } else if (act === 'exam-rev-script') { // 解析区重播整段听力脚本
      if (exam && exam.phase === 'result') {
        var ssi = parseInt(el.getAttribute('data-si'), 10);
        var ssec = exam.secs[ssi];
        if (ssec && ssec.script) examSpeak(ssec.script.text);
      }
    } else if (act === 'exam-exit') {
      if (exam && exam.phase === 'run' && confirm('现在交卷？未答的题按错计并进入复习。')) examFinish();
    } else if (act === 'exam-again') {
      if (exam.imported) { // 导入卷：同题重开一场，重置作答与计时
        exam.secIdx = 0; exam.qi = 0;
        exam.answers = exam.secs.map(function (s) { return s.qs.map(function () { return -1; }); });
        exam.deadline = Date.now() + exam.totalMin * 60000;
        exam.phase = 'run'; exam.spoken = null;
        delete exam.result; delete exam.approx; delete exam.correctN; delete exam.wrongN; delete exam.wrongRefN;
        examPersist(); route(); window.scrollTo(0, 0); return;
      }
      exam = buildPaper(exam.typeKey || examType, examSels[exam.typeKey || examType]);
      if (exam) { examPersist(); route(); window.scrollTo(0, 0); }
    } else if (act === 'exam-reset') { // 成绩单 [换一份卷] → 考场选卷页
      exam = null;
      try { localStorage.removeItem('hedgehog:exam'); } catch (er) {}
      if (examTimerId) { clearInterval(examTimerId); examTimerId = null; }
      route(); window.scrollTo(0, 0);
    } else if (act === 'tbl-pick') { // 基础表练习：选答案
      if (!tableQuiz) return;
      var tq = tableQuiz.qs[tableQuiz.qi];
      if (!tq || tableQuiz.picked >= 0) return;
      var pi = parseInt(el.getAttribute('data-i'), 10);
      tableQuiz.picked = pi;
      if (tq.options[pi] && tq.options[pi].ok) tableQuiz.good++; else tableQuiz.bad++;
      route();
    } else if (act === 'tbl-next') { // 基础表练习：下一题
      if (!tableQuiz) return;
      tableQuiz.qi++; tableQuiz.picked = -1; tableQuiz.hwShot = null;
      route();
    } else if (act === 'tbl-mode') { // 练习模式切换：选择题/默写（重开出题）
      if (!tableQuiz) return;
      var qm = el.getAttribute('data-mode') === 'write' ? 'write' : 'choice';
      if (tableQuiz.mode === qm) return;
      var qt = TBY[tableQuiz.tid];
      lsSet('hedgehog:tbl-mode', qm);
      tableQuiz = { tid: tableQuiz.tid, mode: qm, qs: buildTableQuiz(qt, qm), qi: 0, good: 0, bad: 0, picked: -1, hwShot: null };
      route();
    } else if (act === 'tbl-check') { // 默写：截图比对（从卡片内固定手写板取）
      if (!tableQuiz || tableQuiz.hwShot) return;
      var tcv = $('twCanvas');
      tableQuiz.hwShot = tcv ? tcv.toDataURL('image/jpeg', 0.6) : null;
      route();
    } else if (act === 'tbl-judge') { // 默写：比对后自评对错
      if (!tableQuiz || tableQuiz.picked >= 0) return;
      var jg = el.getAttribute('data-good') === '1';
      tableQuiz.picked = jg ? 1 : 0;
      if (jg) tableQuiz.good++; else tableQuiz.bad++;
      route();
    } else if (act === 'tbl-done') { // 基础表练习：完成本轮，记打卡
      if (!tableQuiz) return;
      logStamp();
      tableQuiz = null;
      route();
    } else if (act === 'fpad-toggle') { // 悬浮手写板：弹出/收回
      fpadToggle();
    } else if (act === 'quiz-begin') { // 小测验：开始
      quiz = {
        qs: buildQuiz(quizSize), qi: 0, results: [],
        picked: -1, checked: false, spellVal: '', spoken: null, logged: false
      };
      route();
    } else if (act === 'quiz-pick') { // 小测验：选项题选答案
      if (!quiz || quiz.checked) return;
      var qz = quiz.qs[quiz.qi];
      var qpi = parseInt(el.getAttribute('data-i'), 10);
      quiz.picked = qpi;
      quiz.checked = true;
      quiz.results[quiz.qi] = !!(qz.options[qpi] && qz.options[qpi].ok);
      route();
    } else if (act === 'quiz-spell-check') { // 小测验：拼写题检查
      if (!quiz || quiz.checked) return;
      var qzs = quiz.qs[quiz.qi];
      var qsi = $('quizSpell');
      quiz.spellVal = qsi ? qsi.value : '';
      quiz.checked = true;
      quiz.results[quiz.qi] = quizSpellOk(qzs, quiz.spellVal);
      route();
    } else if (act === 'quiz-next') { // 小测验：下一题/看成绩
      if (!quiz) return;
      quiz.qi++;
      quiz.picked = -1;
      quiz.checked = false;
      quiz.spellVal = '';
      if (quiz.qi >= quiz.qs.length && !quiz.logged) {
        quiz.logged = true;
        logStamp(); // 完成一轮记打卡（对错不影响打卡）
      }
      route();
      window.scrollTo(0, 0);
    } else if (act === 'quiz-again') { // 小测验：再来一轮
      quiz = null;
      route();
      window.scrollTo(0, 0);
    } else if (act === 'exam-pick-file') {
      var fi = $('examImportFile');
      if (fi) fi.click();
    } else if (act === 'exam-begin-import') {
      var pid = el.getAttribute('data-id');
      var pp = (examPapers || []).filter(function (x) { return String(x.id) === pid; })[0];
      if (!pp) return;
      var mins = pp.minutes || 60;
      exam = {
        typeKey: 'import', imported: true, name: pp.name,
        secs: pp.secs.map(function (x, xi) {
          return {
            key: x.key || 'q' + xi, title: x.title || '기출문제',
            minutes: x.minutes || Math.max(1, Math.round(mins / pp.secs.length)),
            qs: x.qs
          };
        }),
        secIdx: 0, qi: 0,
        answers: pp.secs.map(function (x) { return x.qs.map(function () { return -1; }); }),
        deadline: Date.now() + mins * 60000,
        phase: 'run', spoken: null
      };
      exam.totalQ = exam.secs.reduce(function (n, x) { return n + x.qs.length; }, 0);
      exam.totalMin = mins;
      examPersist(); route(); window.scrollTo(0, 0);
    } else if (act === 'exam-del-import') {
      var did = el.getAttribute('data-id');
      if (confirm('删除这份本机真题卷？')) {
        examPapers = (examPapers || []).filter(function (x) { return String(x.id) !== did; });
        idbSet('exam-papers', examPapers).then(function () { route(); });
      }
    } else if (act === 'set-mode') {
      var pmNew = el.getAttribute('data-mode');
      pickMode = pmNew;
      // 学习中切换（巡游或日用角）：同步当前 session 并回第0步重来当前站（进度分不动；点相同模式不重置）
      if (session && session.mode !== pmNew) {
        session.mode = pmNew;
        session.cpStep = 0;
        session.cpListened = null;
        session.shState = 'idle';
        session.spellChecked = false;
        session.spellOk = false;
        session.wmCompare = false;
        session.wmShot = null;
        shDispose();
      }
      route();
    } else if (act === 'start-study') {
      startSession({
        listId: el.getAttribute('data-list'),
        kind: el.getAttribute('data-kind') || 'normal',
        mode: pickMode,
      });
      route();
    } else if (act === 'tbl-play') { // 基础表顺序播放：播→暂停→继续 循环
      tblPlayToggle();
    } else if (act === 'kinder-restart') { // 日用角完成页：再来一轮
      if (startKinder(el.getAttribute('data-cat'))) route();
    } else if (act === 'kinder-say') {
      kinderSay(el.getAttribute('data-lang') || 'en');
    } else if (act === 'kinder-say-all') { // 英→日→韩连播
      kinderSayAll();
    } else if (act === 'dlg-say') { // 对话：单句朗读（有道，失败转系统朗读），data-lang 决定语种
      var cd1 = curDlg();
      if (cd1) {
        var dli = parseInt(el.getAttribute('data-i'), 10) || 0;
        dlgLineSay(cd1.lines[dli], el.getAttribute('data-lang'));
      }
    } else if (act === 'dlg-say-all') {
      dlgSayAll(curDlg(), el.getAttribute('data-lang'));
    } else if (act === 'dlg-done') { // 读完打卡 + 下一段
      dlgDone(el.getAttribute('data-id'));
    } else if (act === 'dlg-chip') { // 换词跟读：选词填槽，点对发音，点错晃一下
      var cf = frameById(el.getAttribute('data-id'));
      var ci = parseInt(el.getAttribute('data-i'), 10) || 0;
      if (cf && !FRAME_RUN.ok) {
        if (ci !== FRAME_RUN.idx) {
          el.classList.add('shake');
          setTimeout(function () { el.classList.remove('shake'); }, 400);
          toast('再想想 · 想说「' + cf.items[FRAME_RUN.idx].zh + '」');
        } else {
          FRAME_RUN.ok = true;
          sayDlgText(frameFill(cf[frameLang()], cf.items[ci][frameLang()]), frameLang());
          route();
        }
      }
    } else if (act === 'dlg-frame-lang') { // 句式：切换练习语种（总览/练习页共用，记住选择）
      var ll = el.getAttribute('data-lang') || 'ja';
      var lfid = el.getAttribute('data-fid') || '';
      FRAME_RUN.lang = ll;
      lsSet('hedgehog:frame-lang', ll);
      var lf = lfid ? frameById(lfid) : null;
      if (lf) sayDlgText(frameFill(lf[ll], lf.items[FRAME_RUN.idx][ll]), ll);
      route();
    } else if (act === 'dlg-frame-next') { // 下一个替换词 / 练完这句打卡
      var nf = frameById(el.getAttribute('data-id'));
      if (nf) {
        if (FRAME_RUN.idx + 1 < nf.items.length) {
          FRAME_RUN.idx++;
          FRAME_RUN.ok = false;
        } else {
          frameDone(nf.id);
          FRAME_RUN.idx = 0;
          FRAME_RUN.ok = false;
        }
        route();
      }
    } else if (act === 'dlg-frame-say') { // 句式：朗读当前语种的完整句
      var sf = frameById(el.getAttribute('data-id'));
      if (sf) {
        var sl = el.getAttribute('data-lang') || frameLang();
        sayDlgText(frameFill(sf[sl], sf.items[FRAME_RUN.idx][sl]), sl);
      }
    } else if (act === 'read-say') { // 阅读：点原文段落朗读（语种取这本书）
      readSay(el.textContent, el.getAttribute('data-lang'));
    } else if (act === 'read-done') { // 阅读：读完一章打卡
      readDone(el.getAttribute('data-id'), parseInt(el.getAttribute('data-ch'), 10) || 1);
    } else if (act === 'read-next') { // 阅读：续一章 —— 先问方向，收到再生成
      readNext(el.getAttribute('data-id'));
    } else if (act === 'gen-sync') { // 阅读：手动把本机续章与云端合并后写回
      if (!genToken()) { toast('先在首页「API 配置」里填 Gitee 令牌'); return; }
      toast('同步中…');
      syncPush().then(function () {
        toast('☁ 已与云端合并');
        route();
      }).catch(function (e) {
        toast('同步失败：' + syncErrMsg(e));
      });
    } else if (act === 'read-gen-go') {
      var gb = findBook(el.getAttribute('data-id'));
      if (!gb) return;
      READ_GEN.dir = (($('readDirInput') || {}).value || '').trim();
      genChapter(gb, READ_GEN.dir);
    } else if (act === 'read-gen-off') {
      READ_GEN = { book: '', busy: false, ask: false, dir: '', err: '' };
      route();
    } else if (act === 'api-cfg') { // 首页：接口配置（只服务续一章）
      API_OPEN = !API_OPEN;
      route();
      var ak = $('apiUrl');
      if (ak && API_OPEN) {
        ak.addEventListener('keydown', apiEnterSave);
        $('apiKey').addEventListener('keydown', apiEnterSave);
        $('apiModel').addEventListener('keydown', apiEnterSave);
        var mc = $('apiMax');
        if (mc) mc.addEventListener('keydown', apiEnterSave);
        var gt = $('giteeTok');
        if (gt) gt.addEventListener('keydown', function (ev) {
          if (ev.key !== 'Enter') return;
          ev.preventDefault();
          var gb = document.querySelector('[data-act="gitee-save"]');
          if (gb) gb.click();
        });
      }
    } else if (act === 'api-save') {
      var cu = (($('apiUrl') || {}).value || '').trim();
      var ck = (($('apiKey') || {}).value || '').trim();
      var cm = (($('apiModel') || {}).value || '').trim();
      var cx = (($('apiMax') || {}).value || '').trim();
      if (!cu) { toast('接口地址不能为空'); return; }
      if (!ck) { toast('key 不能为空'); return; }
      if (!cm) { toast('模型名不能为空'); return; }
      lsSet('hedgehog:relay', { url: relayUrl(cu), key: ck, model: cm, max: cx || '8000' });
      API_OPEN = false;
      route();
      toast('✓ 已存本机');
    } else if (act === 'api-test') { // 用面板里当前的值发一次最小请求
      var out = $('apiTestOut');
      var tcfg = {
        url: relayUrl(($('apiUrl') || {}).value),
        key: (($('apiKey') || {}).value || '').trim(),
        model: (($('apiModel') || {}).value || '').trim()
      };
      tcfg.fmt = relayFmt(tcfg.url);
      if (!tcfg.key) { if (out) out.textContent = '先填 key'; return; }
      if (!tcfg.model) { if (out) out.textContent = '先填模型'; return; }
      if (out) out.textContent = '试 ' + tcfg.url + ' · model=' + tcfg.model + ' …';
      relayPost(tcfg, {
        model: tcfg.model, max_tokens: 32,
        messages: [{ role: 'user', content: '只回两个字：可用' }]
      }).then(function (j) {
        var got = relayText(j, tcfg.fmt).trim();
        if (out) {
          out.textContent = relayFinish(j, tcfg.fmt) === 'length'
            ? '✓ 通了 · 这次被截断（推理模型光思考就吃满 32 token），生成时记得把「最大 token」调到 8000 以上'
            : '✓ 通了 · 回：' + got.slice(0, 40);
        }
      }).catch(function (e) {
        if (out) out.textContent = '✘ ' + relayErrMsg(e);
      });
    } else if (act === 'api-clear') {
      localStorage.removeItem('hedgehog:relay');
      route();
      toast('已删掉配置');
    } else if (act === 'gitee-save') { // 续章同步令牌：存完先拉并集，再写回一次
      var gt2 = (($('giteeTok') || {}).value || '').trim();
      if (!gt2) {
        var go2 = $('apiTestOut');
        if (go2) go2.textContent = '先填 Gitee 令牌';
        return;
      }
      lsSet('hedgehog:gitee', gt2);
      API_OPEN = false;
      route();
      syncPush().then(function (r) {
        toast(r === 'ok' ? '✓ 续章同步已开 · 本机续章已写回' : '✓ 已存本机');
        route();
      }).catch(function (e) {
        toast('令牌已存，但写回失败：' + syncErrMsg(e));
      });
    } else if (act === 'gitee-clear') {
      localStorage.removeItem('hedgehog:gitee');
      route();
      toast('已删掉同步令牌 · 续章回到仅本机');
    } else if (act === 'read-import') { // 中文书导入：先出选文件，选完再确认语种
      IMP = { open: true, name: '', title: '', chapters: null, langs: IMP.langs || { en: 1, ja: 1, ko: 1 }, err: '' };
      route();
      var rfi = $('readImportFile');
      if (rfi) rfi.click();
    } else if (act === 'imp-lang') { // 目标语种开关
      var ilg = el.getAttribute('data-lang');
      IMP.langs = IMP.langs || {};
      IMP.langs[ilg] = IMP.langs[ilg] ? 0 : 1;
      route();
    } else if (act === 'imp-go') {
      impGo();
    } else if (act === 'imp-cancel') {
      IMP = { open: false, name: '', title: '', chapters: null, langs: IMP.langs || { en: 1, ja: 1, ko: 1 }, err: '' };
      route();
    } else if (act === 'tr-run') { // 继续翻译（断点续译）
      var trb = findBook(el.getAttribute('data-id'));
      if (trb) trRun(trb);
    } else if (act === 'imp-del') {
      var dbk = findBook(el.getAttribute('data-id'));
      if (!dbk || !confirm('删掉《' + dbk.title + '》？译文也会一起删')) return;
      ZHBOOKS = ZHBOOKS.filter(function (x) { return x.id !== dbk.id; });
      saveBooks().then(function () {
        location.hash = '#/daily/read';
        route();
        toast('已删除');
      });
    } else if (act === 'read-lang') { // 中文书切语种看译文
      lsSet('hedgehog:read-lang:' + el.getAttribute('data-id'), el.getAttribute('data-lang'));
      route();
      var rl1 = $('readCh1');
      if (rl1) rl1.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (act === 'news-lang') { // 新闻切语种
      lsSet('hedgehog:news-lang', el.getAttribute('data-lang'));
      route();
    } else if (act === 'news-say') { // 新闻：标题 + 导语连读
      var nl = newsLang();
      var ni = ((NEWS || {}).langs || {})[nl] || [];
      var nit = ni[parseInt(el.getAttribute('data-i'), 10) || 0];
      if (nit) readSay(nit.t + (nl === 'ja' ? '。' : '. ') + (nit.sum || ''), nl);
    } else if (act === 'recite-lang') { // 背诵切语种
      lsSet('hedgehog:recite-lang', el.getAttribute('data-lang'));
      route();
    } else if (act === 'recite-mode') { // 背范文：遮原文 / 首字母 / 全文
      lsSet('hedgehog:recite-mode', el.getAttribute('data-mode'));
      route();
    } else if (act === 'recite-say') {
      readSay(el.getAttribute('data-t') || '', el.getAttribute('data-lang') || reciteLang());
    } else if (act === 'recite-say-all') { // 听全文：各段连读
      var rce = reciteCard(el.getAttribute('data-id') || '');
      if (rce) {
        var rcl = rce.id.slice(0, 2);
        readSay(reciteSayAllText(rce.paras, rcl), READ_LANG_NAME[rcl] ? rcl : 'en');
      }
    } else if (act === 'recite-mark') { // 背下来了：记次数与日期
      reciteMark(el.getAttribute('data-id') || '');
    } else if (act === 'study-home') {
      session = null;
      route();
    } else if (act === 'minimap-go') { // 小地图点站回看（对错只记首次，见 recordStudy）
      if (!session) return;
      var mgi = parseInt(el.getAttribute('data-i'), 10);
      if (isNaN(mgi) || mgi < 0 || mgi >= session.queue.length) return;
      session.idx = mgi;
      // 重置该站进行中状态（与 advanceSession 相同的清理）
      session.spellChecked = false;
      session.spellOk = false;
      session.wmCompare = false;
      session.wmShot = null;
      session.shState = 'idle';
      session.cpStep = 0;
      session.cpListened = null;
      shDispose();
      route();
      window.scrollTo(0, 0);
    } else if (act === 'good' || act === 'blur') {
      recordStudy(act === 'good');
      advanceSession();
      route();
    } else if (act === 'cp-next') { // 复合模式：第一步→第二步
      if (!session) return;
      session.cpStep = (session.cpStep || 0) + 1;
      route();
    } else if (act === 'cp-check') { // 复合模式·读写键盘：检查只判对错，进站由 good/blur 一起判
      if (!session || session.spellChecked) return;
      var cpi = $('cpSpellInput');
      var cpx = IDX[session.queue[session.idx]];
      // 日用角内置词无词库词条：用词表数据（checkSpelling 只读 w/pron）
      var cw = cpx ? cpx.x : kw();
      session.spellOk = cw ? checkSpelling(cpi ? cpi.value : '', cw) : false;
      session.spellChecked = true;
      route();
    } else if (act === 'rw-pad') { // 复合模式·读写：切换键盘/手写板
      if (!session) return;
      session.rwPad = el.getAttribute('data-pad') === 'hw' ? 'hw' : 'kb';
      lsSet('hedgehog:rw-pad', session.rwPad);
      route();
    } else if (act === 'rw-done') { // 复合模式·读写手写板：写好比对（截图并排，不自动进站）
      if (!session) return;
      var rwc = $('rwCanvas');
      session.wmShot = rwc ? rwc.toDataURL('image/jpeg', 0.6) : null;
      session.wmCompare = true;
      route();
    } else if (act === 'rw-clear') {
      clearPad('rwCanvas');
    } else if (act === 'set-auto-next') { // 自动下一题秒数（0=关）
      autoNextSec = parseInt(el.getAttribute('data-sec'), 10) || 0;
      lsSet('hedgehog:auto-next', autoNextSec);
      route();
    } else if (act === 'sh-record') {
      shRecord();
    } else if (act === 'sh-stop') {
      shStop();
    } else if (act === 'sh-play') {
      shPlay();
    } else if (act === 'sh-again') {
      shDispose();
      if (session) { session.shState = 'idle'; route(); }
    } else if (act === 'pron-toggle') { // 发音评分开关（默认关）
      if (!pronOn() && !confirm('开启后识别发音需要联网：你说的音频会发送给 Google 服务器。\n只用于跟读打分，不保存。确定开启？')) return;
      setPron(!pronOn());
      route();
    } else if (act === 'save-sent') {
      var ta = $('sentInput');
      var sentMap = lsGet('hedgehog:sentences', {});
      if (ta && ta.value.trim()) sentMap[ref] = ta.value.trim();
      else delete sentMap[ref];
      lsSet('hedgehog:sentences', sentMap);
      var sh = $('sentHint');
      if (sh) sh.textContent = ta && ta.value.trim() ? '已保存到本机 ✓' : '已清空';
    } else if (act === 'export-data') {
      var dump = {};
      Object.keys(localStorage).forEach(function (k) {
        if (k === 'hedgehog:data') return; // 词库缓存不进进度导出
        if (k.indexOf('hedgehog:') === 0) dump[k] = lsGet(k, null);
      });
      var blob = new Blob([JSON.stringify({ v: 1, t: now(), data: dump })], {
        type: 'application/json',
      });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'hedgehog-progress-' + dateKey(new Date()) + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    } else if (act === 'import-data') {
      var fi = $('importFile');
      if (fi) {
        fi.value = '';
        fi.click();
      }
    } else if (act === 'refresh-words') {
      // 手动兜底：作废词库缓存回密码门，重输密码即拉最新词库
      idbDel('data').catch(function () {});
      try { localStorage.removeItem('hedgehog:data'); } catch (e) {}
      try { localStorage.removeItem('hedgehog:etag'); } catch (e2) {}
      if (typeof caches !== 'undefined') caches.delete('hedgehog-enc').catch(function () {});
      location.reload();
    } else if (act === 'cb-save') {
      var cv = $('cbCanvas');
      if (cv) {
        var off = document.createElement('canvas');
        off.width = 360;
        off.height = Math.round((cv.height * 360) / cv.width);
        off.getContext('2d').drawImage(cv, 0, 0, off.width, off.height);
        var url = off.toDataURL('image/jpeg', 0.55);
        var pics = lsGet('hedgehog:copybook', []);
        pics.push({ t: now(), img: url });
        while (pics.length > 20) pics.shift();
        try {
          lsSet('hedgehog:copybook', pics);
        } catch (err) {
          // 存储接近上限：挤掉更多旧图再试
          while (pics.length > 5) {
            pics.shift();
            try { lsSet('hedgehog:copybook', pics); break; } catch (e2) {}
          }
        }
        route();
      }
    } else if (act === 'cb-clear') {
      clearPad('cbCanvas');
    } else if (act === 'cb-del') {
      var pics2 = lsGet('hedgehog:copybook', []);
      pics2.splice(parseInt(el.getAttribute('data-i'), 10) || 0, 1);
      lsSet('hedgehog:copybook', pics2);
      route();
    }
  });

  // ---------- 启动 ----------
  function openApp() {
    document.body.classList.remove('booting'); // 缓存直进：全程不露密码门（批3）
    $('gate').hidden = true;
    $('app').hidden = false;
    if (!location.hash) location.hash = '#/home';
    route();
  }

  // 揭示密码门：无缓存/缓存过期才让密码门可见（启动比对期间 body.booting 隐藏它）
  function revealGate() {
    document.body.classList.remove('booting');
  }

  // 每轮站数设置（#4）：背词页输入框改完即生效并记住
  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'readImportFile') {
      impFile(e.target.files && e.target.files[0]);
      return;
    }
    if (e.target && e.target.id === 'examImportFile') {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var paper = JSON.parse(String(reader.result));
          var verr = validateExamPaper(paper);
          if (verr) { toast('导入失败：' + verr); return; }
          paper.id = 'p' + Date.now();
          paper.name = paper.name || String(file.name).replace(/\.json$/i, '');
          idbGet('exam-papers').then(function (list) {
            list = list || [];
            list.push(paper);
            return idbSet('exam-papers', list);
          }).then(function () {
            examPapers = null; route(); toast('已导入：' + paper.name);
          }).catch(function () { toast('保存失败'); });
        } catch (err2) { toast('JSON 解析失败'); }
      };
      reader.readAsText(file);
      e.target.value = '';
      return;
    }
    if (e.target && e.target.id === 'sizeInput') {
      var n = parseInt(e.target.value, 10);
      if (!isNaN(n)) {
        sessionSize = Math.max(5, Math.min(100, n));
        lsSet('hedgehog:session-size', sessionSize);
        route();
      }
    }
    if (e.target && e.target.id === 'quizSizeInput') { // 小测验题数（5~50，默认 10）
      var qn = parseInt(e.target.value, 10);
      if (!isNaN(qn)) {
        quizSize = Math.max(5, Math.min(50, qn));
        lsSet('hedgehog:quiz-size', quizSize);
        route();
      }
    }
  });

  $('gateForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var btn = $('gateBtn');
    var hint = $('gateHint');
    btn.disabled = true;
    hint.style.color = 'var(--mut)';
    hint.textContent = '下载词库中…';
    try {
      var data = await unlock(
        $('gatePassword').value,
        function (stage) {
          hint.textContent = stage === 'decrypt' ? '解密中…' : '下载词库中…';
        },
        function (got, total) {
          if (got < 0) return; // 缓存命中，无下载过程
          if (total > 0) hint.textContent = '下载词库中… ' + Math.min(100, Math.round((got * 100) / total)) + '%';
        }
      );
      if (!data || !data.lists || !data.lists.length) throw new Error('empty');
      setData(data);
      idbSet('data', data).catch(function () {});
      $('gatePassword').value = '';
      hint.textContent = '';
      openApp();
    } catch (err) {
      hint.style.color = 'var(--red)';
      if (err && err.friendly) {
        hint.textContent = err.message; // 浏览器过旧等明确提示
      } else if (err && err.net) {
        hint.textContent = '网络太慢或中断，请点重试';
        // 保留已输密码，方便直接重试
      } else {
        hint.textContent = '密码不对';
        $('gatePassword').select();
      }
    }
    btn.disabled = false;
  });

  window.addEventListener('hashchange', route);

  initPage();

  // 注册 service worker（安卓 Chrome 的 PWA 安装条件 + 壳离线）
  // updateViaCache:none —— sw 脚本本身不走 HTTP 缓存，版本更新秒级生效
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js?v=21', { updateViaCache: 'none' }).catch(function () {});
  }

  // 本机已解锁过则直接进入（数据存 IndexedDB：解锁一次本机永久记住）。
  // 更新守卫：启动时 HEAD 对比 words.enc.gz 的 ETag，词库更新过就作废缓存回密码门
  // （旧缓存没有 ETag 记录也视作过期，部署后各设备重输一次密码即拿新词库）。
  // 旧版 localStorage 缓存自动搬进 IDB 后删除；断网时跳过对比直接用缓存。
  (function bootFromCache() {
    // 兜底：HEAD 比对挂住（弱网）超过 4 秒，揭示密码门让用户能手动解锁，别困在空桌面
    var bootFallback = setTimeout(revealGate, 4000);
    function done() { clearTimeout(bootFallback); }
    function adopt(cd) {
      if (cd && cd.version >= 6 && cd.tables && cd.tables.length) {
        setData(cd);
        done();
        openApp();
        return true;
      }
      return false;
    }
    function evict() {
      idbDel('data').catch(function () {});
      try { localStorage.removeItem('hedgehog:data'); } catch (e) {}
      var hint = $('gateHint');
      if (hint) {
        hint.style.color = 'var(--mut)';
        hint.textContent = '词库已更新，请重新解锁';
      }
      done();
      revealGate(); // 缓存过期：该露密码门了
    }
    function loadCached() {
      return idbGet('data').then(function (cd) {
        if (adopt(cd)) return;
        // IDB 无有效缓存：看看 localStorage 里有没有旧版缓存，有就搬过来
        var legacy = null;
        try { legacy = localStorage.getItem('hedgehog:data'); } catch (e) {}
        if (legacy) {
          try { localStorage.removeItem('hedgehog:data'); } catch (e2) {}
          var lcd = JSON.parse(legacy);
          if (adopt(lcd)) return idbSet('data', lcd).catch(function () {});
        }
        if (cd) idbDel('data').catch(function () {});
        done();
        revealGate(); // 本机无缓存：露密码门
      }, function () {
        done();
        revealGate();
      });
    }
    fetch('data/words.enc.gz', { method: 'HEAD', cache: 'no-store' })
      .then(function (resp) {
        if (!resp.ok) throw new Error('head');
        var remote = resp.headers.get('ETag') || resp.headers.get('Last-Modified');
        if (!remote) return loadCached(); // 服务器没给指纹：无法比对，宁可不折腾
        var mine = null;
        try { mine = localStorage.getItem('hedgehog:etag'); } catch (e) {}
        if (mine && remote === mine) return loadCached();
        // 词库更新过（或旧缓存没有指纹）：作废缓存，要求重新解锁
        idbGet('data').then(function (cd) {
          if (cd || localStorage.getItem('hedgehog:data')) evict();
          else { done(); revealGate(); } // 没缓存也没指纹记录：直接露门
        }).catch(function () { done(); revealGate(); });
      })
      .catch(function () {
        // 断网/HEAD 失败：离线可用优先，直接用本地缓存
        loadCached();
      });
  })();

  // PWA 壳 + 词库缓存一起申请持久化存储，防止浏览器回收
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(function () {});
  }
})();
