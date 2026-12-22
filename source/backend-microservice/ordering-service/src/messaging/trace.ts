import { context, propagation, ROOT_CONTEXT, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';

export function carrier() {
  const headers: Record<string, string> = {};
  propagation.inject(context.active(), headers);
  return headers;
}

export function failed() {
  trace.getActiveSpan()?.setStatus({ code: SpanStatusCode.ERROR });
}

export function messageSpan<T>(operation: 'publish' | 'process' | 'resume', destination: string,
  id: string, headers: Record<string, string> | undefined, work: () => Promise<T>) {
  const parent = propagation.extract(ROOT_CONTEXT, headers ?? {});
  const kind = { publish: SpanKind.PRODUCER, process: SpanKind.CONSUMER, resume: SpanKind.INTERNAL }[operation];
  return trace.getTracer('restaurant.events').startActiveSpan(destination + ' ' + operation, {
    kind, attributes: { 'messaging.system': 'rabbitmq', 'messaging.destination.name': destination,
      'messaging.operation.name': operation, 'messaging.message.id': id },
  }, parent, async span => {
    try { return await work(); }
    catch (error) { failed(); throw error; }
    finally { span.end(); }
  });
}
