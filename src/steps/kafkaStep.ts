import { Kafka } from "kafkajs";
import { Step, StepContext, StepResult } from "../core/step";

export class KafkaRoundtripStep implements Step {
    constructor(
        public name: string,
        private topic: string,
        private message: { key: string; value: string },
        private expect: { consume: { groupId: string; timeoutMs: number; match: { key?: string } } }
    ) {}

    async run(ctx: StepContext): Promise<StepResult> {
        const t0 = Date.now();
        const cfg = ctx.kafka;
        if (!cfg?.brokers?.length) return { status: "FAIL", durationMs: 0, error: "Kafka config missing" };

        const kafka = new Kafka({ clientId: cfg.clientId, brokers: cfg.brokers });

        const producer = kafka.producer();
        const consumer = kafka.consumer({ groupId: this.expect.consume.groupId });

        const fullTopic = cfg.topicPrefix ? `${cfg.topicPrefix}.${this.topic}` : this.topic;

        let timer: NodeJS.Timeout | undefined;

        try {
            ctx.log("Kafka connect producer/consumer", { topic: fullTopic });

            await producer.connect();
            await consumer.connect();
            await consumer.subscribe({ topic: fullTopic, fromBeginning: false });

            const targetKey = this.expect.consume.match.key ?? this.message.key;

            const got = await new Promise<boolean>(async (resolve, reject) => {
                timer = setTimeout(() => resolve(false), this.expect.consume.timeoutMs);

                await consumer.run({
                    eachMessage: async ({ message }) => {
                        const key = message.key?.toString();
                        if (key === targetKey) resolve(true);
                    },
                });

                ctx.log("Kafka produce", { topic: fullTopic, key: this.message.key });
                await producer.send({
                    topic: fullTopic,
                    messages: [{ key: this.message.key, value: this.message.value }],
                });
            });

            return {
                status: got ? "PASS" : "FAIL",
                durationMs: Date.now() - t0,
                error: got ? undefined : `Did not consume matching message within timeout`,
                details: { topic: fullTopic },
            };
        } catch (e: any) {
            return { status: "FAIL", durationMs: Date.now() - t0, error: e?.message ?? String(e) };
        } finally {
            if (timer) clearTimeout(timer);
            await consumer.disconnect().catch(() => undefined);
            await producer.disconnect().catch(() => undefined);
        }
    }
}
