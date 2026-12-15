"""Read only synthetic check summaries (one JSON object per line) from stdin."""
from datetime import datetime, timezone
import json
import math
import sys


def report(records, now, seconds=86400):
    start = now - seconds
    rows = sorted((datetime.fromisoformat(r['timestamp']).timestamp(), r) for r in records
                  if start < datetime.fromisoformat(r['timestamp']).timestamp() <= now)
    if not rows:
        return {'count': 0, 'stale': True}
    times = [t for t, _ in rows]
    age = round(now - times[-1])
    result = dict(count=len(rows), failed=sum(not row['ok'] for _, row in rows),
                  first=rows[0][1]['timestamp'], last=rows[-1][1]['timestamp'], age_s=age,
                  stale=age > 120, gaps=sum(b - a > 110 for a, b in zip(times, times[1:])))
    for name in ('home', 'auth', 'main', 'summary'):
        checks = [row['checks'][name] for _, row in rows if name in row['checks']]
        samples = sorted(item['total_ms'] for item in checks if item['ok'])
        def quantile(q):
            return round(samples[math.ceil(len(samples) * q) - 1]) if samples else None
        result[name] = dict(count=len(checks), failed=len(checks) - len(samples),
                            p50_ms=quantile(.50), p95_ms=quantile(.95))
    return result


if __name__ == '__main__':
    print(json.dumps(report((json.loads(line) for line in sys.stdin if line.strip()),
                            datetime.now(timezone.utc).timestamp()), indent=2))
