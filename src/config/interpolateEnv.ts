/**
 * Interpolate env placeholders inside STRING values only.
 *
 * Supported:
 *  - ${VAR}               -> requires env VAR, иначе ошибка
 *  - ${VAR:-defaultValue} -> если VAR не задан/пустой, берём defaultValue
 *
 * Важно: эта функция НЕ должна применяться к “сырому YAML-тексту”.
 * Её нужно применять к распарсенному объекту (см. interpolateEnvDeep).
 */

const PLACEHOLDER_RE = /\$\{([A-Z0-9_]+)(?::-([^}]*))?\}/g;

export function interpolateEnvString(raw: string): string {
    const replaced = raw.replace(
        PLACEHOLDER_RE,
        (_full: string, name: string, def: string | undefined) => {
            const val = process.env[name];

            // если env не задана или пустая строка — используем дефолт (если есть)
            if (val === undefined || val === "") {
                if (def !== undefined) return def;

                // fail-fast: лучше упасть, чем получить битый URL/DSN
                throw new Error(`Missing required env var: ${name}`);
            }

            return val;
        }
    );

    // Если после replace остались плейсхолдеры — это ошибка конфига/синтаксиса
    if (replaced.includes("${")) {
        throw new Error(`Unresolved placeholder(s) after env interpolation: "${replaced}"`);
    }

    return replaced;
}

export function interpolateEnvDeep<T>(value: T): T {
    // string
    if (typeof value === "string") {
        return interpolateEnvString(value) as unknown as T;
    }

    // array
    if (Array.isArray(value)) {
        return value.map((v) => interpolateEnvDeep(v)) as unknown as T;
    }

    // object (но не null)
    if (value !== null && typeof value === "object") {
        const obj = value as Record<string, unknown>;
        const out: Record<string, unknown> = {};

        for (const [k, v] of Object.entries(obj)) {
            // КЛЮЧИ НЕ ТРОГАЕМ — интерполируем только значения
            out[k] = interpolateEnvDeep(v);
        }

        return out as unknown as T;
    }

    // number/boolean/null/undefined
    return value;
}
