/** Pure parsing/normalizing/fallback helpers for AI summary and proposal responses. */

export function normalizeCallSummary(value) {
  if (!value || typeof value !== 'object') return null;
  const asText = (v) => (typeof v === 'string' ? v.trim() : '');
  const asList = (v, max = 5) =>
    Array.isArray(v) ? v.map(asText).filter(Boolean).slice(0, max) : [];
  const summaryText = asText(value.summary);
  if (!summaryText) return null;

  const actionItems = Array.isArray(value.actionItems)
    ? value.actionItems
        .map((item) => {
          if (typeof item === 'string') return { text: item.trim(), owner: 'me' };
          if (!item || typeof item !== 'object') return null;
          const text = asText(item.text);
          if (!text) return null;
          return { text, owner: item.owner === 'client' ? 'client' : 'me' };
        })
        .filter(Boolean)
        .slice(0, 5)
    : [];

  return {
    summary: summaryText,
    decisions: asList(value.decisions),
    actionItems,
    clientHints: asText(value.clientHints),
  };
}

export function parseCallSummaryJson(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return normalizeCallSummary(JSON.parse(cleaned.slice(start, end + 1)));
  } catch (_) {
    return null;
  }
}

export function buildFallbackCallSummary(transcript) {
  const lines = transcript.map(
    (item) => `${item.speaker === 'me' ? 'Me' : 'Client'}: ${item.text}`
  );
  const summary = lines.slice(0, 4).join(' ').slice(0, 600);
  const actionPattern =
    /\b(will|shall|send|share|prepare|confirm|pay|deliver|deadline|tomorrow|next week)\b|করব|পাঠাবো|দেব|শেষ করব/i;
  const actionItems = transcript
    .filter((item) => actionPattern.test(item.text))
    .slice(0, 3)
    .map((item) => ({
      text: item.text.slice(0, 300),
      owner: item.speaker === 'me' ? 'me' : 'client',
    }));
  return { summary, decisions: [], actionItems, clientHints: '' };
}

export function fallbackProposal(input) {
  const skills = (input.skills || []).slice(0, 6).join(', ') || 'your project';
  const price = input.rate && input.rate.amount > 0
    ? `${input.rate.currency} ${input.rate.amount} per ${input.rate.basis === 'project' ? 'project' : 'hour'}`
    : 'To be agreed';
  const brief = (input.brief || '').trim();
  const bangla = /[\u0980-\u09FF]/.test(brief);

  if (bangla) {
    return {
      headline: `প্রস্তাব: ${brief ? brief.slice(0, 60) : 'আপনার প্রজেক্ট'}`,
      scope: `কাজের সারসংক্ষেপ: ${brief || 'আপনার প্রজেক্ট'}। আমি ${skills} দেখব। ডেলিভারেবল ও মাইলস্টোন শুরুর আগে লিখিতভাবে ঠিক হবে।`,
      timeline: '৩ কর্মদিবসে প্রথম ড্রাফট, রিভিশনসহ।',
      price: price.includes('project') ? `${price} (প্রজেক্ট অনুযায়ী)` : `${price} (ঘণ্টা অনুযায়ী)`,
      terms: '৫০% অগ্রিম, বাকিটা ডেলিভারির সময়। দুই রাউন্ড রিভিশন অন্তর্ভুক্ত।',
    };
  }

  return {
    headline: `Proposal: ${brief ? brief.slice(0, 60) : 'your project'}`,
    scope: `Scope: ${brief || 'your project'}. I will handle ${skills}. Deliverables and milestones are agreed in writing before the start.`,
    timeline: 'First draft within 3 working days, revisions included.',
    price,
    terms: '50% advance, balance on delivery. Two revision rounds included.',
  };
}

export function parseProposalJson(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const value = JSON.parse(cleaned.slice(start, end + 1));
    const fields = ['headline', 'scope', 'timeline', 'price', 'terms'];
    const proposal = {};
    for (const field of fields) {
      const text = typeof value[field] === 'string' ? value[field].trim() : '';
      if (!text) return null;
      proposal[field] = text.slice(0, 2000);
    }
    return proposal;
  } catch (_) {
    return null;
  }
}

export function isCompleteSummary(value) {
  const text = String(value || '').trim();
  return text.length >= 20 && /[.!?]["')\]]?$/.test(text);
}

export function cleanSummary(raw) {  if (!raw) return '';
  let text = String(raw)
    .replace(/```[a-z]*/gi, '')
    .replace(/```/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  text = text.replace(/^["'“”]+|["'“”]+$/g, '').trim();
  if (text.length > 420) text = text.slice(0, 420).trim();
  return text;
}

export function fallbackSummary(input) {
  const skills = (input.skills || []).slice(0, 5);
  const role =
    input.headline ||
    (skills.length
      ? `${skills.slice(0, 2).join(' & ')} freelancer`
      : 'Freelance professional');
  const years =
    Number(input.yearsExperience) > 0
      ? ` with ${input.yearsExperience} years of experience`
      : '';
  const stack = skills.length
    ? ` I work mainly with ${skills.join(', ')}.`
    : '';
  const rate =
    input.rate && input.rate.amount > 0
      ? ` My rate is ${input.rate.currency} ${input.rate.amount} per ${input.rate.basis === 'project' ? 'project' : 'hour'}.`
      : '';
  const base = `${role}${years}.${stack}${rate} I focus on clear communication and on-time delivery.`;
  return base.replace(/\s+/g, ' ').trim();
}
