export function interpolateEnv(raw: string): string {
    return raw.replace(/\$\{([A-Z0-9_]+)\}/g, (_, name) => process.env[name] ?? "");
} // может проглотить ошибку конфига, отсутсвие env = путсая строка
