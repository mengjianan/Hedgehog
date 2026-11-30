"""抓三语新闻前 10 条（含娱乐）→ data/news.json。

源是在国内实测可达的；BBC / NYT / NHK / Guardian 全部连接重置，别加回来。
只用标准库。用法：python scripts/fetch_news.py [--selftest]
"""
import email.utils
import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
OUT = Path(__file__).resolve().parent.parent / "data" / "news.json"
NEWS_N, ENT_N, MAX_HOURS = 7, 3, 48
PER_SRC_NEWS, PER_SRC_ENT = 3, 3

SOURCES = {  # (来源, 地址, 标签)
    "en": {
        "news": [("NPR", "https://feeds.npr.org/1001/rss.xml", ""),
                 ("France24", "https://www.france24.com/en/rss", "")],
        "ent": [("Variety", "https://variety.com/feed/", "娱乐"),
                ("Hollywood Reporter", "https://www.hollywoodreporter.com/feed/", "娱乐"),
                ("Billboard", "https://www.billboard.com/feed/", "娱乐")],
    },
    "ja": {
        # 朝日/産経/時事/NHK 从这个网络握手超时，只用 Yahoo 与 マイナビ
        "news": [("Yahoo!ニュース", "https://news.yahoo.co.jp/rss/topics/top-picks.xml", ""),
                 ("Yahoo!ニュース", "https://news.yahoo.co.jp/rss/topics/world.xml", ""),
                 ("マイナビニュース", "https://news.mynavi.jp/rss/index.rdf", "")],
        "ent": [("Yahoo!ニュース", "https://news.yahoo.co.jp/rss/topics/entertainment.xml", "芸能")],
    },
    "ko": {
        "news": [("연합뉴스", "https://www.yna.co.kr/rss/news.xml", "")],
        "ent": [("연합뉴스", "https://www.yna.co.kr/rss/entertainment.xml", "연예"),
                ("연합뉴스", "https://www.yna.co.kr/rss/sports.xml", "스포츠")],
    },
}


def text(el, *names):
    for n in names:
        c = el.find(n)
        if c is not None and (c.text or "").strip():
            return re.sub(r"\s+", " ", c.text).strip()
    return ""


def clean(raw):
    s = re.sub(r"<[^>]+>", " ", html.unescape(raw or ""))
    s = re.sub(r"\s+", " ", s).strip()
    return s[:80]


def fetch(url):
    last = None
    for _ in range(3):  # 日文源 TLS 握手时常抽风，重试两次就够
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=15) as r:
                return r.read()
        except Exception as e:
            last = e
    raise last


def parse(raw, src, tag):
    root = ET.fromstring(raw)
    now = datetime.now(timezone.utc)
    out = []
    for it in root.iter("item"):
        title = text(it, "title")
        link = text(it, "link") or it.get("{http://www.w3.org/1999/02/22-rdf-syntax-ns#}about", "")
        if not title or not link:
            continue
        pub = text(it, "pubDate", "date", "{http://purl.org/dc/elements/1.1/}date")
        iso = ""
        try:
            dt = email.utils.parsedate_to_datetime(pub) or datetime.fromisoformat(pub)
            dt = dt.astimezone(timezone.utc)
            if now - dt > timedelta(hours=MAX_HOURS):
                continue
            iso = dt.strftime("%Y-%m-%dT%H:%MZ")
        except Exception:
            pass
        item = {"t": html.unescape(title), "src": src, "url": link,
                "sum": clean(text(it, "description", "encoded")), "pub": iso}
        if tag:
            item["tag"] = tag
        out.append(item)
    return out


def take(group, n, per_src, seen=None):
    picked = []
    seen = set() if seen is None else seen
    for item in group:
        k = item["t"].lower()[:40]
        if k in seen:
            continue
        counts = {}
        for p in picked:
            counts[p["src"]] = counts.get(p["src"], 0) + 1
        if counts.get(item["src"], 0) >= per_src:
            continue
        seen.add(k)
        picked.append(item)
        if len(picked) >= n:
            break
    return picked


def lang_block(lang):
    cfg = SOURCES[lang]
    errs = []
    news, ent = [], []
    for src, url, tag in cfg["news"]:
        try:
            news += parse(fetch(url), src, "")
        except Exception as e:
            errs.append("%s %s: %s" % (lang, src, e))
    for src, url, tag in cfg["ent"]:
        try:
            ent += parse(fetch(url), src, tag)
        except Exception as e:
            errs.append("%s %s: %s" % (lang, src, e))
    news.sort(key=lambda x: x["pub"], reverse=True)
    ent.sort(key=lambda x: x["pub"], reverse=True)
    seen = set()  # 主要与艺能会撞同一条，两个分组共用一份
    items = take(news, NEWS_N, PER_SRC_NEWS, seen) + take(ent, ENT_N, PER_SRC_ENT, seen)
    if len(items) < 10:  # 一头不够就另一头补
        items += take(news + ent, 10 - len(items), 99, seen)
    return items, errs


def main():
    data = {"updated": datetime.now().strftime("%Y-%m-%d"),
            "note": "scripts/fetch_news.py 生成 · 三语各前 10 条",
            "langs": {}}
    errs = []
    for lang in ("en", "ja", "ko"):
        data["langs"][lang], e = lang_block(lang)
        errs += e
        print("%s: %d 条" % (lang, len(data["langs"][lang])))
    for e in errs:
        print("ERR", e)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print("→", OUT)
    return 0 if all(data["langs"].values()) else 1


SAMPLE = """<rss><channel><item><title>A &amp; B 标题 &lt;x&gt;</title>
<link>https://e/1</link><description>&lt;p&gt;导语 &lt;b&gt;正文&lt;/b&gt; 很长</description>
<pubDate>%s</pubDate></item></channel></rss>"""


def selftest():
    now = email.utils.format_datetime(datetime.now(timezone.utc))
    old = email.utils.format_datetime(datetime.now(timezone.utc) - timedelta(days=5))
    got = parse(SAMPLE % now, "S", "娱乐")
    assert len(got) == 1, got
    assert got[0]["t"] == "A & B 标题 <x>", got[0]["t"]
    assert "<" not in got[0]["sum"] and "导语" in got[0]["sum"], got[0]["sum"]
    assert got[0]["tag"] == "娱乐" and got[0]["pub"].endswith("Z")
    assert parse(SAMPLE % old, "S", "") == [], "旧闻该被 48 小时过滤掉"
    assert len(clean("x" * 200)) == 80
    print("SELFTEST_OK")


if __name__ == "__main__":
    selftest() if "--selftest" in sys.argv else sys.exit(main())
