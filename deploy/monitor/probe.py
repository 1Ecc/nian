#!/usr/bin/env python3
"""每分钟调用一次。TCP/TLS 为分段耗时，TTFB 从请求开始累计。"""
import hashlib
import ipaddress
import json
import math
import os
import re
import subprocess
import time
from datetime import UTC, datetime

ORIGIN = "https://nian.eccxai.com"
ENTRY = re.compile(rb'<script\s+type="module"\s+src="(/main\.js\?v=[0-9a-f]{12})"')
FORMAT = ("%{stderr}%{http_code} %{ssl_verify_result} %{time_namelookup} "
          "%{time_connect} %{time_appconnect} %{time_starttransfer} %{time_total} %{content_type}")
ERRORS = {6: "dns", 7: "tcp", 28: "timeout", 35: "tls", 51: "certificate",
          60: "certificate", 63: "size", 77: "certificate"}


def validate(name, path, mime, body):
    if name == "home":
        entry = ENTRY.search(body)
        if mime == "text/html" and b'id="app"' in body and entry:
            return entry[1].decode("ascii")
        return False
    if name == "main":
        return (mime in ("text/javascript", "application/javascript")
                and b"bootSession" in body
                and hashlib.sha256(body).hexdigest()[:12] == path.split("=")[1])
    if mime != "application/json":
        return False
    data = json.loads(body)
    if not isinstance(data, dict):
        return False
    if name == "auth":
        return data.get("authenticated") is False and data.get("user") is None
    funnel = data.get("funnel")
    return (data.get("brand") == "nian" and isinstance(data.get("sources"), list)
            and isinstance(funnel, dict) and isinstance(funnel.get("today"), dict))


def check(name, path, deadline, expected_ip=None):
    result = dict(ok=False, status=0, error=None, dns_ms=None, tcp_ms=None,
                  tls_ms=None, ttfb_ms=None, total_ms=None)

    def fail(error):
        result["error"] = error
        return result, None

    if not path:
        return fail("dependency")
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        return fail("timeout")
    # -q 必须排首位以禁用 curlrc。独立进程不共享 Cookie，不继承代理和认证环境。
    format_string = FORMAT.replace("%{content_type}", "%{remote_ip} %{content_type}") if expected_ip else FORMAT
    try:
        proc = subprocess.run(
            ["/usr/bin/curl", "-q", "--silent", "--proto", "=https", "--compressed",
             "--max-time", "10", "--max-filesize", "4194304", "--write-out", format_string,
             ORIGIN + path],
            env={"LC_ALL": "C"}, stdin=subprocess.DEVNULL, capture_output=True,
            timeout=min(11, remaining))
    except subprocess.TimeoutExpired:
        return fail("timeout")
    except OSError:
        return fail("execution")

    transport = ERRORS.get(proc.returncode, "curl") if proc.returncode else None
    try:
        fields = proc.stderr.split(maxsplit=8 if expected_ip else 7)
        status, verify = map(int, fields[:2])
        dns, conn, tls, first, total = [float(v) * 1000 for v in fields[2:7]]
        if not all(math.isfinite(v) and v >= 0 for v in (dns, conn, tls, first, total)):
            return fail("timing")
        result.update(status=status, dns_ms=round(dns, 3) if dns else None,
                      tcp_ms=round(conn - dns, 3) if conn else None,
                      tls_ms=round(tls - conn, 3) if tls else None,
                      ttfb_ms=round(first, 3) if first else None, total_ms=round(total, 3))
    except ValueError:
        return fail(transport or "metrics")
    if transport:
        return fail(transport)
    if verify:
        return fail("certificate")
    if expected_ip:
        try:
            if ipaddress.ip_address(fields[7].decode("ascii")) != ipaddress.ip_address(expected_ip):
                return fail("routing")
        except (IndexError, ValueError, UnicodeDecodeError):
            return fail("routing")
    if status != 200:
        return fail("http")
    if not (0 <= dns <= conn <= tls <= first <= total <= 10000 and tls > 0):
        return fail("timing")
    try:
        mime_index = 8 if expected_ip else 7
        mime = fields[mime_index].split(b";")[0].strip().lower().decode("ascii") if len(fields) > mime_index else ""
        validated = validate(name, path, mime, proc.stdout)
    except (ValueError, RecursionError):
        return fail("content")
    if not validated:
        return fail("content")
    result["ok"] = True
    return result, validated


def main():
    now = datetime.now(UTC)
    deadline = time.monotonic() + 45
    checks = {}
    expected_ip = os.environ.get("NIAN_EXPECTED_IP")
    checks["home"], entry = check("home", "/", deadline, expected_ip)
    checks["auth"], _ = check("auth", "/api/auth/status", deadline, expected_ip)
    checks["main"], _ = check("main", entry, deadline, expected_ip)
    if now.minute % 5 == 0:
        checks["summary"], _ = check("summary", "/api/public/signals/summary", deadline, expected_ip)
    ok = all(item["ok"] for item in checks.values())
    print(json.dumps(dict(timestamp=now.strftime("%Y-%m-%dT%H:%M:%SZ"), ok=ok, checks=checks),
                     separators=(",", ":"), allow_nan=False))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
