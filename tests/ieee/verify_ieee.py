"""Compare only the Overleaf Transform v2.14.1 built-in IEEE report."""
import argparse, hashlib, re, sys
from pathlib import Path

REFERENCE = Path(__file__).resolve().parent / "reference.md"
DIGEST = "e48b52c18c7c59193cd8a8a202be3da1030cf6c6c7c37aa9d3753fc84418880c"
# The two 612 x 792 point pages are compared at 1.5 pixels per point.
AREA = 918 * 1188
ROW = re.compile(rb"(?m)^1 [|] ([0-9]{1,3}\.[0-9]{2})% of pixels changed [|] ([1-9][0-9]{0,6}) [|] 6$")

def inspect_report(data):
    ref = REFERENCE.read_bytes()
    if hashlib.sha256(ref).hexdigest() != DIGEST:
        raise ValueError("Reference report failed SHA-256 verification")
    found = list(ROW.finditer(data))
    if len(found) != 1:
        raise ValueError("Expected a single page 1 pixel row with six regions")
    row = found[0]
    pixels = int(row[2])
    if pixels > AREA or row[1] != f"{100*pixels/AREA:.2f}".encode():
        raise ValueError("Pixel count and percentage disagree with the IEEE page size")
    if data[:row.start()] + ROW.search(ref)[0] + data[row.end():] != ref:
        raise ValueError("Report differs outside the two page 1 pixel measurements")
    return dict(status="EXACT" if ref == data else "REVIEW_PIXEL_DIFFERENCE",
                pixels=pixels, percent=row[1].decode(), delta=pixels-20868,
                sha256=hashlib.sha256(data).hexdigest())

# Reviewed counts only for the unchanged public IEEE pair. A new count
# requires investigation. No percentage tolerance or automatic rebaselining.
PINNED = {"default": 20868, "full": 20868, "none": 21012, "slight": 21028}
ENGINE_PROFILES = {
    "chromium": PINNED,
    "firefox": {"default": 20940},
    "webkit": {"default": 20940},
}
REFERENCE_VERSIONS = {"chromium": "158.0.8127.0", "firefox": "153.0", "webkit": "26.5"}
OBSERVED = {key: frozenset(profiles.values()) for key, profiles in ENGINE_PROFILES.items()}
# Live Chromium vs. slight hinting: one pixel dropped in the first run.
# In v2.14.1, line edges at gray 123 instead of 127 added three and dropped two.
OBSERVED["chromium"] |= {21027, 21029}
# x, y, width and height on the fixed 918 × 1188 comparison grid.
EXPECTED_BOXES = [[72, 176, 448, 64], [72, 248, 480, 56], [72, 312, 480, 128], [432, 440, 24, 16], [72, 472, 424, 16], [136, 496, 248, 16]]


def check_run(data, boxes, profile, baseline=None, pinned=False, *,
              engine="chromium", version=None):
    stats = inspect_report(data)
    if engine not in ENGINE_PROFILES:
        raise ValueError(f"Unknown engine {engine}")
    profiles = ENGINE_PROFILES[engine]
    if profile not in profiles:
        raise ValueError(f"Unknown profile {profile} for {engine}")
    if pinned and version != REFERENCE_VERSIONS[engine]:
        raise ValueError(f"Reference version for {engine} is {REFERENCE_VERSIONS[engine]}, got {version}")
    if boxes != EXPECTED_BOXES:
        raise ValueError("IEEE region positions or sizes changed")
    if baseline is not None and data != baseline:
        raise ValueError("Different Markdown within one rendering profile")
    if pinned and stats["pixels"] != profiles[profile]:
        raise ValueError(f"Expected {profiles[profile]} pixels for {profile}, got {stats['pixels']}")
    if stats["pixels"] not in OBSERVED[engine]:
        raise ValueError(f"Unreviewed pixel count {stats['pixels']}. Inspect the raster before updating fixtures.")
    stats["profile_delta"] = stats["pixels"] - profiles[profile]
    stats["check"] = "PINNED" if pinned else "CROSS_RENDERER"
    return stats


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--engine", choices=ENGINE_PROFILES, default="chromium")
    parser.add_argument("--allow-reviewed", action="store_true",
                        help="Also accept reviewed pixel counts for the selected engine")
    parser.add_argument("files", nargs="+", type=Path)
    args = parser.parse_args(argv)
    code = 0
    for path in args.files:
        try:
            row = inspect_report(path.read_bytes())
            delta = row["pixels"] - ENGINE_PROFILES[args.engine]["default"]
            state = "REVIEW_PIXEL_DIFFERENCE" if delta else "EXACT"
            if delta and args.allow_reviewed and row["pixels"] in OBSERVED[args.engine]:
                state = "REVIEWED_VARIANT"
            print(path.name, args.engine, state, row["pixels"], f"({delta:+d})",
                  row["percent"] + "%", row["sha256"])
            if state == "REVIEW_PIXEL_DIFFERENCE":
                code = max(1, code)
        except (OSError, ValueError) as error:
            print(path.name, "FAILED", str(error), file=sys.stderr)
            code = 2
    return code

if __name__ == "__main__":
    sys.exit(main())
