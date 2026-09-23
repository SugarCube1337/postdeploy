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
        `Unsupported Kafka keystore format at "${path}". Expected JKS or PKCS#12/PFX; use certFile/keyFile for PEM`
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

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(message)), timeoutMs);

        promise.then(
            (value) => {
                clearTimeout(timer);
                resolve(value);
            },
            (error) => {
                clearTimeout(timer);
                reject(error);
            }
        );
    });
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

        // A fresh group keeps the smoke test independent from offsets left by
        // earlier postdeploy runs.
        const groupId = `${this.expect.consume.groupId}-${Date.now()}`;
        const producer = kafka.producer();
        const consumer = kafka.consumer({ groupId });
        const fullTopic = cfg.topicPrefix ? `${cfg.topicPrefix}.${this.topic}` : this.topic;
        const timeoutMs = this.expect.consume.timeoutMs;
        const targetKey = this.expect.consume.match.key ?? this.message.key;

        let removeGroupJoinListener: (() => void) | undefined;
        let removeFetchStartListener: (() => void) | undefined;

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

            let resolveFetchStarted: (() => void) | undefined;
            const fetchStarted = new Promise<void>((resolve) => {
                resolveFetchStarted = resolve;
            });

            let resolveMatchingMessage:
                | ((value: { partition: number; offset: string; key?: string }) => void)
                | undefined;
            const matchingMessage = new Promise<{
                partition: number;
                offset: string;
                key?: string;
            }>((resolve) => {
                resolveMatchingMessage = resolve;
            });

            let rejectConsumerFailure: ((error: Error) => void) | undefined;
            const consumerFailure = new Promise<never>((_, reject) => {
                rejectConsumerFailure = reject;
            });

            removeGroupJoinListener = consumer.on(
                consumer.events.GROUP_JOIN,
                () => {
                    ctx.log("Kafka consumer joined group", {
                        topic: fullTopic,
                        ref,
                        groupId,
                    });
                }
            );

            // For a brand-new group with fromBeginning=false Kafka uses the
            // latest offset. GROUP_JOIN alone is not enough: if we publish at
            // that exact moment, offset initialization may still race with the
            // produced record. FETCH_START means the fetch loop is actually
            // running and the starting offsets have been resolved.
            removeFetchStartListener = consumer.on(
                consumer.events.FETCH_START,
                () => {
                    resolveFetchStarted?.();
                }
            );

            // consumer.run() is intentionally not awaited: it owns the
            // long-running fetch loop and finishes only when the consumer stops.
            void consumer.run({
                eachMessage: async ({ partition, message }) => {
                    const key = message.key?.toString();
                    const offset = message.offset;
                    const matched = key === targetKey;

                    ctx.log("Kafka message consumed", {
                        topic: fullTopic,
                        ref,
                        groupId,
                        partition,
                        offset,
                        key,
                        matched,
                    });

                    if (matched) {
                        resolveMatchingMessage?.({ partition, offset, key });
                    }
                },
            }).catch((error: any) => {
                const normalizedError = error instanceof Error
                    ? error
                    : new Error(error?.message ?? String(error));

                ctx.log("Kafka consumer run failed", {
                    topic: fullTopic,
                    ref,
                    groupId,
                    error: normalizedError.message,
                });
                rejectConsumerFailure?.(normalizedError);
            });

            await withTimeout(
                Promise.race([fetchStarted, consumerFailure]),
                timeoutMs,
                `Kafka consumer did not start fetching within ${timeoutMs} ms`
            );

            ctx.log("Kafka consumer fetch loop ready", {
                topic: fullTopic,
                ref,
                groupId,
            });

            ctx.log("Kafka produce", {
                topic: fullTopic,
                key: this.message.key,
                ref,
                groupId,
            });

            const produced = await producer.send({
                topic: fullTopic,
                messages: [{
                    key: this.message.key,
                    value: this.message.value,
                }],
            });

            ctx.log("Kafka produce acknowledged", {
                topic: fullTopic,
                ref,
                groupId,
                records: produced.map((item) => ({
                    partition: item.partition,
                    baseOffset: item.baseOffset,
                    errorCode: item.errorCode,
                })),
            });

            const producedRecord = produced[0];
            const producedOffset = producedRecord?.baseOffset ?? producedRecord?.offset;

            if (!producedRecord || producedOffset === undefined) {
                throw new Error(
                    "Kafka producer did not return partition/offset metadata"
                );
            }

            // For a fresh group Kafka may initialize from the latest offset
            // after the record was produced. Seek explicitly to the offset
            // acknowledged by the broker so the roundtrip reads this exact
            // smoke-test message instead of depending on group offset timing.
            consumer.seek({
                topic: fullTopic,
                partition: producedRecord.partition,
                offset: producedOffset,
            });

            ctx.log("Kafka consumer seek to produced offset", {
                topic: fullTopic,
                ref,
                groupId,
                partition: producedRecord.partition,
                offset: producedOffset,
            });

            const consumed = await withTimeout(
                Promise.race([matchingMessage, consumerFailure]),
                timeoutMs,
                `Did not consume matching message within ${timeoutMs} ms`
            );

            return {
                status: "PASS",
                durationMs: Date.now() - t0,
                details: {
                    topic: fullTopic,
                    ref,
                    groupId,
                    partition: consumed.partition,
                    offset: consumed.offset,
                    key: consumed.key,
                },
            };
        } catch (e: any) {
            return {
                status: "FAIL",
                durationMs: Date.now() - t0,
                error: e?.message ?? String(e),
                details: { topic: fullTopic, ref, groupId },
            };
        } finally {
            removeFetchStartListener?.();
            removeGroupJoinListener?.();
            await consumer.disconnect().catch(() => undefined);
            await producer.disconnect().catch(() => undefined);
        }
    }
}
