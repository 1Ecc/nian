#!/usr/bin/env python3
"""双入口只读验收。可用 --cookie-stdin 从标准输入读取完整 Cookie 请求头值。"""
import argparse
import gzip
import hashlib
import ipaddress
import json
import re
import subprocess
import sys
import zlib
import tempfile
from pathlib import Path

HOST = 'nian.eccxai.com'
ENTRY = re.compile(rb'<script\s+type="module"\s+src="(/main\.js\?v=([0-9a-f]{12}))"')
BOOT = re.compile(rb'<script type="application/json" id="nian-boot">(.*?)</script>', re.S)


class Failure(Exception):
    pass


def require(condition):
    if not condition:
        raise Failure()


def request(ip, path, cookie=None, encoding=None):
    # 固定主机和路径，不跟随跳转；禁用代理、curlrc，不输出请求或响应内容。
    require(path.startswith('/') and not path.startswith('//') and '\n' not in path and '\r' not in path)
    with tempfile.TemporaryDirectory() as directory:
        header = Path(directory) / 'headers'
        args = ['/usr/bin/curl', '-q', '--silent', '--show-error', '--noproxy', '*',
                '--proto', '=https', '--resolve', f'{HOST}:443:{ip}', '--max-time', '20',
                '--max-filesize', '4194304', '--dump-header', str(header),
                '--write-out', '%{http_code} %{ssl_verify_result}', '--output', '-',
                '--header', 'Accept-Encoding: ' + (encoding or 'identity')]
        # 从 stdin 传 header，避免 cookie 出现在进程参数中。
        config = ''
        if cookie is not None:
            require('\n' not in cookie and '\r' not in cookie and '"' not in cookie and '\\' not in cookie)
            config = f'header = "Cookie: {cookie}"\n'
            args += ['--config', '-']
        args += ['https://' + HOST + path]
        try:
            proc = subprocess.run(args, input=config.encode(), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                  env={'LC_ALL': 'C'}, timeout=22)
            require(proc.returncode == 0 and len(proc.stdout) >= 5)
            body, metrics = proc.stdout[:-5], proc.stdout[-5:]
            status, verify = metrics.decode('ascii').split()
            require(verify == '0')
            raw = header.read_bytes().split(b'\r\n\r\n')
            block = next((x for x in reversed(raw) if x.startswith(b'HTTP/')), b'')
            headers = {}
            for line in block.split(b'\r\n')[1:]:
                key, value = line.split(b':', 1)
                headers[key.decode('ascii').lower()] = value.decode('latin1').strip()
            return int(status), headers, body
        except (OSError, subprocess.TimeoutExpired, ValueError, UnicodeError):
            raise Failure() from None


def no_store(headers):
    return 'no-store' in headers.get('cache-control', '').lower()


def check_edge(ip, edge, cookie=None):
    def get(path, **kwargs):
        return request(ip, path, **kwargs)

    status, headers, home = get('/')
    require(status == 200 and b'id="app"' in home)
    entry = ENTRY.search(home)
    require(entry is not None)
    match = BOOT.search(home)
    if edge == 'los-angeles':
        require(no_store(headers) and match is not None)
        boot = json.loads(match[1])
        require(boot['status']['authenticated'] is False)
    else:
        require(no_store(headers) and match is None)
    path = entry[1].decode('ascii')
    version = entry[2].decode('ascii')

    status, headers, shell = get('/index.html')
    require(status == 200 and b'id="app"' in shell and BOOT.search(shell) is None
            and 'immutable' not in headers.get('cache-control', '').lower())
    require(ENTRY.search(shell) is not None and ENTRY.search(shell)[1] == entry[1])
    if edge == 'guangzhou':
        require(home == shell)
    status, headers, fake_home = get('/', cookie='nian_session=invalid-edge-probe')
    require(status == 200 and no_store(headers))
    fake_boot = BOOT.search(fake_home)
    require(fake_boot is not None and json.loads(fake_boot[1])['status']['authenticated'] is False)

    status, headers, body = get('/api/auth/status')
    require(status == 200 and no_store(headers) and json.loads(body)['authenticated'] is False)
    status, headers, _ = get('/api/state')
    require(status == 401 and no_store(headers))

    status, headers, body = get(path)
    require(status == 200 and hashlib.sha256(body).hexdigest()[:12] == version
            and 'immutable' in headers.get('cache-control', '').lower()
            and bool(headers.get('etag')))
    status, zipped_headers, zipped = get(path, encoding='gzip')
    require(status == 200 and zipped_headers.get('content-encoding') == 'gzip'
            and gzip.decompress(zipped) == body and bool(zipped_headers.get('etag'))
            and 'immutable' in zipped_headers.get('cache-control', '').lower())
    old_path = path.rsplit('=', 1)[0] + '=' + ('0' * 12 if version != '0' * 12 else '1' * 12)
    status, headers, old = get(old_path)
    require((status == 200 and old == body and 'immutable' not in headers.get('cache-control', '').lower())
            or (status == 404 and no_store(headers)))
    status, headers, worker = get('/sw.js')
    require(status == 200 and b'addEventListener' in worker
            and 'immutable' not in headers.get('cache-control', '').lower())

    if cookie is not None:
        status, headers, body = get('/api/auth/status', cookie=cookie)
        require(status == 200 and no_store(headers) and json.loads(body)['authenticated'] is True)
        status, headers, _ = get('/api/state', cookie=cookie)
        require(status == 200 and no_store(headers))
        status, headers, body = get('/', cookie=cookie)
        match = BOOT.search(body)
        require(status == 200 and no_store(headers) and match is not None
                and json.loads(match[1])['status']['authenticated'] is True)
    return hashlib.sha256(shell).digest(), hashlib.sha256(worker).digest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cookie-stdin', action='store_true', help='从标准输入读取已登录的 Cookie 请求头值')
    parser.add_argument('--guangzhou-ip', required=True, type=ipaddress.IPv4Address)
    parser.add_argument('--origin-ip', required=True, type=ipaddress.IPv4Address)
    args = parser.parse_args()
    cookie = sys.stdin.readline().strip() if args.cookie_stdin else None
    if args.cookie_stdin and not cookie:
        print('Cookie 输入为空', file=sys.stderr)
        return 2
    failed = False
    releases = []
    for edge, ip in (('guangzhou', str(args.guangzhou_ip)), ('los-angeles', str(args.origin_ip))):
        try:
            releases.append(check_edge(ip, edge, cookie))
            print(f'{edge}: PASS' + (' (含登录态)' if cookie else ' (未检查登录态)'))
        except (Failure, ValueError, KeyError, TypeError, gzip.BadGzipFile, EOFError, zlib.error):
            print(f'{edge}: FAIL', file=sys.stderr)
            failed = True
    if not failed and releases[0] != releases[1]:
        print('FAIL 两地外壳或 Service Worker 不一致', file=sys.stderr)
        return 1
    return int(failed)


if __name__ == '__main__':
    sys.exit(main())
