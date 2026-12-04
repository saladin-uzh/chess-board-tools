#!/usr/bin/env bash
set -euo pipefail

tag=${GITHUB_REF#refs/tags/}
repo=${GITHUB_REPOSITORY:?}
assets=("build/chess-board-tools-$tag.zip"
        "build/chess-board-tools-$tag.zip.sha256"
        "build/chess-board-tools-$tag.zip.provenance.json")

python3 scripts/publish-extension.py --verify-only build
bash scripts/verify-release.sh --remote

# Include drafts and stop on API errors instead of interpreting them as an absent release.
lookup_release() {
  gh api --paginate --slurp "repos/$repo/releases" |
    jq -ce --arg tag "$tag" \
      '[.[][] | select(.tag_name == $tag)] | if length <= 1 then .[0] // {} else error("Duplicate releases") end'
}

release=$(lookup_release)
release_id=$(jq -r '.id // empty' <<< "$release")
if [[ -z $release_id ]]; then
  gh release create "$tag" --repo "$repo" --verify-tag --draft --title "$tag" --generate-notes
  release=$(lookup_release)
  release_id=$(jq -er '.id' <<< "$release")
fi
draft=$(jq -er '.draft | tostring' <<< "$release")

asset_list() {
  gh api --paginate --slurp "repos/$repo/releases/$release_id/assets" | jq -c '[.[][]]'
}

check_assets() {
  local existing file name digest match
  existing=$(asset_list)
  if ! jq -e --args '$ARGS.positional as $expected |
      all(.[]; .name as $name | ($expected | index($name)) != null)' "${assets[@]##*/}" \
      <<< "$existing" >/dev/null; then
    printf 'Unexpected release asset; check the GitHub Release attachments.\n' >&2
    return 1
  fi
  missing=()
  for file in "${assets[@]}"; do
    name=${file##*/}
    digest="sha256:$(sha256sum "$file" | cut -d ' ' -f 1)"
    match=$(jq -ce --arg name "$name" '[.[] | select(.name == $name)]' <<< "$existing")
    if [[ $match == '[]' ]]; then
      missing+=("$file")
    elif ! jq -e --arg digest "$digest" \
      'length == 1 and .[0].state == "uploaded" and .[0].digest == $digest' <<< "$match" >/dev/null; then
      printf 'Release asset differs or is incomplete: %s\n' "$name" >&2
      return 1
    fi
  done
}

check_assets
if [[ $draft == false ]]; then
  if (( ${#missing[@]} )); then
    printf 'Published release is missing expected assets.\n' >&2
    exit 1
  fi
  printf 'GitHub Release %s is already published with matching assets.\n' "$tag"
  exit
fi
if (( ${#missing[@]} )); then
  gh release upload "$tag" "${missing[@]}" --repo "$repo"
fi
bash scripts/verify-release.sh --remote
check_assets
(( ${#missing[@]} == 0 ))
gh release edit "$tag" --repo "$repo" --verify-tag --draft=false --latest
gh api "repos/$repo/releases/$release_id" --jq '.html_url' >> "${GITHUB_STEP_SUMMARY:?}"
