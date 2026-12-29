import unittest
from scripts.rss import parse_feed


class PublisherTest(unittest.TestCase):
    def test_doi_and_date(self):
        feed = b"""<rss xmlns:dc="urn:dc"><channel><item>
            <title>News &amp; AI</title><dc:creator>Xu Li</dc:creator>
            <link>https://example.org/doi/full/10.1111/TEST?src=rss</link>
            <pubDate>Fri, 25 Dec 2026 12:00:00 GMT</pubDate></item>
            <item><title>old</title><dc:date>2020-01-01</dc:date></item>
            </channel></rss>"""
        rows = parse_feed(feed, "2026-12-01", "2026-12-28")
        self.assertEqual(len(rows["articles"]), 1)
        item = rows["articles"][0]
        self.assertEqual(item["id"], "10.1111/test")
        self.assertEqual(item["authors"], ["Xu Li"])
        self.assertEqual(item["title"], "News & AI")

    def test_no_silent_empty_feed_on_bad_markup(self):
        with self.assertRaises(ValueError):
            parse_feed(b"<html/>", "2026-12-01", "2026-12-28")
        rows = parse_feed(b"<rss><item><title>No date</title></item></rss>", "2026-12-01", "2026-12-28")
        self.assertIn("error", rows)
