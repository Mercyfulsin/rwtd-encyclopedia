"""Export the original Unity walking loops as aligned, lossless sprite sheets."""
import argparse
import csv
import json
import os
import sys
from pathlib import Path

os.environ.setdefault('DOTNET_ROLL_FORWARD', 'Major')

import UnityPy
from PIL import Image
from UnityPy.classes.PPtr import PPtr
from UnityPy.export.SpriteHelper import MeshHandler, SpritePackingMode, SpriteSettings
from UnityPy.helpers.TypeTreeGenerator import TypeTreeGenerator

SITE = Path(__file__).resolve().parents[1]


def walking_assets(archive, keys):
    assets = {}
    with (archive / 'addressables.csv').open(encoding='utf-8-sig') as source:
        for row in csv.DictReader(source):
            path = Path(row['asset_path'])
            key = path.parent.name
            if ('/unique/' in row['asset_path'].lower() and key in keys
                    and path.name == f'{key}-walk.asset' and row['target_file']):
                if key in assets:
                    raise ValueError(f'Multiple walking assets for {key}')
                assets[key] = row
    if keys - assets.keys():
        raise ValueError(f'Missing walking assets: {sorted(keys - assets.keys())}')
    return assets


def frame_location(sprite, frame):
    atlas = sprite.m_SpriteAtlas.deref_parse_as_object() if sprite.m_SpriteAtlas else None
    rd = sprite.m_RD
    if atlas:
        rd = next(value for key, value in atlas.m_RenderDataMap if key == sprite.m_RenderDataKey)
    settings = SpriteSettings(rd.settingsRaw)
    if settings.packingMode == SpritePackingMode.kSPMTight:
        mesh = MeshHandler(sprite.m_RD, sprite.object_reader.version)
        mesh.process()
        if mesh.m_UV0 and any(u or v for u, v in mesh.m_UV0):
            # UnityPy's cropped image uses these mesh bounds as its origin.
            pixels = sprite.m_PixelsToUnits
            positions = mesh.m_Vertices
            assert len({pos[2] for pos in positions}) == 1
            left = round(min(pos[0] for pos in positions) * pixels)
            bottom = round(min(pos[1] for pos in positions) * pixels)
            width = round((max(pos[0] for pos in positions) - min(pos[0] for pos in positions)) * pixels)
            height = round((max(pos[1] for pos in positions) - min(pos[1] for pos in positions)) * pixels)
            assert frame.size == (width, height), (sprite.m_Name, frame.size, (width, height))
            return left, bottom

    rect, pivot, offset = sprite.m_Rect, sprite.m_Pivot, rd.textureRectOffset
    return round(offset.x - rect.width * pivot.x), round(offset.y - rect.height * pivot.y)


def sheet_for(animation, layout):
    info = animation.read_typetree(layout, check_read=True)
    frames = []
    for pointer in info['sprites']:
        sprite = PPtr(**pointer, assetsfile=animation.assets_file).deref().read()
        image = sprite.image.convert('RGBA')
        left, bottom = frame_location(sprite, image)
        frames.append((image, left, bottom))
    if len(frames) < 2 or info['secPerFrame'] <= 0:
        raise ValueError(f'Invalid walking loop: {info["m_Name"]}')

    left = min(x for _, x, _ in frames) - 1
    right = max(x + image.width for image, x, _ in frames) + 1
    bottom = min(y for _, _, y in frames) - 1
    top = max(y + image.height for image, _, y in frames) + 1
    width, height = right - left, top - bottom
    sheet = Image.new('RGBA', (width * len(frames), height))
    for i, (image, x, y) in enumerate(frames):
        sheet.paste(image, (i * width + x - left, top - y - image.height))
    return sheet, width, height, len(frames), round(info['secPerFrame'], 6)


def export(root):
    sys.path.insert(0, str(root / 'scripts'))
    from asset_layouts import repaired_layout

    catalog = json.loads((SITE / 'data/catalog.json').read_text())
    build = catalog['build']
    analysis = root / 'analysis' / build
    archive = analysis / 'full-export'
    keys = {unit['key'] for unit in catalog['units']}
    assets = walking_assets(archive, keys)
    files = sorted({str(archive / row['target_file']) for row in assets.values()})
    environment = UnityPy.load(str(root / 'extracted' / build / 'assets/data.unity3d'), *files)
    generator = TypeTreeGenerator(environment.files[files[0]].unity_version)
    generator.load_local_dll_folder(str(analysis / 'il2cpp/DummyDll'))
    layout, _ = repaired_layout(generator.get_nodes_up('Kohei.KoheiUtils.Runtime', 'KoheiUtils.FlipAnimInfo'))
    directory = SITE / 'assets/walk'
    directory.mkdir(parents=True, exist_ok=True)
    result = {}
    for unit in catalog['units']:
        row = assets[unit['key']]
        animation = environment.files[str(archive / row['target_file'])].objects[int(row['path_id'])]
        sheet, width, height, frames, seconds = sheet_for(animation, layout)
        target = directory / (unit['key'] + '.webp')
        sheet.save(target, 'WEBP', lossless=True)
        result[unit['id']] = {
            'image': target.relative_to(SITE).as_posix(), 'width': width, 'height': height,
            'frames': frames, 'secondsPerFrame': seconds,
        }
    (SITE / 'data/walking-sprites.json').write_text(json.dumps({'build': build, 'units': result}, separators=(',', ':')) + '\n')
    print(f'Exported original walking loops for {len(result)} Einherjar.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', nargs='?', type=Path, default=SITE.parent)
    export(parser.parse_args().root.resolve())
