// Registers the Debezium Postgres connector once Kafka Connect is up. Idempotent.
import { readFile } from 'node:fs/promises';

const CONNECT = 'http://localhost:8083';
const spec = JSON.parse(await readFile(new URL('./debezium/register-connector.json', import.meta.url)));

for (let i = 0; i < 60; i++) {
  try {
    const res = await fetch(`${CONNECT}/connectors/${spec.name}/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(spec.config),
    });
    if (res.ok) {
      console.log(`Debezium connector "${spec.name}" registered (${res.status}).`);
      process.exit(0);
    }
    console.log(`Connect answered ${res.status}: ${await res.text()}`);
  } catch {
    process.stdout.write('.');
  }
  await new Promise((r) => setTimeout(r, 5000));
}
console.error('\nKafka Connect did not become ready in time.');
process.exit(1);
