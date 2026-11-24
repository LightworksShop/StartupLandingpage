#!/usr/bin/env python3
"""Install only the /demos/ Nginx include, preserving the active virtual host."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request

TARGET = Path('/etc/nginx/sites-available/smartwerk-software.de')
SNIPPET = Path('/etc/nginx/snippets/smartwerk-demos.conf')
INCLUDE = '    include /etc/nginx/snippets/smartwerk-demos.conf;'

def patch_configuration(text):
    if INCLUDE.strip() in text:
        return text
    anchor = '    index index.html;'
    if text.count(anchor) != 1:
        raise RuntimeError('Expected a single website index directive; review configuration manually.')
    return text.replace(anchor, anchor + '\n' + INCLUDE, 1)

def activate(expected_hash, code):
    if os.geteuid() != 0:
        raise RuntimeError('Run this activation command with sudo.')
    if not re.fullmatch('[a-f0-9]{64}', expected_hash) or not re.fullmatch('[a-f0-9]{32}', code):
        raise RuntimeError('Expected current Nginx SHA256 and the 32-character demo code.')
    original = TARGET.read_bytes()
    if hashlib.sha256(original).hexdigest() != expected_hash:
        raise RuntimeError('Nginx configuration changed. Read the current file before activating.')
    source = Path(__file__).resolve().with_name('nginx.conf')
    updated = patch_configuration(original.decode()).encode()
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    backup = Path('/var/backups/smartwerk-demos') / (stamp + '-' + code[:8])
    backup.mkdir(parents=True, mode=0o700)
    shutil.copy2(TARGET, backup / 'site.conf')
    old_snippet = SNIPPET.read_bytes() if SNIPPET.exists() else None
    if old_snippet is not None:
        (backup / 'demos.conf').write_bytes(old_snippet)
    try:
        SNIPPET.write_bytes(source.read_bytes())
        SNIPPET.chmod(0o644)
        TARGET.write_bytes(updated)
        subprocess.run(['/usr/sbin/nginx', '-t'], check=True)
        subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
        request = urllib.request.Request('https://smartwerk-software.de/demos/' + code + '/')
        for attempt in range(15):
            try:
                with urllib.request.urlopen(request, timeout=8) as response:
                    if response.status == 200 and 'noindex' in response.headers.get('X-Robots-Tag', ''):
                        print(json.dumps({'published': True, 'url': request.full_url, 'backup': str(backup)}))
                        return
            except (urllib.error.URLError, TimeoutError):
                pass
            time.sleep(1)
        raise RuntimeError('Public demo verification failed after Nginx reload.')
    except Exception:
        TARGET.write_bytes(original)
        if old_snippet is None:
            SNIPPET.unlink(missing_ok=True)
        else:
            SNIPPET.write_bytes(old_snippet)
        subprocess.run(['/usr/sbin/nginx', '-t'], check=True)
        subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
        raise

if __name__ == '__main__':
    try:
        if len(sys.argv) != 3:
            raise RuntimeError('Usage: sudo python3 activate.py EXPECTED_NGINX_SHA256 DEMO_CODE')
        activate(sys.argv[1], sys.argv[2])
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
