const assert = require('node:assert/strict');
const {setTimeout: wait} = require('node:timers/promises');

module.exports = async (jaeger, traceId, eventId) => {
  let spans = [];
  for (let attempt=0; attempt<25; attempt++) {
    await wait(500);
    const res = await fetch(jaeger+'/api/traces/'+traceId);
    if (!res.ok) continue;
    const trace = (await res.json()).data?.[0];
    spans = trace?.spans || [];
    const message = spans.filter(s=>s.tags.some(t=>t.key==='messaging.message.id' && t.value===eventId));
    const publish = message.find(s=>s.operationName.endsWith(' publish'));
    const consume = message.find(s=>s.operationName.endsWith(' process'));
    if (!publish || !consume) continue;
    assert.equal(trace.processes[publish.processID].serviceName,'payment-service');
    assert.equal(trace.processes[consume.processID].serviceName,'ordering-service');
    assert(consume.references.some(r=>r.spanID===publish.spanID));
    assert(spans.some(s=>s.operationName.includes('checkout/reserve')));
    assert(spans.some(s=>s.references.some(r=>r.spanID===consume.spanID) &&
      s.tags.some(t=>t.value==='postgresql')));
    console.log('PASS HTTP -> outbox -> RabbitMQ -> consumer -> PostgreSQL '+jaeger+'/trace/'+traceId);
    return;
  }
  throw Error('Missing spans: '+spans.map(s=>s.operationName).join(', '));
};
