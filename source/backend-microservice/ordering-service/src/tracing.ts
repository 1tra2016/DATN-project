// Load before Nest, http and pg. Without an endpoint the SDK stays disabled.
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';

export function startTracing(name: string) {
  if (process.env.OTEL_SDK_DISABLED === 'true' ||
      !(process.env.OTEL_EXPORTER_OTLP_ENDPOINT || process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT)) return;
  const exporter = new OTLPTraceExporter({ timeoutMillis: 3000 });
  const provider = new NodeTracerProvider({
    resource: resourceFromAttributes({ 'service.name': process.env.OTEL_SERVICE_NAME || name }),
    spanProcessors: [new BatchSpanProcessor({
      export(spans, done) {
        // Do not export callback query strings, SQL text or exception payloads.
        for (const span of spans) {
          for (const key of Object.keys(span.attributes)) {
            if (/^(http\.(url|target)|url\.(full|query)|db\.(statement|query\.text|connection_string))$/.test(key))
              delete span.attributes[key];
          }
          for (const event of span.events) {
            if (event.name === 'exception') event.attributes = {};
          }
          delete span.status.message;
        }
        exporter.export(spans, done);
      },
      shutdown: () => exporter.shutdown(),
    }, { scheduledDelayMillis: 1000 })],
  });
  provider.register({ propagator: new W3CTraceContextPropagator() });
  registerInstrumentations({ instrumentations: [
    new HttpInstrumentation({
      ignoreIncomingRequestHook: req => req.url === '/api/docs-json',
      requestHook(span, req) {
        if ('url' in req) {
          const path = req.url?.split('?')[0] || '/';
          span.setAttribute('url.path', path);
          span.updateName(req.method + ' ' + path.replace(/\b[0-9a-f-]{32,36}\b|\b\d+\b/gi, ':id'));
        }
      },
    }),
    new UndiciInstrumentation(),
    new PgInstrumentation({ requireParentSpan: true }),
  ] });
  return provider;
}

export const tracing = startTracing('ordering-service');
