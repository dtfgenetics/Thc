import hashlib
import json
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
import unittest

rehearse = runpy.run_path(str(Path(__file__).with_name('rehearse-crossword-scoped-cutover.py')))['rehearse']
REVISION = '1' * 40


class CutoverRehearsal(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.route = self.root / 'games/crossword'
        (self.route / 'puzzles').mkdir(parents=True)
        payload = {'index.html': b'<html></html>', 'puzzles/current.json': b'{"id":"fixture-puzzle"}'}
        for name, value in payload.items():
            (self.route / name).write_bytes(value)
        metadata = {
            'purpose': 'build-only-crossword-preview',
            'revision': REVISION,
            'route': '/games/crossword/',
            'currentPuzzle': 'fixture-puzzle',
            'sha256ByRouteRelativeFile': {name: hashlib.sha256(value).hexdigest() for name, value in payload.items()},
        }
        (self.root / 'preview-provenance.json').write_text(json.dumps(metadata))

    def test_isolated_cutover_and_byte_exact_rollback(self):
        result = rehearse(self.root, REVISION)
        self.assertTrue(result['fixtureRollbackRestored'])
        self.assertFalse(result['productionChanges'])
        self.assertEqual(result['candidateFilesVerified'], 2)
        self.assertIn('/puzzles/current.json', result['unchangedFixturePaths'])

    def test_rejects_a_changed_candidate_before_swap(self):
        (self.route / 'index.html').write_text('stale file')
        with self.assertRaisesRegex(ValueError, 'do not match preview hashes'):
            rehearse(self.root, REVISION)

    def test_rejects_crossword_preview_with_unrelated_output(self):
        (self.root / 'unrelated-preview.txt').write_text('not in Crossword')
        with self.assertRaisesRegex(ValueError, 'outside the Crossword preview route'):
            rehearse(self.root, REVISION)

    def test_rejects_another_source_revision(self):
        with self.assertRaisesRegex(ValueError, 'Unexpected pinned Crossword source'):
            rehearse(self.root, '2' * 40)


if __name__ == '__main__':
    unittest.main()
