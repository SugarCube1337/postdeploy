export function log(msg: string, meta?: Record<string, unknown>) {
    const ts = new Date().toISOString();
    if (meta) {
        console.log(`[${ts}] ${msg} ${JSON.stringify(meta)}`);
    } else {
        console.log(`[${ts}] ${msg}`);
    }
} //добавить уровни INFO/WARN/ERROR
