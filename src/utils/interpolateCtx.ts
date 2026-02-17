const CTX_RE = /\$\{ctx\.([a-zA-Z0-9_.-]+)\}/g;

function getPath(obj: any, path: string): any {
    const parts = path.split(".");
    let cur = obj;
    for (const p of parts) {
        if (cur == null) return undefined;
        cur = cur[p];
    }
    return cur;
}

export function interpolateCtxString(raw: string, state: Record<string, any>): string {
    return raw.replace(CTX_RE, (_full, path) => {
        const v = getPath(state, path);
        if (v === undefined) {
            throw new Error(`Missing ctx value: ctx.${path}`);
        }
        return typeof v === "string" ? v : JSON.stringify(v);
    });
}

export function interpolateCtxDeep<T>(value: T, state: Record<string, any>): T {
    if (typeof value === "string") {
        return interpolateCtxString(value, state) as unknown as T;
    }
    if (Array.isArray(value)) {
        return value.map((v) => interpolateCtxDeep(v, state)) as unknown as T;
    }
    if (value !== null && typeof value === "object") {
        const obj = value as Record<string, unknown>;
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(obj)) out[k] = interpolateCtxDeep(v, state);
        return out as unknown as T;
    }
    return value;
}
