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

    const normalized = normalizeHttpRequests(parsed);
    const interpolated = interpolateEnvDeep(normalized);

    validateConfig(interpolated);

    return interpolated;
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

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}
