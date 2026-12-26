"""Convert the native 7052 front-page textures to editor previews with FFmpeg."""
import argparse
import struct
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from panorama import blocks, items


def decode(vpk, ffmpeg):
    base = Path(__file__).resolve().parents[1]
    output = base / 'designer' / 'assets'
    stage = base / '.build'
    stage.mkdir(exist_ok=True)
    textures = {'trove': 'trove_of_terror', 'back': 'dark_carnival_act2_store_background',
                'front': 'dark_carnival_act2_store_foreground'}
    paths = {f'panorama/images/front_page/{stem}_png.vtex_c': name for name, stem in textures.items()}
    files = items(vpk, paths.__contains__)
    if files.keys() != paths.keys():
        raise ValueError(f'Game is missing front page textures: {paths.keys() - files.keys()}')
    with TemporaryDirectory(dir=stage) as directory:
        work = Path(directory)
        for key, raw in files.items():
            name = paths[key]
            data = dict(blocks(raw))[b'DATA']
            width, height = struct.unpack_from('<HH', data, 20)
            payload = raw[struct.unpack_from('<I', raw)[0]:]
            if name != 'trove':
                if (width, height) != (660, 968) or not payload.startswith(b'\x89PNG\r\n\x1a\n'):
                    raise ValueError(f'Unexpected Carnival texture: {key}')
                (work / f'{name}.png').write_bytes(payload)
                continue
            if ((width, height) != (660, 468) or data[26:28] != bytes([2, 1]) or
                    b'YCoCg' not in dict(blocks(raw))[b'RED2'] or len(payload) != width * height):
                raise ValueError(f'Unexpected Trove texture: {key}')
            # Scaled YCoCg stores luminance in alpha. Decoding as plain DXT5
            # would produce a green, translucent card in the editor.
            header = bytearray(128)
            struct.pack_into('<4s7I', header, 0, b'DDS ', 124, 0x81007, height, width, len(payload), 0, 1)
            header[44:48] = b'YCG2'
            struct.pack_into('<II4s', header, 76, 32, 4, b'DXT5')
            struct.pack_into('<I', header, 108, 0x1000)
            (work / 'trove.dds').write_bytes(header + payload)
        for label, inputs in [
                ('patch', ['-i', 'trove.dds', '-vf', 'scale=330:234:flags=lanczos']),
                ('carnival', ['-i', 'back.png', '-i', 'front.png', '-filter_complex',
                              '[0][1]overlay=format=rgb,scale=330:484:flags=lanczos'])]:
            subprocess.run([ffmpeg, '-nostdin', '-loglevel', 'error', *inputs,
                            '-c:v', 'libwebp', '-quality', '92', f'ground-{label}.webp'], cwd=work, check=True)
        for preview in work.glob('ground-*.webp'):
            preview.replace(output / preview.name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('vpk', type=Path)
    parser.add_argument('--ffmpeg', type=Path)
    args = parser.parse_args()
    decode(args.vpk, args.ffmpeg.resolve() if args.ffmpeg else 'ffmpeg')
