"""No USB or built APK needed. Run with python3 -B tools/test_package.py."""
import hashlib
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
                         'web/user.stream','build/pre-integration/original.tar','radio/esp8266/build/key.h'):
                p=Path(folder)/name
                p.parent.mkdir(parents=True,exist_ok=True)
                p.write_text('test')
            self.assertEqual(package.sources(),{name:b'test' for name in ('README.md','LICENSE','NOTICE')})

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
