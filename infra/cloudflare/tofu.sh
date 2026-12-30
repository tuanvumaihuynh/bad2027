#!/bin/sh
# Runs tofu against the state in the main checkout. Usage: sh tofu.sh plan
set -e
cd "$(dirname "$0")"
. ./env.sh
umask 077 # the state holds the SFU secret
tofu init -reconfigure -input=false -backend-config="path=$home/terraform.tfstate" >/dev/null

# Provider 5.30 reads an SFU app by `app_id` but saves only `uid` when it makes one, so every later
# plan would fail. Copy it over in the state.
fixed=$(tofu state pull | python3 -c '
import json, sys
text = sys.stdin.read()
state = json.loads(text) if text.strip() else {}
apps = [i["attributes"] for r in state.get("resources", []) if r["type"] == "cloudflare_calls_sfu_app" for i in r["instances"]]
if any(a["uid"] and not a.get("app_id") for a in apps):
    for a in apps: a["app_id"] = a["uid"]
    state["serial"] += 1
    print(json.dumps(state))
')
if [ -n "$fixed" ]; then printf '%s' "$fixed" | tofu state push - >/dev/null; fi
unset fixed

case "$1" in
  plan | destroy | import) command=$1; shift; exec tofu "$command" -var-file="$home/terraform.tfvars" "$@" ;;
  apply)
    shift
    # A saved plan already holds its variables, and tofu refuses them a second time.
    for last; do :; done
    if [ -n "$last" ] && [ -f "$last" ]; then exec tofu apply "$@"; fi
    exec tofu apply -var-file="$home/terraform.tfvars" "$@" ;;
  *) exec tofu "$@" ;;
esac
