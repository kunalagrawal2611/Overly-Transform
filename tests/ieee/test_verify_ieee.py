"""Offline tests for the IEEE example. Variations here are synthesized."""
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib
import unittest
from unittest.mock import patch
from verify_ieee import (REFERENCE, EXPECTED_BOXES, AREA, PINNED, REFERENCE_VERSIONS,
                         inspect_report, check_run, main)

REF = REFERENCE.read_bytes()

def variant(pixels):
    return REF.replace(b"1.91% of pixels changed | 20868",
                       f"{100*pixels/AREA:.2f}% of pixels changed | {pixels}".encode())

class TestReport(unittest.TestCase):
    def test_exact_reference(self):
        self.assertEqual(inspect_report(REF)["status"], "EXACT")

    def test_observed_variation(self):
        report = check_run(variant(21027), EXPECTED_BOXES, "default")
        self.assertEqual(report["status"], "REVIEW_PIXEL_DIFFERENCE")
        self.assertEqual(report["delta"], 159)

    def test_live_chromium_line_edges(self):
        data = variant(21029)
        result = check_run(data, EXPECTED_BOXES, "slight")
        self.assertEqual(result["sha256"], hashlib.sha256(data).hexdigest())
        # Match the actual v2.14.1 downloads before and after the CI update.
        self.assertEqual(hashlib.sha256(data.replace(b"2.16.0", b"2.14.1")).hexdigest(),
                         "298119f90a7d8d35a690a530b441c06527327eb8a90ab4706b8a3378c928935f")
        self.assertEqual(result["profile_delta"], 1)
        self.assertEqual(result["delta"], 161)
        with self.assertRaisesRegex(ValueError, "within one"):
            check_run(data, EXPECTED_BOXES, "slight", variant(21028))
        with self.assertRaisesRegex(ValueError, "positions"):
            check_run(data, EXPECTED_BOXES[:-1], "default")

    def test_live_count_is_never_a_pinned_reference(self):
        for profile in PINNED:
            with self.subTest(profile=profile), self.assertRaisesRegex(ValueError, "Expected"):
                check_run(variant(21029), EXPECTED_BOXES, profile, pinned=True,
                          version=REFERENCE_VERSIONS["chromium"])

    def test_reviewed_cli_is_opt_in_and_engine_specific(self):
        cases = [
            ([], 21029, 1, "REVIEW_PIXEL_DIFFERENCE"),
            (["--allow-reviewed"], 21029, 0, "REVIEWED_VARIANT"),
            (["--allow-reviewed"], 21027, 0, "REVIEWED_VARIANT"),
            (["--allow-reviewed"], 20868, 0, "EXACT"),
            (["--allow-reviewed"], 21030, 1, "REVIEW_PIXEL_DIFFERENCE"),
            (["--allow-reviewed", "--engine", "firefox"], 21029, 1, "REVIEW_PIXEL_DIFFERENCE"),
            (["--allow-reviewed", "--engine", "webkit"], 21029, 1, "REVIEW_PIXEL_DIFFERENCE"),
        ]
        with TemporaryDirectory() as folder:
            path = Path(folder) / "download.md"
            for flags, count, code, state in cases:
                path.write_bytes(variant(count))
                with self.subTest(flags=flags, count=count), redirect_stdout(StringIO()) as out:
                    self.assertEqual(main([*flags, str(path)]), code)
                    self.assertEqual(out.getvalue().split()[2], state)

    def test_reviewed_report_cannot_hide_an_error_in_a_batch(self):
        with TemporaryDirectory() as folder, redirect_stdout(StringIO()), redirect_stderr(StringIO()):
            good, bad = Path(folder) / "good.md", Path(folder) / "bad.md"
            good.write_bytes(variant(21029))
            args = ["--allow-reviewed", str(bad), str(good)]
            bad.write_bytes(variant(21030))
            self.assertEqual(main(args), 1)
            bad.write_bytes(variant(21029).replace(b"Table I", b"Table II"))
            self.assertEqual(main(args), 2)
            bad.write_bytes(variant(21029).replace(b"1.93%", b"1.91%"))
            self.assertEqual(main(args), 2)

    def test_no_tolerance_within_profile(self):
        with self.assertRaisesRegex(ValueError, "within one"):
            check_run(variant(21027), EXPECTED_BOXES, "default", REF)
        with self.assertRaisesRegex(ValueError, "within one"):
            check_run(variant(21028), EXPECTED_BOXES, "slight", variant(21027))

    def test_exact_reference_per_pinned_profile(self):
        for name, count in PINNED.items():
            check_run(variant(count), EXPECTED_BOXES, name, pinned=True, version=REFERENCE_VERSIONS["chromium"])
            with self.assertRaisesRegex(ValueError, "Expected"):
                check_run(variant(21027), EXPECTED_BOXES, name, pinned=True, version=REFERENCE_VERSIONS["chromium"])

    def test_firefox_and_webkit_measurements(self):
        for engine in ("firefox", "webkit"):
            for pinned in (True, False):
                result = check_run(variant(20940), EXPECTED_BOXES, "default", pinned=pinned,
                                   engine=engine, version=REFERENCE_VERSIONS[engine])
                self.assertEqual(result["profile_delta"], 0)
                self.assertEqual(result["delta"], 72)

    def test_engines_cannot_borrow_measurements(self):
        for engine, pixels in [("chromium",20940), ("firefox",20868), ("webkit",21027),
                               ("firefox",20941), ("webkit",20939),
                               ("firefox",21029), ("webkit",21029)]:
            with self.subTest(engine=engine, pixels=pixels), self.assertRaisesRegex(ValueError, "Unreviewed"):
                check_run(variant(pixels), EXPECTED_BOXES, "default", engine=engine)

    def test_unknown_engine_and_incompatible_profile(self):
        for engine, profile in [("unknown","default"), ("firefox","slight"), ("webkit","none")]:
            with self.assertRaisesRegex(ValueError, "Unknown"):
                check_run(variant(20940), EXPECTED_BOXES, profile, engine=engine)

    def test_pinned_version_must_match(self):
        for engine in REFERENCE_VERSIONS:
            for version in (None, "0.1"):
                with self.assertRaisesRegex(ValueError, "Reference version"):
                    check_run(REF, EXPECTED_BOXES, "default", engine=engine, pinned=True, version=version)

    def test_browser_specific_matches_still_require_structure(self):
        for engine in ("firefox", "webkit"):
            with self.assertRaisesRegex(ValueError, "positions"):
                check_run(variant(20940), EXPECTED_BOXES[:-1], "default", engine=engine)
            with self.assertRaisesRegex(ValueError, "outside"):
                check_run(variant(20940).replace(b"Table I", b"Table II"), EXPECTED_BOXES,
                          "default", engine=engine)

    def test_unknown_measurements_fail_even_if_consistent(self):
        for count in [20869, 21026, 21030, 700000]:
            with self.assertRaisesRegex(ValueError, "Unreviewed"):
                check_run(variant(count), EXPECTED_BOXES, "full")

    def test_unchanged_count_cannot_hide_region_drift(self):
        boxes = [row[:] for row in EXPECTED_BOXES]
        boxes[-1][0] += 1
        for changed in [boxes, boxes[:-1], EXPECTED_BOXES[::-1]]:
            with self.assertRaisesRegex(ValueError, "positions"):
                check_run(REF, changed, "full")

    def test_invalid_measurements(self):
        for old, new in [(b"20868", b"0"), (b"20868", b"020868"),
                         (b"1.91%", b"1.93%"), (b"20868", b"1090585")]:
            with self.assertRaises(ValueError):
                inspect_report(REF.replace(old,new))

    def test_reject_structural_changes(self):
        for old, new in [("1 | 2 | 6 | 1", "1 | 2 | 6 | 0"),
                         ("1 changed", "2 changed"), ("1 adjusted only", "0 adjusted only"),
                         ("20868 | 6", "20868 | 5"), ("Table I", "Table II"),
                         ("Figure 1", "Figure 2"), ("Equation 1", "Equation 2"),
                         ("No labels flagged", "One label needs inspection"),
                         ("Page changed", "Label matched"), ("1 | 2 | 1", "1 | 3 | 1"),
                         ("2.16.0", "2.14.1"), ("32 or more", "33 or more")]:
            with self.subTest(old=old):
                self.assertIn(old.encode(), REF)
                with self.assertRaises(ValueError):
                    inspect_report(REF.replace(old.encode(),new.encode(),1))

    def test_truncation_or_unexpected_content(self):
        for data in [b"", REF[:-1], REF+b"Manuscript excerpt", REF+REF]:
            with self.assertRaises(ValueError):
                inspect_report(data)

    def test_reference_tampering(self):
        with patch.object(Path, "read_bytes", return_value=variant(21027)):
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                inspect_report(variant(21027))

if __name__ == "__main__":
    unittest.main()
