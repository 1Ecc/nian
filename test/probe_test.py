import hashlib
import io
import json
import subprocess
import unittest
from contextlib import redirect_stdout
from datetime import UTC, datetime
from unittest.mock import patch

from deploy.monitor import probe

JS = b"await bootSession();"
PATH = "/main.js?v=" + hashlib.sha256(JS).hexdigest()[:12]
HTML = f'<div id="app"></div><script type="module" src="{PATH}"></script>'.encode()


def response(body, mime="application/json", status=200, verify=0, code=0):
    stats = f"{status} {verify} 0.001 0.004 0.009 0.015 0.020 {mime}; charset=utf-8"
    return subprocess.CompletedProcess([], code, body, stats.encode())


class ProbeTest(unittest.TestCase):
    def run_probe(self, replies, minute=0):
        output = io.StringIO()
        with patch.object(probe, "datetime") as clock, redirect_stdout(output), \
                patch.object(subprocess, "run", side_effect=replies) as run:
            clock.now.return_value = datetime(2026, 12, 15, 10, minute, tzinfo=UTC)
            code = probe.main()
        self.assertEqual(len(output.getvalue().splitlines()), 1)
        self.assertNotIn("SECRET", output.getvalue())
        result = json.loads(output.getvalue())
        self.assertEqual(result["ok"], code == 0)
        return result, run.call_args_list

    def test_anonymous_and_versioned(self):
        result, calls = self.run_probe([
            response(HTML, "text/html"), response(b'{"authenticated":false,"user":null}'),
            response(JS, "text/javascript"), response(b'{"brand":"nian","sources":[],"funnel":{"today":{}}}')
        ])
        self.assertTrue(result["ok"])
        self.assertEqual(result["timestamp"], "2026-12-15T10:00:00Z")
        self.assertEqual(result["checks"]["main"], dict(ok=True, error=None, status=200,
                         dns_ms=1, tcp_ms=3, tls_ms=5, ttfb_ms=15, total_ms=20))
        paths = ["/", "/api/auth/status", PATH, "/api/public/signals/summary"]
        self.assertEqual([c.args[0][-1] for c in calls], [probe.ORIGIN + p for p in paths])
        for call in calls:
            args = call.args[0]
            self.assertEqual(args[1], "-q")
            self.assertFalse(set(args) & {"-L", "--location", "--insecure", "-k", "--cookie", "-u"})
            self.assertEqual(call.kwargs["env"], {"LC_ALL": "C"})
            self.assertLessEqual(call.kwargs["timeout"], 11)

    def test_no_redirect_or_arbitrary_url(self):
        for reply in [response(b"SECRET", status=302),
                      response(HTML.replace(b"/main", b"https://SECRET/main"), "text/html")]:
            result, calls = self.run_probe([reply, response(b'{"authenticated":true,"user":"SECRET"}')], 1)
            self.assertFalse(result["ok"])
            self.assertEqual(len(calls), 2)
            self.assertNotIn("summary", result["checks"])
            self.assertEqual(result["checks"]["main"]["error"], "dependency")
            self.assertEqual(result["checks"]["auth"]["error"], "content")

    def test_stale_script_and_failures(self):
        result, _ = self.run_probe([
            response(HTML, "text/html"), response(b"SECRET", verify=20, code=60),
            response(JS + b"SECRET", "text/javascript"), subprocess.TimeoutExpired("SECRET", 10)
        ])
        self.assertFalse(result["ok"])
        checks = result["checks"]
        self.assertEqual(checks["auth"]["error"], "certificate")
        self.assertEqual(checks["main"]["error"], "content")
        self.assertEqual(checks["summary"]["error"], "timeout")

    def test_deadline(self):
        with patch.object(subprocess, "run") as run:
            result, _ = probe.check("home", "/", 0)
            self.assertEqual(result["error"], "timeout")
            run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
