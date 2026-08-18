import {loadConfig} from "./config/loadConfig";
import {log} from "./core/logger";
import {StepContext} from "./core/step";
import {runSteps} from "./core/runner";
import {HttpStep} from "./steps/httpStep";
import {PostgresStep} from "./steps/postgresStep";
import {KafkaRoundtripStep} from "./steps/kafkaStep";
import {GroupStep} from "./steps/groupStep";
import {AppConfig} from "./config/types";
import {RunnableStep} from "./core/runner";
import {SequenceStep} from "./steps/sequenceStep";
import {AssertStep} from "./steps/assertStep";

function buildSteps(defs: any[]): RunnableStep[] {
    return defs.map((d) => {
        const saveAs = d.saveAs as string | undefined;

        switch (d.type) {
            case "http":
                return {
                    saveAs,
                    step: new HttpStep(
                        d.name,
                        d.url,
                        d.expect,
                        d.timeoutMs,
                        d.method ?? "GET",
                        d.headers,
                        d.body,
                        d.params
                    ),
                };

            case "postgres":
                return {saveAs, step: new PostgresStep(d.name, d.query, d.expect, d.connectionRef)};

            case "kafka":
                return {saveAs, step: new KafkaRoundtripStep(d.name, d.topic, d.message, d.expect, d.connectionRef)};

            case "sequence":
                return {saveAs, step: new SequenceStep(d.name, buildSteps(d.steps))};

            case "group":
                return {saveAs, step: new GroupStep(d.name, d.mode ?? "sequence", buildSteps(d.steps))};

            case "assert":
                return {
                    saveAs,
                    step: new AssertStep(
                        d.name,
                        d.exists,
                        d.equals,
                        d.contains,
                        d.matches
                    ),
                };

            default:
                throw new Error(`Unknown step type: ${d.type}`);
        }
    });
}

async function main() {
    const configFile = process.env.CONFIG_FILE ?? "./config.yaml";
    const cfg = loadConfig(configFile) as AppConfig;

    const pgRegistry = toRegistry(cfg.connections?.postgres, cfg.postgres);
    const kafkaRegistry = toRegistry(cfg.connections?.kafka, cfg.kafka);

    const ctx: StepContext = {
        defaults: {
            timeoutMs: cfg.defaults?.timeoutMs ?? 8000,
            retries: cfg.defaults?.retries ?? 0,
        },
        postgresConnections: pgRegistry,
        kafkaConnections: kafkaRegistry,
        state: {},
        log,
    };

    log("Postdeploy tests starting", {configFile});

    const steps = buildSteps(cfg.steps);
    const results = await runSteps(steps, ctx);

    const ok = results.every((r) => r.status === "PASS");
    log("Postdeploy tests finished", {ok});

    process.exit(ok ? 0 : 1);
}

main().catch((e) => {
    log("Fatal error", {error: e?.message ?? String(e)});
    process.exit(2);
});

function toRegistry<T>(named: Record<string, T> | undefined, legacy: T | undefined): Record<string, T> {
    if (named && Object.keys(named).length > 0) return named;
    if (legacy) return {default: legacy};
    return {};
}
