#!/usr/bin/env python3
"""Focused regression fixtures for placement license and provenance matching."""
import importlib.util
from pathlib import Path
import unittest

path = Path(__file__).with_name("persist-encyclopedia-open-reference-assets.py")
spec = importlib.util.spec_from_file_location("placement", path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class MatchTests(unittest.TestCase):
    def setUp(self):
        self.asset = dict(id="THC-ENC-017-FIG01", source="https://commons.wikimedia.org/wiki/File:Example.jpg", credit="Author", caption="Caption", alt="Alt", placement="after coreScience paragraph 1", license="Public domain")
        self.fig = dict(self.asset)

    def test_author_dedication(self):
        self.fig["license"] = "Public domain (author dedication)"
        module.assert_placement_match(self.asset, self.fig)

    def test_cc0_url(self):
        self.asset["license"] = "CC0"
        self.fig["license"] = "https://creativecommons.org/publicdomain/zero/1.0/"
        module.assert_placement_match(self.asset, self.fig)

    def test_different_license_rejected(self):
        self.fig["license"] = "CC BY 4.0"
        with self.assertRaises(ValueError):
            module.assert_placement_match(self.asset, self.fig)

    def test_unapproved_license_rejected(self):
        self.fig["license"] = self.asset["license"] = "CC BY-NC 4.0"
        with self.assertRaises(ValueError):
            module.assert_placement_match(self.asset, self.fig)

    def test_credit_mismatch_rejected(self):
        self.fig["credit"] = "Other author"
        with self.assertRaises(ValueError):
            module.assert_placement_match(self.asset, self.fig)

    def test_placement_mismatch_rejected(self):
        self.fig["placement"] = "after coreScience paragraph 3"
        with self.assertRaises(ValueError):
            module.assert_placement_match(self.asset, self.fig)

if __name__ == "__main__":
    unittest.main()
