#!/usr/bin/env python3
"""Validate the changelog and package the public GitHub Pages site."""
import argparse
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from urllib.parse import urlsplit
from zipfile import ZIP_DEFLATED, ZipFile

SITE = Path(__file__).resolve().parents[1]
STATIC = ('.nojekyll', 'README.md', 'index.html', 'styles.css', 'app.js', 'ability-values.mjs',
          'changelog.html', 'changelog.js', 'data/catalog.json', 'data/walking-sprites.json',
          'data/changelog.json', 'tools/export_catalog.py', 'tools/export_walking_sprites.py',
          'tools/package_site.py', 'tools/export_changelog_art.py')


def text(value):
    return isinstance(value, str) and bool(value.strip())


def validate_changelog():
    changelog = json.loads((SITE / 'data/changelog.json').read_text())
    releases = changelog['releases']
    artwork = changelog.get('artwork', {})
    versions, codes = set(), set()
    for release in releases:
        version, code = release['version'], release['versionCode']
        for key in ('version', 'baseline'):
            if not re.fullmatch(r'\d+\.\d+\.\d+(?:[.-][A-Za-z0-9]+)*', release[key]):
                raise ValueError(f'Invalid version in {key}: {release[key]}')
        if (type(code) is not int or code <= 0 or version in versions or code in codes
                or version == release['baseline'] or not text(release['summary'])):
            raise ValueError(f'Invalid or duplicate changelog release {version}')
        versions.add(version)
        codes.add(code)
        if not release['sections'] or not release['evidence'] or not all(map(text, release['evidence'])):
            raise ValueError(f'Missing changelog sections or evidence for {version}')
        def check_image(image):
            if (not isinstance(image, str) or not re.fullmatch(r'[a-z0-9-]+', image)
                    or image not in artwork.get(version, {})
                    or not (SITE / 'assets' / f'changelog-{version}' / f'{image}.webp').is_file()):
                raise ValueError(f'Missing changelog artwork {version}/{image}')

        if hero := release.get('hero'):
            check_image(hero.get('image'))
            if not text(hero.get('alt')):
                raise ValueError(f'Missing changelog banner description for {version}')
        for source in release.get('sources', []):
            url = urlsplit(source['url'])
            if url.scheme != 'https' or not url.hostname or not text(source.get('label')):
                raise ValueError(f'Invalid changelog source for {version}')
        for section in release['sections']:
            table = section.get('table')
            items = section['items']
            if not text(section['title']) or not (items or table):
                raise ValueError(f'Invalid changelog section for {version}')
            if table:
                columns, rows = table['columns'], table['rows']
                if (not columns or not rows or not all(map(text, columns))
                        or not all(len(row) == len(columns) and all(map(text, row)) for row in rows)):
                    raise ValueError(f'Invalid changelog table for {version}')
            if not all(text(item['name']) and text(item['description']) for item in items):
                raise ValueError(f'Invalid changelog item for {version}')
            for item in items:
                if 'image' in item:
                    check_image(item['image'])
    return len(releases)


def package(output):
    files = [SITE / path for path in STATIC] + sorted((SITE / 'assets').glob('*/*.webp'))
    output.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=output.parent, prefix=output.name + '.', delete=False) as stream:
        temporary = Path(stream.name)
    try:
        with ZipFile(temporary, 'w', ZIP_DEFLATED) as archive:
            for path in files:
                archive.write(path, path.relative_to(SITE).as_posix())
        with ZipFile(temporary) as archive:
            if archive.testzip():
                raise ValueError('ZIP verification failed')
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, nargs='?', help='optional destination ZIP')
    args = parser.parse_args()
    print(f'Verified {validate_changelog()} changelog entries.')
    if args.output:
        package(args.output.resolve())
        print(f'GitHub Pages package: {args.output}')
