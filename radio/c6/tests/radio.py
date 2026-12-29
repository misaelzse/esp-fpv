"""Portable integration tests. Only synthetic IQ in RAM, no serial device."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
COMMON = ROOT.parent / "firmware" / "src"


def run(case):
    name, seed, delay = case
    result = subprocess.run([str(EXE), name, str(seed), str(delay)],
                            check=True, text=True, capture_output=True, timeout=120)
    lines = [row.split() for row in result.stdout.splitlines()]
    assert lines[0] == ["WATCHING"] and lines[-1][0] == "END", case
    assert all(x[0] in ("WATCHING", "STAT", "LOCK", "C", "RX", "LINK", "BAT", "LOST", "END")
               for x in lines), case
    updates = [[int(v) for v in x[1:]] for x in lines if x[0] == "C"]
    end = list(map(int, lines[-1][1:]))
    replies = [x for x in lines if x[0] in ("RX","LINK","BAT")]
    assert len(replies) == end[9], (case, end)
    assert all(len(x) == 2 for x in replies if x[0] == "RX"), case
    assert end[5] == len(updates) and end[2] == 0, (case, end)
    for row in updates:
        assert row[1:6] == [1500, 1689, 988, 1289, 2000], (case, row)
        assert row[6] in (0, 1000) and row[7] in (0, 2000), (case, row)
        assert row[8] in (0, 1503) and row[9] in (0, 1000), (case, row)
        assert not 15100 < row[0] < 18000, (case, row)
    if name in ("other", "stop"):
        assert not updates and end[4] == 0, case
        if name == "stop":
            assert end[0] < 260, case
    elif name == "strong":
        # One search takes up to 2.5 s. A second one follows only if the first did not find the place in the hop sequence.
        assert updates[0][0] < 3000, case
    else:
        assert len(updates) > 500 and any(x[0] == "LOST" for x in lines), case
        assert all(any(start < row[0] < stop and all(row[6:]) for row in updates)
                   for start,stop in ((0,15000),(18000,end[0]))), case
    if name != "both":
        assert end[9:12] == [0, 0, 0] and not any(x[0] in ("LINK","BAT") for x in lines), case
        if name == "bad":
            assert end[8] > 10, case
    else:
        assert end[9] > 10 and end[10] >= 2 and end[11] >= 2, (case, end)
        for kind, want in (("LINK",["93","52","0","4","1"]), ("BAT",["380","170","119"])):
            entries = [x for x in lines if x[0] == kind]
            assert entries and all(x[2:] == want for x in entries), case
            assert all(any(lo < int(x[1]) < hi for x in entries)
                       for lo,hi in ((4000,15100),(18000,end[0]))), case
    return f"{name:5} seed={seed} delay_us={delay:4}  RC={end[5]} returns={end[9]} CRSF={end[11]}"


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Assertions must be enabled")
    with tempfile.TemporaryDirectory() as temp:
        EXE = Path(temp) / "monitor-sim"
        subprocess.run([os.environ.get("CC", "cc"), "-std=gnu11", "-O2", "-Wall", "-Wextra",
                        "-Wno-unused-function", "-Wno-unused-variable", "-I", str(ROOT / "main"),
                        "-I", str(COMMON), "-I", str(ROOT.parent / "tests" / "firmware"),
                        str(ROOT / "tests" / "sim.c"),
                        *(str(COMMON / f"{src}.c") for src in ("elrs_link","channel_filter","lora_track")),
                        "-lm", "-o", str(EXE)], check=True)
        cases = [(kind, 4, -151) for kind in ("stop", "other", "bad", "radio")]
        cases += [("both", seed, delta) for seed,delta in enumerate(
              (-151, -312, -151, 0, -312, -151, 35), 1)]
        cases += [("strong", seed, -151) for seed in (5, 8)]
        with ThreadPoolExecutor(max_workers=min(6,os.cpu_count() or 1)) as workers:
            for line in workers.map(run, cases):
                print("ok", line, flush=True)
