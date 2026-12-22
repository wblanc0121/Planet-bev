"""Check that customers get exactly the tested version of the site.

python3 .github/health.py [--site URL] [--ref COMMIT] [--wait SECONDS]

Compares every published file with the branch "live", then checks the security headers and the
"not found" page. Exit code 0: all good. 1: customers see something else. 2: could not check.
"""
import argparse, hashlib, subprocess, sys, time, urllib.error, urllib.request

LIVE = 'https://planet-beverage.pages.dev'
NOT_SERVED = {'_headers', '_redirects'}   # Cloudflare reads these and does not publish them.


def git(*args):
    return subprocess.run(['git', *args], capture_output=True, check=True).stdout


def fetch(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'planet-beverage-health-check', 'Cache-Control': 'no-cache'})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, response.headers, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.headers, error.read()


def address(path):
    """dist/stores/x/index.html is served at /stores/x/ and dist/404.html at /404."""
    if path.endswith('/index.html') or path == 'index.html':
        return '/' + path[:-len('index.html')]
    return '/' + (path[:-len('.html')] if path.endswith('.html') else path)


def site_headers(ref):
    """The headers _headers promises for every page."""
    try:
        text = git('show', f'{ref}:dist/_headers').decode()
    except subprocess.CalledProcessError:
        return {}
    promised, current = {}, None
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        if not line[0].isspace():
            current = line.strip()
        elif current == '/*' and ':' in line:
            name, value = line.strip().split(':', 1)
            promised[name.lower()] = value.strip()
    return promised


def check(site, ref):
    problems = []
    files = [name for name in git('ls-tree', '-r', '--name-only', ref, 'dist').decode().splitlines()]
    if not files:
        raise RuntimeError(f'{ref} has no dist folder')
    for name in files:
        path = name[len('dist/'):]
        if path in NOT_SERVED:
            continue
        status, _, body = fetch(site + address(path))
        wanted = git('show', f'{ref}:{name}')
        expected_status = 404 if path == '404.html' and status == 404 else 200
        if status != expected_status:
            problems.append(f'{address(path)} answers {status}')
        elif hashlib.sha256(body).digest() != hashlib.sha256(wanted).digest():
            problems.append(f'{address(path)} is not the tested {name}')

    promised = site_headers(ref)
    if promised:
        _, headers, _ = fetch(site + '/')
        for name, value in promised.items():
            if headers.get(name) != value:
                problems.append(f'the {name} header is missing or changed')
    if 'dist/404.html' in files:
        status, _, _ = fetch(site + '/health-check/no-such-page')
        if status != 404:
            problems.append(f'a missing page answers {status} instead of 404')
    return len(files), problems


def main(args=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--site', default=LIVE)
    parser.add_argument('--ref', default='origin/live')
    parser.add_argument('--wait', type=int, default=0, help='keep trying this many seconds, while a publish finishes')
    options = parser.parse_args(args)
    deadline = time.monotonic() + options.wait
    while True:
        try:
            count, problems = check(options.site.rstrip('/'), options.ref)
        except (OSError, subprocess.CalledProcessError, RuntimeError) as error:
            count, problems = 0, [str(error)]
        if not problems or time.monotonic() >= deadline:
            break
        time.sleep(20)
    if problems:
        title = 'does not match the tested version' if count else 'could not be checked against'
        print(f'❌ {options.site} {title} ({options.ref}):')
        print(*(f'- {problem}' for problem in problems), sep='\n')
        return 1 if count else 2
    print(f'✅ All {count} files on {options.site} match {options.ref}, with their headers.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
