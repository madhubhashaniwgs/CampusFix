import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';

// Unit tests for the Resend-backed email service. No database or
// network required — global fetch is stubbed so no real email can
// ever be delivered from this suite.
const emailService = (await import('../src/services/emailService.js')).default;

const ORIGINAL_KEY = process.env.RESEND_API_KEY;
const ORIGINAL_FETCH = globalThis.fetch;

const restoreEnv = () => {
  if (ORIGINAL_KEY === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = ORIGINAL_KEY;
  globalThis.fetch = ORIGINAL_FETCH;
};

afterEach(restoreEnv);

describe('EmailService configuration', () => {
  test('isConfigured reflects RESEND_API_KEY presence', () => {
    delete process.env.RESEND_API_KEY;
    assert.equal(emailService.isConfigured(), false);

    process.env.RESEND_API_KEY = 're_test_key';
    assert.equal(emailService.isConfigured(), true);
  });

  test('dev mode: logs and returns true without calling fetch', async () => {
    delete process.env.RESEND_API_KEY;

    let fetchCalled = false;
    globalThis.fetch = async () => {
      fetchCalled = true;
      throw new Error('fetch must not be called in dev mode');
    };

    const logs = [];
    const originalLog = console.log;
    console.log = (msg) => logs.push(String(msg));
    try {
      const result = await emailService.send({
        to: 'user@example.com',
        subject: 'Test subject',
        html: '<p>hi</p>',
        text: 'hi',
      });
      assert.equal(result, true);
    } finally {
      console.log = originalLog;
    }

    assert.equal(fetchCalled, false);
    assert.ok(logs.some((l) => l.includes('dev mode')));
  });

  test('configured: posts to Resend endpoint with bearer key', async () => {
    process.env.RESEND_API_KEY = 're_test_key';

    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ id: 'email_1' }) };
    };

    const result = await emailService.send({
      to: 'user@example.com',
      subject: 'Test subject',
      html: '<p>hi</p>',
      text: 'hi',
    });

    assert.equal(result, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.resend.com/emails');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer re_test_key');

    const payload = JSON.parse(calls[0].init.body);
    assert.equal(payload.to, 'user@example.com');
    assert.equal(payload.subject, 'Test subject');
    assert.ok(payload.from);
  });

  test('provider failure returns false without throwing', async () => {
    process.env.RESEND_API_KEY = 're_test_key';

    globalThis.fetch = async () => ({
      ok: false,
      status: 422,
      text: async () => 'domain not verified',
    });

    const errors = [];
    const originalError = console.error;
    console.error = (msg) => errors.push(String(msg));
    try {
      const result = await emailService.send({
        to: 'user@example.com',
        subject: 'Test subject',
        html: '<p>hi</p>',
        text: 'hi',
      });
      assert.equal(result, false);
    } finally {
      console.error = originalError;
    }

    assert.ok(errors.some((l) => l.includes('422')));
  });

  test('network error returns false without throwing', async () => {
    process.env.RESEND_API_KEY = 're_test_key';

    globalThis.fetch = async () => {
      throw new Error('socket hangup');
    };

    const result = await emailService.send({
      to: 'user@example.com',
      subject: 'Test subject',
      html: '<p>hi</p>',
      text: 'hi',
    });
    assert.equal(result, false);
  });
});
