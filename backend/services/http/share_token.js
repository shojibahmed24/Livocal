/** Random public share token generator. */

import crypto from 'node:crypto';

export function shareToken(randomBytes = crypto.randomBytes) {
  return randomBytes(16).toString('hex');
}
