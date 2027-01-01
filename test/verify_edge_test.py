import gzip
import hashlib
import importlib.util
import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('verify_edge', Path(__file__).parents[1] / 'deploy/monitor/verify-edge.py')
edge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(edge)
BODY = b'bootSession();' * 100
VERSION = hashlib.sha256(BODY).hexdigest()[:12]
PATH = '/main.js?v=' + VERSION
SHELL = f'<div id="app"></div><script type="module" src="{PATH}"></script>'.encode()
def boot(auth=False):
    return b'<script type="application/json" id="nian-boot">' + json.dumps({'status': {'authenticated': auth}}).encode() + b'</script>'


def response(path, cookie=None, encoding=None, location='guangzhou'):
    no = {'cache-control': 'no-store'}
    if path == '/':
        return 200, no, SHELL + (boot(cookie == 'valid') if cookie or location == 'los-angeles' else b'')
    if path == '/index.html':
        return 200, {'cache-control': 'no-cache'}, SHELL
    if path == '/api/auth/status':
        return 200, no, json.dumps({'authenticated': cookie == 'valid'}).encode()
    if path == '/api/state':
        return (200 if cookie == 'valid' else 401), no, b'{}'
    if path == '/sw.js':
        return 200, {'cache-control': 'no-cache'}, b'addEventListener'
    if path == PATH:
        h = {'cache-control': 'public, max-age=31536000, immutable', 'etag': f'"{VERSION}"'}
        if encoding == 'gzip':
            h['content-encoding'] = 'gzip'
            return 200, h, gzip.compress(BODY)
        return 200, h, BODY
    return 200, {'cache-control': 'no-cache'}, BODY


class EdgeTest(unittest.TestCase):
    def test_both_edges_and_login(self):
        for location in ('guangzhou', 'los-angeles'):
            with self.subTest(location=location), patch.object(edge, 'request', side_effect=lambda ip, path, **kw: response(path, location=location, **kw)):
                edge.check_edge('192.0.2.1', location, 'valid')

    def test_edge_drift_rejected(self):
        import sys
        import io
        argv = ['verify-edge.py', '--guangzhou-ip', '192.0.2.1', '--origin-ip', '192.0.2.2']
        with patch.object(sys, 'argv', argv), patch.object(sys, 'stdout', io.StringIO()), patch.object(sys, 'stderr', io.StringIO()):
            with patch.object(edge, 'check_edge', side_effect=[(1, 2), (1, 3)]):
                self.assertEqual(edge.main(), 1)
            with patch.object(edge, 'check_edge', side_effect=[(1, 2), (1, 2)]):
                self.assertEqual(edge.main(), 0)

    def test_stale_immutable_rejected(self):
        def bad(ip, path, **kwargs):
            result = response(path, **kwargs)
            if path.startswith('/main.js?v=') and path != PATH:
                return result[0], {'cache-control': 'immutable'}, result[2]
            return result
        with patch.object(edge, 'request', side_effect=bad), self.assertRaises(edge.Failure):
            edge.check_edge('192.0.2.1', 'guangzhou')

    def test_unknown_hash_404_no_store_is_allowed(self):
        def missing(ip, path, **kwargs):
            if path.startswith('/main.js?v=') and path != PATH:
                return 404, {'cache-control': 'no-store'}, b''
            return response(path, **kwargs)
        with patch.object(edge, 'request', side_effect=missing):
            edge.check_edge('192.0.2.1', 'guangzhou')

    def test_caddy_template_substitution(self):
        generator = Path(__file__).parents[1] / 'deploy/edge/generate-caddy.py'
        output = subprocess.run(['python3', str(generator), '192.0.2.1', '192.0.2.2'],
                                capture_output=True, check=True, text=True).stdout
        self.assertNotIn('@@', output)
        self.assertIn('remote_ip 192.0.2.1', output)
        self.assertIn('https://192.0.2.2', output)
        invalid = subprocess.run(['python3', str(generator), 'not-an-ip', '192.0.2.2'], capture_output=True)
        self.assertNotEqual(invalid.returncode, 0)

    def test_gz_anonymous_boot_and_forged_cookie_cache_rejected(self):
        for kind in ('boot', 'cache'):
            def bad(ip, path, **kwargs):
                status, headers, body = response(path, **kwargs)
                if path == '/' and kind == 'boot' and not kwargs.get('cookie'):
                    body += boot()
                if path == '/' and kind == 'cache' and kwargs.get('cookie'):
                    headers = {'cache-control': 'public'}
                return status, headers, body
            with self.subTest(kind=kind), patch.object(edge, 'request', side_effect=bad), self.assertRaises(edge.Failure):
                edge.check_edge('192.0.2.1', 'guangzhou')

    def test_curl_fixed_route_and_cookie_not_in_argv(self):
        def run(args, **kwargs):
            self.assertIn('--resolve', args)
            self.assertIn('nian.eccxai.com:443:192.0.2.1', args)
            self.assertNotIn('SECRET', repr(args))
            self.assertIn(b'SECRET', kwargs['input'])
            Path(args[args.index('--dump-header') + 1]).write_bytes(b'HTTP/2 200\r\nCache-Control: no-store\r\n\r\n')
            return subprocess.CompletedProcess(args, 0, b'{}200 0', b'')
        with patch.object(subprocess, 'run', side_effect=run):
            self.assertEqual(edge.request('192.0.2.1', '/api/auth/status', cookie='x=SECRET'),
                             (200, {'cache-control': 'no-store'}, b'{}'))

    def test_transport_failure_is_sanitized(self):
        with patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 60, b'SECRET', b'SECRET')):
            with self.assertRaises(edge.Failure) as caught:
                edge.request('192.0.2.2', '/')
            self.assertNotIn('SECRET', str(caught.exception))

if __name__ == '__main__':
    unittest.main()
