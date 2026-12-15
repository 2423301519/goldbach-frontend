#!/usr/bin/env bash
# Run only in the dev publish job, after downloading the checked dist artifact.
set -euo pipefail
[[ $GITHUB_REPOSITORY == Goldbach-Proofs/goldbach-frontend && $GITHUB_REF == refs/heads/dev ]]
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
python3 deploy/staging/release.py manifest "$GITHUB_SHA" "$GITHUB_RUN_ID"
git add --force -- dist/
tree=$(git write-tree --prefix=dist/)
set --
if [[ -n "$(git ls-remote origin refs/heads/staging-dist)" ]]; then
  git fetch --no-tags --depth=1 origin refs/heads/staging-dist
  set -- -p "$(git rev-parse FETCH_HEAD)"
fi
# An independent history shares unchanged blobs between releases. Never force push.
commit=$(git -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$tree" "$@" -m "Staging frontend $GITHUB_SHA")
[[ "$(git ls-remote --exit-code origin refs/heads/dev | cut -f1)" == "$GITHUB_SHA" ]]
git push origin "$commit:refs/heads/staging-dist"
