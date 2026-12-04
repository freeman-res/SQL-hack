import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.analytics import field_risk, risk, task_status_as_of, inspection_comparison, task_before_after
from app.demo_seed import seed_demo
from app.recommendations import build_recommendations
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

    def test_imported_status_uses_baseline_then_real_transition(self):
        store = DemoStore()
        task = {"id": 7, "created_at": "2026-08-20T10:00:00+00:00", "status": "closed"}
        store.history[7] = [
            {"new_status": "assigned", "event_kind": "import_snapshot", "changed_at": "2026-11-29T10:00:00+00:00"},
            {"new_status": "in_progress", "event_kind": "transition", "changed_at": "2026-12-01T10:00:00+00:00"},
            {"new_status": "closed", "event_kind": "transition", "changed_at": "2026-12-03T10:00:00+00:00"},
        ]
        self.assertIsNone(task_status_as_of(store, task, date(2026, 8, 30)))
        self.assertEqual(task_status_as_of(store, task, date(2026, 8, 31)), "assigned")
        self.assertEqual(task_status_as_of(store, task, date(2026, 12, 2)), "in_progress")
        self.assertEqual(task_status_as_of(store, task, date(2026, 12, 4)), "closed")

    def test_comparison_has_evidence_without_claiming_candidate_is_explicit(self):
        store = DemoStore()
        seed_demo(store)
        inspection = store.inspections[1].copy()
        inspection["flight_id"] = None
        row = inspection_comparison(store, inspection, date(2026, 8, 31))
        self.assertEqual(row["match_type"], "candidate")
        self.assertEqual(row["flight_evidence"]["mean_ndvi"], .2)
        self.assertEqual(row["flight_evidence"]["issue_share"], 1)
        self.assertEqual(row["moisture_pct"], 18)

    def test_recommendations_use_status_at_cutoff_and_source_evidence(self):
        store = DemoStore()
        seed_demo(store)
        task = store.tasks[1]
        task["status"] = "closed"
        task["closed_on"] = "2026-09-02"
        store.history[1].append({"new_status": "closed", "event_kind": "transition",
                                 "changed_at": "2026-09-02T10:00:00+00:00"})
        rows = build_recommendations(store, date(2026, 8, 31))
        self.assertTrue(any(row["rule"] == "overdue" and row["evidence_ids"] == [1] for row in rows))
        self.assertTrue(any(row["rule"] == "water_stress" for row in rows))
        self.assertEqual(len({(row["field_id"], row["rule"], tuple(row["evidence_ids"])) for row in rows}), len(rows))

    def test_issue_closed_after_cutoff_is_still_open_on_prior_day(self):
        store = DemoStore()
        seed_demo(store)
        issue = next(row for row in store.issues.values() if row["type"] == "water_stress")
        issue["status"] = "resolved"
        issue["resolved_at"] = "2026-09-02T00:01:00+00:00"
        earlier = build_recommendations(store, date(2026, 8, 31))
        later = build_recommendations(store, date(2026, 9, 3))
        self.assertTrue(any(row["rule"] == "water_stress" and issue["id"] in row["evidence_ids"] for row in earlier))
        self.assertFalse(any(row["rule"] == "water_stress" and issue["id"] in row["evidence_ids"] for row in later))

    def test_before_after_marks_missing_followup(self):
        store = DemoStore()
        seed_demo(store)
        task = store.tasks[1].copy()
        task["closed_on"] = "2026-08-26"
        row = task_before_after(store, task, date(2026, 8, 31))
        self.assertEqual(row["before_flight_id"], 2)
        self.assertIsNone(row["after_flight_id"])
        self.assertIsNone(row["after_evidence"])


if __name__ == "__main__":
    unittest.main()
