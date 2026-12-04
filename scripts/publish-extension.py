#!/usr/bin/env python3
"""Submit a verified build artifact to Chrome Web Store API v2."""

import argparse
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

CONFIG = ('CWS_CLIENT_ID', 'CWS_CLIENT_SECRET', 'CWS_REFRESH_TOKEN',
          'CWS_PUBLISHER_ID', 'CWS_EXTENSION_ID')
BASE = 'https://chromewebstore.googleapis.com'
RELEASE_TAG = r'v[0-9]+\.[0-9]+\.[0-9]+'
OAUTH_ERRORS = {'invalid_client', 'invalid_grant', 'invalid_request', 'invalid_scope',
                'unauthorized_client', 'unsupported_grant_type'}
STORE_ERRORS = {'ABORTED', 'ALREADY_EXISTS', 'FAILED_PRECONDITION', 'INTERNAL',
                'INVALID_ARGUMENT', 'NOT_FOUND', 'PERMISSION_DENIED', 'RESOURCE_EXHAUSTED',
                'UNAUTHENTICATED', 'UNAVAILABLE'}


class SubmissionError(Exception):
    """A safe, actionable message without credentials or response bodies."""



def report(message):
    print(message)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as output:
            output.write(message + '\n')


def response_code(response, operation):
    try:
        body = json.loads(response.read(16384))
    except (OSError, ValueError, http.client.HTTPException):
        return ''
    error = body.get('error') if isinstance(body, dict) else None
    if operation == 'oauth_refresh':
        return error if isinstance(error, str) and error in OAUTH_ERRORS else ''
    status = error.get('status') if isinstance(error, dict) else None
    return status if isinstance(status, str) and status in STORE_ERRORS else ''


def request(url, data=None, headers=None, *, operation, deadline=None):
    # Only status reads are replayable here. An ambiguous write can already have succeeded.
    read_only = operation in ('fetch_status', 'poll_upload')
    followup = ('; check fetchStatus and Developer Dashboard before retrying'
                if operation in ('upload', 'publish') else '')
    for attempt in range(3 if read_only else 1):
        timeout = 10 if read_only else 60
        if deadline is not None:
            timeout = min(timeout, deadline - time.monotonic())
            if timeout <= 0:
                raise SubmissionError(f'{operation} failed (upload polling deadline exceeded)')
        try:
            with urllib.request.urlopen(urllib.request.Request(
                    url, data=data, headers=headers or {}), timeout=timeout) as response:
                body = json.load(response)
            if not isinstance(body, dict):
                raise ValueError('Expected a JSON object')
            return body
        except urllib.error.HTTPError as error:
            try:
                status, code = error.code, response_code(error, operation)
            finally:
                error.close()
            suffix = f', {code}' if code else ''
            message = f'{operation} failed (HTTP {status}{suffix})'
            retry = status in (408, 429, 500, 502, 503, 504)
        except (urllib.error.URLError, TimeoutError, ValueError, http.client.HTTPException):
            message = f'{operation} failed (network error or invalid JSON)'
            retry = True
        if not read_only or not retry or attempt == 2:
            raise SubmissionError(message + followup) from None
        delay = attempt + 1
        if deadline is not None and time.monotonic() + delay >= deadline:
            raise SubmissionError(message) from None
        time.sleep(delay)


def version(value):
    if not isinstance(value, str) or not re.fullmatch(r'\d+(?:\.\d+){0,3}', value):
        raise SubmissionError('Invalid extension version')
    parts = tuple(int(part) for part in value.split('.'))
    if any(part > 65535 for part in parts):
        raise SubmissionError('Invalid extension version component')
    return parts + (0,) * (4 - len(parts))


def revisions(status, key):
    revision = status.get(key)
    if not revision:
        return None, []
    values = [channel['crxVersion'] for channel in revision.get('distributionChannels', [])]
    if not values:
        raise SubmissionError('Store revision has no version; inspect Developer Dashboard')
    for value in values:
        version(value)
    return revision.get('state'), values


def should_upload(status, candidate):
    current = version(candidate)
    if status.get('takenDown'):
        raise SubmissionError('Store item is taken down; inspect Developer Dashboard')
    published_state, published = revisions(status, 'publishedItemRevisionStatus')
    submitted_state, submitted = revisions(status, 'submittedItemRevisionStatus')
    if any(current < version(value) for value in published + submitted):
        raise SubmissionError('Build version is lower than an existing store revision')
    if published_state in ('PUBLISHED', 'PUBLISHED_TO_TESTERS') and any(current == version(value) for value in published):
        report(f'Publication skipped: version {candidate} is already published ({published_state}).')
        return False
    if submitted_state in ('PENDING_REVIEW', 'STAGED', 'PUBLISHED', 'PUBLISHED_TO_TESTERS'):
        if any(current == version(value) for value in submitted):
            report(f'Publication skipped: version {candidate} already submitted ({submitted_state}).')
            return False
        raise SubmissionError('Another version is submitted or staged; finish it in Developer Dashboard')
    if submitted_state and submitted_state not in ('REJECTED', 'CANCELLED'):
        raise SubmissionError('Unknown store submission state; inspect Developer Dashboard')
    return True


def artifact(directory):
    archives = list(Path(directory).glob('*.zip'))
    if len(archives) != 1:
        raise SubmissionError('Expected exactly one ZIP artifact')
    path = archives[0]
    payload = path.read_bytes()
    digest = hashlib.sha256(payload).hexdigest()
    provenance = json.loads(path.with_suffix('.zip.provenance.json').read_text())
    expected = path.with_suffix('.zip.sha256').read_text().split()[0]
    if digest != expected or digest != provenance['sha256']:
        raise SubmissionError('Artifact checksum mismatch')
    if provenance['sourceCommit'] != os.environ['RELEASE_COMMIT']:
        raise SubmissionError('Artifact source commit mismatch')
    with zipfile.ZipFile(path) as archive:
        if archive.testzip() is not None or set(archive.namelist()) != set(provenance['files']):
            raise SubmissionError('Artifact ZIP integrity or membership mismatch')
        for name, checksum in provenance['files'].items():
            if hashlib.sha256(archive.read(name)).hexdigest() != checksum:
                raise SubmissionError('Artifact runtime file checksum mismatch')
        manifest = json.loads(archive.read('manifest.json'))
    if manifest['version'] != provenance['version']:
        raise SubmissionError('Artifact version mismatch')
    version(manifest['version'])
    tag = f"v{manifest['version']}"
    if (provenance.get('candidate') is not False or provenance.get('signedTag') != tag
            or os.environ.get('GITHUB_REF') != f'refs/tags/{tag}'):
        raise SubmissionError('Artifact signed tag mismatch')
    return payload, manifest['version']


def verify_release_context():
    if (not re.fullmatch(f'refs/tags/{RELEASE_TAG}', os.environ.get('GITHUB_REF', ''))
            or not re.fullmatch(r'[a-f0-9]{40}', os.environ.get('RELEASE_COMMIT', ''))):
        raise SubmissionError('Publication is restricted to a verified release tag')


def main(directory='build', *, check_only=False, verify_only=False):
    if not check_only:
        verify_release_context()
    if verify_only:
        artifact(directory)
        return
    missing = [key for key in CONFIG if not os.environ.get(key)]
    if missing:
        raise SubmissionError('Configure required Chrome Web Store settings: ' + ', '.join(missing))
    publisher = os.environ['CWS_PUBLISHER_ID']
    extension = os.environ['CWS_EXTENSION_ID']
    if not re.fullmatch(r'[A-Za-z0-9_-]+', publisher) or not re.fullmatch(r'[a-p]{32}', extension):
        raise SubmissionError('Invalid publisher or extension ID')
    if not check_only:
        payload, candidate = artifact(directory)
    token = request('https://oauth2.googleapis.com/token', urllib.parse.urlencode({
        'client_id': os.environ['CWS_CLIENT_ID'],
        'client_secret': os.environ['CWS_CLIENT_SECRET'],
        'refresh_token': os.environ['CWS_REFRESH_TOKEN'],
        'grant_type': 'refresh_token',
    }).encode(), {'Content-Type': 'application/x-www-form-urlencoded'},
        operation='oauth_refresh').get('access_token')
    if not isinstance(token, str) or not re.fullmatch(r'[A-Za-z0-9._~+/-]+=*', token):
        raise SubmissionError('oauth_refresh returned no usable access token')
    print(f'::add-mask::{token}')
    headers = {'Authorization': f'Bearer {token}'}
    item = f'publishers/{publisher}/items/{extension}'
    endpoint = f'{BASE}/v2/{item}'
    status = request(endpoint + ':fetchStatus', headers=headers, operation='fetch_status')
    if check_only:
        report('OAuth refresh and Chrome Web Store status check passed.')
        return
    if not should_upload(status, candidate):
        return
    if status.get('lastAsyncUploadState') in ('IN_PROGRESS', 'UPLOAD_IN_PROGRESS'):
        raise SubmissionError('A Store upload is in progress; check Developer Dashboard before retrying')
    upload = request(f'{BASE}/upload/v2/{item}:upload', payload,
                     {**headers, 'Content-Type': 'application/zip'}, operation='upload')
    state = upload.get('uploadState')
    # Reference enums use IN_PROGRESS; the API guide also documents UPLOAD_IN_PROGRESS.
    deadline = time.monotonic() + 300
    for _ in range(30):
        if state not in ('IN_PROGRESS', 'UPLOAD_IN_PROGRESS') or time.monotonic() + 10 >= deadline:
            break
        time.sleep(10)
        state = request(endpoint + ':fetchStatus', headers=headers,
                        operation='poll_upload', deadline=deadline).get('lastAsyncUploadState')
    if state != 'SUCCEEDED':
        raise SubmissionError('Upload failed or did not complete within five minutes')
    if upload.get('crxVersion') and upload['crxVersion'] != candidate:
        raise SubmissionError('Uploaded version mismatch')
    verifier = Path(__file__).resolve().with_name('verify-release.sh')
    try:
        subprocess.run(['bash', str(verifier), '--remote'], cwd=verifier.parent.parent,
                       check=True, timeout=30)
    except (OSError, subprocess.SubprocessError):
        raise SubmissionError('Could not verify release tag and prod after upload. '
                              'Check Developer Dashboard before retrying.') from None
    result = request(endpoint + ':publish', json.dumps({
        'publishType': 'DEFAULT_PUBLISH', 'skipReview': False, 'blockOnWarnings': True,
    }).encode(), {**headers, 'Content-Type': 'application/json'}, operation='publish')
    state = result.get('state')
    if state == 'PENDING_REVIEW':
        report(f'Version {candidate} submitted for review; publication is not yet confirmed.')
    elif state == 'PUBLISHED':
        report(f'Version {candidate} published (confirmed by Chrome Web Store API).')
    else:
        raise SubmissionError('Unexpected publication state; inspect Developer Dashboard before retrying')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', nargs='?', default='build')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check-only', action='store_true', help='Refresh OAuth and read Store status')
    mode.add_argument('--verify-only', action='store_true', help='Validate the release artifact offline')
    args = parser.parse_args()
    try:
        main(args.directory, check_only=args.check_only, verify_only=args.verify_only)
    except SubmissionError as error:
        report(f'Publication failed: {error}')
        sys.exit(1)
    except (ValueError, KeyError, OSError, zipfile.BadZipFile):
        # Only controlled errors are safe to print; never expose external values.
        report('Publication failed. Check configuration, version and Developer Dashboard; see CI documentation.')
        sys.exit(1)
