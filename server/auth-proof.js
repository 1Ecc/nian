import { randomBytes, randomInt } from 'node:crypto';
import { createChallenge, verifySolution } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import { UserError } from './follow.js';

const lifetime = 120_000;
const maxPending = 2048;
const maxPerIp = 8;
const invalid = () => new UserError('安全验证无效或已过期，请重新提交', 428);

export function createAuthProof() {
  const pending = new Map();
  // Challenges only live in this process. A restart invalidates outstanding tokens.
  const secrets = {
    hmacSignatureSecret: randomBytes(32).toString('hex'),
    hmacKeySignatureSecret: randomBytes(32).toString('hex'),
  };

  async function issue(ip, action, now) {
    let fromIp = 0;
    for (const [id, record] of pending) {
      if (record.expiresAt <= now) pending.delete(id);
      else if (record.ip === ip) fromIp++;
    }
    if (pending.size >= maxPending || fromIp >= maxPerIp) {
      throw new UserError('安全验证请求过多，请稍后再试', 429);
    }
    const id = randomBytes(18).toString('base64url');
    const record = { ip, action, expiresAt: now + lifetime };
    pending.set(id, record);
    try {
      record.challenge = await createChallenge({
        algorithm: 'PBKDF2/SHA-256',
        cost: 1800,
        counter: action === 'register' ? randomInt(450, 851) : randomInt(120, 241),
        expiresAt: new Date(record.expiresAt),
        deriveKey,
        ...secrets,
      });
      return { id, challenge: record.challenge };
    } catch (err) {
      pending.delete(id);
      throw err;
    }
  }

  async function consume(ip, action, proof, now) {
    if (typeof proof?.id !== 'string' || !/^[\w-]{24}$/.test(proof.id)) throw invalid();
    const record = pending.get(proof.id);
    if (!record?.challenge || record.expiresAt <= now || record.ip !== ip || record.action !== action) throw invalid();
    // Reserve consumption before awaiting verification so concurrent replays cannot pass.
    pending.delete(proof.id);
    const { solution } = proof;
    if (!Number.isInteger(solution?.counter) || solution.counter < 0 || solution.counter > 1000
        || typeof solution.derivedKey !== 'string' || !/^[\da-f]{64}$/.test(solution.derivedKey)) throw invalid();
    const result = await verifySolution({ challenge: record.challenge, solution, deriveKey, ...secrets });
    if (!result.verified) throw invalid();
  }

  return { issue, consume };
}
