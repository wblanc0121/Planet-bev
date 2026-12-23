"""Proves that agent chat, reservations and push logs can never hold up a site release.

Runs the real Planet Beverage promotion script against throwaway Git repositories.
"""
import datetime, json, os, pathlib, shutil, subprocess, sys, tempfile, textwrap, unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
RELEASE = (ROOT / '.github/workflows/site-checks.yml').read_text()
PROMOTE = textwrap.dedent(RELEASE.split('- name: Move live forward to the tested version\n')[1].split('run: |\n')[1])
SHARED = ['ACTIVITY.txt', 'AI-CHECKINS.txt', 'Chatlog.txt', 'TASKS.md', 'update.txt']


class Coordination(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = pathlib.Path(temp.name)
        self.origin = self.root / 'origin.git'
        self.git(self.root, 'init', '-q', '--bare', '-b', 'main', 'origin.git')
        self.repo = self.clone('repo')
        shutil.copytree(ROOT / '.github', self.repo / '.github', ignore=shutil.ignore_patterns('__pycache__'))
        self.write(self.repo, 'dist/page', 'one\n')
        self.save(self.repo, 'main')
        self.git(self.repo, 'push', '-q', 'origin', 'main:live')
        self.git(self.repo, 'checkout', '-q', '--orphan', 'coordination')
        self.git(self.repo, 'rm', '-rqf', '.')
        for name in SHARED:
            self.write(self.repo, name, f'{name} start\n')
        self.save(self.repo, 'coordination')
        self.git(self.repo, 'checkout', '-q', 'main')

    def git(self, where, *args):
        done = subprocess.run(['git', *args], cwd=where, text=True, capture_output=True)
        self.assertEqual(done.returncode, 0, done.stderr)
        return done.stdout.strip()

    def clone(self, name):
        self.git(self.root, 'clone', '-q', 'origin.git', name)
        for key, value in {'user.name': 'Test', 'user.email': 'test@localhost'}.items():
            self.git(self.root / name, 'config', key, value)
        return self.root / name

    def write(self, repo, name, text):
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_bytes(text.encode())

    def save(self, repo, branch):
        self.git(repo, 'add', '-A')
        self.git(repo, 'commit', '-qm', 'Work')
        self.git(repo, 'push', '-q', 'origin', f'HEAD:refs/heads/{branch}')
        return self.git(repo, 'rev-parse', 'HEAD')

    def tip(self, branch):
        return self.git(self.origin, 'rev-parse', f'refs/heads/{branch}')

    def shared(self, name):
        return subprocess.run(['git', 'show', f'coordination:{name}'], cwd=self.origin, capture_output=True, check=True).stdout.decode()

    def start(self, repo, *args, **env):
        return subprocess.Popen([sys.executable, *args], cwd=repo, env={**os.environ, **env}, text=True,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT)

    def agent(self, *args, code=0):
        job = self.start(self.repo, '.github/claims.py', *args)
        said = job.communicate(timeout=60)[0]
        self.assertEqual(job.returncode, code, said)
        return said

    def logger(self, run, before, after):
        """Start chat.py the way group-chat.yml does, in its own clone of main."""
        event = self.root / f'event{run}.json'
        event.write_text(json.dumps({'ref': 'refs/heads/main', 'before': before, 'after': after, 'commits': [{'id': after}]}))
        repo = self.root / f'runner{run}'
        if not repo.exists():
            self.clone(repo.name)
        self.git(repo, 'checkout', '-q', 'main')
        return self.start(repo, '.github/chat.py', GITHUB_EVENT_PATH=str(event), GITHUB_EVENT_NAME='push',
                          GITHUB_RUN_ID=str(run), GITHUB_ACTOR='wblanc0121', GITHUB_REPOSITORY='wblanc0121/Planet-bev')

    def promote(self, sha):
        """Run the untouched promotion step. True means it would go on to publish."""
        repo = self.clone('gate')
        output = self.root / 'output'
        output.touch()
        done = subprocess.run(['bash', '-c', PROMOTE], cwd=repo, text=True, capture_output=True, env={
            **os.environ, 'GITHUB_SHA': sha, 'GITHUB_OUTPUT': str(output), 'GITHUB_STEP_SUMMARY': os.devnull})
        self.assertEqual(done.returncode, 0, done.stderr)
        return self.tip('live') == sha

    def change_site(self):
        before = self.tip('main')
        self.write(self.repo, 'dist/page', 'two\n')
        return before, self.save(self.repo, 'main')

    def test_release_goes_live_while_every_agent_is_busy(self):
        before, sha = self.change_site()
        jobs = [self.logger(run, before, sha) for run in (1, 2, 3)]
        jobs += [self.start(self.repo, '.github/claims.py', *args) for args in (
            ['post', 'JARVIS', 'fps', 'PROGRESS', 'from JARVIS'], ['post', 'Claude', 'menu', 'CHECK-IN', 'from Claude'],
            ['claim', 'Codex', 'codex/a', 'A', 'dist/a.ts'], ['claim', 'Grok', 'grok/b', 'B', 'dist/b.ts'])]
        for job in jobs:
            said = job.communicate(timeout=60)[0]
            self.assertEqual(job.returncode, 0, said)
        self.assertEqual(self.tip('main'), sha)
        self.assertTrue(self.promote(sha))
        self.assertEqual(self.tip('live'), sha)
        for run in (1, 2, 3):
            self.assertEqual(self.shared('ACTIVITY.txt').count(f'run={run}\n'), 1)
        for text, file in [('from JARVIS', 'Chatlog.txt'), ('from Claude', 'Chatlog.txt'), ('codex/a', 'TASKS.md'), ('grok/b', 'TASKS.md')]:
            self.assertEqual(self.shared(file).count(text), 1, text)

    def test_promotion_still_uses_the_exact_tested_commit(self):
        _, sha = self.change_site()
        self.write(self.repo, 'README.md', 'newer\n')
        newer = self.save(self.repo, 'main')
        self.assertTrue(self.promote(sha))
        self.assertEqual(self.tip('main'), newer)
        self.assertNotEqual(self.tip('live'), newer)

    def test_onboarding_and_logger_do_not_point_to_main_chat(self):
        instructions = (ROOT / 'AGENTS.md').read_text()
        self.assertIn('TASKS.md on `coordination` by hand', instructions)
        self.assertNotIn('TASKS.md on `main`', instructions)
        self.assertIn('/blob/coordination/Chatlog.txt', instructions)
        logger = (ROOT / '.github/workflows/group-chat.yml').read_text()
        self.assertIn('branches-ignore: [coordination]', logger)

    def test_the_coordination_branch_has_no_workflows_to_start(self):
        self.agent('post', 'Claude', 'menu', 'CHECK-IN', 'Hello')
        self.assertEqual(self.git(self.origin, 'ls-tree', '-r', '--name-only', 'coordination').splitlines(), SHARED)

    def test_posting_only_ever_adds_to_the_end(self):
        old = 'a caf\u00e9\r\nno newline at the end'
        self.git(self.repo, 'checkout', '-q', 'coordination')
        self.write(self.repo, 'Chatlog.txt', old)
        self.save(self.repo, 'coordination')
        self.git(self.repo, 'checkout', '-q', 'main')
        self.agent('post', 'Claude', 'menu', 'check-in', 'Line one\nLine two')
        chat = self.shared('Chatlog.txt')
        self.assertTrue(chat.startswith(old + '\n\n['))
        self.assertTrue(chat.endswith('Z] Claude | menu | CHECK-IN\nLine one\nLine two\n'))
        self.agent('post', 'Claude', 'menu', 'HELLO', 'x', code=2)
        self.agent('post', 'Claude', 'menu', 'PROGRESS', ' ', code=2)
        self.assertEqual(self.shared('Chatlog.txt'), chat)

    def test_an_agent_without_a_terminal(self):
        """A web edit is one commit on the branch. GitHub refuses it if the branch moved since the page was opened."""
        web = self.clone('web')
        self.git(web, 'checkout', '-q', 'coordination')
        note = 'notes/2026-12-23T080000Z-grok.txt'
        self.write(web, note, 'CHECK-IN from a browser\n')
        self.write(web, 'TASKS.md', '| Since (UTC) | Agent | Branch | Files | Task |\n| --- | --- | --- | --- | --- |\n'
                   f'| {self.now()} | Grok | grok/menu | dist/menu.ts | Menu |\n')
        self.agent('post', 'Claude', 'menu', 'PROGRESS', 'Meanwhile')
        self.git(web, 'add', '-A')
        self.git(web, 'commit', '-qm', 'Grok: check in')
        late = subprocess.run(['git', 'push', '-q', 'origin', 'HEAD:coordination'], cwd=web, capture_output=True)
        self.assertNotEqual(late.returncode, 0)
        self.git(web, 'pull', '-q', '--rebase', 'origin', 'coordination')
        self.git(web, 'push', '-q', 'origin', 'HEAD:coordination')
        self.assertIn('Grok on grok/menu', self.agent('claim', 'Codex', 'codex/x', 'X', 'dist/menu.ts', code=1))
        self.agent('post', 'Claude', 'menu', 'CHECK-OUT', 'Done')
        self.assertEqual(self.shared(note), 'CHECK-IN from a browser\n')
        self.assertEqual(self.shared('Chatlog.txt').count('Claude | menu'), 2)

    def now(self):
        return datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M')

    def test_a_repeated_run_is_logged_once(self):
        before, sha = self.change_site()
        for _ in range(2):
            job = self.logger(1, before, sha)
            said = job.communicate(timeout=60)[0]
            self.assertEqual(job.returncode, 0, said)
        self.assertEqual(self.shared('ACTIVITY.txt').count('run=1\n'), 1)

    def test_missing_coordination_branch_fails_reservation_check_closed(self):
        self.git(self.origin, 'update-ref', '-d', 'refs/heads/coordination')
        before, sha = self.change_site()
        job = self.logger(1, before, sha)
        job.communicate(timeout=60)
        self.assertNotEqual(job.returncode, 0)
        self.agent('claim', 'Codex', 'codex/x', 'X', 'dist/x.ts', code=2)
        self.assertEqual(self.tip('main'), sha)
        self.agent('check', 'main', before, sha, code=2)
        self.assertNotEqual(self.tip('live'), sha)


if __name__ == '__main__':
    unittest.main()
