"""Compare every pixel of all C simulator packets with the upstream host decoder."""
import argparse
import importlib.util
import pathlib
import subprocess
import sys

here = pathlib.Path(__file__).resolve().parent.parent
p = argparse.ArgumentParser()
p.add_argument("reference", type=pathlib.Path, help="c5vrx-groundstation checkout")
p.add_argument("inputs", nargs="+", type=pathlib.Path)
args = p.parse_args()
spec = importlib.util.spec_from_file_location("c5cam", args.reference/"host"/"c5vrx_usbcam.py")
cam = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cam)

decoder = """
import fs from 'node:fs';
import {Stream,Picture} from './stream.mjs';
const data = fs.readFileSync(0), picture = new Picture();
const stream = new Stream(row => {
  picture.put(row);
  const {seq,width,height,pal,four,y} = row;
  const arr = Buffer.alloc(8+width);
  arr[0]=seq; arr[1]=pal;
  arr.writeUInt16LE(y,2); arr.writeUInt16LE(width,4); arr.writeUInt16LE(height,6);
  for (let x=0; x<width; x++) arr[8+x]=picture.rgba[4*(y*width+x)];
  process.stdout.write(arr);
});
for (let at=0; at<data.length;) {
  const n = (at*11 % 373) + 1;
  stream.push(data.subarray(at,at+n)); at+=n;
}
process.stderr.write(stream.good+' '+stream.bad);
"""
total, damaged = 0, 0
for path in args.inputs:
    payload = path.read_bytes()
    expected = bytearray()

    def receive(y, width, height, pal, seq, pix):
        expected.extend((seq, int(pal)))
        for number in (y, width, height):
            expected.extend(number.to_bytes(2, "little"))
        expected.extend(pix.astype("uint8").tobytes())

    ref = cam.Decoder(receive, lambda _: None)
    for offset in range(0, len(payload), 4096):
        ref.feed(payload[offset:offset+4096])
    result = subprocess.run(["node", "--input-type=module", "-e", decoder], cwd=here,
                            input=payload, capture_output=True, timeout=30, check=True)
    received, rejected = map(int, result.stderr.split())
    if received == 0 or (received, rejected) != (ref.good, ref.bad) or result.stdout != expected:
        raise SystemExit(f"{path.name} mismatch ({received}/{ref.good} good, {rejected}/{ref.bad} CRC)")
    print(f"{path}: {received} rows match, {rejected} CRC errors rejected")
    total += received
    damaged += rejected
print(f"All {total} rows match (pixels and headers), {damaged} corrupt rows rejected.")

