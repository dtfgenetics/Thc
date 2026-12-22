"""Rehearse a Crossword-only cutover in disposable local storage."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory

ROUTE = Path('games/crossword')
LEGACY = Path('puzzles/current.json')
NEIGHBOR = Path('games/high-land/index.html')
PROVENANCE = 'preview-provenance.json'


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def snapshot(root):
    data = {}
    for item in sorted(root.rglob('*')):
        require(not item.is_symlink(), f'Unexpected link in rehearsal fixture: {item.name}')
        if item.is_file():
            data[item.relative_to(root).as_posix()] = hashlib.sha256(item.read_bytes()).hexdigest()
    return data


def write(target, content):
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content)


def outside_route(files):
    prefix = ROUTE.as_posix() + '/'
    return {name: digest for name, digest in files.items() if not name.startswith(prefix)}


def route_files(files):
    prefix = ROUTE.as_posix() + '/'
    return {name[len(prefix):]: digest for name, digest in files.items() if name.startswith(prefix)}


def rehearse(preview, expected_source):
    metadata = json.loads((preview / PROVENANCE).read_text(encoding='utf-8'))
    require(metadata.get('purpose') == 'build-only-crossword-preview', 'Only build-only Crossword previews can be rehearsed.')
    require(metadata.get('route') == '/games/crossword/', 'Expected the Crossword-only route.')
    require(metadata.get('revision') == expected_source, 'Unexpected pinned Crossword source.')
    expected_hashes = metadata.get('sha256ByRouteRelativeFile')
    require(isinstance(expected_hashes, dict) and expected_hashes, 'No reviewed-shaped preview manifest.')
    staged = snapshot(preview)
    require(outside_route(staged).keys() == {PROVENANCE}, 'Unexpected file outside the Crossword preview route.')
    require(route_files(staged) == expected_hashes, 'Staged Crossword files do not match preview hashes.')
    require('index.html' in expected_hashes and 'puzzles/current.json' in expected_hashes, 'Crossword entrypoint or current puzzle is missing.')
    current = json.loads((preview / ROUTE / 'puzzles/current.json').read_text(encoding='utf-8'))
    require(current.get('id') == metadata.get('currentPuzzle'), 'Current board does not match the preview provenance.')

    with TemporaryDirectory(prefix='crossword-cutover-rehearsal-') as td:
        root = Path(td)
        public = root / 'fixture-public'
        old_route = root / 'fixture-backup'
        candidate = root / 'fixture-next'
        rejected = root / 'fixture-rejected'
        live_route = public / ROUTE
        write(public / LEGACY, b'{"id":"legacy-fixture"}\n')
        write(public / NEIGHBOR, b'<!doctype html><title>Neighbor fixture</title>\n')
        write(live_route / 'index.html', b'<!doctype html><title>Previous Crossword fixture</title>\n')
        write(live_route / 'assets/retired-fixture.js', b'/* incumbent only */\n')
        before = snapshot(public)
        shutil.copytree(preview / ROUTE, candidate)
        require(snapshot(candidate) == expected_hashes, 'Candidate copy changed before the route swap.')

        live_route.rename(old_route)
        candidate.rename(live_route)
        cutover = snapshot(public)
        require(route_files(cutover) == expected_hashes, 'Rehearsed route does not exactly match the candidate.')
        require(outside_route(cutover) == outside_route(before), 'Rehearsed cutover touched another site path.')

        live_route.rename(rejected)
        old_route.rename(live_route)
        require(snapshot(public) == before, 'Rehearsed rollback did not restore the original fixture bytes.')

    return {
        'purpose': 'local-crossword-cutover-rehearsal-only',
        'productionChanges': False,
        'route': '/games/crossword/',
        'sourceRevision': expected_source,
        'candidateFilesVerified': len(expected_hashes),
        'currentPuzzle': current['id'],
        'unchangedFixturePaths': ['/' + LEGACY.as_posix(), '/' + NEIGHBOR.as_posix()],
        'fixtureRollbackRestored': True,
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('preview', type=Path)
    parser.add_argument('source_revision')
    args = parser.parse_args()
    print(json.dumps(rehearse(args.preview, args.source_revision), indent=2))
