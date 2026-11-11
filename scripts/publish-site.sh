#!/bin/sh
# Publishes the project page to Codeberg Pages (https://docs.codeberg.org/codeberg-pages/).
#
# The `pages` branch gets exactly the contents of site/ of the current commit (it has no other
# files), then git-pages is told about it, the way its Forgejo webhook does: it clones the `pages`
# branch of this (public) repository and serves it at https://OWNER.codeberg.page/REPO/.
set -eu
cd "$(git rev-parse --show-toplevel)"
if [ -n "$(git status --porcelain -- site)" ]; then
  echo "site/ has uncommitted changes: commit them first" >&2
  exit 1
fi

git fetch -q origin pages 2>/dev/null || true
parent=$(git rev-parse -q --verify refs/remotes/origin/pages || true)
tree=$(git rev-parse HEAD:site)
if [ -n "$parent" ] && [ "$(git rev-parse "$parent^{tree}")" = "$tree" ]; then
  commit=$parent
  echo "the pages branch already has this version"
else
  commit=$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "Project page from $(git rev-parse --short HEAD)")
fi
git push origin "$commit:refs/heads/pages"

path=$(git remote get-url origin | sed -E 's#^https://codeberg\.org/##; s#^git@codeberg\.org:##; s#\.git$##')
owner=${path%%/*}
repo=${path#*/}
curl -fsS -X POST "https://$owner.codeberg.page/$repo/" \
  -H 'Content-Type: application/json' \
  --data "{\"ref\":\"refs/heads/pages\",\"repository\":{\"clone_url\":\"https://codeberg.org/$owner/$repo.git\"}}"
echo
echo "published: https://$owner.codeberg.page/$repo/"
