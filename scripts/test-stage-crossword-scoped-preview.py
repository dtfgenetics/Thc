import hashlib
import json
from pathlib import Path
import runpy
import tempfile
import unittest

stage = runpy.run_path(str(Path(__file__).with_name('stage-crossword-scoped-preview.py')))['stage']
REVISION = '1' * 40
PUZZLE = '2026-12-20'


class PreviewTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dist = Path(self.tmp.name) / 'dist'
        self.output = Path(self.tmp.name) / 'preview'
        doc = json.dumps({'id': PUZZLE, 'grid': [['S']]})
        self.write('index.html', '<link rel="stylesheet" href="/games/crossword/assets/index-a.css"><script src="/games/crossword/assets/index-b.js"></script>')
        self.write('assets/index-a.css', 'body {}')
        self.write('assets/index-b.js', 'const puzzlePath = "/games/crossword/puzzles"')
        self.write('puzzles/index.json', json.dumps({'puzzles': [{'id': PUZZLE}]}))
        self.write('puzzles/current.json', doc)
        self.write('puzzles/daily/current.json', doc)
        self.write(f'puzzles/daily/{PUZZLE}.json', doc)
        self.write(f'puzzles/daily/{PUZZLE}.ipuz.json', '{}')
        self.write(f'puzzles/daily/{PUZZLE}.exolve.txt', 'export')
        self.write('puzzles/daily/.gitkeep', '')

    def write(self, name, content):
        path = self.dist / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding='utf-8')

    def reject(self, message):
        with self.assertRaisesRegex(SystemExit, message):
            stage(self.dist, self.output, REVISION)
        self.assertFalse(self.output.exists())

    def test_matching_current_preview_and_every_staged_hash(self):
        stage(self.dist, self.output, REVISION)
        doc = json.loads((self.output / 'preview-provenance.json').read_text())
        root = self.output / 'games/crossword'
        actual = {p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                  for p in root.rglob('*') if p.is_file()}
        self.assertEqual(actual, doc['sha256ByRouteRelativeFile'])
        self.assertEqual(len(actual), 9)
        self.assertEqual(doc['currentPuzzle'], PUZZLE)

    def test_stale_current_payload_with_same_id(self):
        self.write('puzzles/current.json', json.dumps({'id': PUZZLE, 'grid': [['T']]}))
        self.reject('Current puzzle differs')

    def test_stale_daily_current_payload_with_same_id(self):
        self.write('puzzles/daily/current.json', json.dumps({'id': PUZZLE, 'grid': [['T']]}))
        self.reject('Daily current puzzle differs')

    def test_unrelated_build_output(self):
        self.write('build-notes.txt', 'local-only output')
        self.reject('Unexpected scoped build file')

    def test_unrelated_puzzle_output(self):
        self.write('puzzles/report.json', '{}')
        self.reject('Unexpected scoped build file')

    def test_missing_current_export(self):
        (self.dist / f'puzzles/daily/{PUZZLE}.exolve.txt').unlink()
        self.reject('Missing scoped build file')


if __name__ == '__main__':
    unittest.main()
