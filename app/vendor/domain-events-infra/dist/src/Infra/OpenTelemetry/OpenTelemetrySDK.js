"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OpenTelemetrySDK = void 0;
const OpenTelemetrySDKNode = require("@opentelemetry/sdk-node");
const Resources = require("@opentelemetry/resources");
const Tracing = require("@opentelemetry/sdk-trace");
const Metrics = require("@opentelemetry/sdk-metrics");
const semantic_conventions_1 = require("@opentelemetry/semantic-conventions");
const exporter_trace_otlp_grpc_1 = require("@opentelemetry/exporter-trace-otlp-grpc");
const id_generator_aws_xray_1 = require("@opentelemetry/id-generator-aws-xray");
const AwsResourceDetectors = require("@opentelemetry/resource-detector-aws");
const instrumentation_typeorm_1 = require("@opentelemetry/instrumentation-typeorm");
const propagator_aws_xray_1 = require("@opentelemetry/propagator-aws-xray");
const instrumentation_http_1 = require("@opentelemetry/instrumentation-http");
const instrumentation_aws_sdk_1 = require("@opentelemetry/instrumentation-aws-sdk");
const exporter_metrics_otlp_proto_1 = require("@opentelemetry/exporter-metrics-otlp-proto");
const instrumentation_winston_1 = require("@opentelemetry/instrumentation-winston");
const instrumentation_ioredis_1 = require("@opentelemetry/instrumentation-ioredis");
const instrumentation_express_1 = require("@opentelemetry/instrumentation-express");
const instrumentation_grpc_1 = require("@opentelemetry/instrumentation-grpc");
class OpenTelemetrySDK {
    options;
    constructor(options) {
        this.options = options;
        this.build();
    }
    build() {
        const otResource = Resources.defaultResource().merge(Resources.resourceFromAttributes({
            [semantic_conventions_1.SemanticResourceAttributes.SERVICE_NAME]: this.options.serviceName,
        }));
        const traceExporter = new exporter_trace_otlp_grpc_1.OTLPTraceExporter();
        const spanProcessor = new Tracing.BatchSpanProcessor({ exporter: traceExporter });
        const metricExportIntervalMillis = this.options.metricExportIntervalMillis ?? 300_000;
        const metricReader = new Metrics.PeriodicExportingMetricReader({
            exportIntervalMillis: metricExportIntervalMillis,
            exporter: new exporter_metrics_otlp_proto_1.OTLPMetricExporter(),
        });
        const serviceName = this.options.serviceName;
        const winstonInstrumentation = new instrumentation_winston_1.WinstonInstrumentation({
            logHook: (_span, record) => {
                record['resource.service.name'] = serviceName;
            },
        });
        const ratio = this.options.spanRatio ?? 0.1;
        this.sdk = new OpenTelemetrySDKNode.NodeSDK({
            sampler: new Tracing.TraceIdRatioBasedSampler(ratio),
            textMapPropagator: new propagator_aws_xray_1.AWSXRayPropagator(),
            instrumentations: [
                new instrumentation_http_1.HttpInstrumentation({
                    ignoreIncomingRequestHook: (request) => {
                        const isHealthCheckUrl = !!request.url?.match(/\/healthcheck/);
                        return isHealthCheckUrl;
                    },
                    startIncomingSpanHook: (_request) => {
                        return {
                            [semantic_conventions_1.SemanticAttributes.HTTP_CLIENT_IP]: undefined,
                            [semantic_conventions_1.ATTR_CLIENT_ADDRESS]: undefined,
                            [semantic_conventions_1.ATTR_NETWORK_PEER_ADDRESS]: undefined,
                        };
                    },
                }),
                new instrumentation_express_1.ExpressInstrumentation(),
                new instrumentation_aws_sdk_1.AwsInstrumentation({
                    suppressInternalInstrumentation: true,
                    sqsExtractContextPropagationFromPayload: true,
                }),
                new instrumentation_typeorm_1.TypeormInstrumentation({
                    enhancedDatabaseReporting: false,
                    suppressInternalInstrumentation: true,
                }),
                winstonInstrumentation,
                new instrumentation_ioredis_1.IORedisInstrumentation(),
                new instrumentation_grpc_1.GrpcInstrumentation(),
            ],
            metricReaders: [metricReader],
            resource: otResource,
            spanProcessors: [spanProcessor],
            traceExporter: traceExporter,
            idGenerator: new id_generator_aws_xray_1.AWSXRayIdGenerator(),
            autoDetectResources: true,
            resourceDetectors: [AwsResourceDetectors.awsEcsDetector],
        });
    }
    start() {
        this.sdk.start();
    }
    async shutdown() {
        await this.sdk.shutdown();
    }
}
exports.OpenTelemetrySDK = OpenTelemetrySDK;
