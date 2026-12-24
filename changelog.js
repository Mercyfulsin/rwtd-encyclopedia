const index = document.querySelector('#release-index');
const list = document.querySelector('#release-list');

function node(tag, attrs, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
  element.append(...children.flat().filter(child => child !== null));
  return element;
}

function art(version, key, alt, attrs) {
  return node('img', {src: './assets/changelog-' + version + '/' + key + '.webp',
    alt, decoding: 'async', ...attrs});
}

function itemCard(version, item) {
  const text = node('div', {class: 'release-item-copy'},
    node('strong', {}, item.name),
    item.subtitle ? node('small', {class: 'release-item-subtitle', lang: 'ja'}, item.subtitle) : null,
    item.effect ? node('p', {class: 'release-item-effect'}, item.effect) : null,
    node('p', {class: 'release-item-description'}, item.description));
  return node('li', {class: 'release-item' + (item.image ? ' release-item-illustrated' : '')},
    item.image ? art(version, item.image, '', {class: 'release-item-icon', loading: 'lazy'}) : null, text);
}

function factsTable(table) {
  return node('table', {class: 'release-table'},
    node('thead', {}, node('tr', {}, table.columns.map(label => node('th', {scope: 'col'}, label)))),
    node('tbody', {}, table.rows.map(row => node('tr', {},
      row.map((cell, i) => i ? node('td', {}, cell) : node('th', {scope: 'row'}, cell))))));
}

function releaseSection(entry, section) {
  return node('section', {class: 'release-group' + (section.layout === 'wide' ? ' release-wide' : '')},
    node('h3', {}, section.title),
    section.note ? node('p', {class: 'release-group-note'}, section.note) : null,
    section.items.length ? node('ul', {class: 'release-items'},
      section.items.map(item => itemCard(entry.version, item))) : null,
    section.table ? factsTable(section.table) : null);
}

function releaseCard(entry) {
  const anchor = 'v' + entry.version;
  const evidence = entry.evidence.map(source => node('li', {}, source));
  const sources = (entry.sources ?? []).map(source => node('a', {href: source.url}, source.label));
  return node('article', {class: 'release-card', id: anchor, 'aria-labelledby': anchor + '-title'},
    entry.hero ? art(entry.version, entry.hero.image, entry.hero.alt, {class: 'release-banner'}) : null,
    node('div', {class: 'release-card-body'},
      node('header', {class: 'release-title'},
        node('p', {}, 'Android build ' + entry.versionCode + ' · Compared with ' + entry.baseline),
        node('h2', {id: anchor + '-title'}, entry.version + (entry.headline ? ' · ' + entry.headline : '')),
        node('p', {}, entry.summary),
        sources.length ? node('div', {class: 'release-links'}, sources) : null),
      node('div', {class: 'release-groups'}, entry.sections.map(section => releaseSection(entry, section))),
      node('details', {class: 'release-sources'}, node('summary', {}, 'APK evidence'),
        node('ul', {}, evidence))));
}

async function load() {
  const response = await fetch('./data/changelog.json', {cache: 'no-cache'});
  if (!response.ok) throw new Error('Changelog request failed');
  const {releases} = await response.json();
  const versions = [...releases].sort((a, b) => b.versionCode - a.versionCode);
  index.replaceChildren(...versions.map(entry => node('li', {},
    node('a', {href: '#v' + entry.version}, entry.version))));
  list.replaceChildren(...versions.map(releaseCard));
  if (!versions.length) list.append(node('p', {class: 'loading'}, 'No versions have been added yet.'));
  if (location.hash.startsWith('#v')) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

load().catch(error => {
  console.error(error);
  list.replaceChildren(node('p', {class: 'loading', role: 'alert'}, 'The changelog could not be loaded.'));
});
