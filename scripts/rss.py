"""Supplementary publisher feeds. Only public metadata with a DOI and date is retained."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from email.utils import parsedate_to_datetime
from html import unescape
import json
import re
import sys
from urllib.parse import unquote
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

FEEDS = {
    "JoC": "https://academic.oup.com/rss/site_6088/3963.xml",
    "JCMC": "https://academic.oup.com/rss/site_6096/3967.xml",
    "PolComm": "https://www.tandfonline.com/feed/rss/upcp20",
    "DJ": "https://www.tandfonline.com/feed/rss/rdij20",
    "ICS": "https://www.tandfonline.com/feed/rss/rics20",
    "NMS": "https://journals.sagepub.com/action/showFeed?jc=nmsa&type=etoc&feed=rss",
    "IJPP": "https://journals.sagepub.com/action/showFeed?jc=hij&type=etoc&feed=rss",
    "SM+S": "https://journals.sagepub.com/action/showFeed?jc=sms&type=etoc&feed=rss",
}


def tag(node):
    return node.tag.rsplit("}", 1)[-1].lower()


def read_date(value):
    try:
        return date.fromisoformat(value[:10]).isoformat()
    except ValueError:
        return parsedate_to_datetime(value).date().isoformat()


def parse_feed(xml, start, end):
    if b"<!ENTITY" in xml or len(xml) > 4000000:
        raise ValueError("Unsupported feed")
    root = ET.fromstring(xml)
    if tag(root) not in ("rss", "rdf", "feed"):
        raise ValueError("No RSS feed")
    found, missed = {}, 0
    for entry in root.iter():
        if tag(entry) not in ("item", "entry"):
            continue
        fields = {}
        for node in entry:
            text = "".join(node.itertext()).strip() or node.get("href", "")
            if text:
                fields.setdefault(tag(node), []).append(text)

        def first(*keys):
            return next((fields[k][0] for k in keys if k in fields), "")

        try:
            day = read_date(first("publicationdate", "date", "published", "pubdate"))
        except (ValueError, TypeError, OverflowError):
            missed += 1
            continue
        if not start <= day <= end:
            continue
        refs = " ".join(first(k) for k in ("doi", "identifier", "guid", "id", "link"))
        match = re.search(r"10\.\d{4,9}/[^\s?#<>]+", unquote(refs), re.I)
        title = re.sub(r"<[^>]+>", "", unescape(first("title"))).strip()
        if not match or not title:
            missed += 1
            continue
        doi = match.group(0).lower()
        found[doi] = dict(id=doi, doi=doi, publication_date=day, title=title,
                          authors=fields.get("creator") or fields.get("author") or [])
    result = {"articles": list(found.values())}
    if missed:
        result["error"] = f"{missed} entries lacked a usable date, DOI or title"
    return result


def fetch_feed(pair):
    key, url = pair
    try:
        req = Request(url, headers={"User-Agent": "ScholarWire/1.0 (+https://jcm-scholar-wire.vercel.app/)"})
        with urlopen(req, timeout=12) as response:
            result = parse_feed(response.read(4000001), sys.argv[1], sys.argv[2])
    except Exception as error:
        result = {"articles": [], "error": f"HTTP {error.code}" if hasattr(error, "code") else "Feed unavailable"}
    return key, result


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=2) as pool:
        print(json.dumps(dict(pool.map(fetch_feed, FEEDS.items()))))
