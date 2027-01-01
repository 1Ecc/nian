#!/usr/bin/env python3
"""Generate a Caddyfile: generate-caddy.py EDGE_IPV4 ORIGIN_IPV4 > Caddyfile."""
import argparse
import ipaddress
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('edge_ipv4', type=ipaddress.IPv4Address)
    parser.add_argument('origin_ipv4', type=ipaddress.IPv4Address)
    args = parser.parse_args()
    template = Path(__file__).with_name('Caddyfile.template').read_text(encoding='utf-8')
    print(template.replace('@@EDGE_IP@@', str(args.edge_ipv4)).replace('@@ORIGIN_IP@@', str(args.origin_ipv4)), end='')


if __name__ == '__main__':
    main()
