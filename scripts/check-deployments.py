"""Validate manifests and optionally smoke-test a local production service.

Python 3.10+, PyYAML and jsonschema. Each invocation makes a finite set of
requests. This is a developer test, never an uptime monitor.
"""
import argparse
import base64
import http.client
import json
import os
from pathlib import Path
import urllib.request

import jsonschema
import yaml

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--port', type=int, help='Local Spring port to probe')
parser.add_argument('--origin', help='Allowed frontend origin for WebSocket and CORS tests')
parser.add_argument('--single', action='store_true', help='Also check Spring static content')
args = parser.parse_args()
if args.port and not args.origin:
    parser.error('Pass the expected --origin when probing a running service')


def validate(url, paths):
    with urllib.request.urlopen(url, timeout=25) as response:
        schema = json.load(response)
    validator = jsonschema.validators.validator_for(schema)(schema)
    for path in paths:
        config = yaml.safe_load((root / path).read_text(encoding='utf-8'))
        validator.validate(config)
        if path.endswith('.yaml'):
            [service] = config['services']
            assert service['plan'] == 'free' and service['runtime'] == 'docker'
            assert service['autoDeployTrigger'] == 'commit'
            folder = root / service.get('rootDir', '.')
            assert (folder / service['dockerfilePath']).is_file()
            assert (folder / service['dockerContext']).is_dir()
            assert 'databases' not in config
        print('Schema passed:', path)


def probe(path, origin=None, upgrade=False):
    connection = http.client.HTTPConnection('127.0.0.1', args.port, timeout=6)
    headers = {'Origin': origin} if origin else {}
    if upgrade:
        headers.update({'Upgrade': 'websocket', 'Connection': 'Upgrade',
                        'Sec-WebSocket-Version': '13',
                        'Sec-WebSocket-Key': base64.b64encode(os.urandom(16)).decode()})
    try:
        connection.request('GET', path, headers=headers)
        response = connection.getresponse()
        return response.status, response.headers, response.read()
    finally:
        connection.close()


validate('https://render.com/schema/render.yaml.json', ['render.yaml', 'render.single.yaml'])
validate('https://openapi.vercel.sh/vercel.json', ['frontend/vercel.json'])
if args.port:
    status, headers, body = probe('/api/health', args.origin)
    assert status == 200 and json.loads(body)['status'] == 'ok'
    assert headers.get('Access-Control-Allow-Origin') == args.origin
    deny = 'https://untrusted.example.org'
    assert probe('/api/health', deny)[0] == 403
    assert probe('/ws', args.origin, True)[0] == 101
    assert probe('/ws', deny, True)[0] == 403
    assert probe('/ws', None, True)[0] == 403
    assert probe('/ws?unexpected=1', args.origin, True)[0] == 403
    assert probe('/api/missing')[0] == 404
    print('HTTP and WebSocket origin checks passed')
    if args.single:
        for route in ['/', '/camera', '/library']:
            status, headers, body = probe(route)
            assert status == 200 and b'LensSync' in body and b'id="root"' in body
        assert probe('/icons/favicon.svg')[0] == 200
        assert json.loads(probe('/manifest.webmanifest')[2])['name'] == 'LensSync'
        print('SPA routes, icons and manifest passed')
