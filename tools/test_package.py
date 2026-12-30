"""No USB or built APK needed. Run with python3 -B tools/test_package.py."""
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile
import package


class BundleChecks(unittest.TestCase):
    def test_chip_and_image_hash_are_required(self):
        data=bytearray(64)
        data[0], data[12], data[23] = 0xe9,5,1
        data.extend(hashlib.sha256(data).digest())
        package.image32(data,5,96)
        with self.assertRaises(ValueError):
            package.image32(data,13,96)
        with self.assertRaises(ValueError):
            package.image32(data,5,95)
        data[42]^=1
        with self.assertRaises(ValueError):
            package.image32(data,5,96)

    def test_c6_cannot_use_the_c3_table_or_change_the_gap(self):
        data=bytearray()
        for t,sub,start,size,name in [(1,2,0x9000,0x6000,b'nvs'),(1,1,0xf000,0x1000,b'phy_init'),
                                      (0,0,0x60000,0x160000,b'factory')]:
            data.extend(struct.pack('<HBBII16sI',0x50aa,t,sub,start,size,name,0))
        data+=b'\xeb\xeb'+b'\xff'*14+hashlib.md5(data).digest()
        data+=b'\xff'*(0xc00-len(data))
        package.table(data,0x60000,0x160000)
        with self.assertRaises(ValueError):
            package.table(data,0x10000,0x100000)
        data[112]^=1
        with self.assertRaises(ValueError):
            package.table(data,0x60000,0x160000)

    def test_source_selection_excludes_signing_material_and_working_files(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(package,'ROOT',Path(folder).resolve()):
            for name in ('README.md','LICENSE','NOTICE','android/.android-cache/debug.keystore','android/local.properties',
                         'android/app/build/local.json','radio/c6/private/profile.bin','web/tests/real.stream',
                         'web/user.stream','build/pre-integration/original.tar','radio/esp8266/build/key.h',
                         'video/firmware/lcd/sd.img','video/firmware/lcd/main/FPV00001.AVI',
                         'video/firmware/lcd/receiver/session.bin','video/firmware/tests/card/results.log'):
                p=Path(folder)/name
                p.parent.mkdir(parents=True,exist_ok=True)
                p.write_text('test')
            self.assertEqual(package.sources(),{name:b'test' for name in ('README.md','LICENSE','NOTICE')})

    def test_source_has_the_complete_lcd_panel_and_its_fixture_headers(self):
        names=set(package.sources())
        required={'web/display.css','web/display.mjs','web/display-media.mjs','web/display-link.mjs',
                  'web/tests/display-modes.cjs','web/tests/display-media.test.mjs',
                  'web/tests/display-screens.cjs','docs/c5-lcd.md',*(f'docs/media/lcd147-{view}-{lang}.png' for view in ('menu','screens') for lang in ('en','es')),
                  'video/firmware/lcd/lang/en.json','video/firmware/lcd/lang/es.json',
                  'video/firmware/tests/lcd_gallery.c','docs/lcd147/measurements.json',
                  'tools/lcd-art.mjs','video/firmware/lcd/assemble.sh','video/firmware/lcd/target.py',
                  'video/firmware/lcd/partitions.csv','video/firmware/lcd/sdkconfig.defaults',
                  'video/firmware/lcd/CMakeLists.txt','video/firmware/lcd/main/CMakeLists.txt',
                  'video/firmware/lcd/main/lcd_art.h','video/firmware/lcd/receiver/lcd_media_tx.c',
                  'video/firmware/tests/card/memory.h','video/firmware/tests/card/ff.h',
                  'video/firmware/tests/card/esp_err.h'}
        self.assertEqual(required-names,set())

    def test_lcd_gallery_pairs_each_screen_with_both_languages(self):
        source=package.sources()
        guide=source['docs/c5-lcd.md'].decode()
        sections=guide.split('## English\n',1)[1].split('## Español\n',1)
        for lang,section in zip(('en','es'),sections,strict=True):
            screens=re.findall(r'!\[[^\]]+\]\(media/lcd147-([a-z]+)-([a-z]+)\.png\)',section)
            expected=['connect','control','scan','test','video','diagnostics','recording','files','boot','menu','card']
            self.assertEqual(screens,[(name,lang) for name in expected])
            for name in expected:
                image=source[f'docs/media/lcd147-{name}-{lang}.png']
                self.assertTrue(image.startswith(b'\x89PNG\r\n\x1a\n'))
                self.assertNotEqual(image,source[f"docs/media/lcd147-{name}-{'es' if lang=='en' else 'en'}.png"])

    def test_lcd_row_counts_in_the_package_match_the_bench_table(self):
        source=package.sources()
        data=json.loads(source['docs/lcd147/measurements.json'])
        guide=source['video/firmware/lcd/USB.md'].decode()
        versions=('tint','v1','mix')
        for version in versions:
            self.assertEqual([r['scene'] for r in data[version]],['fit','drift','night','text','wide','fit'])
        for runs in zip(*(data[v] for v in versions),strict=True):
            cells=[]
            for r in runs:
                self.assertEqual(r['rows_needed'],172*r['target'])
                loss=100*r['lost']/r['rows_needed']
                self.assertEqual(round(loss,4),r['lost_pct'])
                self.assertEqual(round(1000*r['ok']/r['ms'],3),r['fps'])
                cells.append(f"{loss:.3f}%")
            self.assertIn('| '+' | '.join(cells)+' |',guide)

    def test_guides_in_the_package_link_only_to_files_in_the_package(self):
        names=set(package.sources())
        missing=set()
        for name in names:
            if not name.endswith('.md'):
                continue
            for target in re.findall(r'\]\(([^)#\s]+)',package.read(name).decode()):
                if re.match(r'[a-z]+:',target):
                    continue
                path=os.path.normpath(os.path.join(os.path.dirname(name),target))
                if path not in names and not any(other.startswith(path+'/') for other in names):
                    missing.add((name,target))
        self.assertEqual(missing,set())

    def test_archive_readback_and_modes(self):
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'bundle.zip'
            package.write_zip(path,'viewer',{'a.sh':b'echo','b.txt':b'hi'})
            with ZipFile(path) as archive:
                self.assertEqual(archive.getinfo('viewer/a.sh').external_attr>>16 & 0o777,0o755)
                self.assertEqual(archive.getinfo('viewer/b.txt').external_attr>>16 & 0o777,0o644)
                self.assertIn(hashlib.sha256(b'hi').hexdigest(),archive.read('viewer/SHA256SUMS').decode())
            with self.assertRaises(ValueError):
                package.write_zip(path,'viewer',{'bad/../ignored':b'unsafe'})


if __name__=='__main__':
    unittest.main()
