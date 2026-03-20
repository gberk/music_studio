#!/usr/bin/env python3
"""
scripts/reconcile-schemas.py

Reconciles docs/headrush-block-schemas.json against docs/block-probe-log.json.

For each block present in both sources, compares params and annotates the schema:
  - Name match:          param in both with same name     → verified: true
  - Label match:         log param's label == schema name → api_name corrected, verified: true
  - Log-only:            param on device, not in schema   → added with verified: true, range: null
  - Schema-only:         param in schema, not on device   → marked schema_only: true, verified: false

Blocks in the log but missing from the schema entirely are added as new entries.
Blocks in the schema but missing from the log are left untouched (unverified).

Run:  python3 scripts/reconcile-schemas.py
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
SCHEMA_PATH = ROOT / "docs" / "headrush-block-schemas.json"
LOG_PATH    = ROOT / "docs" / "block-probe-log.json"

UNIVERSAL = {
    "PostGain", "PreGain", "SltEQF", "SltEQG", "SltEQHP", "SltEQLP",
    "SltEQOn", "SltEQQ", "SltMix", "Colour", "PresetName", "On",
    "In-Bus", "disabled", "labels", "order",
}


def schema_key_to_name(key: str) -> str:
    """Convert schema dict key (underscored) to block display name (spaced)."""
    return key.replace("_", " ")


def name_to_schema_key(name: str) -> str:
    """Convert block display name to the underscore form used in the schema."""
    return name.replace(" ", "_")


def reconcile_block(
    block_name: str,
    schema_params: dict,
    log_params: dict,
    stats: dict,
) -> dict:
    """
    Return an updated schema_params dict with 'verified' annotations added.
    log_params: {param_name: {type, label, values_seen}}
    schema_params: {param_name: {type, min?, max?, options?, default?, ...}}
    """
    result = {}

    # Build a label→log_param_name index for label-match resolution.
    label_index: dict[str, str] = {}
    for log_param, log_info in log_params.items():
        lbl = (log_info.get("label") or "").strip()
        if lbl:
            label_index[lbl] = log_param

    log_accounted = set()

    for schema_param, schema_info in schema_params.items():
        if schema_param in UNIVERSAL:
            result[schema_param] = {**schema_info, "verified": True}
            log_accounted.add(schema_param)
            stats["universal"] += 1
            continue

        entry = dict(schema_info)

        if schema_param in log_params:
            # Case 1: exact name match.
            entry["verified"] = True
            log_accounted.add(schema_param)
            stats["name_match"] += 1

        elif schema_param in label_index:
            # Case 2: schema name matches a log param's UI label.
            # The API uses a different param name than the docs said.
            api_name = label_index[schema_param]
            entry["verified"] = True
            entry["api_name"] = api_name   # record the real API name
            log_accounted.add(api_name)
            stats["label_match"] += 1
            print(
                f"  RENAME  {block_name}.{schema_param!r} → api_name={api_name!r}"
            )

        else:
            # Case 4: schema-only — device doesn't have this param.
            entry["verified"] = False
            entry["schema_only"] = True
            stats["schema_only"] += 1
            print(f"  SCHEMA-ONLY  {block_name}.{schema_param!r}")

        result[schema_param] = entry

    # Case 3: params on the device not in the schema at all.
    for log_param, log_info in log_params.items():
        if log_param in UNIVERSAL or log_param in log_accounted:
            continue

        typ = log_info.get("type", "number")
        new_entry: dict = {"type": typ, "verified": True}

        if typ == "integer":
            vals = [v for v in log_info.get("values_seen", []) if isinstance(v, (int, float))]
            if vals:
                new_entry["min"] = float(min(vals))
                new_entry["max"] = None   # upper bound unknown without a sweep
            new_entry["options"] = None   # unknown without sweep
        elif typ == "number":
            new_entry["min"] = 0.0
            new_entry["max"] = 1.0       # normalized; actual UI range unknown
            new_entry["default"] = None
        elif typ == "boolean":
            vals = log_info.get("values_seen", [])
            new_entry["default"] = vals[0] if vals else None

        label = log_info.get("label", "")
        if label:
            new_entry["label"] = label

        result[log_param] = new_entry
        stats["log_only"] += 1
        print(f"  LOG-ONLY  {block_name}.{log_param!r}  (label={label!r})")

    return result


def main() -> None:
    with open(SCHEMA_PATH) as f:
        schema: dict = json.load(f)
    with open(LOG_PATH) as f:
        log: dict = json.load(f)

    # Build a lookup from display name → schema key (handles underscore ↔ space).
    name_to_key = {schema_key_to_name(k): k for k in schema}

    stats = {
        "name_match": 0,
        "label_match": 0,
        "log_only": 0,
        "schema_only": 0,
        "universal": 0,
        "new_blocks": 0,
        "unverified_blocks": 0,
    }

    for block_display_name, log_params in log.items():
        schema_key = name_to_key.get(block_display_name)

        if schema_key is None:
            # Block in log but not in schema — add it as a new entry.
            schema_key = name_to_schema_key(block_display_name)
            schema[schema_key] = {}
            name_to_key[block_display_name] = schema_key
            stats["new_blocks"] += 1
            print(f"NEW BLOCK  {block_display_name!r}")

        schema_params = schema[schema_key]

        if not schema_params:
            # Schema has a placeholder but no params yet; populate from log.
            updated = {}
            for log_param, log_info in log_params.items():
                if log_param in UNIVERSAL:
                    continue
                typ = log_info.get("type", "number")
                entry: dict = {"type": typ, "verified": True}
                label = log_info.get("label", "")
                if label:
                    entry["label"] = label
                updated[log_param] = entry
            schema[schema_key] = updated
            stats["new_blocks"] += 1
            continue

        schema[schema_key] = reconcile_block(
            block_display_name, schema_params, log_params, stats
        )

    # Mark blocks in schema with no log coverage as unverified.
    for schema_key, schema_params in schema.items():
        display_name = schema_key_to_name(schema_key)
        if display_name not in log:
            for param_info in schema_params.values():
                if "verified" not in param_info:
                    param_info["verified"] = False
            stats["unverified_blocks"] += 1

    with open(SCHEMA_PATH, "w") as f:
        json.dump(schema, f, indent=2)

    print(f"""
Reconciliation complete → {SCHEMA_PATH}

  Name matches (verified):     {stats['name_match']}
  Label matches (api_name set): {stats['label_match']}
  Log-only (added to schema):  {stats['log_only']}
  Schema-only (flagged):       {stats['schema_only']}
  Universal (auto-verified):   {stats['universal']}
  New blocks added:            {stats['new_blocks']}
  Blocks with no log coverage: {stats['unverified_blocks']}
""")


if __name__ == "__main__":
    main()
