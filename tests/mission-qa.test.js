import test from 'node:test';
import assert from 'node:assert/strict';
import {runQA} from '../lib/mission-engine.js';

const mission = {title: 'Synthetic report', goal: 'Draft a workshop outline'};
const task = {title: 'Draft the outline', input: {qa_required: false}};
const drafter = {slug: 'proposal-writer', name: 'Drafting agent'};
const output = {outline: ['Practice session']};
const enabled = async () => [{id: 'reviewer-1'}];

test('required QA fails closed when missing, even on a model-supplied opt-out', async () => {
  let calls = 0;
  const result = await runQA(mission, task, drafter, output, {
    request: async () => [],
    review: async () => { calls++; }
  });
  assert.equal(calls, 0);
  assert.equal(result.pass, false);
  assert.match(result.issues[0], /unavailable/);
});

test('required QA blocks malformed and unavailable reviews', async () => {
  for (const review of [
    async () => ({pass: 'true', issues: [], corrections: [], confidence: 100}),
    async () => { throw new Error('provider unavailable'); }
  ]) {
    const result = await runQA(mission, task, drafter, output, {request: enabled, review});
    assert.equal(result.pass, false);
  }
});

test('a valid affirmative review accepts the supplied synthetic draft', async () => {
  const result = await runQA(mission, task, drafter, output, {
    request: enabled,
    review: async messages => {
      assert.deepEqual(JSON.parse(messages[1].content).output, output);
      return {pass: true, issues: [], corrections: [], confidence: 90};
    }
  });
  assert.equal(result.pass, true);
  assert.equal(result.confidence, 90);
});

test('an inspector output does not recursively request a second review', async () => {
  const result = await runQA(mission, task, {slug: 'qa-inspector'}, output);
  assert.equal(result.skipped, true);
});
