import fs from "fs";
import { Kafka, KafkaConfig } from "kafkajs";
import { KafkaConnectionConfig, KafkaSslConfig } from "../config/types";
import { Step, StepContext, StepResult } from "../core/step";
import forge from "node-forge";

type KafkaTlsConfig = Exclude<NonNullable<KafkaConfig["ssl"]>, boolean>;
type JksPemEntry = {
    cert?: string;
    key?: string;
    ca?: string;
};

const jks = require("jks-js") as {
    toPem(
        keystore: Buffer,
        keystorePassword: string,
        pemPassword?: string
    ): Record<string, JksPemEntry>;
};

function readPem(path?: string): string | undefined {
    if (!path || !path.trim()) return undefined;
    return fs.readFileSync(path, "utf8");
}

function readBinary(path: string): Buffer {
    return fs.readFileSync(path);
}

function isJks(data: Buffer): boolean {
    return data.length >= 4 && data.readUInt32BE(0) === 0xfeedfeed;
}

function isPem(data: Buffer): boolean {
    return data
        .subarray(0, Math.min(data.length, 4096))
        .toString("utf8")
        .includes("-----BEGIN");
}

function isPkcs12(data: Buffer): boolean {
    // PKCS#12 is an ASN.1 DER container. It does not have a fixed magic
    // header like JKS; attempt ASN.1 decoding instead of guessing by bytes.
    try {
        forge.asn1.fromDer(forge.util.createBuffer(data.toString("binary")), true);
        return true;
    } catch {
        return false;
    }
}

function parsePkcs12(
    data: Buffer,
    path: string,
    password: string | undefined
): any {
    if (password === undefined) {
        throw new Error(
            `Kafka PKCS#12 store "${path}" requires a password`
        );
    }

    try {
        const der = forge.util.createBuffer(data.toString("binary"));
        const asn1 = forge.asn1.fromDer(der, true);
        return forge.pkcs12.pkcs12FromAsn1(asn1, false, password);
    } catch (e: any) {
        throw new Error(
            `Failed to read Kafka PKCS#12 store "${path}": ${e?.message ?? String(e)}`
        );
    }
}

function loadPkcs12Certificates(
    data: Buffer,
    path: string,
    password: string | undefined
): string[] {
    const p12 = parsePkcs12(data, path, password);
    const certificates: string[] = [];

    for (const safeContents of p12.safeContents) {
        for (const safeBag of safeContents.safeBags) {
            if (safeBag.type === forge.pki.oids.certBag && safeBag.cert) {
                certificates.push(forge.pki.certificateToPem(safeBag.cert));
            }
        }
    }

    if (certificates.length === 0) {
        throw new Error(
            `Kafka PKCS#12 truststore "${path}" contains no certificates`
        );
    }

    return certificates;
}

function loadPkcs12ClientIdentity(
    data: Buffer,
    path: string,
    storePassword: string | undefined,
    keyPassword: string | undefined
): { cert: string; key: string } {
    const password = storePassword ?? keyPassword;
    const p12 = parsePkcs12(data, path, password);

    let cert: string | undefined;
    let key: string | undefined;

    for (const safeContents of p12.safeContents) {
        for (const safeBag of safeContents.safeBags) {
            if (!cert && safeBag.type === forge.pki.oids.certBag && safeBag.cert) {
                cert = forge.pki.certificateToPem(safeBag.cert);
            }

            if (
                !key &&
                (safeBag.type === forge.pki.oids.keyBag ||
                    safeBag.type === forge.pki.oids.pkcs8ShroudedKeyBag) &&
                safeBag.key
            ) {
                key = forge.pki.privateKeyToPem(safeBag.key);
            }
        }
    }

    if (!cert || !key) {
        throw new Error(
            `Kafka PKCS#12 keystore "${path}" must contain both a client certificate and private key`
        );
    }

    return { cert, key };
}

function parseJks(
    data: Buffer,
    path: string,
    storePassword: string | undefined,
    keyPassword?: string
): Record<string, JksPemEntry> {
    if (!storePassword?.trim()) {
        throw new Error(`Kafka JKS store "${path}" requires a password`);
    }

    try {
        return jks.toPem(data, storePassword, keyPassword ?? storePassword);
    } catch (e: any) {
        throw new Error(
            `Failed to read Kafka JKS store "${path}": ${e?.message ?? String(e)}`
        );
    }
}

function loadTruststore(
    path: string,
    password: string | undefined
): string[] {
    const data = readBinary(path);

    if (isJks(data)) {
        const entries = parseJks(data, path, password);
        const ca = Object.values(entries)
            .map((entry) => entry.ca)
            .filter((value): value is string => Boolean(value));

        if (ca.length === 0) {
            throw new Error(
                `Kafka truststore "${path}" contains no trusted CA certificates`
            );
        }

        return ca;
    }

    if (isPem(data)) {
        return [data.toString("utf8")];
    }

    if (isPkcs12(data)) {
        return loadPkcs12Certificates(
            data,
            path,
            password
        );
    }

    throw new Error(
        `Unsupported Kafka truststore format at "${path}". Expected JKS, PKCS#12/PFX, or PEM CA bundle`
    );
}

function applyClientKeystore(
    tls: KafkaTlsConfig,
    path: string,
    storePassword: string | undefined,
    keyPassword: string | undefined
): void {
    const data = readBinary(path);

    if (isJks(data)) {
        const entries = parseJks(data, path, storePassword, keyPassword);
        const clientEntry = Object.values(entries).find(
            (entry) => Boolean(entry.cert) && Boolean(entry.key)
        );

        if (!clientEntry?.cert || !clientEntry.key) {
            throw new Error(
                `Kafka keystore "${path}" contains no private-key certificate entry`
            );
        }

        tls.cert = clientEntry.cert;
        tls.key = clientEntry.key;
        return;
    }

    if (isPkcs12(data)) {
        const identity = loadPkcs12ClientIdentity(
            data,
            path,
            storePassword,
            keyPassword
        );
        tls.cert = identity.cert;
        tls.key = identity.key;
        return;
    }

    throw new Error(
        `Unsupported Kafka keystore format at "${path}". Expected JKS, PKCS#12/PFX, or PEM certificate/key`
    );
}

function buildKafkaSslConfig(ssl: KafkaSslConfig): KafkaTlsConfig {
    const tls: KafkaTlsConfig = {
        rejectUnauthorized: ssl.rejectUnauthorized ?? true,
    };

    let hasMaterial = false;

    if (ssl.truststoreLocation?.trim()) {
        tls.ca = loadTruststore(
            ssl.truststoreLocation,
            ssl.truststorePassword
        );
        hasMaterial = true;
    } else {
        const ca = readPem(ssl.caFile);
        if (ca) {
            tls.ca = [ca];
            hasMaterial = true;
        }
    }

    if (ssl.keystoreLocation?.trim()) {
        applyClientKeystore(
            tls,
            ssl.keystoreLocation,
            ssl.keystorePassword,
            ssl.keyPassword
        );
        hasMaterial = true;
    } else {
        const cert = readPem(ssl.certFile);
        const key = readPem(ssl.keyFile);

        if (cert) {
            tls.cert = cert;
            hasMaterial = true;
        }

        if (key) {
            tls.key = key;
            hasMaterial = true;
        }

        if (ssl.keyPassword?.trim()) {
            tls.passphrase = ssl.keyPassword;
        }
    }

    if (!hasMaterial) {
        throw new Error(
            "Kafka SSL enabled but no truststore/keystore or PEM certificate files were provided"
        );
    }

    return tls;
}

function resolveBrokers(cfg: KafkaConnectionConfig): string[] {
    if (cfg.brokers?.length) return cfg.brokers;

    if (cfg.bootstrapAddress?.trim()) {
        return cfg.bootstrapAddress
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean);
    }

    return [];
}

function buildKafkaConfig(cfg: KafkaConnectionConfig): KafkaConfig {
    const brokers = resolveBrokers(cfg);
    const base: KafkaConfig = {
        clientId: cfg.clientId,
        brokers,
    };

    if (!cfg.ssl || !cfg.ssl.enabled) {
        return base;
    }

    return {
        ...base,
        ssl: buildKafkaSslConfig(cfg.ssl),
    };
}

export class KafkaRoundtripStep implements Step {
    constructor(
        public name: string,
        private topic: string,
        private message: { key: string; value: string },
        private expect: { consume: { groupId: string; timeoutMs: number; match: { key?: string } } },
        private connectionRef?: string
    ) {}

    async run(ctx: StepContext): Promise<StepResult> {
        const t0 = Date.now();
        const ref = this.connectionRef ?? "default";
        const cfg = ctx.kafkaConnections[ref];
        const brokers = cfg ? resolveBrokers(cfg) : [];

        if (!cfg || brokers.length === 0) {
            return {
                status: "FAIL",
                durationMs: 0,
                error: `Kafka connection missing (ref="${ref}")`,
            };
        }

        let kafka: Kafka;
        try {
            kafka = new Kafka(buildKafkaConfig(cfg));
        } catch (e: any) {
            return {
                status: "FAIL",
                durationMs: Date.now() - t0,
                error: e?.message ?? String(e),
            };
        }

        // Use a fresh consumer group for every roundtrip. Reusing a fixed
        // group can leave offsets from a previous postdeploy run and make the
        // smoke test dependent on prior executions.
        const groupId = \`\${this.expect.consume.groupId}-\${Date.now()}\`;
        const producer = kafka.producer();
        const consumer = kafka.consumer({ groupId });
        const fullTopic = cfg.topicPrefix ? \`\${cfg.topicPrefix}.\${this.topic}\` : this.topic;

        let timer: NodeJS.Timeout | undefined;

        try {
            ctx.log("Kafka connect producer/consumer", {
                topic: fullTopic,
                ref,
                brokers,
                groupId,
            });

            await producer.connect();
            await consumer.connect();
            await consumer.subscribe({ topic: fullTopic, fromBeginning: false });

            const targetKey = this.expect.consume.match.key ?? this.message.key;

            const got = await new Promise<boolean>((resolve) => {
                let settled = false;

                const finish = (value: boolean) => {
                    if (settled) return;
                    settled = true;
                    if (timer) clearTimeout(timer);
                    resolve(value);
                };

                timer = setTimeout(
                    () => finish(false),
                    this.expect.consume.timeoutMs
                );

                const onGroupJoin = () => {
                    ctx.log("Kafka consumer ready", {
                        topic: fullTopic,
                        ref,
                        groupId,
                    });
                };

                consumer.on(consumer.events.GROUP_JOIN, onGroupJoin);

                // consumer.run() starts the background runner. Do not await it:
                // it is a long-running operation. We wait for GROUP_JOIN instead
                // so the consumer has an assignment before the message is sent.
                void consumer.run({
                    eachMessage: async ({ message }) => {
                        const key = message.key?.toString();

                        if (key === targetKey) {
                            consumer.off(consumer.events.GROUP_JOIN, onGroupJoin);
                            finish(true);
                        }
                    },
                }).catch((error: any) => {
                    ctx.log("Kafka consumer run failed", {
                        topic: fullTopic,
                        ref,
                        groupId,
                        error: error?.message ?? String(error),
                    });
                    consumer.off(consumer.events.GROUP_JOIN, onGroupJoin);
                    finish(false);
                });

                void (async () => {
                    try {
                        await new Promise<void>((resolveReady) => {
                            const readyListener = () => {
                                consumer.off(consumer.events.GROUP_JOIN, readyListener);
                                resolveReady();
                            };

                            consumer.on(consumer.events.GROUP_JOIN, readyListener);
                        });

                        ctx.log("Kafka produce", {
                            topic: fullTopic,
                            key: this.message.key,
                            ref,
                            groupId,
                        });

                        await producer.send({
                            topic: fullTopic,
                            messages: [{
                                key: this.message.key,
                                value: this.message.value,
                            }],
                        });
                    } catch (error: any) {
                        ctx.log("Kafka produce failed", {
                            topic: fullTopic,
                            ref,
                            groupId,
                            error: error?.message ?? String(error),
                        });
                        finish(false);
                    }
                })();
            });

            return {
                status: got ? "PASS" : "FAIL",
                durationMs: Date.now() - t0,
                error: got ? undefined : "Did not consume matching message within timeout",
                details: { topic: fullTopic, ref, groupId },
            };
        } catch (e: any) {
            return {
                status: "FAIL",
                durationMs: Date.now() - t0,
                error: e?.message ?? String(e),
            };
        } finally {
            if (timer) clearTimeout(timer);
            await consumer.disconnect().catch(() => undefined);
            await producer.disconnect().catch(() => undefined);
        }
    }
}
