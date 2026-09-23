import {
    AppConfig,
    ConnectionsConfig,
    KafkaConnectionConfig,
    PostgresConnectionConfig,
    PostgresSslMode,
} from "./types";

type ValidationError = {
    path: string;
    message: string;
};

const POSTGRES_SSL_MODES: PostgresSslMode[] = ["disable", "require", "verify-ca", "verify-full"];
const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

function isObject(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.trim().length > 0;
}

function isPositiveNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isNonNegativeNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function pushError(errors: ValidationError[], path: string, message: string) {
    errors.push({ path, message });
}

function assertObject(
    value: unknown,
    path: string,
    errors: ValidationError[]
): Record<string, unknown> | null {
    if (!isObject(value)) {
        pushError(errors, path, "must be an object");
        return null;
    }
    return value;
}

function validateDefaults(value: unknown, path: string, errors: ValidationError[]) {
    if (value === undefined) return;

    const obj = assertObject(value, path, errors);
    if (!obj) return;

    if (obj.timeoutMs !== undefined && !isPositiveNumber(obj.timeoutMs)) {
        pushError(errors, `${path}.timeoutMs`, "must be a positive number");
    }

    if (obj.retries !== undefined && !isNonNegativeNumber(obj.retries)) {
        pushError(errors, `${path}.retries`, "must be a non-negative number");
    }
}

function validatePostgresConnection(
    value: unknown,
    path: string,
    errors: ValidationError[]
) {
    const obj = assertObject(value, path, errors);
    if (!obj) return;

    if (!isNonEmptyString(obj.host)) {
        pushError(errors, `${path}.host`, "must be a non-empty string");
    }

    if (obj.port !== undefined && !isPositiveNumber(obj.port)) {
        pushError(errors, `${path}.port`, "must be a positive number");
    }

    if (!isNonEmptyString(obj.database)) {
        pushError(errors, `${path}.database`, "must be a non-empty string");
    }

    if (!isNonEmptyString(obj.user)) {
        pushError(errors, `${path}.user`, "must be a non-empty string");
    }

    if (!isNonEmptyString(obj.password)) {
        pushError(errors, `${path}.password`, "must be a non-empty string");
    }

    if (obj.sslMode !== undefined) {
        if (typeof obj.sslMode !== "string" || !POSTGRES_SSL_MODES.includes(obj.sslMode as PostgresSslMode)) {
            pushError(
                errors,
                `${path}.sslMode`,
                `must be one of: ${POSTGRES_SSL_MODES.join(", ")}`
            );
        }

        if ((obj.sslMode === "verify-ca" || obj.sslMode === "verify-full") && !isNonEmptyString(obj.caFile)) {
            pushError(
                errors,
                `${path}.caFile`,
                `is required when sslMode="${obj.sslMode}"`
            );
        }
    }

    if (obj.caFile !== undefined && !isNonEmptyString(obj.caFile)) {
        pushError(errors, `${path}.caFile`, "must be a non-empty string");
    }
}

function validateKafkaConnection(
    value: unknown,
    path: string,
    errors: ValidationError[]
) {
    const obj = assertObject(value, path, errors);
    if (!obj) return;

    const hasBootstrapAddress = isNonEmptyString(obj.bootstrapAddress);
    const hasBrokers = Array.isArray(obj.brokers) && obj.brokers.length > 0;

    if (!hasBootstrapAddress && !hasBrokers) {
        pushError(
            errors,
            path,
            "must define bootstrapAddress or a non-empty brokers array"
        );
    }

    if (obj.bootstrapAddress !== undefined && !isNonEmptyString(obj.bootstrapAddress)) {
        pushError(errors, `${path}.bootstrapAddress`, "must be a non-empty string");
    }

    if (obj.brokers !== undefined) {
        if (!Array.isArray(obj.brokers) || obj.brokers.length === 0) {
            pushError(errors, `${path}.brokers`, "must be a non-empty array of strings");
        } else {
            obj.brokers.forEach((broker, i) => {
                if (!isNonEmptyString(broker)) {
                    pushError(errors, `${path}.brokers[${i}]`, "must be a non-empty string");
                }
            });
        }
    }

    if (!isNonEmptyString(obj.clientId)) {
        pushError(errors, `${path}.clientId`, "must be a non-empty string");
    }

    if (obj.topicPrefix !== undefined && !isNonEmptyString(obj.topicPrefix)) {
        pushError(errors, `${path}.topicPrefix`, "must be a non-empty string");
    }

    if (obj.topics !== undefined) {
        if (!Array.isArray(obj.topics) || obj.topics.length === 0) {
            pushError(errors, `${path}.topics`, "must be a non-empty array of strings");
        } else {
            obj.topics.forEach((topic, i) => {
                if (!isNonEmptyString(topic)) {
                    pushError(errors, `${path}.topics[${i}]`, "must be a non-empty string");
                }
            });
        }
    }

    if (obj.ssl !== undefined) {
        const ssl = assertObject(obj.ssl, `${path}.ssl`, errors);
        if (ssl) {
            if (typeof ssl.enabled !== "boolean") {
                pushError(errors, `${path}.ssl.enabled`, "must be a boolean");
            }

            const stringFields = [
                "caFile",
                "certFile",
                "keyFile",
                "keystoreLocation",
                "keystorePassword",
                "truststoreLocation",
                "truststorePassword",
                "keyPassword",
            ];

            for (const field of stringFields) {
                if (ssl[field] !== undefined && !isNonEmptyString(ssl[field])) {
                    pushError(errors, `${path}.ssl.${field}`, "must be a non-empty string");
                }
            }

            if (
                ssl.rejectUnauthorized !== undefined &&
                typeof ssl.rejectUnauthorized !== "boolean"
            ) {
                pushError(errors, `${path}.ssl.rejectUnauthorized`, "must be a boolean");
            }

            if (
                ssl.keystorePassword !== undefined &&
                !isNonEmptyString(ssl.keystoreLocation)
            ) {
                pushError(
                    errors,
                    `${path}.ssl.keystoreLocation`,
                    "is required when keystorePassword is set"
                );
            }

            if (
                ssl.truststorePassword !== undefined &&
                !isNonEmptyString(ssl.truststoreLocation)
            ) {
                pushError(
                    errors,
                    `${path}.ssl.truststoreLocation`,
                    "is required when truststorePassword is set"
                );
            }

            if (
                ssl.keyPassword !== undefined &&
                !isNonEmptyString(ssl.keystoreLocation) &&
                !isNonEmptyString(ssl.keyFile)
            ) {
                pushError(
                    errors,
                    `${path}.ssl`,
                    "keyPassword requires keystoreLocation or keyFile"
                );
            }

            if (!isNonEmptyString(ssl.keystoreLocation)) {
                const hasCertFile = isNonEmptyString(ssl.certFile);
                const hasKeyFile = isNonEmptyString(ssl.keyFile);

                if (hasCertFile !== hasKeyFile) {
                    pushError(
                        errors,
                        `${path}.ssl`,
                        "certFile and keyFile must be provided together"
                    );
                }
            }
        }
    }
}

function validateConnections(value: unknown, path: string, errors: ValidationError[]) {
    if (value === undefined) return;

    const obj = assertObject(value, path, errors);
    if (!obj) return;

    if (obj.postgres !== undefined) {
        const pg = assertObject(obj.postgres, `${path}.postgres`, errors);
        if (pg) {
            for (const [name, cfg] of Object.entries(pg)) {
                validatePostgresConnection(cfg, `${path}.postgres.${name}`, errors);
            }
        }
    }

    if (obj.kafka !== undefined) {
        const kafka = assertObject(obj.kafka, `${path}.kafka`, errors);
        if (kafka) {
            for (const [name, cfg] of Object.entries(kafka)) {
                validateKafkaConnection(cfg, `${path}.kafka.${name}`, errors);
            }
        }
    }
}

function validateHttpStep(step: Record<string, unknown>, path: string, errors: ValidationError[]) {
    if (!isNonEmptyString(step.url)) {
        pushError(errors, `${path}.url`, "must be a non-empty string");
    }

    if (step.method !== undefined) {
        if (typeof step.method !== "string" || !HTTP_METHODS.includes(step.method.toUpperCase())) {
            pushError(errors, `${path}.method`, `must be one of: ${HTTP_METHODS.join(", ")}`);
        }
    }

    if (step.timeoutMs !== undefined && !isPositiveNumber(step.timeoutMs)) {
        pushError(errors, `${path}.timeoutMs`, "must be a positive number");
    }

    if (step.headers !== undefined) {
        const headers = assertObject(step.headers, `${path}.headers`, errors);
        if (headers) {
            for (const [k, v] of Object.entries(headers)) {
                if (!isNonEmptyString(v)) {
                    pushError(errors, `${path}.headers.${k}`, "must be a non-empty string");
                }
            }
        }
    }

    if (step.expect !== undefined) {
        const expect = assertObject(step.expect, `${path}.expect`, errors);
        if (!expect) return;

        if (expect.status !== undefined && !isPositiveNumber(expect.status)) {
            pushError(errors, `${path}.expect.status`, "must be a positive number");
        }

        if (expect.bodyContains !== undefined && !isNonEmptyString(expect.bodyContains)) {
            pushError(errors, `${path}.expect.bodyContains`, "must be a non-empty string");
        }

        if (expect.jsonPathExists !== undefined) {
            if (!Array.isArray(expect.jsonPathExists)) {
                pushError(errors, `${path}.expect.jsonPathExists`, "must be an array of strings");
            } else {
                expect.jsonPathExists.forEach((item, i) => {
                    if (!isNonEmptyString(item)) {
                        pushError(errors, `${path}.expect.jsonPathExists[${i}]`, "must be a non-empty string");
                    }
                });
            }
        }

        if (expect.jsonPathEquals !== undefined) {
            if (!Array.isArray(expect.jsonPathEquals)) {
                pushError(errors, `${path}.expect.jsonPathEquals`, "must be an array");
            } else {
                expect.jsonPathEquals.forEach((item, i) => {
                    const rule = assertObject(item, `${path}.expect.jsonPathEquals[${i}]`, errors);
                    if (!rule) return;

                    if (!isNonEmptyString(rule.path)) {
                        pushError(errors, `${path}.expect.jsonPathEquals[${i}].path`, "must be a non-empty string");
                    }

                    if (!Object.prototype.hasOwnProperty.call(rule, "equals")) {
                        pushError(errors, `${path}.expect.jsonPathEquals[${i}].equals`, "is required");
                    }
                });
            }
        }
    }
}

function validatePostgresStep(step: Record<string, unknown>, path: string, errors: ValidationError[]) {
    if (!isNonEmptyString(step.query)) {
        pushError(errors, `${path}.query`, "must be a non-empty string");
    }

    if (step.connectionRef !== undefined && !isNonEmptyString(step.connectionRef)) {
        pushError(errors, `${path}.connectionRef`, "must be a non-empty string");
    }

    if (step.expect !== undefined) {
        const expect = assertObject(step.expect, `${path}.expect`, errors);
        if (expect && expect.rowsMin !== undefined && !isNonNegativeNumber(expect.rowsMin)) {
            pushError(errors, `${path}.expect.rowsMin`, "must be a non-negative number");
        }
    }
}

function validateKafkaStep(step: Record<string, unknown>, path: string, errors: ValidationError[]) {
    if (!isNonEmptyString(step.topic)) {
        pushError(errors, `${path}.topic`, "must be a non-empty string");
    }

    if (step.connectionRef !== undefined && !isNonEmptyString(step.connectionRef)) {
        pushError(errors, `${path}.connectionRef`, "must be a non-empty string");
    }

    const message = assertObject(step.message, `${path}.message`, errors);
    if (message) {
        if (!isNonEmptyString(message.key)) {
            pushError(errors, `${path}.message.key`, "must be a non-empty string");
        }

        if (!isNonEmptyString(message.value)) {
            pushError(errors, `${path}.message.value`, "must be a non-empty string");
        }
    }

    const expect = assertObject(step.expect, `${path}.expect`, errors);
    if (expect) {
        const consume = assertObject(expect.consume, `${path}.expect.consume`, errors);
        if (consume) {
            if (!isNonEmptyString(consume.groupId)) {
                pushError(errors, `${path}.expect.consume.groupId`, "must be a non-empty string");
            }

            if (!isPositiveNumber(consume.timeoutMs)) {
                pushError(errors, `${path}.expect.consume.timeoutMs`, "must be a positive number");
            }

            const match = assertObject(consume.match, `${path}.expect.consume.match`, errors);
            if (match && match.key !== undefined && !isNonEmptyString(match.key)) {
                pushError(errors, `${path}.expect.consume.match.key`, "must be a non-empty string");
            }
        }
    }
}

function validateAssertStep(step: Record<string, unknown>, path: string, errors: ValidationError[]) {
    const hasExists = step.exists !== undefined;
    const hasEquals = step.equals !== undefined;
    const hasContains = step.contains !== undefined;
    const hasMatches = step.matches !== undefined;

    const count = [hasExists, hasEquals, hasContains, hasMatches].filter(Boolean).length;
    if (count === 0) {
        pushError(errors, path, "assert step must contain one of: exists, equals, contains, matches");
        return;
    }

    if (count > 1) {
        pushError(errors, path, "assert step must contain only one assertion type");
    }

    if (hasExists && !isNonEmptyString(step.exists)) {
        pushError(errors, `${path}.exists`, "must be a non-empty string");
    }

    if (hasEquals) {
        const equals = assertObject(step.equals, `${path}.equals`, errors);
        if (equals) {
            if (!isNonEmptyString(equals.left)) {
                pushError(errors, `${path}.equals.left`, "must be a non-empty string");
            }
            if (!isNonEmptyString(equals.right)) {
                pushError(errors, `${path}.equals.right`, "must be a non-empty string");
            }
        }
    }

    if (hasContains) {
        const contains = assertObject(step.contains, `${path}.contains`, errors);
        if (contains) {
            if (!isNonEmptyString(contains.value)) {
                pushError(errors, `${path}.contains.value`, "must be a non-empty string");
            }
            if (!isNonEmptyString(contains.substring)) {
                pushError(errors, `${path}.contains.substring`, "must be a non-empty string");
            }
        }
    }

    if (hasMatches) {
        const matches = assertObject(step.matches, `${path}.matches`, errors);
        if (matches) {
            if (!isNonEmptyString(matches.value)) {
                pushError(errors, `${path}.matches.value`, "must be a non-empty string");
            }
            if (!isNonEmptyString(matches.regex)) {
                pushError(errors, `${path}.matches.regex`, "must be a non-empty string");
            }
            if (matches.flags !== undefined && typeof matches.flags !== "string") {
                pushError(errors, `${path}.matches.flags`, "must be a string");
            }
        }
    }
}

function validateStep(
    value: unknown,
    path: string,
    errors: ValidationError[],
    mode: "sequence" | "parallel" = "sequence"
) {
    const step = assertObject(value, path, errors);
    if (!step) return;

    if (!isNonEmptyString(step.name)) {
        pushError(errors, `${path}.name`, "must be a non-empty string");
    }

    if (!isNonEmptyString(step.type)) {
        pushError(errors, `${path}.type`, "must be a non-empty string");
        return;
    }

    if (step.saveAs !== undefined && !isNonEmptyString(step.saveAs)) {
        pushError(errors, `${path}.saveAs`, "must be a non-empty string");
    }

    if (mode === "parallel" && step.saveAs !== undefined) {
        pushError(errors, `${path}.saveAs`, "is not allowed inside group(mode=parallel)");
    }

    switch (step.type) {
        case "http":
            validateHttpStep(step, path, errors);
            break;

        case "postgres":
            validatePostgresStep(step, path, errors);
            break;

        case "kafka":
            validateKafkaStep(step, path, errors);
            break;

        case "sequence": {
            if (!Array.isArray(step.steps)) {
                pushError(errors, `${path}.steps`, "must be an array");
                break;
            }

            step.steps.forEach((child, i) => validateStep(child, `${path}.steps[${i}]`, errors, "sequence"));
            break;
        }

        case "group": {
            if (step.mode !== undefined && step.mode !== "sequence" && step.mode !== "parallel") {
                pushError(errors, `${path}.mode`, `must be "sequence" or "parallel"`);
            }

            if (!Array.isArray(step.steps)) {
                pushError(errors, `${path}.steps`, "must be an array");
                break;
            }

            const childMode = step.mode === "parallel" ? "parallel" : "sequence";
            step.steps.forEach((child, i) => validateStep(child, `${path}.steps[${i}]`, errors, childMode));
            break;
        }

        case "assert":
            validateAssertStep(step, path, errors);
            break;

        default:
            pushError(
                errors,
                `${path}.type`,
                `unsupported step type "${step.type}"`
            );
    }
}

function collectSaveAs(
    steps: unknown[],
    seen: Map<string, string>,
    errors: ValidationError[],
    basePath: string
) {
    for (let i = 0; i < steps.length; i++) {
        const path = `${basePath}[${i}]`;
        const step = steps[i];

        if (!isObject(step)) continue;

        if (isNonEmptyString(step.saveAs)) {
            const prev = seen.get(step.saveAs);
            if (prev) {
                pushError(errors, `${path}.saveAs`, `duplicate saveAs "${step.saveAs}", already used at ${prev}`);
            } else {
                seen.set(step.saveAs, path);
            }
        }

        if (Array.isArray(step.steps)) {
            collectSaveAs(step.steps, seen, errors, `${path}.steps`);
        }
    }
}

function validateConnectionRefs(config: AppConfig, errors: ValidationError[]) {
    const pgRefs = new Set<string>();
    const kafkaRefs = new Set<string>();

    if (config.postgres) pgRefs.add("default");
    if (config.kafka) kafkaRefs.add("default");

    Object.keys(config.connections?.postgres ?? {}).forEach((k) => pgRefs.add(k));
    Object.keys(config.connections?.kafka ?? {}).forEach((k) => kafkaRefs.add(k));

    function walk(steps: unknown[], basePath: string) {
        for (let i = 0; i < steps.length; i++) {
            const path = `${basePath}[${i}]`;
            const step = steps[i];

            if (!isObject(step) || !isNonEmptyString(step.type)) continue;

            if (step.type === "postgres") {
                const ref = isNonEmptyString(step.connectionRef) ? step.connectionRef : "default";
                if (!pgRefs.has(ref)) {
                    pushError(errors, `${path}.connectionRef`, `postgres connection "${ref}" is not defined`);
                }
            }

            if (step.type === "kafka") {
                const ref = isNonEmptyString(step.connectionRef) ? step.connectionRef : "default";
                if (!kafkaRefs.has(ref)) {
                    pushError(errors, `${path}.connectionRef`, `kafka connection "${ref}" is not defined`);
                }
            }

            if (Array.isArray(step.steps)) {
                walk(step.steps, `${path}.steps`);
            }
        }
    }

    walk(config.steps, "steps");
}

export function validateConfig(value: unknown): asserts value is AppConfig {
    const errors: ValidationError[] = [];

    const root = assertObject(value, "config", errors);
    if (!root) {
        throw new Error("Config validation failed:\n- config: must be an object");
    }

    validateDefaults(root.defaults, "defaults", errors);
    validateConnections(root.connections, "connections", errors);

    if (root.postgres !== undefined) {
        validatePostgresConnection(root.postgres, "postgres", errors);
    }

    if (root.kafka !== undefined) {
        validateKafkaConnection(root.kafka, "kafka", errors);
    }

    if (!Array.isArray(root.steps)) {
        pushError(errors, "steps", "must be an array");
    } else {
        root.steps.forEach((step, i) => validateStep(step, `steps[${i}]`, errors));
        collectSaveAs(root.steps, new Map<string, string>(), errors, "steps");
    }

    if (errors.length === 0) {
        validateConnectionRefs(value as AppConfig, errors);
    }

    if (errors.length > 0) {
        const message =
            "Config validation failed:\n" +
            errors.map((e) => `- ${e.path}: ${e.message}`).join("\n");

        throw new Error(message);
    }
}