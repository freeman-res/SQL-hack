import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.analytics import field_risk, risk
from app.store import DemoStore


class RiskTests(unittest.TestCase):
    def test_missing_factors_renormalize(self):
        result = risk({"low_ndvi": 100, "ground": 0}, date(2026, 8, 31), 1)
        self.assertEqual(result["score"], 75)
        self.assertEqual(result["coverage"], .4)
        self.assertEqual(len(result["factors"]), 5)

    def test_no_evidence_is_unknown(self):
        result = risk({}, date(2026, 8, 31), 1)
        self.assertIsNone(result["score"])
        self.assertEqual(result["level"], "unknown")

    def test_demo_store_has_no_invented_evidence(self):
        result = field_risk(DemoStore(), 1, date(2026, 8, 31))
        self.assertEqual(result["coverage"], .15)
        self.assertEqual(result["score"], 0)


if __name__ == "__main__":
    unittest.main()
