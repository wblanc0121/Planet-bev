"""Reserve files on main's TASKS.md so two agents never edit the same thing.

python3 .github/claims.py claim AGENT BRANCH "TASK" FILE...
python3 .github/claims.py release BRANCH
python3 .github/claims.py check BRANCH BASE HEAD

FILE is a path, a folder or a quoted pattern such as "dist/*".
Exit code 0: fine. 1: someone else has it. 2: could not be done.
Works on main through Git objects only. Your files, staged changes and branch are never touched.
"""
import datetime, functools, posixpath, random, re, subprocess, sys, time

BOARD = 'TASKS.md'
NEVER_RESERVED = {'Chatlog.txt', BOARD, 'update.txt'}
OWNER = {'William Blanc', 'wblanc0121'}
AGENTS = {'claude', 'codex', 'grok', 'grok bot'}
MAIN = 'refs/remotes/origin/main'
COLUMNS = ['Since (UTC)', 'Agent', 'Branch', 'Files', 'Task']
INTRO = '''Files reserved by each AI, so two never edit the same thing. Reservations end after 24 hours.
Use `python3 .github/claims.py`, explained in AGENTS.md. Without a terminal, add a row by hand with the time in UTC.
'''

class Problem(Exception):
    """Something a person has to fix."""

class GitError(Problem):
    """Git refused. Another try may work."""

def git(*args, text=None):
    done = subprocess.run(['git', *args], input=text, capture_output=True, encoding='utf-8', errors='surrogateescape')
    if done.returncode:
        raise GitError(done.stderr.strip() or f'git {args[0]} failed')
    return done.stdout

def exists(commit):
    return bool(commit) and not subprocess.run(['git', 'cat-file', '-e', commit+'^{commit}'], capture_output=True).returncode

def clean(value):
    return ' '.join(value.split()).replace('|', '/')

def now():
    return datetime.datetime.now(datetime.timezone.utc)

def fetch():
    """Return main's newest commit. Later steps use only this commit, because another agent may fetch into the same clone."""
    git('fetch', '--quiet', '--no-write-fetch-head', 'origin', '+refs/heads/main:'+MAIN)
    return git('rev-parse', MAIN).strip()

def tidy(file):
    """Spaces separate files on the board, so a space inside a name becomes the wildcard ?."""
    name = posixpath.normpath(file).replace(' ', '?').replace('|', '?')
    if not file or name == '..' or name.startswith(('/', '../')):
        raise Problem(f'Use a path inside the repository, not "{file}"')
    return '*' if name == '.' else name+'/*' if file.endswith('/') else name

@functools.cache
def meet(a, b):
    """Can one name match both patterns? * is any text, slashes included. ? is any one character."""
    if a.startswith('*'):
        return meet(a[1:], b) or bool(b) and meet(a, b[1:])
    if b.startswith('*'):
        return meet(b, a)
    if not a or not b:
        return a == b
    return (a[0] == b[0] or '?' in (a[0], b[0])) and meet(a[1:], b[1:])

def places(pattern):
    """A name without an ending, such as tests, may be a folder. Then everything inside counts too."""
    return [pattern] if '.' in posixpath.basename(pattern)[1:] else [pattern, pattern+'/*']

def overlap(a, b):
    return any(meet(x, y) for x in places(a) for y in places(b))

def covers(claim, file):
    return any(meet(file, place) for pattern in claim['files'] for place in places(pattern))

def read_row(line):
    """Rows may be written by hand, so commas, backticks and other common time styles are fine."""
    try:
        since, agent, branch, files, task = [clean(cell) for cell in re.sub(r'^\||\|$', '', line.strip()).split('|')]
        since = datetime.datetime.fromisoformat(re.sub(r' ?(UTC|Z)$', '+00:00', since.strip('`')))
        since = since if since.tzinfo else since.replace(tzinfo=datetime.timezone.utc)
        files = [tidy(file) for file in re.split(r'[\s,]+', files.replace('`', ' ').replace('\\', '').strip(' ,'))]
        if not (agent and branch) or since > now()+datetime.timedelta(minutes=10):
            raise ValueError
    except (ValueError, Problem):
        raise Problem(f'{BOARD} on main has a row I cannot read:\n  {line.strip()}\n'
                      f'It should look like this, with the time in UTC:\n  | {now():%Y-%m-%d %H:%M} | Grok | grok/menu | dist/styles.css dist/site.js | Fix the menu |')
    return {'since': since, 'agent': agent, 'branch': branch.strip('`'), 'files': files, 'task': task}

def read_board(main, skip_bad_rows=False):
    """Return the text before the table, the reservations that still count, and the text after."""
    if not git('ls-tree', main, BOARD):
        return INTRO+'\n', [], ''
    lines = git('show', f'{main}:{BOARD}').splitlines(keepends=True)
    table = [i for i, line in enumerate(lines) if line.lstrip().startswith('|') or line.count('|') > 3]
    if not table:
        return ''.join(lines).rstrip('\n')+'\n\n', [], ''
    claims = []
    for line in lines[table[0]:table[-1]+1]:
        if COLUMNS[0] in line or not line.strip(' |:-\n'):
            continue
        try:
            claims.append(read_row(line))
        except Problem as problem:
            if not skip_bad_rows:
                raise
            print(f'Skipped one reservation. {problem}')
    claims = [c for c in claims if now()-c['since'] < datetime.timedelta(hours=24)]
    return ''.join(lines[:table[0]]), claims, ''.join(lines[table[-1]+1:])

def push_board(main, before, claims, after, agent, message):
    rows = [COLUMNS, ['---']*5] + [
        [f"{c['since']:%Y-%m-%d %H:%M}", c['agent'], c['branch'], ' '.join(c['files']), c['task']] for c in claims]
    table = ''.join(f"| {' | '.join(row)} |\n" for row in rows)
    blob = git('hash-object', '-w', '--stdin', text=before+table+after).strip()
    others = [entry for entry in git('ls-tree', '-z', main).split('\0') if entry and entry.split('\t')[1] != BOARD]
    tree = git('mktree', '-z', text='\0'.join(others+[f'100644 blob {blob}\t{BOARD}'])+'\0').strip()
    commit = git('-c', 'user.name='+agent, '-c', 'user.email=claims@localhost',
                 'commit-tree', tree, '-p', main, '-m', message).strip()
    git('push', '--quiet', 'origin', commit+':refs/heads/main')

def keep_trying(step):
    """Start over from the fresh board when somebody else pushed first."""
    for attempt in range(10):
        try:
            return step()
        except GitError as problem:
            error = problem
            time.sleep(random.uniform(.2, 1.2))
    raise error

def describe(c):
    return f"{' '.join(c['files'])} reserved by {c['agent']} on {c['branch']} since {c['since']:%Y-%m-%d %H:%M} UTC: {c['task']}"

def claim(agent, branch, task, *files):
    agent, branch, task = clean(agent), clean(branch), clean(task)
    files = [file for file in dict.fromkeys(map(tidy, files)) if file not in NEVER_RESERVED]
    if not (agent and branch and files):
        raise Problem('Name an agent, a branch and at least one file. '+', '.join(sorted(NEVER_RESERVED))+' are shared and never reserved.')
    def step():
        main = fetch()
        before, claims, after = read_board(main)
        others = [c for c in claims if c['branch'] != branch]
        taken = [c for c in others if any(overlap(a, b) for a in files for b in c['files'])]
        if taken:
            print('Not reserved. Someone else is working there:', *map(describe, taken), sep='\n  ')
            return 1
        mine = {'since': now(), 'agent': agent, 'branch': branch, 'files': files, 'task': task}
        push_board(main, before, others+[mine], after, agent, f'Reserve files for {branch}')
        print('Done:', describe(mine))
        return 0
    return keep_trying(step)

def release(branch):
    branch = clean(branch)
    def step():
        main = fetch()
        before, claims, after = read_board(main)
        mine = [c for c in claims if c['branch'] == branch]
        if mine:
            push_board(main, before, [c for c in claims if c not in mine], after, mine[0]['agent'], f'Release files from {branch}')
        print(f'Released {branch}.' if mine else f'{branch} has no reservation.')
        return 0
    return keep_trying(step)

def check(branch, base, head):
    if git('rev-parse', '--is-shallow-repository').strip() == 'true':
        raise Problem('This clone is missing history. Use fetch-depth: 0.')
    if not exists(head):
        raise Problem(f'Unknown commit {head}')
    main = keep_trying(fetch)
    claims = sorted(read_board(main, skip_bad_rows=True)[1], key=lambda c: c['since'])
    new = [head]+(['^'+base] if exists(base) else [f'^{head}^1'] if branch == 'main' else [])
    if branch != 'main':
        new.append('^'+main)
    conflicts = {}
    for commit in git('rev-list', *new).split():
        when, author, subject = git('show', '-s', '--format=%ct%x00%an%x00%s', commit).strip().split('\0')
        if author in OWNER:
            # An AI that cannot set the author name starts its message with it: "Grok: fix the menu".
            author = subject.split(':')[0].strip()
            if author.casefold() not in AGENTS | {c['agent'].casefold() for c in claims}:
                continue
        # For a merge, -c lists only files that differ from every parent.
        for file in filter(None, git('diff-tree', '-r', '-c', '-z', '--root', '--no-commit-id', '--name-only', commit).split('\0')):
            # Work finished before a reservation began is not a conflict. The first to reserve a file holds it.
            holder = next((c for c in claims if int(when) >= c['since'].timestamp() and covers(c, file)), None)
            if file in NEVER_RESERVED or not holder:
                continue
            mine = holder['agent'].casefold() == author.casefold() if branch == 'main' else holder['branch'] == branch
            if not mine:
                conflicts.setdefault(describe(holder), set()).add(f'{file} (changed by {author} in {commit[:7]})')
    for reserved, files in conflicts.items():
        print('Conflict:', reserved, *sorted(files), sep='\n  ')
    if not conflicts:
        print('No conflicts with reserved files.')
    return int(bool(conflicts))

def main(args):
    commands = {'claim': (claim, len(args) >= 5), 'release': (release, len(args) == 2), 'check': (check, len(args) == 4)}
    command, complete = commands.get(args[0] if args else '', (None, False))
    if not complete:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    try:
        return command(*args[1:])
    except Problem as problem:
        print(problem, file=sys.stderr)
        return 2

if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
