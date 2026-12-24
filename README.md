# Einherjar Codex

Einherjar Codex is an unofficial reference for *Rogue with the Dead*. It covers
76 Einherjar archetypes and variants from Android version 3.19.2. Browse fixed
abilities, recruitment pools and their odds, Bond rewards, and gift preferences.
The [changelog](https://mercyfulsin.github.io/rwtd-encyclopedia/changelog.html) covers later Android releases where available.

[Open the Codex](https://mercyfulsin.github.io/rwtd-encyclopedia/)

## Run a local copy

From the directory containing `index.html`, start a local web server and open
[localhost:8767](http://localhost:8767/). The checked-in data and images are
ready to browse.

```bash
python3 -m http.server 8767 --bind 127.0.0.1
```

## What the catalog exporter does

[`tools/export_catalog.py`](tools/export_catalog.py) combines decoded game tables
with the Rogue Archive’s resolved character names, ability descriptions, Bond
profiles, gift data, and artwork. It writes `data/catalog.json` for the website
and creates missing WebP thumbnails under `assets/`. It reuses thumbnails
already present, so if you replace source artwork, remove the corresponding
generated WebP in your working copy before rerunning it.

The exporter takes the **directory containing the prepared archive** as its
argument. This repository ships the finished website, the exporter, and its
companion scripts. Preparing a fresh APK requires separate extraction tools and
the source dictionaries.

## Prepare the Android data

1. **Start with a complete Android release.** For the existing catalog, use
   `net.room6.horizon` version **3.19.2** (version code **2062**). If you have
   an XAPK, open it as a ZIP and retain the base APK, the ARM64 configuration
   split, and the Unity data asset pack. The split set supplies the native
   library, IL2CPP metadata, and Unity bundles needed for extraction.
2. **Decode the Unity assets.** The archive workflow verifies the APK splits
   with Android’s APK Signature Scheme verifier, uses Il2CppDumper on
   `libil2cpp.so` and `global-metadata.dat` for game type definitions, and uses
   UnityPy with those definitions to decode the master tables and localization
   assets to JSON. If you have the separate Rogue Archive workbench, its
   `scripts/refresh_localization.py` automates this step. From that workbench’s
   root, using its Python virtual environment and a local XAPK, run the command
   below. Use `--build 3.19.2` in place of `--xapk … --version-code 2062`
   to reuse an already archived release.

   ```bash
   .venv/bin/python scripts/refresh_localization.py \
     --xapk /path/to/release.xapk --version-code 2062
   ```

3. **Prepare the source dictionaries and images.** The 3.19.2 exporter uses a
   set of character and reward tables cross-checked against the 3.19.1 source
   archive. The archive’s dictionary builders join the decoded tables with
   localized text, resolve the Bond and gift rules, and attach artwork paths.
   The required input layout is below. If you use your own extraction tools,
   the JSON must match the shapes consumed by
   [the exporter](tools/export_catalog.py), and the image paths in those files
   must resolve relative to `website/dist/`.

   | Path relative to the archive root | Contents |
   | --- | --- |
   | `analysis/3.19.2/localization/master/` | Target-build master tables, including character, ability, recruitment, Bond, and gift tables |
   | `analysis/3.19.1/assets/` | Reference copies of the cross-checked tables and `enums.json` |
   | `website/dist/units.json` | Resolved units, templates, abilities, artwork paths, and recruitment references |
   | `website/dist/bond.json` | Bond reward profiles by unit |
   | `website/dist/gifts.json` | Gift preferences, gift records, and Bond EXP rules |
   | `website/dist/assets/` | Images referenced by the source JSON |

## Regenerate the catalog

With the prepared inputs above, run this from the Codex repository. The Python
environment you use for the exporter needs [Pillow](https://pypi.org/project/Pillow/).

```bash
python3 tools/export_catalog.py /path/to/rogue-archive
```

A successful export for the current build reports 76 archetypes. Review the
diff to `data/catalog.json`, then open the local site and spot-check a character
portrait, an ability, a Bond reward, and a gift. The walking animation data
has its own exporter, [`tools/export_walking_sprites.py`](tools/export_walking_sprites.py),
which also needs the extracted Unity assets and IL2CPP type definitions.

### Update to a newer game release

Extract the new release into its own version directory. Compare the master
tables and rebuild any affected source dictionaries and artwork indexes against
that same release. Then update the exporter’s version, input paths, and
build-specific checks or mappings where the release changed them. The current
script deliberately checks table equality against its source archive and
expects the 3.19.2 roster size. If you see `Regenerate the source dictionary`,
the decoded table named in the error differs from the dictionary’s source.
Refresh that dictionary before exporting and review any resulting changes in
roster size, recruitment pools, and reward mappings.

## How to read the data

- Entries are in-game archetypes and variants. Some characters share a display
  name, and named templates can have their own fixed abilities or Bond rewards.
- Recruitment odds use the shipped banner weights and eligibility rules.
  Account unlocks and previous picks can change the pool in an actual draw.
- Bond and gift pages show fixed game data and the possible outcomes for
  preferences or rewards that vary by recruit.

Game names and artwork belong to room6 and their respective rights holders.
