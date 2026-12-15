#!/usr/bin/env bash
# Only the successful main push may publish an entry. The independent publisher
# pins the exact commit and file digest from this run's artifact before activation.
set -euo pipefail
[[ "$GITHUB_REPOSITORY" == Goldbach-Proofs/goldbach-frontend && "$GITHUB_EVENT_NAME" == push ]]
[[ "$GITHUB_REF" == refs/heads/main && "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
python3 -B deploy/production/entry.py build dist "$GITHUB_SHA" "$GITHUB_RUN_ID" entry.json
digest=$(sha256sum entry.json | cut -d' ' -f1)
blob=$(git hash-object -w entry.json)
tree=$(printf '100644 blob %s\tentry.json\n' "$blob" | git mktree)
set --
previous=$(git ls-remote origin refs/heads/production-dist)
if [[ -n "$previous" ]]; then
  git fetch --no-tags --depth=1 origin refs/heads/production-dist
  set -- -p "$(git rev-parse FETCH_HEAD)"
fi
commit=$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$tree" "$@" -m "Production frontend $GITHUB_SHA run $GITHUB_RUN_ID")
[[ "$(git ls-remote --exit-code origin refs/heads/main | cut -f1)" == "$GITHUB_SHA" ]]
git push origin "$commit:refs/heads/production-dist"
echo "name=entry-$commit-$digest" >>"$GITHUB_OUTPUT"
