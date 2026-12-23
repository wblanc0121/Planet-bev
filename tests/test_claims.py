"""Tests .github/claims.py against real throwaway Git repositories."""
import datetime, os, pathlib, subprocess, sys, tempfile, unittest

CLAIMS = pathlib.Path(__file__).resolve().parent.parent / '.github/claims.py'
ZERO = '0' * 40
AS = {'Claude': 'Claude', 'Codex': 'Codex', 'owner': 'William Blanc', 'account': 'wblanc0121', 'Grok Bot': 'Grok Bot'}


def ago(hours):
    then = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=hours)
    return then.strftime('%Y-%m-%d %H:%M')


class Claims(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = pathlib.Path(temp.name)
        self.git(self.root, 'init', '-q', '--bare', '-b', 'main', 'origin.git')
        self.claude = self.clone('claude')
        self.commit(self.claude, 'owner', 'dist/index.html', 'dist/site.js', 'Chatlog.txt', 'a file with spaces')
        self.git(self.claude, 'push', '-q', 'origin', 'HEAD:main')
        # The coordination branch shares no history with main.
        tree = self.git(self.claude, 'write-tree')
        start = self.git(self.claude, '-c', 'user.name=Test', 'commit-tree', tree, '-m', 'Start')
        self.git(self.claude, 'push', '-q', 'origin', start + ':refs/heads/coordination')
        self.codex = self.clone('codex')

    def git(self, where, *args):
        done = subprocess.run(['git', *args], cwd=where, text=True, capture_output=True)
        self.assertEqual(done.returncode, 0, done.stderr)
        return done.stdout.strip()

    def clone(self, name):
        self.git(self.root, 'clone', '-q', 'origin.git', name)
        self.git(self.root / name, 'checkout', '-q', '-B', 'main')
        self.git(self.root / name, 'config', 'user.name', 'Test')
        self.git(self.root / name, 'config', 'user.email', 'test@localhost')
        return self.root / name

    def commit(self, repo, who, *files, message='Work', when=None):
        for file in files:
            path = repo / file
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open('a') as stream:
                stream.write(f'{who}\n')
        self.git(repo, 'add', '--', *files)
        env = {**os.environ, 'GIT_COMMITTER_DATE': when} if when else None
        subprocess.run(['git', '-c', f'user.name={AS[who]}', '-c', 'user.email=test@localhost', 'commit', '-qm', message],
                       cwd=repo, env=env, check=True)
        return self.git(repo, 'rev-parse', 'HEAD')

    def claims(self, repo, *args, code=0):
        done = subprocess.run([sys.executable, CLAIMS, *args], cwd=repo, text=True, capture_output=True)
        self.assertEqual(done.returncode, code, done.stdout + done.stderr)
        return done.stdout + done.stderr

    def board(self):
        return self.git(self.root / 'origin.git', 'show', 'coordination:TASKS.md')

    def write_board(self, text):
        repo = self.clone(f'editor{len(list(self.root.iterdir()))}')
        self.git(repo, 'checkout', '-q', 'coordination')
        (repo / 'TASKS.md').write_text(text)
        self.git(repo, 'add', 'TASKS.md')
        self.git(repo, '-c', 'user.name=William Blanc', '-c', 'user.email=test@localhost', 'commit', '-qm', 'Edit the board')
        self.git(repo, 'push', '-q', 'origin', 'HEAD:coordination')

    def age_board(self, hours):
        rows = self.board().splitlines()
        self.write_board('\n'.join(
            f'| {ago(hours)} |' + row.split('|', 2)[2] if row.startswith('| 2') else row for row in rows) + '\n')

    # Claiming

    def test_claim_is_written_to_the_board(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Fix the menu', 'dist/site.js', 'dist/styles.css')
        lines = self.board().splitlines()
        self.assertIn('| Since (UTC) | Agent | Branch | Files | Task |', lines)
        self.assertRegex(lines[-1],
            r'^\| 20\d\d-\d\d-\d\d \d\d:\d\d \| Claude \| claude/work \| dist/site\.js dist/styles\.css \| Fix the menu \|$')

    def test_overlap_is_refused_and_changes_nothing(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Everything', 'dist/*')
        before = self.git(self.root / 'origin.git', 'rev-parse', 'coordination')
        said = self.claims(self.codex, 'claim', 'Codex', 'codex/menu', 'Menu', 'dist/site.js', code=1)
        for part in ['dist/', 'Claude', 'claude/work', 'since 20', 'Everything']:
            self.assertIn(part, said)
        self.assertEqual(self.git(self.root / 'origin.git', 'rev-parse', 'coordination'), before)

    def test_what_overlaps(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*.css', 'tests', 'README.md')
        for files, code in [
            ('dist/styles.css', 1), ('dist/*', 1), ('dist', 1), ('dist/', 1), ('./dist/styles.css', 1), ('*', 1),
            ('dist/order*', 1), ('tests/site.spec.mjs', 1), ('tests/*', 1), ('READM?.md', 1),
            ('dist/site.js', 0), ('dist/new.js', 0), ('dist/assets/*.webp', 0), ('dist/*.js', 0), ('test', 0), ('testsuite/a', 0), ('README.txt', 0),
        ]:
            with self.subTest(files):
                self.claims(self.codex, 'claim', 'Codex', 'codex/try', 'Try', files, code=code)

    def test_claiming_again_replaces_and_renews(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'First', 'dist/site.js')
        self.age_board(5)
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Second', 'dist/index.html')
        board = self.board()
        self.assertEqual(board.count('claude/work'), 1)
        self.assertIn('Second', board)
        self.assertNotIn(ago(5)[:13], board)
        self.claims(self.codex, 'claim', 'Codex', 'codex/js', 'Script', 'dist/site.js')

    def test_same_agent_on_another_branch_is_someone_else(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/one', 'One', 'dist/*')
        self.claims(self.claude, 'claim', 'Claude', 'claude/two', 'Two', 'dist/site.js', code=1)

    def test_reservations_expire_after_a_day(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Old', 'dist/*')
        self.age_board(23.9)
        self.claims(self.codex, 'claim', 'Codex', 'codex/new', 'New', 'dist/site.js', code=1)
        self.age_board(24.1)
        self.claims(self.codex, 'claim', 'Codex', 'codex/new', 'New', 'dist/site.js')
        self.assertNotIn('claude/work', self.board())

    def test_awkward_text_stays_in_its_column(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'a | b\nc', 'a file with spaces')
        self.assertTrue(self.board().splitlines()[-1].endswith('| a / b c |'))
        self.claims(self.codex, 'claim', 'Codex', 'codex/x', 'x', 'a file with spaces', code=1)
        self.claims(self.codex, 'claim', 'Codex', 'codex/x', 'x', 'spaces')

    def test_shared_files_cannot_be_reserved(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Notes', 'Chatlog.txt', code=2)
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Notes', 'update.txt', 'README.md')
        self.assertNotIn('update.txt', self.board().splitlines()[-1])

    def test_text_around_the_table_is_kept(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*')
        self.write_board('New introduction.\n\n' + self.board()[self.board().index('| Since'):] + '\n\nA note below.\n')
        self.claims(self.codex, 'claim', 'Codex', 'codex/docs', 'Docs', 'README.md')
        board = self.board()
        self.assertTrue(board.startswith('New introduction.'))
        self.assertTrue(board.endswith('A note below.'))
        self.assertIn('claude/work', board)

    def test_unreadable_board_is_an_error_not_a_free_pass(self):
        self.write_board('| Since (UTC) | Agent | Branch | Files | Task |\n|---|---|---|---|---|\n| yesterday | Claude | claude/work | dist/* | Work |\n')
        self.assertIn('yesterday', self.claims(self.codex, 'claim', 'Codex', 'codex/x', 'x', 'dist/*', code=2))

    def row(self, *cells):
        self.write_board('| Since (UTC) | Agent | Branch | Files | Task |\n| --- | --- | --- | --- | --- |\n| ' + ' | '.join(cells) + ' |')

    def test_rows_written_by_hand_count(self):
        day, minute = ago(1).split()
        for since, files in [(ago(1), 'dist/site.js'), (f'{day}T{minute}:00Z', '`dist/site.js`, `README.md`'),
                             (f'{day} {minute} UTC', 'README.md,dist/'), (f'`{day} {minute}:30`', r'dist/\* README.md')]:
            with self.subTest(since=since, files=files):
                self.row(since, 'Grok Bot', '`grok-bot/menu`', files, '')
                self.assertIn('Grok Bot on grok-bot/menu', self.claims(self.codex, 'claim', 'Codex', 'codex/x', 'x', 'dist/site.js', code=1))
        self.claims(self.codex, 'claim', 'Codex', 'codex/x', 'x', 'tests/')
        self.claims(self.codex, 'claim', 'Grok Bot', 'grok-bot/menu', 'Menu', 'dist/site.js')
        self.assertEqual(self.board().count('Grok Bot'), 1)

    def test_bad_rows_written_by_hand_are_explained(self):
        good = [ago(1), 'Grok', 'grok/menu', 'dist/site.js', 'Menu']
        for column, bad in [(0, 'today'), (0, ago(-3)), (1, ''), (2, ''), (3, ''), (3, '/etc/x'), (4, 'a | b')]:
            with self.subTest(bad=bad):
                self.row(*good[:column], bad, *good[column+1:])
                said = self.claims(self.codex, 'claim', 'Codex', 'codex/x', 'x', 'README.md', code=2)
                self.assertIn('cannot read', said)
                self.assertIn('should look like', said)
                self.assertNotIn('Traceback', said)

    def test_a_bad_row_does_not_stop_the_check(self):
        good = f'| {ago(1)} | Claude | claude/work | dist/site.js | Work |'
        self.write_board(f'| Since (UTC) | Agent | Branch | Files | Task |\n|---|---|---|---|---|\n| today | Grok | grok/x | dist/* | x |\n{good}\n')
        base = self.git(self.codex, 'rev-parse', 'HEAD')
        fine = self.commit(self.codex, 'Codex', 'dist/index.html')
        self.assertIn('| today |', self.claims(self.codex, 'check', 'codex/x', base, fine))
        self.claims(self.codex, 'check', 'codex/x', fine, self.commit(self.codex, 'Codex', 'dist/site.js'), code=1)

    def test_a_table_damaged_by_hand_still_counts(self):
        row = f'{ago(1)} | Grok | grok/menu | dist/site.js | Menu'
        for board in [f'| {row} |', f'| Since (UTC) | Agent | Branch | Files | Task |\n| {row} |', f'Intro\n\n  |---|---|---|---|---|\n  | {row}\n', row]:
            with self.subTest(board):
                self.write_board(board)
                self.claims(self.codex, 'claim', 'Codex', 'codex/x', 'x', 'dist/*', code=1)

    def test_wrong_use_and_no_network(self):
        self.claims(self.claude, code=2)
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'No files', code=2)
        self.git(self.claude, 'remote', 'set-url', 'origin', str(self.root / 'gone.git'))
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*', code=2)

    # Releasing

    def test_release(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*')
        self.claims(self.claude, 'release', 'claude/work')
        self.assertNotIn('claude/work', self.board())
        head = self.git(self.root / 'origin.git', 'rev-parse', 'coordination')
        self.claims(self.claude, 'release', 'claude/work')
        self.assertEqual(self.git(self.root / 'origin.git', 'rev-parse', 'coordination'), head)
        self.claims(self.codex, 'claim', 'Codex', 'codex/x', 'x', 'dist/*')

    # Leaving the caller's work alone

    def test_callers_files_index_and_branch_are_untouched(self):
        repo = self.claude
        self.git(repo, 'checkout', '-qb', 'claude/work')
        (repo / 'dist/site.js').write_text('staged\n')
        self.git(repo, 'add', 'dist/site.js')
        (repo / 'dist/site.js').write_text('staged, then edited\n')
        (repo / 'TASKS.md').write_text('my own draft\n')
        state = lambda: (self.git(repo, 'status', '--porcelain=v2', '--branch'), self.git(repo, 'diff'),
                         self.git(repo, 'diff', '--cached'), self.git(repo, 'stash', 'list'),
                         self.git(repo, 'symbolic-ref', 'HEAD'), (repo / 'TASKS.md').read_text())
        before = state()
        self.claims(repo, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*')
        self.claims(repo, 'release', 'claude/work')
        self.assertEqual(state(), before)

    def test_only_the_board_changes_and_main_never_moves(self):
        main = self.git(self.root / 'origin.git', 'rev-parse', 'refs/heads/main')
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*')
        self.assertEqual(self.git(self.root / 'origin.git', 'diff-tree', '-r', '--name-only', 'coordination~1', 'coordination'), 'TASKS.md')
        self.assertEqual(self.git(self.root / 'origin.git', 'rev-parse', 'refs/heads/main'), main)

    # Races

    def race(self, jobs):
        running = [subprocess.Popen([sys.executable, CLAIMS, *args], cwd=repo, stdout=subprocess.PIPE,
                                    stderr=subprocess.STDOUT, text=True) for repo, args in jobs]
        said = [job.communicate(timeout=100)[0] for job in running]
        return [job.returncode for job in running], said

    def test_race_for_the_same_file_has_one_winner(self):
        for _ in range(5):
            codes, said = self.race([
                (self.claude, ['claim', 'Claude', 'claude/race', 'Race', 'dist/site.js']),
                (self.codex, ['claim', 'Codex', 'codex/race', 'Race', 'dist/*'])])
            self.assertEqual(sorted(codes), [0, 1], said)
            self.assertEqual(self.board().count('/race'), 1)
            self.claims(self.claude, 'release', 'claude/race')
            self.claims(self.codex, 'release', 'codex/race')

    def test_race_for_different_files_keeps_every_claim(self):
        # Two agents may also share one clone.
        codes, said = self.race([(self.claude if n % 2 else self.codex,
                                  ['claim', 'Claude', f'claude/n{n}', 'Race', f'dist/{n}.js']) for n in range(6)])
        self.assertEqual(codes, [0] * 6, said)
        self.assertEqual(self.board().count('claude/n'), 6)

    # Checking a push

    def test_check_on_a_branch(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*')
        base = self.git(self.codex, 'rev-parse', 'HEAD')
        fine = self.commit(self.codex, 'Codex', 'README.md', 'Chatlog.txt')
        self.claims(self.codex, 'check', 'codex/x', base, fine)
        bad = self.commit(self.codex, 'Codex', 'dist/site.js')
        said = self.claims(self.codex, 'check', 'codex/x', fine, bad, code=1)
        for part in ['dist/site.js', 'Claude', 'claude/work', 'since 20']:
            self.assertIn(part, said)
        self.claims(self.codex, 'check', 'claude/work', fine, bad)
        after = self.commit(self.codex, 'Codex', 'README.md')
        self.claims(self.codex, 'check', 'codex/x', bad, after)
        for base in [ZERO, '', 'f' * 40]:
            self.claims(self.codex, 'check', 'codex/x', base, after, code=1)
        self.claims(self.claude, 'release', 'claude/work')
        self.claims(self.codex, 'check', 'codex/x', ZERO, after)

    def test_check_sees_deleted_renamed_and_oddly_named_files(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/index.html', 'a file with spaces', 'd\u00e9j\u00e0.txt')
        base = self.git(self.codex, 'rev-parse', 'HEAD')
        for change in [['rm', '-q', 'dist/index.html'], ['mv', 'dist/index.html', 'moved.html'], ['mv', 'a file with spaces', 'b']]:
            self.git(self.codex, 'reset', '-q', '--hard', base)
            self.git(self.codex, *change)
            self.claims(self.codex, 'check', 'codex/x', base, self.commit(self.codex, 'Codex', 'README.md'), code=1)
        self.git(self.codex, 'reset', '-q', '--hard', base)
        self.claims(self.codex, 'check', 'codex/x', base, self.commit(self.codex, 'Codex', 'd\u00e9j\u00e0.txt'), code=1)

    def test_owner_always_passes(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*')
        base = self.git(self.codex, 'rev-parse', 'HEAD')
        self.commit(self.codex, 'owner', 'dist/site.js')
        head = self.commit(self.codex, 'account', 'dist/index.html')
        for branch in ['main', 'any/branch']:
            self.claims(self.codex, 'check', branch, base, head)

    def test_agent_using_the_owners_account_is_recognised(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*')
        base = self.git(self.codex, 'rev-parse', 'HEAD')
        for message, code in [('Grok: fix menu', 1), ('Grok Bot: fix menu', 1), ('Claude: fix menu', 0), ('Menu: fix it', 0)]:
            with self.subTest(message):
                self.git(self.codex, 'reset', '-q', '--hard', base)
                head = self.commit(self.codex, 'account', 'dist/site.js', message=message)
                self.claims(self.codex, 'check', 'main', base, head, code=code)

    def test_work_finished_before_the_reservation_passes(self):
        base = self.git(self.codex, 'rev-parse', 'HEAD')
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*')
        old = self.commit(self.codex, 'Codex', 'dist/site.js', when=ago(1) + ' +0000')
        for branch in ['main', 'codex/x']:
            self.claims(self.codex, 'check', branch, base, old)

    def test_first_of_two_overlapping_rows_holds_the_file(self):
        self.row(ago(2), 'Claude', 'claude/work', 'dist/*', 'Work |\n| ' + ' | '.join([ago(1), 'Grok', 'grok/menu', 'dist/site.js', 'Menu']))
        base = self.git(self.codex, 'rev-parse', 'HEAD')
        head = self.commit(self.codex, 'Claude', 'dist/site.js')
        self.claims(self.codex, 'check', 'claude/work', base, head)
        self.claims(self.codex, 'check', 'grok/menu', base, head, code=1)
        self.claims(self.codex, 'check', 'main', base, head)

    def test_check_on_main_goes_by_author(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*')
        self.git(self.codex, 'pull', '-q', '--ff-only', 'origin', 'main')
        base = self.git(self.codex, 'rev-parse', 'HEAD')
        own = self.commit(self.codex, 'Claude', 'dist/site.js')
        self.git(self.codex, 'push', '-q', 'origin', 'HEAD:main')
        self.claims(self.codex, 'check', 'main', base, own)
        bad = self.commit(self.codex, 'Codex', 'dist/site.js')
        self.git(self.codex, 'push', '-q', 'origin', 'HEAD:main')
        self.claims(self.codex, 'check', 'main', own, bad, code=1)
        self.claims(self.codex, 'check', 'main', ZERO, bad, code=1)

    def test_merging_main_into_a_branch_does_not_blame_the_branch(self):
        base = self.commit(self.codex, 'Codex', 'README.md')
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*')
        self.git(self.claude, 'pull', '-q', '--ff-only', 'origin', 'main')
        self.commit(self.claude, 'Claude', 'dist/site.js')
        self.git(self.claude, 'push', '-q', 'origin', 'HEAD:main')
        self.git(self.codex, 'fetch', '-q')
        self.git(self.codex, '-c', 'user.name=Codex', '-c', 'user.email=t@localhost', 'merge', '-q', '-m', 'Merge', 'origin/main')
        self.claims(self.codex, 'check', 'codex/x', base, 'HEAD')

    def test_change_hidden_in_a_merge_is_found(self):
        self.claims(self.claude, 'claim', 'Claude', 'claude/work', 'Work', 'dist/*')
        base = self.commit(self.codex, 'Codex', 'README.md')
        self.commit(self.claude, 'Claude', 'notes.md')
        self.git(self.claude, 'push', '-q', 'origin', 'HEAD:main')
        self.git(self.codex, 'fetch', '-q')
        self.git(self.codex, 'merge', '-q', '--no-commit', '--no-ff', 'origin/main')
        self.claims(self.codex, 'check', 'codex/x', base, self.commit(self.codex, 'Codex', 'dist/site.js'), code=1)

    def test_shallow_clone_is_an_error(self):
        self.commit(self.claude, 'Claude', 'dist/site.js')
        self.git(self.claude, 'push', '-q', 'origin', 'HEAD:main')
        self.git(self.root, 'clone', '-q', '--depth=1', f'file://{self.root}/origin.git', 'shallow')
        self.assertIn('fetch-depth', self.claims(self.root / 'shallow', 'check', 'x', ZERO, 'HEAD', code=2))

    def test_no_board_means_nothing_is_reserved(self):
        base = self.git(self.codex, 'rev-parse', 'HEAD')
        self.claims(self.codex, 'check', 'codex/x', base, self.commit(self.codex, 'Codex', 'dist/site.js'))


if __name__ == '__main__':
    unittest.main()
