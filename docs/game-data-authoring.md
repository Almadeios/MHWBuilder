# Maintaining game data

Edit **`data/master/`**. The files under `src/data/compact/`, `src/data/detailed/` and
`src/data/ids/` are generated runtime data. You no longer need to maintain both a
compact and detailed entry by hand.

## Open the visual editor

The **Game** selector separates MHW from MHWA. MHW retains the existing catalogs
in `data/master` and its generated runtime files in `src/data`. MHWA is explicitly
in preparation: `data/mhwa/readiness.json` contains no invented catalog schema,
charm rules or assumed shared decorations. Its future runtime location is
`src/data/mhwa`, never the MHW output directory.

Editor reads, writes, deletion and Excel previews are scoped to the selected game.
MHWA editing and generation are blocked until a dedicated schema and ruleset are
implemented. Selecting MHWA shows its preparation screen instead of the MHW forms.
Restart the editor server after installing this change.

The application remembers the selected game. Existing unprefixed local-storage
keys remain owned by MHW, preserving inventories, builds, charms and blacklists;
MHWA has a reserved `mhwa:` namespace with no fallback to MHW values. Legacy shared
links open MHW even if MHWA was last selected. The MHWA screen does not mount the
MHW storage provider, optimizer, saved-build screen or charm generator.

To enable MHWA later, implement its own catalog schema, compiler, editor adapter,
runtime entry, ruleset and ID namespace, then confirm compatibility explicitly.
Changing the profile's status alone does not enable the base-game engine for MHWA.
The shared profile registry is `src/data/game-profiles.json`; only MHW currently
has an implemented runtime and authoring adapter.

Double-click **`Open Data Editor.cmd`** in the project folder. Alternatively:

```powershell
npm run data:editor
```

Your browser opens at **http://127.0.0.1:4190**. Keep the terminal window open while
editing. This editor is local to your workspace; it is not exposed by the deployed
builder and does not need an account.

1. Choose a content type on the left and search for an entry.
2. Select it to edit, or click **Duplicate** / **+ New**.
3. Fill in the forms: skills, slots, resistances, stats, levels or bonus requirements.
4. Click **Save to app**. It saves the source and generates runtime files in one action.
5. Reload the builder to see the changes. If you use an installed desktop build,
   rebuild that version to include the updated data.

**Preview changes** is optional. Errors appear in the editor without discarding
your draft. Published names stay locked; duplicate an entry to create a new variant.
Enter a new expansion name in the Expansion field to register it on save.

**Delete** is available for every saved catalog entry, including skills, set bonuses
and group bonuses. Confirming removes the entry and regenerates the builder data.
Permanent IDs remain reserved. If equipment or charm rules still use a skill or
bonus, the editor lists those references; remove them before deleting the entry.
Charm rules have separate **Delete group** and **Delete template** buttons; save
those changes with **Save to app**.

Choose **Charm generation rules** to edit skill groups, maximum skill levels,
rarity templates and allowed armor/weapon slot combinations through forms.
Use **Effects** on skills, set bonuses and group bonuses to define supported
calculations through forms. Descriptions alone do not apply bonuses. Unusual
mechanics (for example, a triggered explosion) still need runtime code.
### Import multiple entries from Excel

Choose a catalog category and an existing entry, then click **Download Excel
template**. On the `Items` sheet, fill `Name` and change the copied properties.
Duplicate that row to add more entries. `Copy from` must name an existing entry
in the selected category; the `Available names` sheet lists names you can use.

Save as `.xlsx`, click **Import Excel**, and review the list before pressing
**Import entries**. The whole batch is saved together. Errors prevent all writes;
existing names, reserved names and identical contents are rejected. This workflow
adds entries; use the visual editor to update existing ones.

Blank cells keep the source value. `[clear]` empties a text or list field. Lists
use `|`: slots `3 | 2 | 1`, skills `Attack Boost=3 | Critical Eye=2`. IDs are
assigned automatically. Effects and complex weapon details are inherited from
`Copy from` and can be edited afterward in the editor. Limits: 500 entries, 2 MB,
plain values only (no formulas). Charm-generation rules remain in their own form.

Restart the editor server after updating it to enable the Excel buttons. No data
is written by downloading a template or previewing an import.

### Configure skill and bonus effects

1. Open a skill or bonus and click **Configure effects**, then **+ Add effect**.
2. Choose an effect and condition; enter an amount for every level.
3. Add any additional effects, then click **Save to app** and reload the builder.

For +5 attack, choose **Raw attack: add flat amount**, **Always**, and enter `5`.
For affinity of +5/+10/+15 percentage points, enter `5`, `10`, `15` at the three
levels. These are totals: level three grants +15, not +30. For critical damage,
`5` adds five percentage points to the normal 125% multiplier (130% total without
other critical modifiers). Percentage attack and element amounts also use `5`
for 5%, not `0.05`.

Set and group effects activate at their configured piece thresholds. The existing
search optimizer still assumes standard set tiers of 2/4 pieces and groups of 3;
use those thresholds for search compatibility.

Supported fields include raw attack, affinity, critical damage, elemental attack,
defense and each elemental resistance. Elemental effects can be limited to one
weapon element. Defense and resistance effects are unconditional; resistance
effects participate in resistance targets and decoration fitting. Conditional
damage effects expose the corresponding activation toggle in the builder.

Configuring an existing entry replaces its built-in damage effects; include every
damage effect you want to keep. Configured resistance entries replace their
built-in resistance contribution too. An empty configured list disables those
effects. **Use built-in mechanics instead** removes the override. New entries
without configured effects have no automatic calculation based on descriptions.

The editor saves rules in the entry's `data.effects` and generates
`src/data/skill-effects.json`. Do not edit the generated file by hand.

## Everyday workflow

From the repository root:

```powershell
# Duplicate a similar existing piece; this assigns a new permanent ID.
npm run data:clone -- head "Hope Mask" "My New Helm"

# Edit the new entry in data/master/head.json, then:
npm run data:validate
npm run data:preview
npm run data:generate
npm run data:check
npm run data:test
```

`clone` changes only the master catalog. It does not change the running app's
files. `preview` is read-only. `generate` validates the entire dataset before
writing and leaves unchanged files untouched. It stages the changed files and
restores originals if a replacement fails. Keep the master and generated changes
in the same Git commit.

`data:check` exits unsuccessfully if runtime data is stale. Web/desktop builds and
CI run this check. CI also runs the pipeline tests. The tool uses Node's standard
library; no additional dependencies, account or server are needed.

## The record you edit

A master catalog contains an array of readable records:

```json
{
  "id": 1287,
  "name": "My New Helm",
  "expansion": "base",
  "data": {
    "type": "head",
    "rank": "high",
    "rarity": 8,
    "description": "Description shown in the builder.",
    "defense": 68,
    "fireResistance": 2,
    "waterResistance": -1,
    "thunderResistance": 0,
    "iceResistance": 0,
    "dragonResistance": 3,
    "skills": { "Dragon Resistance": 2 },
    "slots": [3, 1],
    "setSkill": [],
    "groupSkill": []
  }
}
```

The ID above is illustrative: use the ID assigned by `clone`. Negative elemental
resistances are valid. Skill names must exist, skill levels cannot exceed their
maximum, and bonus names must reference existing set/group skills. Missing stats,
duplicate names/IDs, invalid slots and broken charm-rule references produce
errors identifying the affected item.

## Catalogs and duplication examples

| Content | Master file / `--kind` | Main fields |
| --- | --- | --- |
| Armor | `head`, `chest`, `arms`, `waist`, `legs` | Defense, five resistances, rank, skills, slots, bonuses |
| Charms | `talisman` | Skills; optional `slots` and `weaponSlots` |
| Decorations | `decoration` | `type` (armor/weapon), `slot`, skills |
| Ordinary skills | `skills` | Type, icon, description, one description per level |
| Set bonuses | `set-skills` | Effect name, levels, `piecesPerLevel` |
| Group bonuses | `group-skills` | Effect name, `pieces`, description |
| Weapons | Weapon type, e.g. `long sword` | Attack, affinity, defense, slots, skill name/level entries and weapon metadata |

```powershell
npm run data:clone -- skills "Agitator" "My New Skill"
npm run data:clone -- decoration "Adapt Jewel 1" "My New Jewel 1"
npm run data:clone -- "long sword" "Hope Edge I" "My New Blade"
```

Add a skill before referencing it from equipment. The maximum skill level is
inferred from the number of `data.levels` entries. Derived skill lists, icons,
bonus-to-effect maps and armor-to-bonus links are generated automatically.

`charm-rules.json` is the single editable source for legal charm groups/templates.
Its groups refer to ordinary skills, and templates refer to existing group IDs.
`conditions.json`, `defense-levels.json` and `internal-blacklist.json` are also
managed here. The decoration inventory remains user/default inventory data and
is deliberately outside this pipeline.

## Adding an expansion

1. Add its identifier to `config.json` → `expansions` (for example, `expansion-1`).
2. Use the editor Expansion field, or pass `expansion-1` as the fourth positional clone argument.
3. Validate and preview before generating.

Expansion tags and authoring limits are metadata for this pipeline and the future
editor. **They do not yet enable expansion filtering in the app.** The optimizer
currently searches high rank; master-rank records generate a warning. Similarly,
nonstandard set thresholds and group thresholds are flagged because the optimizer
still has assumptions about 2/4-piece sets and 3-piece groups. Supporting these
requires a separate runtime change with search tests.

## Skill mechanics are separate from skill descriptions

Cloned skills/bonuses start with `mechanicsStatus: "review-required"`. Validation
prints a warning when no configured effects exist. Use the Effects form for
supported calculations. Descriptions do not implement behavior. Unsupported
special mechanics still require implementation in the relevant runtime module
(including `src/util/damageScoring.js`).

Existing skills are tagged `legacy`: that preserves their current behavior and
is **not** a claim that every effect is fully modeled. The status is authoring
metadata, not an in-app badge. Configured effects explicitly override the legacy
damage calculation for that entry; they do not automatically model arbitrary
mechanics described in text.

## Stable IDs and saved builds

`ids.json` reserves IDs in four namespaces: equipment (armor/charms), skills
(including bonuses), decorations and weapons. Clone allocates above all existing
and reserved IDs. Generation reserves new IDs. Existing URL IDs are unchanged;
weapon IDs are available to future tooling without changing current weapon UI.

Never renumber IDs, recycle them, or edit the registry to work around an error.
The validator rejects changing an existing ID, renaming a published entry or
removing a published record. Existing saved builds and blacklists still use names
in places, so renaming requires a runtime migration; stable IDs alone do not solve
that. To retire equipment from search, retain its record and add its name to
`internal-blacklist.json`. The historical `None` equipment ID remains reserved.

## Compatibility notes from the initial migration

The first import contains **2,832 records across 24 catalogs**. Tests verify that
all generated files match the preexisting runtime data semantically, and
`data:generate` is initially a no-op.

`compatibility.json` documents deliberate preservation of legacy data:

- Rompomask Alpha has defense 68 in display data and 66 in search data.
- Arkvulcan Mail, Vambraces, Coil and Greaves Gamma have different ice/thunder
  resistance ordering between their display and search records.
- Existing bonus armor lists omit some matching pieces; those omissions remain
  explicit. Newly added matching armor is linked automatically.
- Existing icon mappings, list order and the omission of Rice Ball from the armor
  skill list are preserved.

These are migration exceptions, not a second general-purpose authoring source.
Correct a known discrepancy only after verifying the intended game value: update
its master record and remove the matching compatibility exception in the same
change. Preview makes the resulting runtime changes visible.

Old `src/data/manual/` files, raw `src/data/skills/` import snapshots (except the
generated `skill-icon-map.json`), spreadsheets and `src/templates/data-templates/`
are historical references. The generator does not read them. Do not paste new
content into them expecting the app to update.
