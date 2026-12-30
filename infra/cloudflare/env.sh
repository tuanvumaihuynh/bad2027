# Sourced from this folder. The token, variables and state live in the main checkout, because work
# happens in temporary worktrees and the state is the only record of what was made.
main="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
home="$main/infra/cloudflare"
if [ -z "$CLOUDFLARE_API_TOKEN" ] && [ -f "$main/.env" ]; then
  set -a; . "$main/.env"; set +a
fi
[ -n "$CLOUDFLARE_API_TOKEN" ] || { echo "Missing CLOUDFLARE_API_TOKEN: put it in $main/.env" >&2; exit 1; }
[ -f "$home/terraform.tfvars" ] || { echo "Missing $home/terraform.tfvars: copy terraform.tfvars.example there" >&2; exit 1; }
ACCOUNT=$(sed -n 's/^ *cloudflare_account_id *= *"\([^"]*\)".*/\1/p' "$home/terraform.tfvars")
