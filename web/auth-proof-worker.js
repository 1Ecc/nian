import { solveChallenge } from '/assets/auth-proof/pow.js';
import { deriveKey } from '/assets/auth-proof/algorithms/web/pbkdf2.js';

self.onmessage = async ({ data: challenge }) => {
  try {
    const solution = await solveChallenge({ challenge, deriveKey, timeout: 35_000 });
    self.postMessage(solution && { counter: solution.counter, derivedKey: solution.derivedKey });
  } catch {
    self.postMessage(null);
  }
};
