const REPORTS = {
  smoke: {
    title: 'Smoke Test Report',
    file: 'smoke-report.html',
  },
  'menu-load': {
    title: 'Menu Load Test Report',
    file: 'menu-load-report.html',
  },
  'order-load': {
    title: 'Order Load Test Report',
    file: 'order-load-report.html',
  },
  'order-lifecycle': {
    title: 'Order Lifecycle Test Report',
    file: 'order-lifecycle-report.html',
  },
  'mixed-workload': {
    title: 'Mixed Workload Test Report',
    file: 'mixed-workload-report.html',
  },
};

function getMetricValue(data, metricName, valueName) {
  const value = data.metrics?.[metricName]?.values?.[valueName];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function formatNumber(value, decimals = 0) {
  return value === null ? 'N/A' : value.toFixed(decimals);
}

function formatPercent(value) {
  return value === null ? 'N/A' : `${(value * 100).toFixed(2)}%`;
}

export function writeHtmlReport(data, scenario) {
  const report = REPORTS[scenario];
  if (!report) {
    throw new Error(`Unknown K6 report scenario: ${scenario}`);
  }

  const totalRequests = getMetricValue(data, 'http_reqs', 'count');
  const errorRate = getMetricValue(data, 'http_req_failed', 'rate');
  const averageResponse = getMetricValue(data, 'http_req_duration', 'avg');
  const p95Response = getMetricValue(data, 'http_req_duration', 'p(95)');
  const checksRate = getMetricValue(data, 'checks', 'rate');

  return {
    [`source/performance-tests/results/${report.file}`]: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${report.title}</title>
  <style>
    :root { color-scheme: light; font-family: Segoe UI, Arial, sans-serif; color: #252525; background: #f5f6f8; }
    body { margin: 0; padding: 40px 20px; }
    main { max-width: 860px; margin: 0 auto; }
    h1 { margin: 0 0 8px; font-size: 28px; }
    .subtitle { margin: 0 0 24px; color: #667085; }
    .card { overflow: hidden; border: 1px solid #e4e7ec; border-radius: 12px; background: #fff; box-shadow: 0 2px 8px #1018280d; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 16px 20px; border-bottom: 1px solid #eaecf0; text-align: left; }
    th { background: #f9fafb; color: #475467; font-size: 13px; font-weight: 600; }
    td:last-child { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
    tr:last-child td { border-bottom: 0; }
    .note { margin-top: 16px; color: #667085; font-size: 13px; }
    @media (max-width: 520px) { body { padding: 24px 12px; } th, td { padding: 13px 12px; } }
  </style>
</head>
<body>
  <main>
    <h1>${report.title}</h1>
    <p class="subtitle">Aggregated K6 performance results</p>
    <section class="card">
      <table>
        <thead><tr><th>Metric</th><th>Result</th></tr></thead>
        <tbody>
          <tr><td>Total Requests</td><td>${formatNumber(totalRequests)}</td></tr>
          <tr><td>Error Rate</td><td>${formatPercent(errorRate)}</td></tr>
          <tr><td>Avg Response Time</td><td>${averageResponse === null ? 'N/A' : `${averageResponse.toFixed(2)} ms`}</td></tr>
          <tr><td>P95 Response Time</td><td>${p95Response === null ? 'N/A' : `${p95Response.toFixed(2)} ms`}</td></tr>
          <tr><td>Checks Pass Rate</td><td>${formatPercent(checksRate)}</td></tr>
        </tbody>
      </table>
    </section>
    <p class="note">Thresholds: error rate &lt; 1%, P95 &lt; 500 ms, checks pass rate &gt; 99%.</p>
  </main>
</body>
</html>`,
  };
}
