"""Build the public encyclopedia from the local Rogue archive and APK tables."""
import json
import re
import sys
from pathlib import Path

from PIL import Image

SITE = Path(__file__).resolve().parents[1]
ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else SITE.parent
BUILD = '3.19.2'
LIVE = ROOT / 'analysis' / BUILD / 'localization/master'
EARLIER = ROOT / 'analysis/3.19.1/assets'
WEB = ROOT / 'website/dist'


def read(directory, name):
    return json.loads((directory / f'{name}.json').read_text())


def clean(text):
    return re.sub(r'<[^>]*>', '', text or '').strip()


def artwork(path, kind, size):
    if not path:
        return None
    target = SITE / 'assets' / kind / (Path(path).stem + '.webp')
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(WEB / path) as image:
            image = image.convert('RGBA')
            image.thumbnail((size, size), Image.Resampling.LANCZOS)
            image.save(target, 'WEBP', quality=86, method=4)
    return target.relative_to(SITE).as_posix()


TABLES = (
    'UniquePlayerParamTable', 'UniqueNameTable', 'UniqueSoldierTemplateTable',
    'UniqueSoldierGachaTable', 'UniqueSoldierAbilityTable', 'UniqueCharacterParamTable',
    'FavoriteSampleTable', 'UniqueSoldierInheritanceStatusTable',
    'UniqueAffectionRewardTemplateTable', 'UniqueAffectionRewardOverrideTable',
)
tables = {}
for name in TABLES:
    current = read(LIVE, name)
    derived_source = read(EARLIER, name)
    for key, values in current.items():
        if isinstance(values, list):
            assert values == derived_source[key], (name, key, 'Regenerate the source dictionary')
    tables[name] = current

units = read(WEB, 'units')
bonds = read(WEB, 'bond')
gifts = read(WEB, 'gifts')
native_abilities = {r['rewardId']: r for r in tables['UniqueSoldierAbilityTable']['rows']}
templates = {r['id']: r for r in units['templates']}
banners = tables['UniqueSoldierGachaTable']['rows']
by_banner = {r['uniqueGachaId']: r for r in banners}
applicable_gifts = {r['rewardId'] for r in tables['FavoriteSampleTable']['rows']}
labels = {
    0: 'Standard recruitment', 1: 'Multi-strike pickup', 2: 'Seaside pickup',
    3: 'Snow soldier pickup', 4: 'Wizard pickup', 5: 'Caravan pickup',
    6: 'Christmas pickup', 7: '2026 seaside pickup', 8: '2026 anniversary pickup',
    9: 'Delicious in Dungeon · First half', 10: 'Delicious in Dungeon · Second half',
    11: 'Delicious in Dungeon · Final',
}
groups = {0: 'Required', 1: 'Optional', 2: 'Attack buff', 3: 'HP buff'}
enums = read(EARLIER, 'enums')
types = {row['key']: row for row in read(LIVE, 'AbilityTypeMasterTable')['rows']}
attributes = {int(id): name for id, name in enums['AttrType'].items()}
profiles = {}
for profile in bonds['profiles']:
    profiles.setdefault(profile['unit_id'], []).append(profile)
gifts_by_unit = {row['unit_id']: row for row in gifts['units']}

# A unit's archetype restrictions are independent of its recruitment source.
def can_train(ability, unit):
    row = unit['raw']
    return (
        ability['minRarity'] <= row['rarity'] <= ability['maxRarity']
        and row['rarity'] >= ability['targetMinRarityType']
        and (not ability['targetFighterType'] or ability['targetFighterType'] & row['type'])
        and not (ability['excludeCategory'] & row['category'])
        and (not ability['targetPlayerIndexes'] or row['index'] in ability['targetPlayerIndexes'])
        and row['index'] not in ability['excludePlayerIndexes']
    )


def recruit_options(unit):
    ids = [item['gacha_id'] for item in unit['recruitment_references']
           if any(f.startswith('rarity') or f == 'rareIndexes' for f in item['fields'])]
    return ids


def pool_for(unit, banner_id, fixed, exact_bond=False):
    banner = by_banner[banner_id]
    shared = by_banner.get(banner['referenceGachaId'], banner)
    candidates = {}
    by_group = {}
    for row in shared['abilities']:
        reward = row['abilityId']
        kind = row['chooseGroupType']
        ability = native_abilities[reward]
        if kind not in groups or not can_train(ability, unit):
            continue
        if kind == 0:
            if not exact_bond and not fixed:
                candidates.setdefault(0, {})[reward] = {'id': reward}
            continue
        if reward in fixed or row['weight'] <= 0:
            continue
        if exact_bond and (kind != 1 or ability['chosenCondType']):
            continue
        if fixed and kind != 1:
            continue
        candidates.setdefault(kind, {})[reward] = {
            'id': reward,
            'weight': row['weight'],
            'exclusive': row['exclusiveGroupId'],
            'complex': bool(ability['exclusiveIndexes']),
            'artifact': ability['chosenCondValue'] if ability['chosenCondType'] == 1 else None,
        }
    for kind, rows in candidates.items():
        by_group[groups[kind]] = list(rows.values())
    return by_group


def preference_profile(profile):
    emitted = []
    for row in profile['preferences']:
        pref = row['preference']
        emitted.append({
            'id': row['gift_id'], 'tier': pref, 'source': row['origin'],
            'exp': row['bond_exp_without_bonuses'],
            'roll': pref == 'Save-dependent' and row['gift_id'] in applicable_gifts,
        })
    return {'variable': profile['has_random_assignment'], 'items': emitted}


def milestone(row):
    return {
        'level': row['level'], 'exp': row['total_exp'], 'maxLevel': row['max_level_added'],
        'maxLevelTotal': row['cumulative_max_level_added'], 'diamonds': row['diamonds'],
        'limitBreak': row['status_limit_break'], 'profileIcon': row['profile_icon'],
        'story': row['unlock_story_index'], 'slot': row['random_reward_type'],
        'rewards': [{'id': r.get('ability_reward_id') or r['reward_id'],
                     'kind': r['kind'], 'amount': r['value']} for r in row['rewards']],
    }


catalog = []
abilities_used = set()
for unit in (r for r in units['units'] if r['kind'] == 'einherjar'):
    id = unit['id']
    native_row = next(r for r in tables['UniquePlayerParamTable']['rows'] if r['index'] == unit['master_index'])
    assert native_row == unit['raw']
    fixed = unit['fixed_ability_reward_ids']
    stars = unit['rarity_id'] + 1
    slots = 10 if stars >= 5 else 8
    variants = []
    for tid in unit['individual_template_ids']:
        t = templates[tid]
        variants.append({
            'name': t['fixed_name'] or {'sophieTemplates': 'Sophie recruit', 'initialSoldiers': 'Starting recruit',
                                        'lazuliTemplates': 'Lazuli recruit', 'storyReviveTemplates': 'Story revival'}.get(t['section'], t['section']),
            'ids': t['fixed_ability_reward_ids'], 'immortal': bool(t['force_immortal']),
        })
        abilities_used.update(t['fixed_ability_reward_ids'])
    banner_ids = recruit_options(unit)
    pools = []
    if not fixed or len(fixed) < slots or any(p['name_index'] >= 0 for p in profiles[id]):
        for banner_id in banner_ids:
            group = pool_for(unit, banner_id, fixed)
            pools.append({'id': banner_id, 'groups': group})
            abilities_used.update(o['id'] for seq in group.values() for o in seq)

    unit_profiles = []
    bond_roll_ids = set()
    for path in profiles[id]:
        preference = gifts['named_profiles'].get(path['id'], gifts_by_unit[id])
        rewards = [milestone(level) for level in path['levels']]
        rolls_new = any(r['slot'] == 'NewAbility' for r in rewards)
        if rolls_new:
            for banner_id in banner_ids or [0]:
                for options in pool_for(unit, banner_id, fixed, exact_bond=True).values():
                    bond_roll_ids.update(o['id'] for o in options)
        abilities_used.update(r['id'] for row in rewards for r in row['rewards'])
        unit_profiles.append({
            'id': path['id'], 'name': path['profile_name'], 'named': path['name_index'] >= 0,
            'gifts': preference_profile(preference), 'levels': rewards,
        })
    abilities_used.update(bond_roll_ids)
    abilities_used.update(fixed)
    catalog.append({
        'id': unit['master_index'], 'key': unit['key'], 'name': unit['name'],
        'japanese': unit['name_ja'], 'subtitle': clean(unit['nickname']), 'description': clean(unit['description']),
        'stars': stars, 'rarity': unit['rarity'], 'role': unit['fighter_type'], 'race': unit['tribe'],
        'attack': [a for a in unit['attack']['attributes'] if a != 'None'],
        'defense': unit['attack']['defense_attribute'], 'attackStyle': unit['attack']['type'],
        'portrait': artwork(unit['image'], 'portraits', 520),
        'artStyle': unit['image_style'], 'baseSlots': slots,
        'fixed': fixed, 'immortal': bool((templates.get(unit['master_template_id']) or {}).get('force_immortal')),
        'recruitment': banner_ids, 'templates': variants, 'pools': pools,
        'bondPool': sorted(bond_roll_ids), 'profiles': unit_profiles,
    })

def value_token_indices(template, source):
    indices = set()
    for content in re.findall(r'<style=(?:Up|Down)>(.*?)</style>', template, flags=re.S):
        indices.update(int(i) for i in re.findall(r'\{(\d+)\}', content))
    if source['rewardId'] == 303001088:  # Snowleaf Infusion has a numeric token without markup.
        indices.add(0)
    return sorted(indices)


def effect_values(source):
    main_format = source['displayFormat']
    if source['isMultDisplay'] or main_format == 2:
        main_format = 2
    elif source['isPerMille']:
        main_format = 11
    primary = [source['initialValue'], source['diffValue'], source['evolvedDiffValue'], main_format]
    secondary = [source['subInitialValue'], source['subDiffValue'], source['evolvedSubDiffValue'],
                 source['subDisplayFormat'] or main_format]
    return primary, secondary


abilities = {}
for row in units['abilities']:
    id = row['reward_id']
    if id not in abilities_used:
        continue
    source = native_abilities[id]
    template = row['description_template'] or ''
    indices = value_token_indices(template, source)
    primary, secondary = effect_values(source)
    category = types[source['abilityType']]['categoryType']
    target_index = source['targetIndex']
    opposite_index = source['oppositeIndex']
    targets = {}
    if target_index == 9999:
        targets[0] = 'self'
    elif category in (4, 9, 16) and target_index in attributes and target_index:
        targets[0] = attributes[target_index]
    elif source['target'] in (1, 2, 4, 6, 7):
        targets[0] = {1: 'warriors', 2: 'archers', 4: 'sorcerers',
                      6: 'archers and sorcerers', 7: 'all Einherjar'}[source['target']]
    if (category in (4, 9, 16) or source['abilityType'] == 24
            or 'Change alignment' in template) and opposite_index in attributes and opposite_index:
        targets[1] = attributes[opposite_index]
    values = {str(index): ('secondary' if index == 5 or i == 1 else 'primary')
              for i, index in enumerate(indices)}
    abilities[id] = {
        'name': row['display_name'] or row['name_template'] or row['key'],
        'icon': artwork(row['image'], 'abilities', 80),
        'cap': source['maxLevel'], 'start': source['initialLevel'], 'type': source['choseGroupType'],
        'description': clean(template), 'tokens': values, 'targets': targets,
        'evolution': source['evolvedMaxLevelAdded'],
        'primary': primary, 'secondary': secondary if source['subAbilityType'] or 'secondary' in values.values() else None,
    }
assert len(catalog) == 76
assert all(len(u['fixed']) == 10 for u in catalog if u['stars'] == 6)
assert not (abilities_used - abilities.keys()), abilities_used - abilities.keys()
assert set(abilities).issubset(native_abilities)
payload = {
    'build': BUILD, 'units': catalog, 'abilities': abilities, 'banners': labels,
    'giftRules': {'favoriteSlots': gifts['assignment']['favorite_target_count'],
                  'lovedSlots': gifts['assignment']['loved_lottery_count'],
                  'multipliers': gifts['multipliers']},
    'gifts': {r['reward_id']: {'name': r['name'], 'base': r['base_bond_exp'],
                              'icon': artwork(r['image'], 'gifts', 80)} for r in gifts['gifts']},
}
(SITE / 'data').mkdir(exist_ok=True)
(SITE / 'data/catalog.json').write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + '\n')
print(f'{len(catalog)} archetypes, {len(abilities)} linked abilities, {len(payload["gifts"])} gifts')
