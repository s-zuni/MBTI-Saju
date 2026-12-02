import unittest

from pipeline import safe_zone


class SafeZoneAuditTest(unittest.TestCase):
    def test_flags_bottom_overlap(self):
        w = safe_zone.audit_subtitle_layout(1430, 80, 2, 600)
        self.assertEqual(len(w), 1)
        self.assertIn("하단", w[0])

    def test_flags_wide_box(self):
        w = safe_zone.audit_subtitle_layout(900, 80, 2, 940)
        self.assertEqual(len(w), 1)
        self.assertIn("폭", w[0])

    def test_clean_layout_has_no_warnings(self):
        self.assertEqual(safe_zone.audit_subtitle_layout(1100, 80, 2, 600), [])


if __name__ == "__main__":
    unittest.main()
