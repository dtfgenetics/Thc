"""Structural regression for the canonical WordPress Journal and Blog pages.

No WordPress connection, account, browser or publication is required.
"""
from html.parser import HTMLParser
from pathlib import Path
import unittest


class EditorialPage(HTMLParser):
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input",
            "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.links = []
        self.ids = []
        self.label_refs = []
        self.details = []
        self.summaries = 0
        self.h1 = 0
        self.feed(source)
        self.close()
        if self.stack:
            raise AssertionError(f"Unclosed elements: {self.stack}")

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        ancestors = [item[0] for item in self.stack]
        if tag == "a":
            self.links.append((attrs.get("href"), "nav" in ancestors, "details" in ancestors))
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if "aria-labelledby" in attrs:
            self.label_refs.extend(attrs["aria-labelledby"].split())
        if tag == "details":
            self.details.append(attrs)
        if tag == "summary":
            if not ancestors or ancestors[-1] != "details":
                raise AssertionError("Summary must be a direct details child")
            self.summaries += 1
        if tag == "h1":
            self.h1 += 1
        if tag not in self.VOID:
            self.stack.append((tag, attrs))

    def handle_endtag(self, tag):
        if not self.stack or self.stack[-1][0] != tag:
            raise AssertionError(f"Unexpected closing tag {tag}: {self.stack}")
        self.stack.pop()


class EditorialUsability(unittest.TestCase):
    def check_page(self, slug, expected, markers):
        source = Path(f"site/wordpress/pages/{slug}.html").read_text(encoding="utf-8")
        page = EditorialPage(source)
        self.assertEqual(page.h1, 1)
        self.assertEqual(len(page.ids), len(set(page.ids)))
        self.assertTrue(set(page.label_refs) <= set(page.ids))
        self.assertEqual(len(page.details), 1)
        self.assertEqual(page.summaries, 1)
        self.assertNotIn("open", page.details[0])
        self.assertEqual([href for href, _, _ in page.links], expected)
        self.assertTrue(all(in_nav and not in_details for _, in_nav, in_details in page.links))
        self.assertIn("min-height:64px", source)
        self.assertIn("min-height:48px", source)
        self.assertIn(":focus-visible", source)
        self.assertIn("grid-template-columns:minmax(0,1fr)", source)
        self.assertNotIn("<script", source.lower())
        for marker in markers:
            self.assertIn(marker, source)

    def test_journal(self):
        self.check_page("journal",
                        ["/seeds/", "/learn/", "/courses/", "/tools/", "/games/",
                         "/community/", "/learn/sources/"],
                        ['data-dtf-layout="journal-v1"', "DTF Journal",
                         "A changelog, not a duplicate library."])

    def test_blog(self):
        self.check_page("blog",
                        ["/learn/", "/seeds/", "/tools/", "/games/", "/projects/",
                         "/community/", "/gallery/", "/contact/"],
                        ["DTF Field Notes &amp; Updates",
                         "Follow what we are learning, building, and releasing.",
                         "Game Hub"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
