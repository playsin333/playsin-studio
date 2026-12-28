"""Compute single-hero fixtures from original packs without Studio's index."""
import hashlib
import sys
from pathlib import Path

from panorama import package
from prepare_hero_mixer import AMBIENT, ROOT, TIDE_FISH, TIDE_GEAR, check, load, read_packs, repack


def fingerprints(packs, owners):
    return {bit: {p: (owners[p], hashlib.sha256(data).digest()) for p, data in assets.items()}
            for bit, assets in packs.items()}


def main(folder, dest):
    roster = load(ROOT / 'designer/assets/abilities/heroes.json')
    heroes = {hero['key']: hero['id'] for hero in sorted(roster, key=lambda row: row['id'])}
    check(len(heroes) == len(set(heroes.values())) == 128, 'Unexpected hero roster')
    packs, owners, expected, version = read_packs(folder, heroes)
    with dest.open('x', encoding='ascii', newline='\n') as out:
        for bit, assets in packs.items():
            used = set()
            for position, (key, hero) in enumerate(heroes.items()):
                subset = {p: blob for p, blob in assets.items() if owners[p] in (0, hero)}
                check(any(p.startswith('models/heroes/') for p in subset), f'Missing model for {key}')
                check((AMBIENT in subset) == (key == 'wisp'), f'Wrong Io effect for {key}')
                scales = sum('/scales6' in p for p in subset)
                check(scales == (3 if bit == 1 and key == 'tidehunter' else 0), f'Wrong scales for {key}')
                gear = sum(p.startswith('materials/models/heroes/tidehunter/') or
                           '/anchor9_png_' in p or '/fish9_png_' in p for p in subset)
                check(gear == (4 if version == 9 and bit == 1 and key == 'tidehunter' else 0),
                      f'Wrong Tidehunter equipment materials for {key}')
                fish = {TIDE_FISH} if bit == 1 and key == 'tidehunter' else set()
                check(TIDE_GEAR & subset.keys() == fish, f'Wrong equipment model for {key}')
                check(sum(owners[p] == 0 for p in subset) == 3, f'Wrong shared resources for {key}')
                digest = hashlib.sha256(package(subset)).hexdigest().upper()
                print(bit, expected[bit].upper(), position, key, digest, *sorted(subset), sep='\t', file=out)
                used.update(subset)
            check(used == assets.keys(), f'Uncovered reference files for style {bit}')
    return fingerprints(packs, owners)


def previous(folder, dest):
    heroes = {hero['key']: hero['id'] for hero in load(ROOT / 'designer/assets/abilities/heroes.json')}
    packs, owners, _, version = read_packs(folder, heroes)
    check(version == 8, 'The previous packs must be V8')
    choices = {heroes['wisp']: 2, heroes['ogre_magi']: 1, heroes['chaos_knight']: 2}
    with dest.open('xb') as out:
        out.write(repack(packs, owners, choices))


def earlier_v9(folder, dest, current, tag):
    heroes = {hero['key']: hero['id'] for hero in load(ROOT / 'designer/assets/abilities/heroes.json')}
    packs, owners, _, version = read_packs(folder, heroes)
    check(version == 9 and TIDE_FISH not in packs[1], f'Expected earlier {tag} packs')
    for bit, old in fingerprints(packs, owners).items():
        new = current[bit]
        changed = {p for p in old.keys() | new.keys() if old.get(p) != new.get(p)}
        expected = {heroes['tiny'], heroes['bex']}
        if bit == 1:
            expected.update((heroes['tidehunter'], heroes['wisp']))
        actual = {pack[p][0] for p in changed for pack in (old, new) if p in pack}
        check(actual == expected, f'{tag} style {bit} changed unexpected heroes: {sorted(changed)}')
        check(new.keys() - old.keys() == ({TIDE_FISH} if bit == 1 else set()) and not old.keys() - new.keys(),
              f'{tag} style {bit} unexpected resource list')
        check(not any(p.endswith('/fish.vmat_c') or '/fish9_png_' in p for p in changed),
              f'{tag} fish material changed')
        if tag == 'v9b':
            check(all(p.endswith('.vmdl_c') for p in changed), 'V9c must only change models')
        print(f'Changed {tag} style {bit} resources:', ', '.join(sorted(changed)))
    mixed = {heroes['wisp']: 1, heroes['ogre_magi']: 2, heroes['chaos_knight']: 1,
             heroes['tiny']: 2, heroes['tidehunter']: 1}
    stable = {heroes['wisp']: 2, heroes['ogre_magi']: 1, heroes['chaos_knight']: 2}
    for name, pick in [('fernando', mixed), ('verity', {**stable, heroes['tidehunter']: 2}), ('stock', stable)]:
        with (dest / f'{tag}-{name}.vpk').open('xb') as out:
            out.write(repack(packs, owners, pick))


if __name__ == '__main__':
    current = main(Path(sys.argv[1]), Path(sys.argv[2]))
    if len(sys.argv) > 3:
        previous(Path(sys.argv[3]), Path(sys.argv[2]).with_name('v8-mixed.vpk'))
    if len(sys.argv) > 4:
        earlier_v9(Path(sys.argv[4]), Path(sys.argv[2]).parent, current, 'v9')
    if len(sys.argv) > 5:
        earlier_v9(Path(sys.argv[5]), Path(sys.argv[2]).parent, current, 'v9b')
