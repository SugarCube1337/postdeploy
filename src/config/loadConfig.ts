import fs from "fs";
import yaml from "js-yaml";
import { interpolateEnvDeep } from "./interpolateEnv";
import { AppConfig } from "./types";
import { validateConfig } from "./validateConfig";

export function loadConfig(path: string): AppConfig {
    const raw = fs.readFileSync(path, "utf8");

    const parsed = yaml.load(raw);
    if (!parsed || typeof parsed !== "object") {
        throw new Error(`Config must be a YAML object at root. Got: ${typeof parsed}`);
    }

    const normalizedHttp = normalizeHttpRequests(parsed);
    const interpolated = interpolateEnvDeep(normalizedHttp);
    const normalized = normalizeStandConnections(interpolated);

    validateStandConnections(normalized);
    validateConfig(normalized);

    return normalized as AppConfig;
}

function normalizeHttpRequests(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map(normalizeHttpRequests);
    }

    if (!value || typeof value !== "object") {
        return value;
    }

    const obj = value as Record<string, unknown>;
    const normalized: Record<string, unknown> = {};

    for (const [key, item] of Object.entries(obj)) {
        normalized[key] = normalizeHttpRequests(item);
    }

    if (normalized.type === "http" && isRecord(normalized.request)) {
        const request = normalized.request;

        normalized.url = normalized.url ?? request.url;
        normalized.method = normalized.method ?? request.method;
        normalized.headers = normalized.headers ?? request.headers;
        normalized.body = normalized.body ?? request.body;
        normalized.params = normalized.params ?? request.params;

        delete normalized.request;
    }

    return normalized;
}

function normalizeStandConnections(value: unknown): unknown {
    if (!isRecord(value) || !isRecord(value.connections)) return value;

    const connections = value.connections;

    if (isRecord(connections.postgres)) {
        for (const cfg of Object.values(connections.postgres)) {
            if (!isRecord(cfg) || typeof cfg.url !== "string" || !cfg.url.trim()) continue;

            const parsed = parsePostgresUrl(cfg.url);
            cfg.host = cfg.host ?? parsed.hostname;
            cfg.port = cfg.port ?? parsed.port;
            cfg.database = cfg.database ?? parsed.database;
        }
    }

    if (isRecord(connections.kafka)) {
        for (const cfg of Object.values(connections.kafka)) {
            if (!isRecord(cfg)) continue;
            if (!Array.isArray(cfg.brokers) && typeof cfg.bootstrapAddress === "string") {
                cfg.brokers = cfg.bootstrapAddress
                    .split(",")
                    .map((item) => item.trim())
                    .filter(Boolean);
            }
        }
    }

    return value;
}

function validateStandConnections(value: unknown): void {
    if (!isRecord(value) || !isRecord(value.connections)) return;

    const connections = value.connections;

    if (isRecord(connections.postgres)) {
        for (const [name, cfg] of Object.entries(connections.postgres)) {
            if (!isRecord(cfg)) continue;
            const hasUrl = typeof cfg.url === "string" && cfg.url.trim().length > 0;
            const hasHost = typeof cfg.host === "string" && cfg.host.trim().length > 0;
            const hasDatabase = typeof cfg.database === "string" && cfg.database.trim().length > 0;

            if (!hasUrl && (!hasHost || !hasDatabase)) {
                throw new Error(
                    `connections.postgres.${name}: use either url + user + password or host + database + user + password`
                );
            }
        }
    }

    if (isRecord(connections.kafka)) {
        for (const [name, cfg] of Object.entries(connections.kafka)) {
            if (!isRecord(cfg)) continue;
            const ssl = cfg.ssl;
            if (!isRecord(ssl) || ssl.enabled !== true) continue;

            if (ssl.keystorePassword !== undefined && !isNonEmptyString(ssl.keystoreLocation)) {
                throw new Error(
                    `connections.kafka.${name}.ssl.keystoreLocation is required when keystorePassword is set`
                );
            }

            if (ssl.truststorePassword !== undefined && !isNonEmptyString(ssl.truststoreLocation)) {
                throw new Error(
                    `connections.kafka.${name}.ssl.truststoreLocation is required when truststorePassword is set`
                );
            }

            if (ssl.keyPassword !== undefined && !isNonEmptyString(ssl.keystoreLocation) && !isNonEmptyString(ssl.keyFile)) {
                throw new Error(
                    `connections.kafka.${name}.ssl: keyPassword requires keystoreLocation or keyFile`
                );
            }

            if (
                !isNonEmptyString(ssl.truststoreLocation) &&
                !isNonEmptyString(ssl.caFile) &&
                !isNonEmptyString(ssl.keystoreLocation) &&
                !isNonEmptyString(ssl.certFile)
            ) {
                throw new Error(
                    `connections.kafka.${name}.ssl: provide truststoreLocation/keystoreLocation or PEM ca/cert files`
                );
            }
        }
    }
}

function parsePostgresUrl(raw: string): { hostname: string; port?: number; database: string } {
    const normalized = raw.startsWith("jdbc:") ? raw.slice(5) : raw;
    let url: URL;

    try {
        url = new URL(normalized);
    } catch {
        throw new Error(`Invalid PostgreSQL url: ${raw}`);
    }

    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
        throw new Error(`Unsupported PostgreSQL url protocol: ${url.protocol}`);
    }

    const database = url.pathname.replace(/^\//, "");
    if (!url.hostname || !database) {
        throw new Error(`PostgreSQL url must contain host and database: ${raw}`);
    }

    return {
        hostname: url.hostname,
        port: url.port ? Number(url.port) : undefined,
        database,
    };
}

function isRecord(value: unknown): value is Record<string, any> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.trim().length > 0;
}
