#!/usr/bin/env python3
"""Create local, self-checked esp-fpv bundles without opening USB or sending data."""
from hashlib import md5, sha256
from io import BytesIO
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / 'build'
C3 = 'radio/firmware/build/'
C6 = 'radio/c6/build/'
TX = 'radio/esp8266/build/esp-fpv-esp8266-tx.bin'
PORTABLE = ('index.html', 'capturadora.html', 'README.md', 'LICENSE-groundstation.txt', 'NOTICE-model.txt')
LEGAL = ('LICENSE', 'NOTICE')
APPS = {
    'esp32c3': (5, 2, 0x10000, 0x100000,
                (C3+'bootloader.bin', C3+'partition-table.bin', C3+'esp_sdr.bin'),
                (b'CONTROLS 1', b'BENCH65 READY 2')),
    'esp32c6': (13, 4, 0x60000, 0x160000,
                (C6+'bootloader/bootloader.bin', C6+'partition_table/partition-table.bin', C6+'c6_monitor.bin'),
                (b'C6MON 1 ESP32-C6 RX-ONLY ELRS3-250', b'WATCHING')),
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(name):
    path = ROOT / name
    require(path.is_file() and path.resolve() == path, 'Missing or indirect input: '+name)
    data = path.read_bytes()
    require(data, 'Empty input: '+name)
    return data


def image32(data, chip, limit):
    require(56 <= len(data) <= limit and data[0] == 0xe9, 'Invalid ESP32 image size or magic')
    require(int.from_bytes(data[12:14],'little') == chip, 'Wrong ESP32 target')
    require(data[23] == 1 and sha256(data[:-32]).digest() == data[-32:], 'Damaged ESP32 image')


def table(data, address, size):
    require(len(data) == 0xc00 and data[96:112] == b'\xeb\xeb'+b'\xff'*14, 'Invalid partition table')
    require(md5(data[:96]).digest() == data[112:128], 'Damaged partition table')
    require(data[128:] == b'\xff'*(len(data)-128), 'Extra partitions')
    expected = ((1,2,0x9000,0x6000,b'nvs'), (1,1,0xf000,0x1000,b'phy_init'),
                (0,0,address,size,b'factory'))
    for index, (ptype,subtype,offset,length,name) in enumerate(expected):
        record = struct.unpack_from('<HBBII16sI', data, index*32)
        require(record == (0x50aa,ptype,subtype,offset,length,name.ljust(16,b'\0'),0),
                'Unexpected partition at index '+str(index))


def firmware():
    images = {}
    boards = []
    for chip, (chip_id,mb,start,size,files,markers) in APPS.items():
        boot,part,app = map(read,files)
        image32(boot,chip_id,0x8000)
        image32(app,chip_id,size)
        table(part,start,size)
        require(all(token in app for token in markers+(b'ELRSPHRASE ', b'ELRSUID SET')), 'Unexpected '+chip+' profile')
        if chip == 'esp32c6':
            require(b'BENCH65 READY' not in app, 'TX in RX-only image')
        boards.append((chip, mb, 'monitor' if chip=='esp32c6' else 'bench-tx',
                       zip((0,0x8000,start),files,(boot,part,app))))
    tx = read(TX)
    require(0 < len(tx) < 0x100000 and tx[0]==0xe9 and tx[3]>>4 == 4 and
            all(x in tx for x in [b'ESPFPV 1 ESP8266 TX-BENCH 2', b'ELRSPHRASE ', b'BENCH65 READY 2']),
            'Wrong ESP8266 profile')
    boards.append(('esp8266',4,'bench-tx-disarmed-experimental',[(0,TX,tx)]))
    targets = []
    for chip,mb,role,parts in boards:
        entries = []
        for pos,source,data in parts:
            name = chip+'/'+Path(source).name
            images['firmware/'+name] = data
            entries.append(dict(file=name, offset=hex(pos), bytes=len(data), sha256=sha256(data).hexdigest()))
        targets.append(dict(chip=chip, role=role, flashLayoutMiB=mb, eraseAll=False, files=entries))
    images['firmware/manifest.json'] = (json.dumps(dict(project='esp-fpv', targets=targets),indent=2)+'\n').encode()
    return images


def sources():
    # Only build inputs and checked-in examples. Do not traverse arbitrary build,
    # reference, project history, signing, cache or captured-data directories.
    include = [
        *LEGAL,'README.md','.gitignore','docs/*.md','docs/lcd147/measurements.json','tools/fetch_references.sh','tools/references.txt',
        'tools/package.py','tools/test_package.py','android/.gitignore','android/build.sh',
        'android/gradlew','android/gradlew.bat','android/gradle.properties','android/*.gradle',
        'android/gradle/wrapper/gradle-wrapper.jar','android/gradle/wrapper/gradle-wrapper.properties',
        'android/app/build.gradle','android/app/src/main/AndroidManifest.xml','android/app/src/main/res/**/*.xml',
        'android/app/src/main/res/drawable-nodpi/controller.png','android/app/src/main/assets/share/page.js',
        'android/app/src/main/assets/share/page.css','android/app/src/main/assets/share/page.html',
        'android/app/src/main/java/**/*.java','android/app/src/test/java/**/*.java',
        'web/.gitignore','web/Abrir.command','web/README.md','web/NOTICE-model.txt','web/LICENSE-groundstation.txt',
        'web/*.mjs','web/index.html','web/capturadora.html','web/viewer.css','web/display.css','web/object-worker.js',
        'web/package.json','web/package-lock.json',
        'web/objects.stream','web/sample.stream','web/radio/*.mjs','web/radio/*.css',
        'web/tests/*.mjs','web/tests/*.cjs','web/tests/*.py','web/tests/line-source.c',
        'radio/LICENSE','radio/NOTICE','radio/test.sh','radio/tests/*.c','radio/tests/*.mjs',
        'radio/tests/firmware/*.c','radio/tests/firmware/*.h','radio/tests/firmware/esp_idf/**/*.h',
        'radio/firmware/src/*.h','radio/firmware/src/*.c',
        'radio/firmware/upstream-commit.txt','radio/firmware/build.sh','radio/firmware/esp-sdr.patch',
        'radio/c6/.gitignore','radio/c6/build.sh','radio/c6/CMakeLists.txt','radio/c6/README*.md',
        'radio/c6/main/CMakeLists.txt','radio/c6/main/*.h','radio/c6/main/*.c','radio/c6/partitions.csv',
        'radio/c6/sdkconfig.defaults','radio/c6/tests/*.py','radio/c6/tests/*.c','radio/c6/tests/*.mjs',
        'radio/esp8266/build.sh','radio/esp8266/README.md','radio/esp8266/NOTICE.*',
        'radio/esp8266/esp_fpv_tx/*.ino','radio/esp8266/esp_fpv_tx/*.c','radio/esp8266/esp_fpv_tx/*.h',
        'radio/esp8266/tests/*.c','radio/esp8266/tests/*.cpp','radio/esp8266/tests/board/*.h',
        'android/LICENSE-usb-serial.txt','docs/media/*','tools/draw-mark.mjs',
        'tools/lcd-art.mjs','video/firmware/tests/card/*.h',
        'video/firmware/lcd/README.md','video/firmware/lcd/USB.md','video/firmware/lcd/CMakeLists.txt',
        'video/firmware/lcd/assemble.sh','video/firmware/lcd/partitions.csv','video/firmware/lcd/sdkconfig.defaults',
        'video/firmware/lcd/target.py','video/firmware/lcd/lang/*.json','video/firmware/lcd/image/*','video/firmware/lcd/image/licenses/*','video/firmware/lcd/main/CMakeLists.txt',
        *('video/firmware/lcd/'+part+'/*.'+kind for part in ('main','receiver') for kind in ('c','h')),
        'video/firmware/*','video/firmware/image/*','video/firmware/image/licenses/*','video/firmware/src/*','video/firmware/tests/*',
        *('ios/'+folder+'/**/*'+kind for folder in ('App','Tests','TestSupport','Config','EspFpv.xcodeproj/xcshareddata','Fixtures','ScreenTests')
          for kind in ('.swift','.strings','.json','.png','.plist','.xcconfig','.xcscheme','.py','.stream')),
        'ios/.gitignore','ios/*.md','ios/*.swift','ios/*.sh','ios/EspFpv.xcodeproj/project.pbxproj',
        'tools/share/*','tools/share/*/*',
    ]
    names = {p.relative_to(ROOT).as_posix() for pattern in include for p in ROOT.glob(pattern) if p.is_file()}
    return {name:read(name) for name in names}


def write_zip(path, folder, entries):
    lines = []
    with ZipFile(path,'w',compression=ZIP_DEFLATED,compresslevel=6) as archive:
        for name,data in sorted(entries.items()):
            require(not name.startswith('/') and '..' not in name.split('/') and '\n' not in name, 'Unsafe path')
            info = ZipInfo(folder+'/'+name)
            info.create_system = 3
            info.external_attr = (0o100755 if name.endswith(('.sh','.command','/gradlew')) else 0o100644) << 16
            archive.writestr(info,data,compress_type=ZIP_DEFLATED,compresslevel=6)
            lines.append(sha256(data).hexdigest()+'  '+name+'\n')
        archive.writestr(ZipInfo(folder+'/SHA256SUMS'),''.join(lines))
    with ZipFile(path) as archive:
        hashes = archive.read(folder+'/SHA256SUMS').decode().splitlines()
        require(len(hashes) == len(entries) == len(archive.infolist())-1,'Wrong file count')
        for row in hashes:
            digest,name = row.split('  ',1)
            require(sha256(archive.read(folder+'/'+name)).hexdigest()==digest, 'Readback failed: '+name)


def main():
    portable = {name:read('build/visor-usb/'+name) for name in PORTABLE}
    for name in PORTABLE[:2]:
        content = portable[name]
        require(all(tag in content for tag in (b'packedRadio',b'packedDetector',b'flightPair',b'ESP8266',
                    b'ESP32-C3',b'ESP32-C6',b'ELRSPHRASE ',b'Enlazar')), 'Obsolete viewer: '+name)
    for name in PORTABLE[2:]:
        require(portable[name]==read('web/'+name),'Rebuild portable files: '+name)
    apk = read('build/esp-fpv-debug.apk')
    with ZipFile(BytesIO(apk)) as archive:
        require(archive.testzip() is None and {'classes.dex','AndroidManifest.xml'} <= set(archive.namelist()), 'APK')
    legal = {name:read(name) for name in LEGAL}
    portable.update(legal)
    source = sources()
    radio = firmware()
    common = {name:data for name,data in source.items() if name.startswith(('web/','radio/','docs/','video/')) or name=='README.md'}
    common.update(radio)
    common.update(legal)
    common['LEEME.md'] = (
        '# esp-fpv · Radio\n\n'
        'Abrí la [guía de instalación y enlace](docs/usb-radio.md) antes de elegir una imagen. '
        'Verificá la placa y respaldá la flash. Los archivos de la C3 y la C6 van en direcciones diferentes.\n\n'
        'Read the [installation and linking guide](docs/usb-radio.md#link) before selecting an image. '
        'Verify the board and back up the flash. The C3 and C6 use different addresses.\n'
    ).encode()
    full = dict(source)
    full.update(radio)
    full['build/esp-fpv-debug.apk'] = apk
    full['build/visor-model/coco.worker.js'] = read('build/visor-model/coco.worker.js')
    full.update({'build/visor-usb/'+name:data for name,data in portable.items()})
    sets = [('esp-fpv-radio',common),('esp-fpv-web',portable),('esp-fpv',full)]
    with TemporaryDirectory(dir=BUILD) as tmp:
        for folder,entries in sets:
            path = Path(tmp)/(folder+'.zip')
            write_zip(path,folder,entries)
            print(path.name, len(entries), path.stat().st_size, sha256(path.read_bytes()).hexdigest(),flush=True)
        for path in Path(tmp).glob('*.zip'):
            path.replace(BUILD/path.name)
    (BUILD/'firmware-manifest.json').write_bytes(radio['firmware/manifest.json'])


if __name__ == '__main__':
    main()
