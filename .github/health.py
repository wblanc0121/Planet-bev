"""Check that customers get exactly the tested version of the site.

python3 .github/health.py [--site URL] [--ref COMMIT] [--wait SECONDS]

Compares every published file with the branch "live", then checks the security headers, the short
links and the "not found" page. Exit code 0: all good. 1: customers see something else. 2: could not check.
"""
import argparse, hashlib, http.client, subprocess, sys, time, urllib.error, urllib.parse, urllib.request

LIVE = 'https://planet-beverage.pages.dev'
NOT_SERVED = {'_headers', '_redirects'}   # Cloudflare reads these and does not publish them.


def git(*args):
    return subprocess.run(['git', *args], capture_output=True, check=True).stdout


class Stay(urllib.request.HTTPRedirectHandler):
    """Report where a link leads instead of going there."""
    def redirect_request(self, *args, **kwargs):
        return None


def fetch(url, *handlers):
    request = urllib.request.Request(url, headers={'User-Agent': 'planet-beverage-health-check', 'Cache-Control': 'no-cache'})
    try:
        with urllib.request.build_opener(*handlers).open(request, timeout=30) as response:
            return response.status, response.headers, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.headers, error.read()


def address(path):
    """dist/stores/x/index.html is served at /stores/x/ and dist/404.html at /404."""
    if path.endswith('/index.html') or path == 'index.html':
        path = path[:-len('index.html')]
    return '/' + urllib.parse.quote(path[:-len('.html')] if path.endswith('.html') else path)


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


def short_links(ref):
    """(from, to, status) for each line of _redirects."""
    for line in git('show', f'{ref}:dist/_redirects').decode().splitlines():
        if line.strip() and not line.lstrip().startswith('#'):
            source, target, status = (line.split() + ['302'])[:3]
            yield source, target, int(status)


def check(site, ref):
    problems = []
    files = git('ls-tree', '-r', '-z', '--name-only', ref, 'dist').decode().split('\0')[:-1]
    if not files:
        raise RuntimeError(f'{ref} has no dist folder')
    served = [name for name in files if name[len('dist/'):] not in NOT_SERVED]
    for name in served:
        path = name[len('dist/'):]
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
    if 'dist/_redirects' in files:
        for source, target, wanted in short_links(ref):
            status, headers, _ = fetch(site + source, Stay)
            leads, meant = (urllib.parse.urlsplit(urllib.parse.urljoin(site + source, link)) for link in (headers.get('Location', ''), target))
            if status != wanted or leads._replace(path=leads.path or '/') != meant._replace(path=meant.path or '/'):
                problems.append(f'the short link {source} does not lead to {target}')
    return len(served), problems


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
        except (OSError, http.client.HTTPException, subprocess.CalledProcessError, RuntimeError) as error:
            count, problems = 0, [str(error)]
        if not problems or time.monotonic() >= deadline:
            break
        time.sleep(20)
    if problems:
        title = 'does not match the tested version' if count else 'could not be checked against'
        print(f'❌ {options.site} {title} ({options.ref}):')
        print(*(f'- {problem}' for problem in problems), sep='\n')
        return 1 if count else 2
    print(f'✅ All {count} files on {options.site} match {options.ref}, with their headers and short links.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
