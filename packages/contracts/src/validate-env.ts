import { parseLocalEnvironment } from './env.js';

parseLocalEnvironment(process.env);
console.info(JSON.stringify({ event: 'local_environment_validated' }));
