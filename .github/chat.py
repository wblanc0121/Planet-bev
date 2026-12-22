"""Append Git metadata without running any code from the incoming branch."""
import datetime, json, os, pathlib, subprocess, time

def git(*args):
    return subprocess.check_output(['git', *args], text=True, errors='replace').strip()

def clean(value):
    return ' '.join(str(value).split())

def stamp():
    return datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

def describe(sha):
    info = git('show','-s','--format=%cI | %an | %s',sha)
    changes = git('diff-tree','--root','--diff-merges=first-parent','-r','--no-commit-id','--name-status','-M',sha)
    return (f'  {clean(info)}\n  https://github.com/wblanc0121/Planet-bev/commit/{sha}\n'
            + ''.join('    '+clean(line)+'\n' for line in changes.splitlines()))

def record():
    ev = json.loads(pathlib.Path(os.environ['GITHUB_EVENT_PATH']).read_text())
    event = os.environ['GITHUB_EVENT_NAME']
    key = 'run='+os.environ['GITHUB_RUN_ID']
    ref = clean(ev['ref'])
    block = f"\n[{stamp()}] GIT | {clean(os.environ['GITHUB_ACTOR'])} | {event} {ev.get('ref_type','')+' ' if ev.get('ref_type') else ''}{ref} | {key}\n"
    if event == 'push':
        before, after = ev['before'], ev['after']
        block += f"  {before} -> {after}" + (' (forced)' if ev.get('forced') else '') + '\n'
        commits = [c['id'] for c in ev.get('commits',[])]
        if not ev.get('deleted') and not ev.get('created'):
            try:
                commits = git('rev-list','--reverse',before+'..'+after).splitlines()
            except subprocess.CalledProcessError:
                pass
        for sha in commits:
            try:
                block += describe(sha)
            except subprocess.CalledProcessError:
                block += '  https://github.com/wblanc0121/Planet-bev/commit/'+sha+'\n'
    path = pathlib.Path('Chatlog.txt')
    for attempt in range(6):
        git('fetch','origin','main')
        git('checkout','--detach','FETCH_HEAD')
        if ' | '+key+'\n' in path.read_text():
            return
        with path.open('a') as stream:
            stream.write(block)
        git('add','Chatlog.txt')
        git('-c','user.name=github-actions[bot]','-c','user.email=41898282+github-actions[bot]@users.noreply.github.com','commit','-m','Record repository activity '+key)
        if subprocess.call(['git','push','origin','HEAD:main']) == 0:
            return
        time.sleep(2+attempt)
    raise RuntimeError('Could not append activity to main')

if __name__=='__main__':
    record()
