import assert from 'node:assert/strict';
import {
  buildFallbackCallSummary,
  cleanSummary,
  fallbackProposal,
  fallbackSummary,
  isCompleteSummary,
  normalizeCallSummary,
  parseCallSummaryJson,
  parseProposalJson,
} from '../services/ai/parsing.js';

const norm = normalizeCallSummary({
  summary: '  Agreed scope.  ',
  decisions: ['Use React', 4, ''],
  actionItems: ['Send quote', { text: 'Share files', owner: 'client' }, { text: '' }, null],
  clientHints: 'Budget ok',
  extra: 'drop me',
});
assert.deepEqual(norm, {
  summary: 'Agreed scope.',
  decisions: ['Use React'],
  actionItems: [
    { text: 'Send quote', owner: 'me' },
    { text: 'Share files', owner: 'client' },
  ],
  clientHints: 'Budget ok',
});
assert.equal(normalizeCallSummary(null), null);
assert.equal(normalizeCallSummary({ summary: '   ' }), null);
assert.equal(
  normalizeCallSummary({ summary: 'x', decisions: Array.from({ length: 8 }, (_, i) => `d${i}`) }).decisions.length,
  5
);

const parsed = parseCallSummaryJson(
  '```json\n{"summary":"Delivered plan","choices":[]}\n```'
);
assert.equal(parsed.summary, 'Delivered plan');
assert.equal(parseCallSummaryJson('no json'), null);
assert.equal(parseCallSummaryJson('{"summary":"broken"'), null);

const fallback = buildFallbackCallSummary([
  { speaker: 'me', text: 'I will send the draft tomorrow.' },
  { speaker: 'client', text: 'Sounds good.' },
]);
assert.ok(fallback.summary.includes('Me: I will send'));
assert.equal(fallback.actionItems.length, 1);
assert.equal(fallback.actionItems[0].owner, 'me');
assert.equal(fallback.clientHints, '');

const proposal = fallbackProposal({
  skills: ['Dart', 'Flutter'],
  brief: 'Build a mobile app',
  rate: { amount: 500, currency: 'USD', basis: 'project' },
});
assert.equal(proposal.headline, 'Proposal: Build a mobile app');
assert.ok(proposal.scope.includes('Dart, Flutter'));
assert.ok(proposal.price.includes('USD 500 per project'));

const fallbackRaw = parseProposalJson('{"headline":"A","scope":"B","timeline":"C","price":"D","terms":"E"}');
assert.deepEqual(fallbackRaw, { headline: 'A', scope: 'B', timeline: 'C', price: 'D', terms: 'E' });
assert.equal(parseProposalJson('{"headline":"A"}'), null);

assert.equal(isCompleteSummary('This is a complete summary.'), true);
assert.equal(isCompleteSummary('No ending'), false);
assert.equal(cleanSummary('```md```  hello   world  ```'), 'hello world');
assert.equal(
  fallbackSummary({ headline: 'Flutter Expert', skills: ['Dart'], yearsExperience: 3 }),
  'Flutter Expert with 3 years of experience. I work mainly with Dart. I focus on clear communication and on-time delivery.'
);

console.log('AI parsing helper checks passed');
