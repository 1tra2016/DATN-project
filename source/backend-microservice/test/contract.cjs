const assert = require('node:assert/strict');
const fs=require('node:fs');
const contract=name=>fs.readFileSync(name+'-service/src/messaging/availability.contract.ts','utf8').replace(/\r/g,'');
const paymentContract=name=>fs.readFileSync(name+'-service/src/messaging/payment.contract.ts','utf8').replace(/\r/g,'');
assert.equal(paymentContract('payment'),paymentContract('ordering'));
assert.equal(contract('catalog'),contract('ordering'));
// The gateway exposes the current public contract, including table codes.
const baseline = require('../gateway/openapi.json');
assert.ok(baseline.paths['/api/tables/code/{tableCode}']);
for (const name of ['CreateOrderDto','CreateCustomerPaymentDto']) {
  const dto = baseline.components.schemas[name];
  assert.ok(dto.required.includes('tableCode') && !dto.properties.tableId);
}
assert.equal(baseline.components.schemas.TableResponseDto.properties.id.type,'number');
const routes = [
  ...require('node:fs')
    .readFileSync('gateway/default.conf', 'utf8')
    .matchAll(/location ~\* (\S+) \{ proxy_pass \$(\w+);/g),
];
const paths = {},
  schemas = {};
for (const name of ['identity', 'catalog', 'ordering', 'payment']) {
  const spec = require('../' + name + '-openapi.json');
  for (const [path, value] of Object.entries(spec.paths)) {
    assert(!paths[path], path);
    const owner = path === '/api' ? 'ordering' : routes.find(([, pattern]) => new RegExp(pattern, 'i').test(path))?.[2];
    assert.equal(owner, name, path);
    paths[path] = value;
  }
  for (const [key, value] of Object.entries(spec.components.schemas)) {
    if (schemas[key]) assert.deepEqual(value, schemas[key]);
    schemas[key] = value;
  }
}
assert.deepEqual(Object.keys(paths).sort(), Object.keys(baseline.paths).sort());
// The original DTO generates today's date at startup.
const trend = '/api/reports/revenue/trend/week';
for (const path of [paths, baseline.paths]) {
  for (const param of path[trend].get.parameters) {
    if (param.schema?.format === 'date') {
      assert.match(param.schema.example, /^\d{4}-\d{2}-\d{2}$/);
      delete param.schema.example;
    }
  }
}
for (const key in paths) assert.deepEqual(paths[key], baseline.paths[key], key);
assert.deepEqual(schemas, baseline.components.schemas);
console.log(Object.keys(paths).length, 'paths', Object.keys(schemas).length, 'schemas');
