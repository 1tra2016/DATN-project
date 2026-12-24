"""Compare one k6 log with the Compose databases. Run on the same host as Compose."""
import json
import re
import subprocess
import sys
from math import ceil
from decimal import Decimal
from pathlib import Path


def query(db, sql):
    cmd = ['docker', 'compose', 'exec', '-T', db + '-db', 'psql',
           '-XqAt', '-v', 'ON_ERROR_STOP=1', '-U', db, '-d', db]
    text = 'BEGIN READ ONLY; SET LOCAL statement_timeout=30000;\n'
    text += "SELECT coalesce(json_agg(x),'[]') FROM (" + sql + ") x; COMMIT;"
    return json.loads(subprocess.check_output(cmd, input=text.encode()), parse_float=Decimal)


def verify(expected, orders, payments):
    errors = []
    rows = {r['id']: r for r in orders}
    for oid, status in expected.items():
        row = rows.get(oid)
        if not row or row['status'] != status or row['held']:
            errors.append(f'order {oid}: missing, held or wrong status')
            continue
        hits = [p for p in payments if oid in p['order_ids']]
        if len(hits) != int(status == 'PAID'):
            errors.append(f'order {oid}: {len(hits)} successful payments')
        if status == 'PAID' and row['payment_method'] != 'CASH':
            errors.append(f'order {oid}: wrong method')
    results = {r['payment_id']: r for row in orders for r in row['results']}
    for p in payments:
        pid, ids = p['id'], p['order_ids']
        r = results.get(pid)
        if (not r or not r['succeeded'] or r['event_id'] != p['event_id']
                or sorted(r['order_ids']) != sorted(ids) or p['status'] != 'published'
                or not p['valid_attempt'] or p['captures'] != 1):
            errors.append(f'{pid}: check result, cash attempt or Outbox')
        if (len(set(ids)) != len(ids) or not set(ids) <= rows.keys()
                or sum(rows[i]['total_amount'] for i in ids) != p['amount']):
            errors.append(f'{pid}: unexpected order set or amount')
    return errors


def main(path):
    expected = {}
    for status, oid in re.findall(r'EXPECT_(PAID|SERVED)=(\d+)', Path(path).read_text(encoding='utf8')):
        if int(oid) in expected:
            sys.exit('Duplicate order ID. Use a single run log.')
        expected[int(oid)] = status
    if not expected:
        sys.exit('No checkout markers in this log')
    ids = 'ARRAY[' + ','.join(map(str, expected)) + ']::int[]'
    orders = query('ordering', f"""
        SELECT o.id, o.status, o.total_amount, o.payment_method,
          EXISTS(SELECT FROM checkout_reservations h WHERE h.order_id=o.id) held,
          coalesce((SELECT json_agg(r) FROM (
            SELECT payment_id,event_id,succeeded,order_ids,extract(epoch FROM processed_at)*1000 processed
            FROM checkout_results WHERE o.id=ANY(order_ids)) r), '[]') results
        FROM orders o WHERE o.id=ANY({ids})""")
    payments = query('payment', f"""
        SELECT p.id, p.order_ids, p.amount, e.id event_id, e.status,
          extract(epoch FROM e.created_at)*1000 created,
          extract(epoch FROM e.published_at)*1000 published,
          (SELECT count(*) FROM payment_attempts a WHERE a.payment_id=p.id AND a.status='SUCCESS') captures,
          EXISTS(SELECT FROM payment_attempts a WHERE a.id=p.successful_attempt_id
            AND a.payment_id=p.id AND a.provider='CASH' AND a.status='SUCCESS'
            AND a.amount=p.amount AND a.review_status='NONE') valid_attempt
        FROM payment_transactions p LEFT JOIN payment_outbox_events e ON e.aggregate_id=p.id
          AND e.event_type='payment.payment.succeeded'
        WHERE p.status='SUCCESS' AND p.order_ids && {ids}""")
    errors = verify(expected, orders, payments)
    processed = {r['event_id']: r['processed'] for o in orders for r in o['results']}
    for label, end in [('outbox_created_to_published_ms', lambda p: p['published']),
                       ('outbox_created_to_ordering_ms', lambda p: processed.get(p['event_id']))]:
        samples = sorted(end(p) - p['created'] for p in payments
                         if p['created'] is not None and end(p) is not None)
        if samples:
            n = len(samples)
            print(f'{label}: n={n} avg={sum(samples)/n:.2f} '
                  f'p95={samples[ceil(n*.95)-1]:.2f} p99={samples[ceil(n*.99)-1]:.2f}')
    print(f'Orders: {len(expected)}, successful payments: {len(payments)}, discrepancies: {len(errors)}')
    for error in errors:
        print(error)
    return int(bool(errors))


if __name__ == '__main__':
    sys.exit(main(sys.argv[1]))
