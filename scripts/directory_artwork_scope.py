"""Exact, manifest-driven public artwork scope; never grants a directory prefix."""
from __future__ import annotations

import json
from pathlib import Path
import re


def directory_artwork_paths(repo_root: Path, staged_root: Path | None = None) -> list[str]:
    manifest = json.loads((repo_root / 'data/directory-artwork.json').read_text())
    if not isinstance(manifest, dict) or not manifest:
        raise ValueError('Directory artwork manifest is empty or malformed')
    paths = []
    for key, path in manifest.items():
        if not re.fullmatch(r'[a-z0-9-]+', key) or path != f'/directory-artwork/{key}.webp':
            raise ValueError(f'Unsafe directory artwork entry: {key}')
        relative = path[1:]
        source = repo_root / 'site/public-route-patch' / relative
        if not source.is_file() or source.is_symlink():
            raise ValueError(f'Missing or non-regular directory artwork: {relative}')
        data = source.read_bytes()
        if len(data) < 16 or data[:4] != b'RIFF' or data[8:12] != b'WEBP' or int.from_bytes(data[4:8], 'little') + 8 != len(data):
            raise ValueError(f'Invalid WebP artwork: {relative}')
        if staged_root is not None:
            staged = staged_root / relative
            if not staged.is_file() or staged.is_symlink() or staged.read_bytes() != data:
                raise ValueError(f'Staged artwork differs from repository: {relative}')
        paths.append(relative)
    if len(set(paths)) != len(paths):
        raise ValueError('Duplicate directory artwork paths')
    return sorted(paths)


def extend_bridge_artwork_scope(payload: bytes, repo_root: Path) -> bytes:
    paths = directory_artwork_paths(repo_root)
    for variable in ('targets', 'required', 'exact_files'):
        anchor = f'${variable} = ['.encode()
        if payload.count(anchor) != 1:
            raise ValueError(f'Expected exactly one bridge {variable} allowlist anchor')
        addition = ''.join(f"'{path}'," for path in paths).encode()
        if variable != 'exact_files':
            addition = b'\n        ' + addition
        payload = payload.replace(anchor, anchor + addition, 1)
    return payload
