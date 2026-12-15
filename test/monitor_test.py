from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from deploy.monitor.watch import record


class WatchTest(unittest.TestCase):
    def test_failure_gap_recovery_and_retention(self):
        with TemporaryDirectory() as d:
            root = Path(d)
            expired = root / '2026-12-01.jsonl'
            expired.touch()
            keep = root / '2026-12-02.jsonl'
            keep.touch()

            def tick(minute, ok):
                return record(root, dict(timestamp=f'2026-12-15T00:{minute:02d}:15Z', ok=ok))

            self.assertEqual(tick(0, False), ('check', 1))
            self.assertEqual(tick(1, False), ('check', 2))
            self.assertEqual(tick(4, False), ('check', 1))
            self.assertEqual(tick(5, False), ('check', 2))
            self.assertEqual(tick(6, False), ('down', 3))
            self.assertEqual(tick(7, False), ('check', 4))
            self.assertEqual(tick(8, True), ('recovered', 0))
            self.assertEqual(tick(9, True), ('check', 0))
            self.assertFalse(expired.exists())
            self.assertTrue(keep.exists())
            self.assertEqual(len((root / '2026-12-15.jsonl').read_text().splitlines()), 8)

    def test_report_keeps_failures_and_detects_missing_checks(self):
        from datetime import datetime
        from deploy.monitor.report import report
        now = datetime.fromisoformat('2026-12-15T00:07:15+00:00').timestamp()
        lines = [dict(timestamp=f'2026-12-15T00:{m:02d}:15+00:00', ok=ok,
                      checks={'home': dict(ok=ok, total_ms=ms)})
                 for m, ok, ms in [(0, True, 20), (1, False, 5), (4, True, 40)]]
        stats = report(lines, now)
        self.assertEqual((stats['stale'], stats['gaps'], stats['failed']), (True, 1, 1))
        self.assertEqual(stats['home'], dict(count=3, failed=1, p50_ms=20, p95_ms=40))
        self.assertTrue(report(lines, now + 90000)['stale'])
