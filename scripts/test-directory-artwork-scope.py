from pathlib import Path
import shutil
import tempfile
import unittest

from directory_artwork_scope import directory_artwork_paths, extend_bridge_artwork_scope

ROOT = Path(__file__).resolve().parents[1]


class DirectoryArtworkScope(unittest.TestCase):
    def test_manifest_is_exact_and_not_a_prefix(self):
        paths = directory_artwork_paths(ROOT)
        self.assertGreaterEqual(len(paths), 31)
        payload = b"$targets = [\n    ];\n$required = [\n    ];\n$exact_files = [];"
        expanded = extend_bridge_artwork_scope(payload, ROOT)
        for path in paths:
            self.assertEqual(expanded.count(path.encode()), 3)
        self.assertNotIn(b"'directory-artwork/'", expanded)
        with self.assertRaises(ValueError):
            extend_bridge_artwork_scope(b'$targets = []', ROOT)

    def test_staged_images_must_match_repository(self):
        paths = directory_artwork_paths(ROOT)
        with tempfile.TemporaryDirectory() as temp:
            staged = Path(temp)
            shutil.copytree(ROOT / 'site/public-route-patch/directory-artwork', staged / 'directory-artwork')
            self.assertEqual(directory_artwork_paths(ROOT, staged), paths)
            (staged / paths[0]).write_bytes(b'wrong')
            with self.assertRaisesRegex(ValueError, 'differs'):
                directory_artwork_paths(ROOT, staged)


if __name__ == '__main__':
    unittest.main()
