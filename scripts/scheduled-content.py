"""Seal local door contents and unpack only entries due for GitHub Pages."""

import argparse
import hashlib
import io
import json
import subprocess
import tarfile
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
SEALED = ROOT / 'scheduled-content'
VIENNA = ZoneInfo('Europe/Vienna')
QUICKNET = '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971'
GENESIS = 1692803367
PERIOD = 3
RELAYS = ('https://api.drand.sh/', 'https://api2.drand.sh/', 'https://drand.cloudflare.com/')
TLE_URL = 'https://github.com/drand/tlock/releases/download/v1.2.0/tlock_1.2.0_linux_amd64.tar.gz'
TLE_SHA256 = '0fda1e0fedffab82217cbd90e0b8b2a9d42df88a361b2dd890d8fac173b5dc57'


def release_at(day):
    return datetime(2026, 12, day, tzinfo=VIENNA)


def release_round(day):
    # Round 1 is at genesis. Round up so the beacon cannot precede midnight.
    seconds = int(release_at(day).timestamp()) - GENESIS
    return 1 + (seconds + PERIOD - 1) // PERIOD


def install_tle(directory):
    with urlopen(TLE_URL, timeout=30) as response:
        archive = response.read()
    if hashlib.sha256(archive).hexdigest() != TLE_SHA256:
        raise RuntimeError('Die Prüfsumme des tlock-Werkzeugs stimmt nicht.')
    executable = Path(directory) / 'tle'
    with tarfile.open(fileobj=io.BytesIO(archive), mode='r:gz') as tar:
        with tar.extractfile('tle') as binary:
            executable.write_bytes(binary.read())
    executable.chmod(0o700)
    return executable


def tlock(tle, payload, *args):
    for relay in RELAYS:
        try:
            result = subprocess.run(
                [str(tle), '-n', relay, '-c', QUICKNET, *args],
                input=payload, capture_output=True, timeout=25, check=False,
            )
        except subprocess.TimeoutExpired:
            continue
        if result.returncode == 0:
            return result.stdout
    raise RuntimeError('Der Zeitdienst konnte den Vorgang nicht abschließen.')


def seal(tle, days):
    source = ROOT / 'private-content'
    entries = json.loads((source / 'tuerchen.json').read_text(encoding='utf-8'))
    SEALED.mkdir(exist_ok=True)
    for day in days:
        entry = entries[str(day)]
        picture = (source / 'bilder' / f'{day}.webp').read_bytes()
        header = json.dumps({'day': day, 'entry': entry}, ensure_ascii=False).encode()
        locked = tlock(tle, header + b'\n' + picture, '-e', '-r', str(release_round(day)))
        (SEALED / f'{day:02}.tle').write_bytes(locked)


def unpack(tle, days, output):
    pictures = output / 'bilder'
    pictures.mkdir(parents=True, exist_ok=True)
    entries = {}
    for day in days:
        locked = (SEALED / f'{day:02}.tle').read_bytes()
        header, _, picture = tlock(tle, locked, '-d').partition(b'\n')
        data = json.loads(header)
        if data['day'] != day or not picture.startswith(b'RIFF') or picture[8:12] != b'WEBP':
            raise RuntimeError(f'Ungültiges Inhaltspaket für Türchen {day}.')
        entries[str(day)] = data['entry']
        (pictures / f'{day}.webp').write_bytes(picture)
    (output / 'tuerchen.json').write_text(json.dumps(entries, ensure_ascii=False), encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tle', type=Path, help='Lokal vorhandenes tlock-Werkzeug')
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('seal').add_argument('days', nargs='+', type=int, choices=range(2, 25))
    commands.add_parser('unpack').add_argument('output', type=Path)
    args = parser.parse_args()

    if args.command == 'seal':
        days = args.days
    else:
        today = datetime.now(VIENNA)
        days = [day for day in range(2, 25) if today >= release_at(day) and (SEALED / f'{day:02}.tle').is_file()]
    if not days:
        return

    with TemporaryDirectory() as directory:
        tle = args.tle or install_tle(directory)
        if args.command == 'seal':
            seal(tle, days)
        else:
            unpack(tle, days, args.output)


if __name__ == '__main__':
    main()
