#!/bin/sh
# Runs tofu against the state in the main checkout. Usage: sh tofu.sh plan
set -e
cd "$(dirname "$0")"
. ./env.sh
umask 077 # the state holds the SFU secret
tofu init -reconfigure -input=false -backend-config="path=$home/terraform.tfstate" >/dev/null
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
