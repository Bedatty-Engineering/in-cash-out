import { parseLocalEnvironment } from '@in-cash-out/contracts/env';

import type { LocalEnvironment } from '@in-cash-out/contracts/env';

export function readWorkerEnvironment(input: unknown): LocalEnvironment {
  return parseLocalEnvironment(input);
}
