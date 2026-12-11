#!/usr/bin/env bash

set -o pipefail

cd "$HOME/apps/restaurant-v2" || exit 1

export BASE_URL="https://api.datnrestaurant.duckdns.org"
export TZ="Asia/Ho_Chi_Minh"
export LC_ALL=C

RUN_DIR="$HOME/k6-benchmarks/mixed-monitor-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$RUN_DIR"

# Ghi nhận cấu hình môi trường
{
    echo "BASE_URL=$BASE_URL"
    echo "Recorded at: $(date -Is)"
    lscpu
    free -h
    cat /etc/os-release
    k6 version
    git rev-parse HEAD
    docker compose ps
} > "$RUN_DIR/environment.txt"

# Giám sát CPU mỗi giây
mpstat -P ALL 1 > "$RUN_DIR/cpu.log" &
CPU_PID=$!

# Giám sát RAM mỗi giây
sar -r 1 > "$RUN_DIR/ram.log" &
RAM_PID=$!

# Giám sát Docker mỗi 5 giây
(
    while true; do
        echo "Timestamp: $(date -Is)"
        docker stats --no-stream \
          --format "{{.Name}},{{.CPUPerc}},{{.MemUsage}},{{.MemPerc}}"
        sleep 5
    done
) > "$RUN_DIR/docker-stats.log" &
DOCKER_PID=$!

cleanup() {
    kill "$CPU_PID" "$RAM_PID" "$DOCKER_PID" 2>/dev/null || true
    wait "$CPU_PID" "$RAM_PID" "$DOCKER_PID" 2>/dev/null || true
}

trap cleanup EXIT

# Thu thập trạng thái trước kiểm thử
sleep 10

echo "Start: $(date -Is)" | tee "$RUN_DIR/timeline.txt"

# Chạy Mixed Workload
k6 run --no-color \
    source/performance-tests/mixed-workload.js \
    2>&1 | tee "$RUN_DIR/mixed-workload.log"

K6_EXIT=${PIPESTATUS[0]}

echo "End: $(date -Is)" | tee -a "$RUN_DIR/timeline.txt"
echo "K6 exit code: $K6_EXIT" >> "$RUN_DIR/timeline.txt"

# Thu thập trạng thái sau kiểm thử
sleep 10

cleanup
trap - EXIT

# Sao lưu báo cáo HTML nếu kiểm thử thành công
if [ "$K6_EXIT" -eq 0 ]; then
    cp source/performance-tests/results/mixed-workload-report.html \
       "$RUN_DIR/"
fi

echo "Results saved to: $RUN_DIR"

exit "$K6_EXIT"
