"""Offline tests for the IEEE example. Variations here are synthesized."""
from pathlib import Path
import unittest
from unittest.mock import patch
from verify_ieee import (REFERENCE, EXPECTED_BOXES, AREA, PINNED, REFERENCE_VERSIONS,
                         inspect_report, check_run)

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
                               ("firefox",20941), ("webkit",20939)]:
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
        for count in [20869, 21026, 700000]:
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
                         ("2.14.1", "2.14.0"), ("32 or more", "33 or more")]:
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
