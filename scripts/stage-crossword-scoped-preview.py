"""Stage and verify a build-only Crossword payload, never publish it."""
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys

ROUTE = '/games/crossword/'
DAY = re.compile(r'\d{4}-\d{2}-\d{2}')
WEEK = re.compile(r'\d{4}-W\d{2}')

ASSET = re.compile(r'assets/[A-Za-z0-9._-]+\.(?:css|js)')
EXPORT = re.compile(r'puzzles/(?:\d{4}-W\d{2}|daily/\d{4}-\d{2}-\d{2})\.(?:json|ipuz\.json|exolve\.txt)')
INDEX_FILES = {'index.html', 'puzzles/current.json', 'puzzles/index.json',
               'puzzles/daily/current.json', 'puzzles/daily/index.json'}


def require(condition, message):
    if not condition:
        raise SystemExit(message)


class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts = []
        self.styles = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'script' and attrs.get('src'):
            self.scripts.append(attrs['src'])
        if tag == 'link' and attrs.get('rel') == 'stylesheet':
            self.styles.append(attrs.get('href', ''))


def stage(dist, output, revision):
    require(re.fullmatch(r'[0-9a-f]{40}', revision), 'Expected an exact source revision.')
    require(dist.is_dir() and not output.exists(), 'Expected a build directory and a new output directory.')
    files = {}
    for path in sorted(dist.rglob('*')):
        require(not path.is_symlink(), f'Unexpected link in build: {path}')
        if path.is_dir():
            continue
        require(path.is_file(), f'Unexpected build entry: {path}')
        relative = path.relative_to(dist)
        content = path.read_bytes()
        if relative.as_posix() == 'puzzles/daily/.gitkeep' and not content.strip():
            continue
        require(not any(part.startswith('.') for part in relative.parts),
                f'Unexpected dotfile in preview: {relative}')
        rel = relative.as_posix()
        require(rel in INDEX_FILES or ASSET.fullmatch(rel) or EXPORT.fullmatch(rel),
                f'Unexpected scoped build file: {rel}')
        files[rel] = content

    def content(name):
        require(name in files, f'Missing scoped build file: {name}')
        return files[name].decode('utf-8')

    html = Assets()
    html.feed(content('index.html'))
    require(html.scripts and html.styles, 'Missing local JS or stylesheet.')
    prefix = ROUTE + 'assets/'
    for ref in html.scripts + html.styles:
        require(ref.startswith(prefix), f'Runtime asset is not scoped: {ref}')
        content(ref[len(ROUTE):])
    require(any(ROUTE + 'puzzles' in content(ref[len(ROUTE):]) for ref in html.scripts),
            'Expected opt-in scoped player; refusing ordinary site-root build.')

    current = json.loads(content('puzzles/current.json'))
    rows = json.loads(content('puzzles/index.json'))['puzzles']
    indexed = set()
    for row in rows:
        puzzle = row['id']
        require(puzzle not in indexed and (DAY.fullmatch(puzzle) or WEEK.fullmatch(puzzle)),
                f'Duplicate or invalid puzzle ID: {puzzle}')
        indexed.add(puzzle)
        base = 'puzzles/' + ('daily/' if DAY.fullmatch(puzzle) else '') + puzzle
        require(json.loads(content(base + '.json'))['id'] == puzzle, f'Puzzle identity mismatch: {puzzle}')
        content(base + '.ipuz.json')
        content(base + '.exolve.txt')
    current_id = current['id']
    require(current_id in indexed, 'Current puzzle missing from archive index.')
    current_daily = DAY.fullmatch(current_id)
    archive_current = 'puzzles/' + ('daily/' if current_daily else '') + current_id + '.json'
    require(current == json.loads(content(archive_current)),
            'Current puzzle differs from the indexed archive puzzle.')
    if current_daily:
        require(current == json.loads(content('puzzles/daily/current.json')),
                'Daily current puzzle differs from the selected current puzzle.')

    staged = output / ROUTE.strip('/')
    for name, payload in files.items():
        target = staged / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(payload)
    (output / 'preview-provenance.json').write_text(json.dumps({
        'purpose': 'build-only-crossword-preview',
        'revision': revision,
        'route': ROUTE,
        'currentPuzzle': current['id'],
        'puzzleCount': len(indexed),
        'sha256ByRouteRelativeFile': {name: hashlib.sha256(payload).hexdigest()
                                      for name, payload in files.items()},
    }, indent=2, sort_keys=True) + '\n')
    print(f'Verified {len(files)} route files, {len(indexed)} puzzles, current {current["id"]}.')


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit('usage: stage-crossword-scoped-preview.py BUILD_DIR OUTPUT_DIR SOURCE_SHA')
    stage(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3])
