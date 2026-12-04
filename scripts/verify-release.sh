#!/usr/bin/env bash
set -euo pipefail

tag=${GITHUB_REF#refs/tags/}
release_tag_pattern='^v[0-9]+\.[0-9]+\.[0-9]+$'
maintainer_key=388AC5245ED55FC5AE1AEC85EEB9201AFDEC7B9B
github_key=968479A1AFF927E37D1A566BB5690EEEBB952194

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

[[ $GITHUB_REF == "refs/tags/$tag" && $tag =~ $release_tag_pattern ]] ||
  fail 'Expected a three-component release tag.'

if [[ ${1:-} == --remote ]]; then
  remote=$(git ls-remote --refs origin "refs/tags/$tag" refs/heads/prod)
  tag_object=$(awk -v ref="refs/tags/$tag" '$2 == ref { print $1 }' <<< "$remote")
  prod=$(awk '$2 == "refs/heads/prod" { print $1 }' <<< "$remote")
  [[ $tag_object == "${RELEASE_TAG_OBJECT:?}" && $prod == "${RELEASE_COMMIT:?}" ]] ||
    fail 'Release tag or prod moved since verification.'
  exit
fi

tag_object=$(git rev-parse --verify "refs/tags/$tag^{tag}")
commit=$(git rev-parse --verify "refs/tags/$tag^{commit}")
tag_header=$(git cat-file -p "$tag_object" | sed -n '1,3p')
[[ $tag_header == "$(printf 'object %s\ntype commit\ntag %s' "$commit" "$tag")" ]] ||
  fail 'The signed tag must name this release and directly reference its commit.'
[[ $GITHUB_SHA == "$commit" || $GITHUB_SHA == "$tag_object" ]] ||
  fail 'Tag target does not match the triggering event.'
[[ $(git rev-parse HEAD) == "$commit" && $(git rev-parse refs/remotes/origin/prod) == "$commit" ]] ||
  fail 'Release target must be the checked-out prod head.'
manifest_tag=$(python3 -c 'import json; print("v" + json.load(open("manifest.json"))["version"])')
[[ $tag == "$manifest_tag" ]] || fail 'Tag does not match the manifest version.'

keyring=$(mktemp -d "${RUNNER_TEMP:-/tmp}/cbt-release-keys.XXXXXX")
trap 'rm -rf "$keyring"' EXIT
export GNUPGHOME=$keyring
gpg --batch --quiet --import .github/release-keys/maintainer.asc .github/release-keys/github.asc

signature_key() {
  git -c gpg.program=gpg "$1" --raw "$2" 2>&1 |
    awk '$1 == "[GNUPG:]" && $2 == "VALIDSIG" { print $NF }'
}

[[ $(signature_key verify-tag "refs/tags/$tag") == "$maintainer_key" ]] ||
  fail 'Release tag signature does not match the trusted maintainer key.'
commit_key=$(signature_key verify-commit "$commit") || fail 'Could not verify the release commit signature.'
[[ $commit_key == "$maintainer_key" || $commit_key == "$github_key" ]] ||
  fail 'Release commit signature does not match a trusted commit signer.'

python3 scripts/package-extension.py --ref "$tag"
printf 'release_commit=%s\nrelease_tag_object=%s\n' "$commit" "$tag_object" >> "${GITHUB_OUTPUT:?}"
