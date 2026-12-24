import {abilityDescription, formatValue, recruitmentOdds, valueAtLevel} from './ability-values.mjs?v=4';

const $ = selector => document.querySelector(selector);
const params = () => new URLSearchParams(location.search);
const views = new Map([['abilities', 'Abilities'], ['gifts', 'Bond gifts'], ['bond', 'Bond levels']]);
const pretty = value => String(value ?? '').replace(/([a-z])([A-Z])/g, '$1 $2');
const number = value => new Intl.NumberFormat('en').format(value);
const percent = value => new Intl.NumberFormat('en', {style: 'percent', maximumFractionDigits: 2}).format(value);
const text = value => document.createTextNode(String(value));
const note = message => element('p', {class: 'note'}, message);
const query = $('#search');
const rarity = $('#rarity');
const role = $('#role');
const results = $('#unit-list');
const detail = $('#detail');
const walkingPreferences = new Map();

function element(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  for (const child of children.flat()) {
    if (child !== null && child !== undefined) node.append(typeof child === 'object' ? child : text(child));
  }
  return node;
}

function image(src, className = '', loading = 'lazy') {
  return src ? element('img', {src, alt: '', class: className, loading, decoding: 'async'})
    : element('span', {class: 'mini-icon', 'aria-hidden': 'true'});
}

function header(title, description, count) {
  return [element('div', {class: 'section-head'}, element('h3', {}, title),
    count === undefined ? null : element('span', {}, count)),
  description ? note(description) : null];
}

function block(title, description, count, ...contents) {
  return element('section', {class: 'block'}, ...header(title, description, count), contents);
}

function grid(nodes) {
  return element('div', {class: 'card-grid'}, nodes);
}

function disclosure(title, ...content) {
  return element('details', {}, element('summary', {}, title), content);
}

function selectField(label, id, options, selected) {
  const input = element('select', {id}, options.map(([value, name]) => element('option', {value}, name)));
  input.value = selected;
  return {input, field: element('label', {class: 'field', for: id}, label, input)};
}

function routeTo(id, view = 'abilities') {
  const next = new URLSearchParams({unit: id});
  if (view !== 'abilities') next.set('view', view);
  return '?' + next;
}

function normalize(value) {
  return String(value ?? '').normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function thumbnail(unit, duplicate, selected) {
  const card = element('a', {class: 'unit-link', href: routeTo(unit.id), 'data-stars': unit.stars,
    'data-unit': unit.id}, element('span', {class: 'unit-thumb'}, image(unit.portrait)),
  element('span', {class: 'unit-copy'}, element('strong', {}, unit.name),
    element('small', {}, duplicate ? unit.subtitle || pretty(unit.key.replaceAll('_', ' ')) : pretty(unit.role)),
    element('span', {class: 'unit-rank'}, unit.stars + '★ · ' + unit.rarity)));
  if (unit.id === selected) card.setAttribute('aria-current', 'page');
  return card;
}

const dialog = element('dialog', {class: 'ability-dialog', 'aria-labelledby': 'ability-title'});
document.body.append(dialog);
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

function valueSuffix(ability, field) {
  for (const [token, channel] of Object.entries(ability.tokens)) {
    if (channel !== field) continue;
    const tokenEnd = ability.description.indexOf('{' + token + '}');
    if (tokenEnd < 0) continue;
    const tail = ability.description.slice(tokenEnd + token.length + 2);
    if (/^\s*%/.test(tail)) return '%';
    if (/^\s*(?:seconds?\b|\{\d+:second\|seconds\})/.test(tail)) return ' s';
  }
  return ability[field][3] === 2 ? '×' : '';
}

function openAbility(data, unit, id, odds) {
  const ability = data.abilities[id];
  const title = element('h2', {id: 'ability-title'}, ability.name);
  const close = element('button', {class: 'link-button', type: 'button', autofocus: ''}, 'Close');
  close.addEventListener('click', () => dialog.close());
  const cap = ability.cap;
  const evolvedCap = cap + ability.evolution;
  const heading = element('header', {class: 'ability-dialog-header'},
    image(ability.icon, '', 'eager'), title, close);
  const description = element('p', {class: 'ability-description'});
  const caps = element('dl', {class: 'ability-caps'},
    element('div', {}, element('dt', {}, 'Base max level'), element('dd', {}, cap)),
    ability.evolution ? element('div', {}, element('dt', {}, 'Evolved max level'), element('dd', {}, evolvedCap)) : null);
  const levelLabel = element('output', {for: 'ability-level'});
  const level = element('input', {
    type: 'range', id: 'ability-level', min: 1, max: evolvedCap, value: 1, 'aria-label': 'Ability level',
  });
  const rows = element('tbody');
  const headings = ['Effect value', 'Lv. 1', '+ per base level', 'At base cap'];
  if (ability.evolution) headings.push('+ per evolved level', 'At evolved cap');
  const values = element('div', {class: 'ability-scale-table'},
    element('table', {}, element('thead', {}, element('tr', {}, headings.map(h => element('th', {scope: 'col'}, h)))), rows));
  const displayFields = Object.values(ability.tokens);
  const fields = ability.secondary ? ['primary', 'secondary'] : ['primary'];
  const statRows = [];
  for (const field of fields) {
    const scale = ability[field];
    const suffix = displayFields.includes(field) ? valueSuffix(ability, field) : '';
    const rawStep = step => formatValue(step) + ' raw';
    const at = l => formatValue(valueAtLevel(scale, cap, l)) + suffix;
    const increment = step => scale[3] === 3 ? rawStep(step)
      : formatValue(scale[3] === 2 ? step / 100 : scale[3] === 11 ? step / 10 : step) + suffix;
    const label = field === 'secondary' ? 'Secondary' : displayFields.includes(field) ? 'Main' : 'Game value';
    const cells = [at(1), increment(scale[1]), at(cap)];
    if (ability.evolution) cells.push(increment(scale[2]), at(evolvedCap));
    statRows.push(element('tr', {}, element('th', {scope: 'row'}, label), cells.map(v => element('td', {}, v))));
  }
  rows.append(...statRows);
  function renderLevel() {
    const selected = Number(level.value);
    levelLabel.textContent = 'Lv. ' + selected;
    description.textContent = abilityDescription(ability, unit, selected);
  }
  level.addEventListener('input', renderLevel);
  renderLevel();
  const levelControl = evolvedCap > 1
    ? element('div', {class: 'ability-level'}, element('label', {for: 'ability-level'}, 'Preview at level'), levelLabel, level)
    : null;
  const probabilities = odds ? element('p', {class: 'ability-odds'},
    odds.guaranteed ? 'Guaranteed by this banner.' : [
      percent(odds.first) + ' on the first eligible roll',
      odds.any === null ? '' : percent(odds.any) + ' across all optional starting rolls',
    ].filter(Boolean).join(' · ')) : null;
  const scope = note('Level caps and scaling use the game’s base values before account bonuses. '
    + (fields.some(field => ability[field][3] === 3) ? 'Intervals use 100 ÷ the raw rate.' : ''));
  dialog.replaceChildren(element('div', {class: 'ability-dialog-inner'}, heading, description, caps,
    probabilities, levelControl, values, scope));
  dialog.showModal();
}

function abilityCard(data, unit, id, caption = '', odds = null) {
  const ability = data.abilities[id];
  if (!ability) return element('div', {class: 'mini-card'}, image(null),
    element('strong', {}, 'Reward ' + id));
  const info = [caption, ability.cap > 0 ? 'Max Lv. ' + ability.cap : ''].filter(Boolean).join(' · ');
  const oddsLabel = odds?.guaranteed ? '100% guaranteed' : odds ? (
    odds.any === null ? percent(odds.first) + ' first roll' : percent(odds.any) + ' across slots'
  ) : null;
  const control = element('button', {class: 'mini-card ability-card', type: 'button'},
    image(ability.icon), element('span', {}, element('strong', {}, ability.name),
      info ? element('small', {}, info) : null,
      oddsLabel ? element('span', {class: 'odds-chip'}, oddsLabel) : null));
  control.addEventListener('click', () => openAbility(data, unit, id, odds));
  return control;
}

function optionalStartingRolls(unit, groups) {
  if (unit.fixed.length) return Math.max(0, unit.baseSlots - unit.fixed.length);
  const optional = (groups.Optional ?? []).filter(row => !row.artifact);
  const required = groups.Required ?? [];
  const attack = (groups['Attack buff'] ?? []).filter(row => !row.artifact);
  const health = (groups['HP buff'] ?? []).filter(row => !row.artifact);
  const earlier = [...required, ...attack, ...health];
  if ([...earlier, ...optional].some(row => row.complex)) return 0;
  const share = (a, b) => a.id === b.id || Boolean(a.exclusive && a.exclusive === b.exclusive);
  if (earlier.some(row => optional.some(candidate => share(row, candidate)))) return 0;
  if (attack.some(row => health.some(candidate => share(row, candidate)))) return 0;
  return Math.max(0, unit.baseSlots - required.length - Number(attack.length > 0) - Number(health.length > 0));
}

function optionCards(data, unit, group, options, groups) {
  const remaining = group === 'Optional' ? optionalStartingRolls(unit, groups) : 0;
  const odds = recruitmentOdds(options, remaining);
  return grid([...options].sort((a, b) => data.abilities[a.id].name.localeCompare(data.abilities[b.id].name))
    .map(option => abilityCard(data, unit, option.id, [option.artifact ? 'Artifact required' : '',
      option.exclusive ? 'Exclusive group ' + option.exclusive : ''].filter(Boolean).join(' · '),
    group === 'Required' ? {guaranteed: true} : odds.get(option.id))));
}

function poolsView(data, unit) {
  if (!unit.pools.length) {
    return block('Recruitment rolls', unit.fixed.length >= unit.baseSlots
      ? 'The fixed template fills all starting slots. Bond rewards and later changes are listed separately.'
      : 'The available roll pool depends on how this Einherjar is acquired. A recruitment banner is not listed for this archetype.');
  }
  const options = unit.pools.map(p => [String(p.id), data.banners[p.id]]);
  const {input, field} = selectField('Recruitment banner', 'banner', options, options[0][0]);
  const target = element('div');
  function renderPool() {
    const p = unit.pools.find(r => String(r.id) === input.value);
    target.replaceChildren(...Object.entries(p.groups).map(([group, rows]) => {
      const label = group === 'Required' ? 'Guaranteed by banner'
        : group === 'Optional' ? 'Possible rolls' : group;
      const view = disclosure(label + ' · ' + rows.length, optionCards(data, unit, group, rows, p.groups));
      if (group === 'Optional') view.open = true;
      return view;
    }));
    if (!target.childElementCount) target.append(note('This source has no listed compatible ability rows.'));
  }
  input.addEventListener('change', renderPool);
  renderPool();
  const explanation = unit.fixed.length
    ? 'These are possible rolls for the remaining slots. Banner guarantees are skipped for this fixed template.'
    : 'Recruitment applies the banner guarantees, tries one attack buff and one HP buff, then fills the remaining slots from the optional pool.';
  const controls = options.length === 1 ? note(options[0][1])
    : element('div', {class: 'detail-actions'}, field);
  return block(unit.fixed.length ? 'Random starting abilities' : 'Recruitment abilities',
    explanation + ' Odds are conditional on recruiting this archetype. They use base slots and exclude artifact-gated choices. First-roll odds are for that group before earlier choices narrow it.',
    unit.fixed.length ? 'Up to ' + (unit.baseSlots - unit.fixed.length) + ' rolls' : undefined, controls, target);
}

function abilitiesView(data, unit) {
  const fixed = block('Fixed starting abilities',
    unit.fixed.length ? 'Guaranteed for every standard recruit of this archetype.' : 'The archetype has no fixed starting template. The banner and named recruit templates below can supply guaranteed abilities.',
    unit.fixed.length + ' guaranteed',
    unit.fixed.length ? grid(unit.fixed.map(id => abilityCard(data, unit, id))) : null);
  const routes = unit.templates.length ? block('Other recruit templates',
    'Named, story, and starting recruits can have their own fixed abilities.', undefined,
    ...unit.templates.map(variant => disclosure(variant.name,
      variant.immortal ? note('Immortal at recruitment.') : null,
      variant.ids.length ? grid(variant.ids.map(id => abilityCard(data, unit, id))) : note('No fixed abilities in this template.')))) : null;
  const breakdown = unit.fixed.length ? element('div', {class: 'starting-slots', 'aria-label': 'Starting ability slots'},
    element('strong', {}, unit.baseSlots + ' starting slots'),
    element('span', {class: 'fixed-slot-count'}, unit.fixed.length + ' fixed'),
    unit.fixed.length < unit.baseSlots
      ? element('span', {class: 'random-slot-count'}, 'Up to ' + (unit.baseSlots - unit.fixed.length) + ' random')
      : null) : null;
  return [breakdown, fixed, poolsView(data, unit), routes];
}

const giftTiers = {'Loved': 0, 'Favorite': 1, 'Save-dependent': 2, 'Normal': 3};
const giftSources = {
  item_common: 'Shared preference',
  item_exception: 'Item-specific exception',
  character_fixed: 'Fixed character preference',
  character_normal: 'Standard preference',
  saved_assignment: 'Per-recruit assignment',
};

function giftCard(data, item) {
  const gift = data.gifts[item.id];
  const tone = item.tier === 'Save-dependent' ? 'variable' : item.tier.toLowerCase();
  const exp = item.exp === null ? gift.base + ' base EXP' : item.exp + ' EXP';
  return element('div', {class: 'mini-card'}, image(gift.icon),
    element('div', {}, element('strong', {}, gift.name),
      element('small', {class: tone}, item.tier + ' · ' + exp),
      element('small', {}, item.roll ? 'Personality-weighted gift pool' : giftSources[item.source])));
}

function giftView(data, unit, profile) {
  const explanation = profile.gifts.variable
    ? 'The known bonus gifts work for this archetype. Your individual recruit’s Loved and Favorite slots are saved per recruit. Use “Possible personal rolls” to see which gifts can vary.'
    : 'This profile has fixed personal gifts. Shared item rules can award extra Bond EXP too.';
  const rules = element('ul', {class: 'gift-rules'}, ['Loved', 'Favorite', 'Normal'].map(tier =>
    element('li', {}, tier + ' ×' + data.giftRules.multipliers[tier] + ' EXP')));
  const filters = [['preferred', 'Known bonus gifts'], ['shared', 'Shared bonus gifts']];
  if (profile.gifts.items.some(item => item.source === 'character_fixed')) {
    filters.push(['personal', 'Fixed personal gifts']);
  }
  if (profile.gifts.variable) filters.push(['variable', 'Possible personal rolls']);
  filters.push(['all', 'All gifts']);
  const {input, field} = selectField('Show gifts', 'gift-filter', filters, 'preferred');
  const target = element('div');
  function renderGifts() {
    const mode = input.value;
    const items = profile.gifts.items.filter(item => {
      if (mode === 'all') return true;
      if (mode === 'variable') return item.roll;
      const hasBonus = item.tier === 'Favorite' || item.tier === 'Loved';
      if (mode === 'personal') return hasBonus && item.source === 'character_fixed';
      if (mode === 'shared') return hasBonus
        && (item.source === 'item_common' || item.source === 'item_exception');
      return hasBonus;
    });
    const ordered = [...items].sort((a, b) => {
      if (mode !== 'all' && mode !== 'variable' && a.exp !== b.exp) return (b.exp ?? 0) - (a.exp ?? 0);
      return giftTiers[a.tier] - giftTiers[b.tier] || data.gifts[a.id].name.localeCompare(data.gifts[b.id].name);
    });
    target.replaceChildren(ordered.length ? grid(ordered.map(item => giftCard(data, item)))
      : element('p', {class: 'empty'}, 'No gifts match this filter.'));
  }
  input.addEventListener('change', renderGifts);
  renderGifts();
  return block('Bond gift preferences', explanation, undefined,
    rules, note('Known bonuses are sorted by Bond EXP per gift, before seasonal and account bonuses.'),
    element('div', {class: 'detail-actions'}, field), target);
}

const slots = {
  AbilityEvolution: 'Save-dependent evolution of an eligible owned ability',
  NewAbility: 'New ability from the Bond pool',
  HpBuffEvolution: 'Evolve the first eligible owned HP buff',
  AttackBuffEvolution: 'Evolve the first eligible owned attack buff',
};

function describeLevel(level, data) {
  const labels = level.rewards.map(r => {
    const name = data.abilities[r.id]?.name ?? 'Reward ' + r.id;
    if (r.kind === 'evolve_ability') return 'Evolve ' + name;
    if (r.kind === 'new_ability') return 'Learn ' + name;
    return name;
  });
  if (slots[level.slot]) labels.push(slots[level.slot]);
  if (level.limitBreak) labels.push('Stat limit break');
  if (level.profileIcon) labels.push('Profile icon');
  if (level.diamonds) labels.push(number(level.diamonds) + ' diamonds');
  if (level.story > 0) labels.push('Bond story ' + level.story);
  if (level.maxLevel) labels.push('Max level +' + level.maxLevel);
  return labels.join(' · ') || '—';
}

function bondView(data, unit, profile) {
  const {input, field} = selectField('Show levels', 'level-filter',
    [['milestones', 'Milestones'], ['all', 'All levels']], 'milestones');
  const target = element('div', {class: 'bond-levels'});
  function renderLevels() {
    const levels = profile.levels.filter(r => input.value === 'all' || r.rewards.length || r.diamonds
      || r.story > 0 || r.limitBreak || r.profileIcon || r.slot !== 'None');
    const thead = element('thead', {}, element('tr', {}, ['Bond Lv.', 'Total EXP', 'Reward'].map(t =>
      element('th', {scope: 'col'}, t))));
    const tbody = element('tbody', {}, levels.map(level => element('tr', {},
      element('td', {}, level.level), element('td', {}, number(level.exp)),
      element('td', {}, describeLevel(level, data)))));
    target.replaceChildren(element('table', {}, thead, tbody));
  }
  renderLevels();
  input.addEventListener('change', renderLevels);
  const bondPool = profile.levels.some(row => row.slot === 'NewAbility') && unit.bondPool.length
    ? disclosure('Bond new-ability candidates · ' + unit.bondPool.length,
      note('Optional abilities across applicable recruitment sources. The recruit’s source, existing abilities, and exclusive groups narrow its actual choices.'),
      grid(unit.bondPool.map(id => abilityCard(data, unit, id)))) : null;
  return block('Bond progression', 'Total EXP is cumulative. Fixed grants, save-dependent rewards, and owned-ability evolutions are labeled separately.',
    'Lv. 0–50', element('div', {class: 'detail-actions'}, field), target, bondPool);
}

function walkingSprite(unit, animation) {
  if (!animation || animation.frames < 2) return null;
  const button = element('button', {type: 'button', class: 'walking-sprite'});
  button.style.setProperty('--sprite-sheet', 'url("' + animation.image + '")');
  button.style.setProperty('--sprite-ratio', animation.width + ' / ' + animation.height);
  button.style.setProperty('--sprite-frames', animation.frames);
  button.style.setProperty('--sprite-size', 100 * animation.frames + '%');
  button.style.setProperty('--sprite-end', 100 * animation.frames / (animation.frames - 1) + '%');
  button.style.setProperty('--sprite-duration', animation.frames * animation.secondsPerFrame + 's');
  let paused = walkingPreferences.get(unit.id) ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  function update() {
    const label = (paused ? 'Play ' : 'Pause ') + unit.name + ' walking animation';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.dataset.paused = paused;
  }
  button.addEventListener('click', () => {
    paused = !paused;
    if (paused) {
      const motion = button.getAnimations()[0];
      if (motion) motion.currentTime = 0;
    }
    walkingPreferences.set(unit.id, paused);
    update();
  });
  update();
  return button;
}

function portraitHero(unit, animation) {
  const traits = [pretty(unit.role), pretty(unit.race),
    unit.attack.length ? unit.attack.map(pretty).join(' / ') + ' attack' : null,
    unit.immortal ? 'Immortal at recruitment' : null].filter(Boolean);
  return element('section', {class: 'hero'},
    element('div', {class: 'hero-copy'}, element('span', {class: 'hero-class'}, unit.stars + '★ ' + unit.rarity),
      element('h2', {id: 'unit-title', tabindex: '-1'}, unit.name),
      unit.subtitle ? element('p', {class: 'subtitle'}, unit.subtitle) : null,
      element('ul', {class: 'traits'}, traits.map(label => element('li', {}, label))),
      unit.description ? element('p', {class: 'description'}, unit.description) : null),
    element('div', {class: 'portrait' + (animation ? ' has-sprite' : '')},
      walkingSprite(unit, animation), image(unit.portrait, '', 'eager')));
}

async function start() {
  const catalogRequest = fetch('./data/catalog.json?v=4');
  const animationRequest = fetch('./data/walking-sprites.json?v=1')
    .then(response => response.ok ? response.json() : null).catch(() => null);
  const [response, sprites] = await Promise.all([catalogRequest, animationRequest]);
  if (!response.ok) throw Error('Catalog request failed. Serve this folder over HTTP.');
  const data = await response.json();
  const walking = sprites?.build === data.build ? sprites.units : {};
  const units = [...data.units].sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name) || a.id - b.id);
  const index = new Map(units.map(u => [u.id, u]));
  const duplicates = new Map();
  for (const u of units) duplicates.set(u.name, (duplicates.get(u.name) ?? 0) + 1);
  for (const stars of [...new Set(units.map(u => u.stars))].sort((a, b) => b - a)) {
    rarity.append(element('option', {value: stars}, stars + '★ ' + units.find(u => u.stars === stars).rarity));
  }
  for (const value of [...new Set(units.map(u => u.role))].sort()) role.append(element('option', {value}, pretty(value)));
  $('#build').textContent = data.build;
  let activeProfile = null;
  function selected() {
    const requested = params().get('unit');
    return (requested === null ? null : index.get(Number(requested))) ?? index.get(13) ?? units[0];
  }
  function currentView() {
    const value = params().get('view');
    return views.has(value) ? value : 'abilities';
  }
  function renderList() {
    const id = selected().id;
    const search = normalize(query.value.trim());
    const matches = units.filter(u => (!rarity.value || u.stars === Number(rarity.value))
      && (!role.value || u.role === role.value)
      && normalize([u.name, u.subtitle, u.key, u.japanese, pretty(u.race), pretty(u.role)].join(' ')).includes(search));
    $('#result-count').textContent = matches.length + ' of ' + units.length;
    results.replaceChildren(...matches.map(u => thumbnail(u, duplicates.get(u.name) > 1, id)));
    if (!matches.length) results.append(element('p', {class: 'empty'}, 'No Einherjar match. Try a different search or filter.'));
  }
  function renderDetail() {
    const unit = selected(), view = currentView();
    const navigation = element('nav', {class: 'tabs', 'aria-label': 'Character sections'},
      [...views].map(([slug, label]) => element('a', {
        href: routeTo(unit.id, slug), ...(slug === view ? {'aria-current': 'page'} : {}),
      }, label)));
    const body = element('div', {class: 'detail-body'});
    if (view === 'abilities') body.append(...abilitiesView(data, unit).filter(Boolean));
    else {
      let profile = unit.profiles.find(p => p.id === activeProfile) ?? unit.profiles[0];
      const panel = element('div', {class: 'profile-panel'});
      function renderProfile() {
        panel.replaceChildren(view === 'gifts' ? giftView(data, unit, profile) : bondView(data, unit, profile));
      }
      if (unit.profiles.length > 1) {
        const field = selectField('Character profile', 'bond-profile', unit.profiles.map(p => [p.id, p.name]), profile.id);
        field.input.addEventListener('change', () => {
          activeProfile = field.input.value;
          profile = unit.profiles.find(p => p.id === activeProfile);
          renderProfile();
        });
        body.append(element('div', {class: 'detail-actions'}, field.field));
      }
      renderProfile();
      body.append(panel);
    }
    document.title = unit.name + ' · Einherjar Codex';
    detail.replaceChildren(portraitHero(unit, walking[unit.id]), navigation, body);
  }
  function render() { renderList(); renderDetail(); }
  function follow(event) {
    const link = event.target.closest('a[href^="?unit="]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    const fromList = Boolean(link.closest('#unit-list'));
    history.pushState(null, '', link.getAttribute('href'));
    render();
    if (fromList) {
      $('#unit-title').focus({preventScroll: true});
      if (matchMedia('(max-width: 849px)').matches) detail.scrollIntoView({block: 'start'});
    } else {
      $('.tabs [aria-current]').focus({preventScroll: true});
    }
  }
  query.addEventListener('input', renderList);
  rarity.addEventListener('change', renderList);
  role.addEventListener('change', renderList);
  document.addEventListener('click', follow);
  window.addEventListener('popstate', render);
  render();
}

start().catch(error => {
  console.error(error);
  detail.replaceChildren(element('p', {class: 'loading', role: 'alert'},
    'The catalog could not be loaded. Open the site from an HTTP preview or GitHub Pages.'));
});
