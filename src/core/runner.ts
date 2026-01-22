import { Step, StepContext, StepResult } from "./step";

async function sleep(ms: number) {
    await new Promise((r) => setTimeout(r, ms));
}

export async function runSteps(steps: Step[], ctx: StepContext): Promise<StepResult[]> {
    const results: StepResult[] = [];

    for (const step of steps) {
        ctx.log(`STEP START: ${step.name}`);

        const started = Date.now();
        let last: StepResult | undefined;

        for (let attempt = 0; attempt <= ctx.defaults.retries; attempt++) {
            if (attempt > 0) ctx.log(`RETRY ${attempt}/${ctx.defaults.retries}: ${step.name}`);

            last = await step.run(ctx);

            if (last.status === "PASS") break;
            if (attempt < ctx.defaults.retries) await sleep(300);
        }

        const durationMs = Date.now() - started;
        const finalRes = { ...last!, durationMs }; //non-null assertion

        ctx.log(`STEP END: ${step.name}`, { status: finalRes.status, durationMs });

        results.push(finalRes);

        // “Fail-fast” можно включить одной строчкой:
        // if (finalRes.status === "FAIL") break;
        // Возможно стоит сделать флагом в конфиге
    }

    return results;
}
