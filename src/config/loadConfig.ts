import fs from "fs";
import yaml from "js-yaml";
import { interpolateEnv } from "./interpolateEnv";
import { AppConfig } from "./types";

export function loadConfig(path: string): AppConfig {
    const raw = fs.readFileSync(path, "utf8");
    const interpolated = interpolateEnv(raw);
    return yaml.load(interpolated) as AppConfig;
} //добавить валидацию конфига json shema/zod
