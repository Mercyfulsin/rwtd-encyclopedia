#!/usr/bin/env python3
"""Copy referenced release art from Unity sprites into the Codex."""
import argparse
import csv
import json
from pathlib import Path
import re

import UnityPy

SITE = Path(__file__).resolve().parents[1]


def export(root):
    changelog = json.loads((SITE / 'data/changelog.json').read_text())
    for build, artwork in changelog.get('artwork', {}).items():
        if not re.fullmatch(r'\d+\.\d+\.\d+(?:[.-][A-Za-z0-9]+)*', build):
            raise ValueError(f'Invalid artwork build {build}')
        archive = root / 'analysis' / build / 'full-export'
        wanted = set(artwork.values())
        entries = {path: [] for path in wanted}
        with (archive / 'addressables.csv').open(encoding='utf-8-sig', newline='') as stream:
            for row in csv.DictReader(stream):
                if row['asset_path'] in wanted and row['target_file']:
                    entries[row['asset_path']].append(row)
        def bundle_path(row):
            return str(archive / 'apk' / row['bundle'].removeprefix('unity/'))

        files = sorted({bundle_path(row) for rows in entries.values() for row in rows})
        env = UnityPy.load(str(root / 'extracted' / build / 'assets/data.unity3d'), *files)
        directory = SITE / 'assets' / f'changelog-{build}'
        directory.mkdir(parents=True, exist_ok=True)
        for name, asset in artwork.items():
            if not re.fullmatch(r'[a-z0-9-]+', name):
                raise ValueError(f'Invalid artwork name {name}')
            candidates = {}
            for row in entries[asset]:
                target, id = Path(row['target_file']).name, int(row['path_id'])
                bundle = bundle_path(row)
                reader = env.files[bundle].files[target].objects.get(id)
                if reader and reader.type.name in ('Sprite', 'Texture2D'):
                    candidates[(bundle, target, id)] = reader
            best = [obj for obj in candidates.values() if obj.type.name == 'Sprite'] or list(candidates.values())
            if len(best) != 1:
                raise ValueError(f'Expected a unique Sprite or Texture2D for {asset}, found {len(best)}')
            image = best[0].read().image.convert('RGBA')
            image.thumbnail((1150, 640))
            image.save(directory / f'{name}.webp', 'WEBP', quality=88, method=5)
            print(f'{build}/{name} · {image.width} × {image.height}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', nargs='?', type=Path, default=SITE.parent)
    export(parser.parse_args().root.resolve())
