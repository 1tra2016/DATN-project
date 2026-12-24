"""Offline API fixture. No Docker, restaurant credentials or external requests."""
import json
import os
import subprocess
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from check import verify


class Handler(BaseHTTPRequestHandler):
    orders = {}
    outage = False

    def log_message(self, *args):
        pass

    def reply(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(dict(success=status < 400, data=data)).encode())

    def do_GET(self):
        if self.path.startswith('/api/customer/items?'):
            self.reply(dict(items=[dict(id=1, price=25000, isRemain=True)], page=1, totalPages=1))
        elif self.path == '/api/tables':
            self.reply([dict(id=1, status='AVAILABLE', tableCode='TB23456789')])
        elif self.path.startswith('/api/orders/track/'):
            self.reply(self.orders[int(self.path.split('/')[-1])])
        elif self.path in ('/api/categories', '/api/payments/customer/methods'):
            self.reply([1])
        else:
            self.reply(None, 404)

    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))) or '{}')
        if self.path in ('/api/auth/login', '/api/auth/refresh'):
            self.reply(dict(accessToken='mock'))
        elif self.path == '/api/orders':
            i = len(self.orders) + 1
            self.orders[i] = dict(id=i, trackingCode=str(i), totalAmount=25000, status='NEW')
            self.reply(self.orders[i], 201)
        elif self.path == '/api/payments/checkout-orders':
            group = [self.orders[i] for i in data['orderIds']]
            if any(o['status'] == 'PAID' for o in group):
                return self.reply('Order is not payable', 400)
            for o in group:
                o.update(status='PAID', paymentMethod='CASH')
            if self.outage:
                return self.reply('Payment recorded', 503)
            self.reply(group)
        else:
            self.reply(None, 404)

    def do_PATCH(self):
        order = self.orders[int(self.path.split('/')[-2])]
        order.update(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
        self.reply(order)


class Suite(unittest.TestCase):
    def test_scenarios(self):
        with HTTPServer(('127.0.0.1', 0), Handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                for name, args in [
                    ('smoke', {}), ('menu-load', {}), ('auth-load', {'REFRESH': 'yes'}),
                    ('order-load', {}), ('mixed-workload', {}), ('order-lifecycle', {}),
                    ('payment-propagation', {}),
                    *(('payment-concurrency', {'CASE': c}) for c in ('single','same','partial','disjoint')),
                    ('failure-recovery', {'SERVICE': 'identity'}),
                    ('failure-recovery', {'SERVICE': 'rabbitmq'}),
                ]:
                    with self.subTest(name=name, args=args):
                        Handler.outage = args.get('SERVICE') == 'rabbitmq'
                        env = dict(os.environ, BASE_URL=f'http://127.0.0.1:{server.server_port}',
                                   AUTH_EMAIL='test', AUTH_PASSWORD='mock', ALLOW_WRITE='yes',
                                   TABLE_IDS='1', VUS='1', ITERATIONS='1', ITEMS='1',
                                   DURATION='', DELAY='1', REFRESH_DELAY='1', **args)
                        if name == 'mixed-workload':
                            env['ITERATIONS'] = '8'
                        result = subprocess.run(['k6','run','--quiet','--summary-mode','disabled',name+'.js'],
                                                cwd=Path(__file__).parent, env=env, capture_output=True, timeout=15)
                        self.assertEqual(result.returncode, 0, result.stderr)
            finally:
                server.shutdown()
                Handler.outage = False

    def test_consistency(self):
        event = dict(payment_id='a', event_id='b', succeeded=True, order_ids=[1])
        order = dict(id=1, held=False, status='PAID', total_amount=50, payment_method='CASH', results=[event])
        payment = dict(id='a', order_ids=[1], event_id='b', amount=50, captures=1,
                       valid_attempt=True, status='published')
        def check(*payments):
            return verify({1:'PAID'}, [order], payments)
        self.assertFalse(check(payment))
        self.assertTrue(check(payment, payment))
        self.assertTrue(check(dict(payment, amount=49)))
        self.assertTrue(check(dict(payment, event_id='c')))
        self.assertTrue(check())


if __name__ == '__main__':
    unittest.main()
