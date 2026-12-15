"""Store 14 UTC days of synthetic checks and flag consecutive failures in journald."""
import datetime as dt
import json
import os
from pathlib import Path
import subprocess
import sys


def record(directory, sample):
    now = dt.datetime.fromisoformat(sample['timestamp']).astimezone(dt.timezone.utc)
    state = directory / 'state.json'
    previous = json.loads(state.read_text()) if state.exists() else {}
    # Missing checks are not evidence of consecutive network failures.
    recent = 0 < now.timestamp() - previous.get('time', 0) < 110
    streak = 0 if sample['ok'] else 1 + (previous.get('streak', 0) if recent else 0)
    before = previous.get('alert', False)
    alert = not sample['ok'] and (before or streak >= 3)
    event = ('down' if alert else 'recovered') if before != alert else 'check'
    today = directory / f"{now.date()}.jsonl"
    if not today.exists():
        for file in directory.glob('????-??-??.jsonl'):
            if file.stem < str(now.date() - dt.timedelta(days=13)):
                file.unlink()
    with today.open('a') as out:
        print(json.dumps(dict(sample, streak=streak, event=event)), file=out)
    temp = state.with_suffix('.tmp')
    temp.write_text(json.dumps(dict(time=now.timestamp(), streak=streak, alert=alert)))
    temp.replace(state)
    return event, streak


def main():
    try:
        result = subprocess.run(
            [sys.executable, '-I', '-B', str(Path(__file__).with_name('probe.py'))],
            timeout=48, capture_output=True, text=True,
        )
        sample = json.loads(result.stdout)
        if result.returncode and sample['ok']:
            raise ValueError('inconsistent probe exit')
    except (subprocess.TimeoutExpired, ValueError, KeyError, TypeError, OSError):
        sample = dict(timestamp=dt.datetime.now(dt.timezone.utc).isoformat(), ok=False,
                      checks={'probe': {'ok': False, 'error': 'probe_failure'}})
    event, streak = record(Path(os.environ['STATE_DIRECTORY']), sample)
    failed = [key for key, value in sample['checks'].items() if not value['ok']]
    priority = 3 if streak >= 3 else 4 if streak else 5 if event == 'recovered' else 6
    print(f"<{priority}>{event} failures={streak} failed={','.join(failed) or '-'}", flush=True)


if __name__ == '__main__':
    main()
