# Einherjar Codex

An unofficial encyclopedia for Rogue with the Dead. This static site covers all
76 Einherjar archetypes in Android build 3.19.2, including separate variants
that share a display name. A walking sprite beside each selected portrait uses
the original animation frames and timing. Click the sprite to pause or play it.
The animation starts paused if you prefer reduced motion.

## Browse locally

Serve this directory over HTTP, then open the preview address.

    python3 -m http.server 8767 --bind 127.0.0.1
    http://127.0.0.1:8767/

A character and section can be linked directly. For example, Ranger gifts use
\`?unit=1&view=gifts\`. Game saves and simulator results are outside
the website. All browser assets are served from the site directory.

## Changelog

The Changelog compares signed Android builds and summarizes player-facing
additions from their shipped data. Entries are in data/changelog.json. Each
entry has a stable version link such as changelog.html#v3.20.0. Use the release
comparison in the main Rogue project as evidence when adding an entry.
Optional banner and item images link to original addressables in the
changelog data. Regenerate their WebP files from the relevant APK export.

    ../.venv/bin/python tools/export_changelog_art.py ..
    python3 tools/package_site.py /tmp/einherjar-codex-github-pages.zip

## Publish on GitHub Pages

Push the contents of this folder to its own repository. In **Settings → Pages**,
choose **Deploy from a branch**, select **main**, choose **/ (root)**, and save.
The site uses relative asset URLs for project pages and ships a \`.nojekyll\` file.
No build or server configuration is required on GitHub Pages.
[GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Catalog rules and sources

- Catalog entries represent archetypes and seasonal variants. Randomly named
  recruits appear under their archetype, except for separately documented named
  templates and named Bond profiles.
- The game uses rarity indices 2–5 for 3★–6★ Einherjar. The native starting
  ability calculation uses eight base slots for 3★ and 4★, and ten for 5★ and
  6★. Account bonuses can add slots to lower rarities. All 31 6★ templates in
  this build list ten fixed starting abilities.
- Recruitment options come from the banner's \`UniqueSoldierGachaTable\` rows,
  including shared Delicious in Dungeon tables. The candidate list applies
  static rarity, class, and unit restrictions. Fixed templates take the place of
  the banner's required abilities and its separate attack and HP picks. Account gates, mutually exclusive
  groups, already-owned abilities, and recruit history can narrow a draw.
  Ability cards show the baseline first eligible pick for their group.
  When earlier picks leave the optional pool intact, they also show the total
  chance across the recruit's base rolls, accounting for unequal weights
  and banner exclusivity groups. Account-gated entries are listed separately.
  More complex eligibility restrictions are labeled with first-roll odds only.
- Clicking an ability opens its level preview, including its shipped description,
  base and evolved caps, and primary and secondary value curves. Game account
  modifiers are outside the base preview.
- Bond level rewards come from the merged reward templates and overrides. The
  new-ability candidate display is the union across relevant recruitment
  sources. Generic evolution slots depend on the recruit; Bond 35 and 45
  select the first eligible owned HP and attack ability respectively.
- Gift preferences come from \`UniqueCharacterParamTable\`, the gift item and
  exception table, and the saved-assignment rules. Lower-rarity recruits can
  receive Loved and Favorite assignments based on personality and random state.
  Shared item preferences apply separately. The gift page starts with known
  bonuses, ordered by EXP per gift. Fixed personal gifts, possible individual
  rolls, shared bonuses, and the full catalog have separate filters.

\`tools/export_catalog.py\` uses the local Rogue archive to regenerate the compact
data and WebP assets. Run it with that archive's Python environment and Pillow.
The exporter verifies the underlying 3.19.2 unit, template, recruitment, gift,
and Bond table arrays against the source dictionary before using its resolved
labels and artwork.

    ../.venv/bin/python tools/export_catalog.py ..
    ../.venv/bin/python tools/export_walking_sprites.py ..

Character artwork, game icons, and game names belong to room6 and their
respective rights holders.
