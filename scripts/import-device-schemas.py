#!/usr/bin/env python3
"""
Import block parameter schemas straight from the device's own property metadata.

Reads /Evil/Engine/Patch/{Block} (meta.properties) for each named block and writes:
  - an entry in docs/headrush/headrush-block-schemas.json
  - docs/headrush/block-schemas/{Category}/{Block}.json  (with the live moduleType)

Use this when firmware adds blocks. Blocks do not need to be in the loaded rig:
every block object exists under /Evil/Engine/Patch regardless of the chain.

Usage (from repo root):
  python3 scripts/import-device-schemas.py Clone:Neural_Amp_Modeler Reverb:Flora_Verb EQ:Graphic_Bass_EQ
  python3 scripts/import-device-schemas.py --host 192.168.1.172 Clone:Neural_Amp_Modeler

Afterwards add a row for each new block to docs/headrush/block-schemas/index.md.
"""

import argparse
import json
import os
import urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COMBINED = os.path.join(REPO, 'docs/headrush/headrush-block-schemas.json')
SPLIT_DIR = os.path.join(REPO, 'docs/headrush/block-schemas')

# UI-layout or device-computed properties — not part of a block's settable schema.
SKIP = {'labels', 'order', 'disabled', 'Curve'}


def get(host: str, path: str) -> dict:
    with urllib.request.urlopen(f'http://{host}/api/v1/subtree/{path}', timeout=15) as r:
        return json.load(r)


def convert(prop: dict) -> dict:
    """Device meta property → schema entry in the existing headrush-block-schemas format."""
    xo = prop.get('x-options', {})
    out: dict = {'type': prop.get('type', 'string')}
    if 'minimum' in prop and out['type'] in ('number', 'integer'):
        out['min'] = prop['minimum']
    if 'maximum' in prop and out['type'] in ('number', 'integer'):
        out['max'] = prop['maximum']
    if 'strings' in xo:
        out['options'] = xo['strings']
    if 'format' in xo:
        out['display_format'] = xo['format']
    if 'default' in xo:
        out['default'] = xo['default']
    if 'fileType' in xo:
        out['file_type'] = xo['fileType']
    if 'startPath' in xo:
        out['start_path'] = xo['startPath']
    if prop.get('readOnly'):
        out['read_only'] = True
    out['verified'] = True
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('blocks', nargs='+', help='Category:Block_Name (URL form, underscores)')
    ap.add_argument('--host', default='headrushcore.local')
    args = ap.parse_args()

    module_types = list(get(args.host, 'Evil/API/Blocks').values())[0]['value']['ModuleTypes']
    combined = json.load(open(COMBINED))

    for spec in args.blocks:
        category, key = spec.split(':', 1)
        display = key.replace('_', ' ')
        meta = get(args.host, f'Evil/Engine/Patch/{key}')[f'/Evil/Engine/Patch/{key}']['meta']['properties']
        schema = {k: convert(v) for k, v in sorted(meta.items()) if k not in SKIP}
        combined[key] = schema

        os.makedirs(os.path.join(SPLIT_DIR, category), exist_ok=True)
        with open(os.path.join(SPLIT_DIR, category, f'{key}.json'), 'w') as f:
            json.dump({'moduleType': module_types.index(display), key: schema}, f, indent=2)
            f.write('\n')
        print(f'{display}: moduleType {module_types.index(display)}, {len(schema)} params')

    with open(COMBINED, 'w') as f:
        json.dump(combined, f, indent=2)
        f.write('\n')


if __name__ == '__main__':
    main()
