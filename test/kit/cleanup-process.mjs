// Started by cleanup.ts as a process of its own, so that it outlives a test run that is interrupted or killed. Reads what has to
// go, one JSON line each, and removes it, latest first, when the test run closes the pipe or dies.
import { rm } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { Client } from 'pg';

const remove = {
  directory: (path) => rm(path, { recursive: true, force: true, maxRetries: 5 }),
  database: async ({ server, name }) => {
    const client = new Client({ connectionString: server });
    await client.connect();
    await client.query(`drop database if exists ${name} with (force)`).finally(() => client.end());
  },
  processGroup: (id) => {
    try {
      process.kill(-id, 'SIGKILL');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error; // it has ended already
    }
  },
};

const lines = [];
for await (const line of createInterface({ input: process.stdin })) lines.push(line);

for (const line of lines.reverse()) {
  const [kind, what] = JSON.parse(line);
  try {
    await remove[kind](what);
  } catch (error) {
    // The rest still has to go.
    console.error(`Test cleanup could not remove the ${kind}: ${error.message}`);
    process.exitCode = 1;
  }
}
