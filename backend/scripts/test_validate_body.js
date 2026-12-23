import assert from 'node:assert/strict';
import { validateBody } from '../services/http/validate_body.js';

{
  let nextCalls = 0;
  const req = { body: { raw: 1 } };
  const middleware = validateBody({
    safeParse(value) {
      assert.deepEqual(value, { raw: 1 });
      return { success: true, data: { parsed: true } };
    },
  });
  middleware(req, {}, () => {
    nextCalls += 1;
  });
  assert.equal(nextCalls, 1);
  assert.deepEqual(req.body, { parsed: true });
}

{
  let nextCalls = 0;
  const body = {};
  let statusCode = 0;
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body.payload = payload;
      return this;
    },
  };
  const middleware = validateBody({
    safeParse() {
      return {
        success: false,
        error: {
          issues: [
            { path: ['email'], message: 'invalid email' },
            { path: [], message: 'bad object' },
          ],
        },
      };
    },
  });
  middleware({ body: {} }, res, () => {
    nextCalls += 1;
  });
  assert.equal(nextCalls, 0);
  assert.equal(statusCode, 400);
  assert.deepEqual(body.payload, {
    error: 'Validation failed',
    details: ['email: invalid email', ': bad object'],
  });
}

console.log('validate body middleware checks passed');
