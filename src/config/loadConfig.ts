import fs from "fs";
import yaml from "js-yaml";
import { interpolateEnvDeep } from "./interpolateEnv";
import { AppConfig } from "./types";

export function loadConfig(path: string): AppConfig {
    const raw = fs.readFileSync(path, "utf8");

    const parsed = yaml.load(raw);
    if (!parsed || typeof parsed !== "object") {
        throw new Error(`Config must be a YAML object at root. Got: ${typeof parsed}`);
    }

    const interpolated = interpolateEnvDeep(parsed);
    return interpolated as AppConfig;
} // TODO: добавить валидацию конфига (zod/json schema)
