import { loadConfig } from "./config/loadConfig";
import { log } from "./core/logger";
import { Step, StepContext } from "./core/step";
import { runSteps } from "./core/runner";
import { HttpStep } from "./steps/httpStep";
import { PostgresStep } from "./steps/postgresStep";
import { KafkaRoundtripStep } from "./steps/kafkaStep";
import { GroupStep } from "./steps/groupStep";

function buildSteps(defs: any[]): Step[] {
    return defs.map((d) => {
        switch (d.type) {
            case "http":
                return new HttpStep(d.name, d.url, d.expect, d.timeoutMs);
            case "postgres":
                return new PostgresStep(d.name, d.query, d.expect);
            case "kafka":
                return new KafkaRoundtripStep(d.name, d.topic, d.message, d.expect);
            case "group":
                return new GroupStep(d.name, d.mode ?? "sequence", buildSteps(d.steps));
            default:
                throw new Error(`Unknown step type: ${d.type}`);
        }
    });
}

async function main() {
    const configFile = process.env.CONFIG_FILE || "./config.yaml";
    const cfg = loadConfig(configFile);

    const ctx: StepContext = {
        defaults: {
            timeoutMs: cfg.defaults?.timeoutMs ?? 8000,
            retries: cfg.defaults?.retries ?? 0,
        },
        kafka: cfg.kafka,
        postgres: cfg.postgres,
        log,
    };

    log("Postdeploy tests starting", { configFile });

    const steps = buildSteps(cfg.steps);
    const results = await runSteps(steps, ctx);

    const ok = results.every((r) => r.status === "PASS");
    log("Postdeploy tests finished", { ok });

    process.exit(ok ? 0 : 1);
}

main().catch((e) => {
    log("Fatal error", { error: e?.message ?? String(e) });
    process.exit(2);
});
