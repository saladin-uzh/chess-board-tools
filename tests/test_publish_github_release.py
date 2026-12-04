"""Exercise the GitHub release job without sending requests to GitHub."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TAG = 'v1.2.4'
COMMIT = 'a' * 40
TAG_OBJECT = 'b' * 40

FAKE_GH = '''#!/usr/bin/env python3
import hashlib, json, os, pathlib, sys

path = pathlib.Path('remote.json')
state = json.loads(path.read_text())
args = sys.argv[1:]
release = state['release']
if args[0] == 'api':
    route = next(value for value in args if value.startswith('repos/'))
    if route.endswith('/assets'):
        print(json.dumps([state['assets']]))
    elif route.endswith('/releases'):
        print(json.dumps([[release] if release else []]))
    else:
        print('https://example.invalid/release')
    sys.exit()
state['writes'].append(args[1])
if args[1] == 'create':
    state['release'] = {'id': 1, 'tag_name': 'v1.2.4', 'draft': True}
elif args[1] == 'upload':
    for name in args[3:args.index('--repo')]:
        file = pathlib.Path(name)
        state['assets'].append({'name': file.name, 'state': 'uploaded',
                                'digest': 'sha256:' + hashlib.sha256(file.read_bytes()).hexdigest()})
    if os.environ.get('ADD_UNEXPECTED_ASSET'):
        state['assets'].append({'name': 'old-extra.zip', 'state': 'uploaded', 'digest': 'sha256:extra'})
elif args[1] == 'edit':
    release['draft'] = False
else:
    sys.exit('Unexpected command')
path.write_text(json.dumps(state))
'''


class GitHubReleaseTests(unittest.TestCase):
    def setUp(self):
        clean = tempfile.TemporaryDirectory()
        self.addCleanup(clean.cleanup)
        self.root = Path(clean.name)
        shutil.copytree(ROOT / 'scripts', self.root / 'scripts', ignore=shutil.ignore_patterns('__pycache__'))
        self.state = self.root / 'remote.json'
        self.write_state()
        bindir = self.root / 'bin'
        bindir.mkdir()
        for command, script in {
            'gh': FAKE_GH,
            'git': f'#!/bin/sh\nprintf "%s\\t%s\\n" {TAG_OBJECT} refs/tags/{TAG} {COMMIT} refs/heads/prod\n',
        }.items():
            destination = bindir / command
            destination.write_text(script)
            destination.chmod(0o755)
        self.env = {**os.environ, 'PATH': f'{bindir}:{os.environ["PATH"]}',
                    'GITHUB_REF': f'refs/tags/{TAG}', 'RELEASE_TAG_OBJECT': TAG_OBJECT,
                    'RELEASE_COMMIT': COMMIT, 'GITHUB_REPOSITORY': 'owner/repo',
                    'GITHUB_STEP_SUMMARY': str(self.root / 'summary')}
        build = self.root / 'build'
        build.mkdir()
        archive = build / f'chess-board-tools-{TAG}.zip'
        manifest = b'{"version":"1.2.4"}'
        with zipfile.ZipFile(archive, 'w') as out:
            out.writestr('manifest.json', manifest)
        digest = hashlib.sha256(archive.read_bytes()).hexdigest()
        archive.with_suffix('.zip.sha256').write_text(f'{digest}  {archive.name}\n')
        archive.with_suffix('.zip.provenance.json').write_text(json.dumps({
            'version': '1.2.4', 'sourceCommit': COMMIT, 'signedTag': TAG,
            'candidate': False, 'sha256': digest,
            'files': {'manifest.json': hashlib.sha256(manifest).hexdigest()},
        }))

    def write_state(self, *, release=None, assets=()):
        self.state.write_text(json.dumps({'release': release, 'assets': assets, 'writes': []}))

    def run_job(self):
        return subprocess.run(['bash', 'scripts/publish-github-release.sh'], cwd=self.root,
                              env=self.env, text=True, capture_output=True, timeout=15)

    def test_draft_is_published_and_retry_is_a_noop(self):
        first = self.run_job()
        self.assertEqual(first.returncode, 0, first.stderr)
        release = json.loads(self.state.read_text())
        self.assertEqual(release['writes'], ['create', 'upload', 'edit'])
        self.assertEqual(len(release['assets']), 3)
        self.assertFalse(release['release']['draft'])
        second = self.run_job()
        self.assertEqual(second.returncode, 0, second.stderr)
        self.assertIn('already published', second.stdout)
        self.assertEqual(json.loads(self.state.read_text()), release)

    def test_mismatched_existing_asset_prevents_publication(self):
        self.write_state(release={'id': 1, 'tag_name': TAG, 'draft': True}, assets=[
            {'name': f'chess-board-tools-{TAG}.zip', 'state': 'uploaded', 'digest': 'sha256:wrong'},
        ])
        result = self.run_job()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Release asset differs', result.stderr)
        self.assertEqual(json.loads(self.state.read_text())['writes'], [])

    def test_unexpected_asset_prevents_publication(self):
        self.write_state(release={'id': 1, 'tag_name': TAG, 'draft': True}, assets=[
            {'name': 'old-extra.zip', 'state': 'uploaded', 'digest': 'sha256:extra'},
        ])
        result = self.run_job()
        state = json.loads(self.state.read_text())
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Unexpected release asset', result.stderr)
        self.assertTrue(state['release']['draft'])
        self.assertEqual(state['writes'], [])

    def test_unexpected_asset_added_during_upload_keeps_release_draft(self):
        self.env['ADD_UNEXPECTED_ASSET'] = '1'
        result = self.run_job()
        state = json.loads(self.state.read_text())
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Unexpected release asset', result.stderr)
        self.assertTrue(state['release']['draft'])
        self.assertEqual(state['writes'], ['create', 'upload'])

    def test_changed_tag_prevents_any_release_mutation(self):
        self.env['RELEASE_TAG_OBJECT'] = 'c' * 40
        result = self.run_job()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Release tag or prod moved', result.stderr)
        self.assertEqual(json.loads(self.state.read_text())['writes'], [])


if __name__ == '__main__':
    unittest.main()
