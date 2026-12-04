# Production builds and extension releases

`dev` is the development branch and `prod` is the production branch. A push to
`prod` runs the **Extension build** workflow. It runs Node tests, checks syntax,
runs offline release tests, and packages a candidate ZIP with its checksum and
provenance. The artifact is retained for 30 days as `extension-<commit SHA>`.
The README build badge reports these checks.

A push of a new signed release tag starts **Extension release**. Its GitHub
Release and Chrome Web Store jobs run independently after one verified build.
Check those two jobs for their individual results.

The Pages workflow deploys from `prod` when the support or privacy site changes.

## One-time Chrome Web Store setup

1. In the publisher's Google Cloud project, enable Chrome Web Store API and
   configure an OAuth client and consent screen. Authorize the publisher account
   with scope `https://www.googleapis.com/auth/chromewebstore` and offline access
   to obtain a refresh token. Use a production OAuth consent configuration;
   external apps in Testing can have short-lived refresh tokens. Follow the
   [official API setup guide](https://developer.chrome.com/docs/webstore/using-api/).
2. In GitHub **Settings → Secrets and variables → Actions**, add repository
   secrets `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN` using the
   protected input fields. Never place credentials in source code or logs.
3. Add Actions variables `CWS_PUBLISHER_ID` (from the Developer Dashboard) and
   `CWS_EXTENSION_ID` (the existing store item ID, currently
   `cjcnnbgmhglibikfjocccmgfcpopclie`). Verify ownership before configuring them.

Missing or invalid configuration fails the Store job with the variable name
or operation to check. The GitHub Release job can finish independently. Store
credentials are available to the submit and diagnostic steps. Keep changes to
workflows that can access those credentials under maintainer review.

## Diagnose Chrome Web Store access

In **Actions → Chrome Web Store diagnostics → Run workflow**, select the
`prod` branch. This mode exchanges
the configured refresh token and calls `fetchStatus`. It makes no upload or
publish request. The step summary records the failing operation, HTTP status,
and a recognized machine error code when available.

If Google returns `oauth_refresh failed (HTTP 400, invalid_grant)`, verify the
Google Cloud project's OAuth publishing status and use the publisher account
and the same OAuth client with the Chrome Web Store scope to authorize a new
offline refresh token. External OAuth apps in Testing can issue refresh tokens
that expire after seven days. Enter any replacement credentials directly in
GitHub Actions secrets and repeat the read-only check. [Google OAuth documentation](https://developers.google.com/identity/protocols/oauth2)

## Release and retry

1. Bump the three-component manifest version on a release branch. Review the
   PR into `dev`, then use a separate approved PR into `prod`.
2. Fetch `prod`, sign an annotated `vX.Y.Z` tag on its exact head, and push
   the new tag. The workflow accepts the maintainer's release signature and
   checks the commit signature against the checked-in public keys in
   `.github/release-keys/`. Keep the private signing key outside CI. Restrict
   creation, replacement, and deletion of release tags to authorized
   maintainers. Key changes are reviewed through `prod` before use.
3. The release workflow verifies the tag, manifest version and `prod` commit,
   then creates a ZIP, checksum and signed-tag provenance. Both jobs download
   the same artifact. GitHub publishes only when the release has exactly the
   expected assets and their recorded digests match. A matching published
   release makes a retry a no-op.
4. The Store job verifies the artifact and reads Store status before upload.
   It skips versions that are already submitted or published. An upload already
   in progress, a newer version, or another active submission stops the job.
   After upload succeeds, it rechecks the remote tag and `prod` before
   requesting review and automatic publication after approval. Warnings block
   submission. Check the Developer Dashboard for
   the review or public availability status.

The repository stores the English listing in
[`chrome-web-store-description.txt`](chrome-web-store-description.txt).
Listing changes are made and checked in Developer Dashboard separately.

To recover a failed channel, rerun its failed job. The tag and `prod` must
still identify the verified release commit. After a timeout or other ambiguous
outcome during upload or publish, check Developer Dashboard before retrying.
A status read cannot always identify the draft package. If `prod` has advanced,
coordinate recovery for the older version before publishing a release or
submitting a package. A force-updated tag does not start automatic release jobs.

## Local checks

```sh
node --test tests/*.test.cjs
find src -name '*.js' -print0 | xargs -0 -n 1 node --check
python3 -m unittest discover -s tests -p 'test_*.py'
python3 scripts/package-extension.py
git diff --check
```

Submission tests use mocked API replies and do not establish live-store access.
Packaging is not a Safari build or a live Chess.com runtime test.
