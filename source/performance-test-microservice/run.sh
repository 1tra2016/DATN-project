#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
name=${1:-smoke}
case "$name" in
  smoke|menu-load|order-load|order-lifecycle|mixed-workload|payment-concurrency|payment-propagation|auth-load|failure-recovery) ;;
  *) echo "Unknown scenario: $name" >&2; exit 2 ;;
esac
mkdir -p results
dir=$(mktemp -d "results/$(date -u +%Y%m%dT%H%M%SZ)-$name-XXXXXX")
echo "Output: $dir"
export K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_PORT=-1
export K6_WEB_DASHBOARD_EXPORT="$dir/report.html" K6_WEB_DASHBOARD_PERIOD=1s
k6 run --quiet --log-format raw --log-output stdout "$name.js" 2>&1 | tee "$dir/run.log"
