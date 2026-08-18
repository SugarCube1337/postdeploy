import { Step, StepContext, StepResult } from "./step";

export type RunnableStep = { step: Step; saveAs?: string };

export async function runSteps(steps: RunnableStep[], ctx: StepContext): Promise<StepResult[]> {
    const results: StepResult[] = [];

    for (const item of steps) {
        const res = await runStep(item.step, ctx);
        results.push(res);

        if (item.saveAs) {
            ctx.state[item.saveAs] = res.output ?? res.details ?? res;
            ctx.log("Saved step output", { saveAs: item.saveAs });
        }

        if (res.status !== "PASS") break;
    }

    return results;
}

export async function runStep(step: Step, ctx: StepContext): Promise<StepResult> {
    const retries = step.retryable === false ? 0 : Math.max(0, ctx.defaults.retries ?? 0);
    let lastResult: StepResult | undefined;

    for (let attempt = 0; attempt <= retries; attempt++) {
        if (attempt > 0) {
            ctx.log("Retry step", {
                step: step.name,
                attempt: attempt + 1,
                maxAttempts: retries + 1,
            });
        }

        lastResult = await step.run(ctx);
        if (lastResult.status === "PASS") return lastResult;
    }

    return lastResult!;
}
