const formatNumber = new Intl.NumberFormat('en', {maximumFractionDigits: 3});

export function rawAtLevel([initial, step, evolvedStep], cap, level) {
  if (level < 1) return 0;
  const base = Math.min(cap, level);
  return initial + step * (base - 1) + evolvedStep * Math.max(0, level - cap);
}

export function displayedValue(raw, format) {
  if (format === 2) return (100 + raw) / 100;
  if (format === 11) return raw / 10;
  if (format === 3) return raw === 0 ? null : 100 / raw;
  return raw;
}

export function valueAtLevel(scale, cap, level) {
  return displayedValue(rawAtLevel(scale, cap, level), scale[3]);
}

export function formatValue(value) {
  return value === null ? '—' : formatNumber.format(value);
}

const pretty = value => value.replace(/([a-z])([A-Z])/g, '$1 $2');

export function abilityDescription(ability, unit, level) {
  if (!ability.description) return 'The game data has no description for this ability.';
  return ability.description.replace(/\{(\d+)(?::([^|{}]+)\|([^{}]+))?\}/g, (_, id, singular, plural) => {
    const field = ability.tokens[id];
    if (field && ability[field]) {
      const value = valueAtLevel(ability[field], ability.cap, level);
      if (plural) return value === 1 ? singular : plural;
      return formatValue(value);
    }
    if (plural) return plural;
    const target = ability.targets[id];
    return target === 'self' ? unit.name : target ? pretty(target) : 'the affected target';
  });
}

// An exclusive group is one weighted choice. Once it is drawn, the game rejects later
// draws from that group. Within the group, the members retain their relative weights.
export function recruitmentOdds(options, picks = 0) {
  const available = options.filter(row => !row.artifact && row.weight > 0);
  const denominator = available.reduce((sum, row) => sum + row.weight, 0);
  const output = new Map(available.map(row => [row.id, {first: row.weight / denominator, any: null}]));
  if (!picks || !available.length || available.some(row => row.complex)) return output;
  const categories = new Map();
  for (const row of available) {
    const key = row.exclusive ? 'group-' + row.exclusive : 'ability-' + row.id;
    if (!categories.has(key)) categories.set(key, {weight: 0, choices: []});
    const category = categories.get(key);
    category.weight += row.weight;
    category.choices.push(row);
  }
  const buckets = new Map();
  for (const category of categories.values()) {
    const weight = category.weight;
    buckets.set(weight, (buckets.get(weight) ?? 0) + 1);
  }
  const weights = [...buckets.keys()];
  const initial = [...buckets.values()];
  let states = new Map([[initial.join(','), {counts: initial, probability: 1}]]);
  for (let i = 0; i < Math.min(picks, categories.size); i++) {
    const next = new Map();
    for (const {counts, probability} of states.values()) {
      const total = counts.reduce((sum, count, index) => sum + count * weights[index], 0);
      counts.forEach((count, index) => {
        if (!count) return;
        const remaining = [...counts];
        remaining[index] -= 1;
        const key = remaining.join(',');
        const mass = probability * (count * weights[index]) / total;
        const existing = next.get(key);
        if (existing) existing.probability += mass;
        else next.set(key, {counts: remaining, probability: mass});
      });
    }
    states = next;
  }
  const drawn = initial.map(() => 0);
  for (const {counts, probability} of states.values()) {
    counts.forEach((count, index) => { drawn[index] += (initial[index] - count) * probability; });
  }
  for (const {weight, choices} of categories.values()) {
    const index = weights.indexOf(weight);
    const groupChance = drawn[index] / initial[index];
    for (const row of choices) output.get(row.id).any = Math.min(1, groupChance * row.weight / weight);
  }
  return output;
}
