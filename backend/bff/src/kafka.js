// Redpanda (Kafka API) producer + consumer. CDC topics come from Debezium; app topics from the BFF.
import { Kafka, logLevel, Partitioners } from 'kafkajs';
import { cfg } from './config.js';
import { log } from './logger.js';
import { m } from './metrics.js';

export const T = {
  gps: 'gps.points',
  alerts: 'alerts',
  cdcRides: 'cdc.public.rides',
  cdcBookings: 'cdc.public.bookings',
  cdcDrivers: 'cdc.public.driver_profiles',
  cdcEscrow: 'cdc.public.escrow_payments',
};

const kafka = new Kafka({ clientId: 'ridesync-bff', brokers: cfg.kafkaBrokers, logLevel: logLevel.WARN });
const producer = kafka.producer({ allowAutoTopicCreation: true, createPartitioner: Partitioners.DefaultPartitioner });
let ready = false;

export async function produce(topic, key, value) {
  if (!ready) throw Object.assign(new Error('Event bus unavailable'), { status: 503 });
  await producer.send({ topic, messages: [{ key: String(key), value: JSON.stringify(value) }] });
}

/** handlers: { [topic]: async (value, key) => void } */
export async function startKafka(handlers) {
  const admin = kafka.admin();
  await admin.connect();
  const existing = await admin.listTopics();
  const missing = Object.values(T).filter((t) => !existing.includes(t));
  if (missing.length) await admin.createTopics({ topics: missing.map((topic) => ({ topic, numPartitions: 1 })) });
  await admin.disconnect();

  await producer.connect();
  ready = true;

  const consumer = kafka.consumer({ groupId: 'ridesync-bff' });
  await consumer.connect();
  await consumer.subscribe({ topics: Object.keys(handlers), fromBeginning: false });
  await consumer.run({
    eachMessage: async ({ topic, message }) => {
      if (!message.value) return; // tombstone
      m.kafka.inc({ topic });
      const value = JSON.parse(message.value.toString());
      log.info({ topic, key: message.key?.toString(), op: value.__op }, `event <- ${topic}`);
      try {
        await handlers[topic](value, message.key?.toString());
      } catch (e) {
        log.error({ topic, err: e.message }, 'event handler failed');
      }
    },
  });
  log.info({ topics: Object.keys(handlers) }, 'Kafka consumer running');
}
