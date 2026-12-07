'use strict';

/**
 * Public freelancer portfolio page (server-rendered).
 * No client framework; theme toggle is the only JS.
 */

export function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function initial(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return 'L';
  return Array.from(trimmed)[0].toUpperCase();
}

/** Only absolute http(s) URLs are allowed in public profile links. */
function safeHttpUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? raw : '';
  } catch (_) {
    return '';
  }
}

function rateLine(rate) {
  if (!rate || !(Number(rate.amount) > 0)) return '';
  const basis = rate.basis === 'project' ? 'project' : 'hour';
  return `${esc(rate.currency || 'USD')} ${esc(rate.amount)} / ${basis}`;
}

function parseFiles(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value : [];
  } catch (_) {
    return [];
  }
}

function caseFileLinks(raw) {
  const files = parseFiles(raw)
    .filter((file) => file && /^https?:\/\//i.test(String(file.url || '')))
    .slice(0, 8);
  if (files.length === 0) return '';
  return `<div class="case-files"><span>Samples:</span>${files
    .map(
      (file) =>
        `<a class="case-file" href="${esc(file.url)}" target="_blank" rel="noopener">${esc(file.name || 'Open file')}</a>`
    )
    .join('')}</div>`;
}

function portfolioCards(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .map((item, index) => {
      const label = esc(item.label || 'Project');
      const url = esc(safeHttpUrl(item.url)) || '#';
      const image = esc(item.imageUrl || '');
      const hue = (index * 47 + 160) % 360;
      const thumb = image
        ? `<img src="${image}" alt="${label}" loading="lazy">`
        : `<div class="thumb-fallback" style="--hue:${hue}">${esc(
            Array.from(String(item.label || 'P'))[0].toUpperCase()
          )}</div>`;
      return `<a class="work-card" href="${url}" target="_blank" rel="noopener nofollow">
        <div class="work-thumb">${thumb}</div>
        <div class="work-body"><strong>${label}</strong><span>View project →</span></div>
      </a>`;
    })
    .join('');
}

function serviceCards(services, rate) {
  if (Array.isArray(services) && services.length > 0) {
    return services
      .slice(0, 6)
      .map(
        (service) => `<div class="service">
          <strong>${esc(service.title || 'Service')}</strong>
          ${Number(service.from) > 0 ? `<span>from ${esc(rate?.currency || 'USD')} ${esc(service.from)}</span>` : ''}
        </div>`
      )
      .join('');
  }
  const line = rateLine(rate);
  if (!line) return '';
  return `<div class="service"><strong>Custom project</strong><span>${line}</span></div>`;
}

function educationCards(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .slice(0, 6)
    .map((item) => {
      const period = `${item.start || ''}${item.start && item.end ? ' – ' : ''}${item.end || ''}`;
      return `<div class="exp"><div class="exp-dot"></div><div class="exp-body">
        <strong>${esc(item.school || '')}</strong>
        ${item.degree ? `<span class="exp-company">${esc(item.degree)}</span>` : ''}
        ${period ? `<span class="exp-when">${esc(period)}</span>` : ''}
      </div></div>`;
    })
    .join('');
}

function certCards(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .slice(0, 8)
    .map(
      (item) => `<div class="cert">
        <strong>${esc(item.name || '')}</strong>
        <span>${esc(item.issuer || '')}${item.year ? ` · ${esc(item.year)}` : ''}</span>
      </div>`
    )
    .join('');
}

function faqCards(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .slice(0, 8)
    .map(
      (item) => `<details class="faq">
        <summary>${esc(item.question || '')}</summary>
        <p>${esc(item.answer || '')}</p>
      </details>`
    )
    .join('');
}

function experienceItems(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .slice(0, 8)
    .map((item) => {
      const period = `${item.start || ''}${item.start && item.end ? ' – ' : ''}${item.end || (item.start ? 'Present' : '')}`;
      return `<div class="exp">
        <div class="exp-dot"></div>
        <div class="exp-body">
          <strong>${esc(item.role || '')}</strong>
          ${item.company ? `<span class="exp-company">${esc(item.company)}</span>` : ''}
          ${period ? `<span class="exp-when">${esc(period)}</span>` : ''}
          ${item.summary ? `<p>${esc(item.summary)}</p>` : ''}
        </div>
      </div>`;
    })
    .join('');
}

function caseCards(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .slice(0, 6)
    .map((item, index) => {
      const tags = String(item.tags || '')
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 5)
        .map((tag) => `<span class="chip">${esc(tag)}</span>`)
        .join('');
      const image = item.imageUrl
        ? `<div class="case-media"><img src="${esc(item.imageUrl)}" alt="${esc(item.title || 'Case study')}" loading="lazy"></div>`
        : '';
      const link = safeHttpUrl(item.url)
        ? `<a class="case-link" href="${esc(safeHttpUrl(item.url))}" target="_blank" rel="noopener nofollow">View project →</a>`
        : '';
      const files = caseFileLinks(item.files);
      return `<article class="case ${index % 2 === 1 ? 'reverse' : ''}">
        <div class="case-body">
          <div class="case-kicker">${esc(item.client || 'Case study')}</div>
          <h3>${esc(item.title || 'Project')}</h3>
          ${item.problem ? `<p><strong>Problem:</strong> ${esc(item.problem)}</p>` : ''}
          ${item.result ? `<p><strong>Result:</strong> ${esc(item.result)}</p>` : ''}
          ${tags ? `<div class="chips">${tags}</div>` : ''}
          ${files}
          ${link}
        </div>
        ${image}
      </article>`;
    })
    .join('');
}

function reviewCards(reviews) {  if (!Array.isArray(reviews) || reviews.length === 0) return '';
  return reviews
    .map((review) => {
      const stars = '★'.repeat(Math.max(1, Math.min(5, Number(review.rating) || 5)));
      return `<figure class="review">
        <div class="stars">${stars}</div>
        ${review.comment ? `<blockquote>${esc(review.comment)}</blockquote>` : ''}
        <figcaption>— ${esc(review.name || 'Client')}</figcaption>
      </figure>`;
    })
    .join('');
}

function nextAvailability(days) {
  if (!Array.isArray(days) || days.length === 0) return '';
  const first = days[0];
  const slot = first.slots[0];
  if (!slot) return '';
  const time = String(slot.start || '').slice(0, 5);
  const end = String(slot.end || '').slice(0, 5);
  return `<div class="next-open"><span class="dot"></span> Next open: <strong>${esc(
    first.label
  )}</strong>, ${esc(time)}–${esc(end)}</div>`;
}

export function renderProfilePage({
  profile,
  username,
  days,
  reviews,
  origin,
  hostUid = '',
  buyer = null,
  csrf = '',
}) {
  const p = profile || {};
  const name = p.displayName || 'Freelancer';
  const headline = p.headline || 'Freelancer on Livocal';
  const ratingCount = Number(p.ratingCount || 0);
  const ratingAvg = Number(p.ratingAvg || 0);
  const verified = p.published === true && ratingCount > 0;
  const rate = rateLine(p.rate);
  const skills = (Array.isArray(p.skills) ? p.skills : [])
    .slice(0, 12)
    .map((skill) => `<span class="chip">${esc(skill)}</span>`)
    .join('');
  const languages = (Array.isArray(p.languages) ? p.languages : [])
    .map(
      (lang) =>
        `<span class="chip">${esc(lang.code || lang)}${lang.level ? ` · ${esc(lang.level)}` : ''}</span>`
    )
    .join('');
  const services = serviceCards(p.services, p.rate);
  const work = portfolioCards(p.portfolio);
  const cases = caseCards(p.caseStudies);
  const experience = experienceItems(p.experience);
  const education = educationCards(p.education);
  const certifications = certCards(p.certifications);
  const faqs = faqCards(p.faq);
  const accentHex =
    {
      emerald: '#34d399',
      blue: '#60a5fa',
      violet: '#a78bfa',
      amber: '#fbbf24',
      rose: '#fb7185',
    }[p.accentColor] || '#34d399';
  const reviewList = reviewCards(reviews);
  const availability = nextAvailability(days);
  const bookingUrl = `/book/${encodeURIComponent(username)}`;
  const callUrl = `/call/${encodeURIComponent(username)}`;
  const messageUrl = `/m/${encodeURIComponent(username)}`;
  const cvUrl = `/cv/${encodeURIComponent(username)}`;
  const languageCount = (Array.isArray(p.languages) ? p.languages : []).length;
  const ratingSummaryHtml = ratingCount > 0
    ? `<div class="rating-summary">
         <div class="rating-big">${ratingAvg.toFixed(1)}</div>
         <div>
           <div class="rating-stars">${'★'.repeat(Math.max(1, Math.min(5, Math.round(ratingAvg))))}</div>
           <div class="rating-count">${ratingCount} review${ratingCount === 1 ? '' : 's'}</div>
         </div>
       </div>`
    : '';
  const avatar = p.avatarUrl
    ? `<img class="avatar" src="${esc(p.avatarUrl)}" alt="${esc(name)}">`
    : `<div class="avatar avatar-fallback">${esc(initial(name))}</div>`;

  const responsePill = p.responseTime
    ? `<span class="pill neutral">⏱ ${esc(p.responseTime)}</span>`
    : '';

  const stats = [
    [p.projectsDone, 'projects'],
    [p.yearsExperience, 'years'],
    [p.clientsCount, 'clients'],
  ]
    .filter((row) => Number(row[0]) > 0)
    .map(
      (row) =>
        `<div class="stat"><strong>${esc(row[0])}+</strong><span>${row[1]}</span></div>`
    )
    .join('');

  const github = safeHttpUrl(p.githubUrl);
  const linkedin = safeHttpUrl(p.linkedinUrl);
  const website = safeHttpUrl(p.websiteUrl);
  const cv = safeHttpUrl(p.cvUrl);
  const cover = safeHttpUrl(p.coverUrl);

  const socials = [
    github
      ? `<a class="social" href="${esc(github)}" target="_blank" rel="noopener nofollow">GitHub</a>`
      : '',
    linkedin
      ? `<a class="social" href="${esc(linkedin)}" target="_blank" rel="noopener nofollow">LinkedIn</a>`
      : '',
    website
      ? `<a class="social" href="${esc(website)}" target="_blank" rel="noopener nofollow">Website</a>`
      : '',
    cv
      ? `<a class="social social-cv" href="${esc(cv)}" target="_blank" rel="noopener nofollow">Download CV</a>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  const availablePill = availability
    ? '<span class="pill available">● Available</span>'
    : '';
  const saveBlock = buyer
    ? `<form method="POST" action="/buyer/saved" class="inline-save">
         <input type="hidden" name="csrf" value="${esc(csrf)}">
         <input type="hidden" name="hostUid" value="${esc(hostUid || profile.id || '')}">
         <input type="hidden" name="slug" value="${esc(username)}">
         <input type="hidden" name="action" value="save">
         <input type="hidden" name="redirect" value="/u/${esc(username)}">
         <button class="btn btn-ghost" type="submit">Save to my list</button>
       </form>`
    : `<a class="btn btn-ghost" href="/buyer/login?next=${encodeURIComponent(
        `/u/${username}`
      )}">Save to my list</a>`;
  const heroStyle = cover
    ? ` style="background-image:linear-gradient(rgba(4,7,13,.82),rgba(4,7,13,.48)),url('${esc(
        encodeURI(cover).replace(/'/g, '%27')
      )}');background-size:cover;background-position:center;"`
    : '';

  const section = (kicker, title, body) =>
    body
      ? `<section class="card section-card">
           <span class="section-kicker">${kicker}</span>
           <h2>${title}</h2>
           ${body}
         </section>`
      : '';

  const sections = {
    about: section('Introduction', 'About', p.bio ? `<p>${esc(p.bio)}</p>` : ''),
    experience: section(
      'Career',
      'Experience',
      experience ? `<div class="timeline">${experience}</div>` : ''
    ),
    services: section(
      'What I offer',
      'Services',
      services ? `<div class="services">${services}</div>` : ''
    ),
    work: section(
      'Selected work',
      'Work',
      work ? `<div class="work-grid">${work}</div>` : ''
    ),
    cases: section(
      'Results',
      'Case studies',
      cases ? `<div class="cases">${cases}</div>` : ''
    ),
    skills: section(
      'Toolbox',
      'Skills',
      skills ? `<div class="chips">${skills}</div>` : ''
    ),
    education: section(
      'Background',
      'Education',
      education ? `<div class="timeline">${education}</div>` : ''
    ),
    certifications: section(
      'Credentials',
      'Certifications',
      certifications ? `<div class="certs">${certifications}</div>` : ''
    ),
    reviews: section(
      'Client feedback',
      'Reviews',
      reviewList
        ? `<div class="reviews-wrap">${ratingSummaryHtml}<div class="reviews">${reviewList}</div></div>`
        : ''
    ),
    faq: section(
      'Good to know',
      'FAQ',
      faqs ? `<div class="faqs">${faqs}</div>` : ''
    ),
  };
  const defaultOrder = [
    'about', 'experience', 'services', 'work', 'cases', 'skills',
    'education', 'certifications', 'reviews', 'faq',
  ];
  const order =
    Array.isArray(p.sectionOrder) && p.sectionOrder.length > 0
      ? p.sectionOrder
      : defaultOrder;
  const sectionsHtml = order.map((key) => sections[key] || '').join('');

  const baseOrigin = origin || 'https://livocal.app';
  const profileUrl = `${baseOrigin}/u/${encodeURIComponent(username)}`;
  const reviewLd = (Array.isArray(reviews) ? reviews : [])
    .slice(0, 5)
    .map((review) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: review.name || 'Client' },
      reviewRating: {
        '@type': 'Rating',
        ratingValue: Number(review.rating) || 5,
        bestRating: 5,
      },
      reviewBody: review.comment || undefined,
    }));

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    mainEntity: {
      '@type': 'Person',
      name,
      jobTitle: p.headline || undefined,
      description: p.bio || undefined,
      image: safeHttpUrl(p.avatarUrl || p.coverUrl) || undefined,
      url: profileUrl,
      sameAs: [github, linkedin, website].filter(Boolean),
      knowsLanguage: (Array.isArray(p.languages) ? p.languages : []).map(
        (item) => item.code || item
      ),
      makesOffer: rate
        ? {
            '@type': 'Offer',
            priceCurrency: p.rate?.currency || 'USD',
            price: p.rate?.amount || undefined,
          }
        : undefined,
      aggregateRating:
        ratingCount > 0
          ? {
              '@type': 'AggregateRating',
              ratingValue: ratingAvg,
              reviewCount: ratingCount,
              bestRating: 5,
            }
          : undefined,
      review: reviewLd.length > 0 ? reviewLd : undefined,
    },
  };

  return `<!DOCTYPE html>
<html lang="en" data-theme="dark" style="--accent:${accentHex}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(name)} — ${esc(headline)}</title>
<meta name="description" content="${esc(p.bio || headline)}">
<link rel="canonical" href="${esc(origin || '')}/u/${esc(username)}">
<meta property="og:type" content="profile">
<meta property="og:title" content="${esc(name)} — ${esc(headline)}">
<meta property="og:description" content="${esc(p.bio || headline)}">
<meta property="og:url" content="${esc(origin || '')}/u/${esc(username)}">
<meta property="og:image" content="${esc(
    p.coverUrl || p.avatarUrl || `${origin || ''}/static/og-image.png`
  )}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(
    p.coverUrl || p.avatarUrl || `${origin || ''}/static/og-image.png`
  )}">
<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
<script>
  try {
    var saved = localStorage.getItem('livocal-theme');
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.setAttribute('data-theme', saved);
    }
  } catch (e) {}
</script>
<style>
  :root {
    --bg: #04070d; --card: #0b1422; --card-2: #0f1b2d; --text: #f2f6fb;
    --muted: #8fa0b6; --border: rgba(255,255,255,.08); --primary: var(--accent, #34d399);
    --primary-ink: #04120c; --shadow: 0 18px 50px rgba(0,0,0,.35);
  }
  html[data-theme="light"] {
    --bg: #f6f8fb; --card: #ffffff; --card-2: #f1f5f9; --text: #0b1220;
    --muted: #5b6b80; --border: rgba(11,18,32,.08); --primary: var(--accent, #0f9d76);
    --primary-ink: #ffffff; --shadow: 0 18px 50px rgba(15,40,70,.10);
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--bg); color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans Bengali', sans-serif;
    line-height: 1.6; -webkit-font-smoothing: antialiased;
  }
  a { color: var(--primary); }
  :focus-visible { outline: 2px solid var(--primary); outline-offset: 3px; border-radius: 4px; }
  .skip {
    position: absolute; left: -9999px; top: 8px; z-index: 99;
    padding: 8px 14px; border-radius: 10px;
    background: var(--primary); color: var(--primary-ink); font-weight: 700;
  }
  .skip:focus { left: 12px; }
  .wrap { max-width: 880px; margin: 0 auto; padding: 22px 18px 56px; }
  .topbar { display: flex; justify-content: flex-end; gap: 10px; }
  .theme-btn {
    border: 1px solid var(--border); background: var(--card); color: var(--text);
    border-radius: 999px; padding: 7px 14px; font-size: 12px; cursor: pointer;
  }
  .hero {
    margin-top: 14px; background: var(--card); border: 1px solid var(--border);
    border-radius: 24px; padding: 26px; box-shadow: var(--shadow);
    display: flex; gap: 22px; align-items: center;
  }
  .avatar {
    width: 96px; height: 96px; border-radius: 24px; object-fit: cover;
    border: 1px solid var(--border); flex: 0 0 auto;
  }
  .avatar-fallback {
    display: flex; align-items: center; justify-content: center;
    font-size: 38px; font-weight: 800; color: var(--primary-ink);
    background: linear-gradient(135deg, #34d399, #10b981);
  }
  h1 { font-size: 30px; margin: 0 0 4px; letter-spacing: -0.4px; }
  .headline { color: var(--muted); margin: 0; font-size: 14.5px; }
  .meta { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; align-items: center; }
  .pill {
    display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px;
    border-radius: 999px; font-size: 11px; font-weight: 700;
    color: var(--primary); background: rgba(52,211,153,.12);
    border: 1px solid rgba(52,211,153,.28);
  }
  .pill.neutral { color: var(--muted); background: var(--card-2); border-color: var(--border); }
  .cta-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; align-items: center; }
  .inline-save { display: inline; margin: 0; }
  .stats { display: flex; flex-wrap: wrap; gap: 18px; margin-top: 14px; }
  .stat { display: flex; flex-direction: column; }
  .stat strong { font-size: 18px; color: var(--text); letter-spacing: -0.3px; }
  .stat span { font-size: 10.5px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
  .social {
    display: inline-flex; align-items: center; padding: 9px 13px; border-radius: 10px;
    border: 1px solid var(--border); background: transparent; color: var(--text);
    font-size: 12px; font-weight: 700; text-decoration: none;
  }
  .social:hover { border-color: var(--primary); color: var(--primary); }
  .social-cv { background: var(--primary); color: var(--primary-ink); border-color: var(--primary); }
  .btn {
    display: inline-flex; align-items: center; justify-content: center;
    gap: 8px; padding: 12px 18px; border-radius: 12px; font-weight: 800;
    font-size: 13.5px; text-decoration: none; border: 1px solid transparent;
  }
  .btn-primary { background: var(--primary); color: var(--primary-ink); }
  .btn-ghost { border-color: var(--border); color: var(--text); background: var(--card-2); }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 18px; }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: 18px; padding: 18px; }
  .card h2 {
    font-size: 11px; letter-spacing: .09em; text-transform: uppercase;
    color: var(--muted); margin: 0 0 10px; font-weight: 800;
  }
  .card p { margin: 0; font-size: 13.5px; }
  .chips { display: flex; flex-wrap: wrap; gap: 7px; }
  .chip {
    padding: 5px 10px; border-radius: 999px; font-size: 12px;
    background: var(--card-2); border: 1px solid var(--border);
  }
  .rate { font-size: 26px; font-weight: 800; color: var(--primary); }
  .next-open { margin-top: 8px; font-size: 12px; color: var(--muted); }
  .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--primary); margin-right: 6px; }
  .services { display: grid; grid-template-columns: repeat(auto-fit,minmax(170px,1fr)); gap: 10px; }
  .service {
    padding: 12px; border-radius: 12px; background: var(--card-2);
    border: 1px solid var(--border); display: flex; flex-direction: column; gap: 3px;
  }
  .service span { font-size: 11.5px; color: var(--muted); }
  .work-grid { display: grid; grid-template-columns: repeat(auto-fit,minmax(200px,1fr)); gap: 12px; }
  .work-card {
    text-decoration: none; color: var(--text); border: 1px solid var(--border);
    border-radius: 14px; overflow: hidden; background: var(--card-2);
  }
  .work-thumb { height: 118px; overflow: hidden; }
  .work-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .thumb-fallback {
    height: 100%; display: flex; align-items: center; justify-content: center;
    font-size: 34px; font-weight: 800; color: var(--primary-ink);
    background: linear-gradient(135deg, hsl(var(--hue) 70% 62%), hsl(calc(var(--hue) + 40) 70% 45%));
  }
  .work-body { padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; }
  .work-body strong { font-size: 13px; }
  .work-body span { font-size: 11px; color: var(--muted); }
  .certs { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit,minmax(180px,1fr)); }
  .cert { padding: 10px 12px; border-radius: 12px; background: var(--card-2); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 1px; }
  .cert strong { font-size: 12px; }
  .cert span { font-size: 10.5px; color: var(--muted); }
  .faqs { display: grid; gap: 8px; }
  .faq { border: 1px solid var(--border); border-radius: 12px; padding: 10px 12px; background: var(--card-2); }
  .faq summary { cursor: pointer; font-size: 12.5px; font-weight: 700; list-style: none; }
  .faq summary::-webkit-details-marker { display: none; }
  .faq p { margin: 6px 0 0; font-size: 12px; color: var(--muted); }
  .timeline { display: flex; flex-direction: column; gap: 12px; }
  .exp { display: flex; gap: 10px; }
  .exp-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--primary); margin-top: 5px; flex: 0 0 auto; box-shadow: 0 0 0 3px rgba(52,211,153,.15); }
  .exp-body { display: flex; flex-direction: column; gap: 1px; }
  .exp-body strong { font-size: 13px; }
  .exp-company { font-size: 11px; color: var(--muted); }
  .exp-when { font-size: 10.5px; color: var(--primary); font-weight: 700; }
  .exp-body p { margin: 2px 0 0; font-size: 11.5px; color: var(--muted); }
  .cases { display: flex; flex-direction: column; gap: 12px; }
  .case {
    display: grid; grid-template-columns: 1.2fr .8fr; gap: 14px;
    background: var(--card-2); border: 1px solid var(--border);
    border-radius: 14px; overflow: hidden;
  }
  .case.reverse { grid-template-columns: .8fr 1.2fr; }
  .case.reverse .case-body { order: 2; }
  .case.reverse .case-media { order: 1; }
  .case-body { padding: 14px; display: flex; flex-direction: column; gap: 6px; }
  .case-kicker { font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: var(--primary); font-weight: 800; }
  .case-body h3 { margin: 0; font-size: 16px; }
  .case-body p { margin: 0; font-size: 12px; color: var(--muted); }
  .case-body strong { color: var(--text); }
  .case-media { min-height: 130px; }
  .case-media img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .case-link { font-size: 12px; font-weight: 700; margin-top: 2px; }
  .case-files { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 11px; color: var(--muted); }
  .case-file { border-radius: 6px; padding: 2px 8px; background: var(--card-2); border: 1px solid var(--border); font-weight: 700; color: var(--text); text-decoration: none; }
  .case-file:hover { border-color: var(--primary); }
  .reviews { display: grid; gap: 10px; }
  .review { margin: 0; padding: 12px; border-radius: 12px; background: var(--card-2); border: 1px solid var(--border); }
  .review .stars { color: #fbbf24; font-size: 13px; letter-spacing: 1px; }
  .review blockquote { margin: 6px 0 4px; font-size: 12.5px; }
  .review figcaption { font-size: 11px; color: var(--muted); }
  footer { margin-top: 26px; text-align: center; color: var(--muted); font-size: 11.5px; }
  @media (max-width: 640px) {
    .hero { flex-direction: column; text-align: center; padding: 22px 18px; }
    .meta { justify-content: center; }
    .cta-row { justify-content: center; }
    .grid { grid-template-columns: 1fr; }
    .case, .case.reverse { grid-template-columns: 1fr; }
    .case.reverse .case-body { order: 1; }
    .case.reverse .case-media { order: 2; }
    h1 { font-size: 25px; }
  }
  /* Premium storefront */
  .topbar { align-items: center; justify-content: space-between; }
  .brand {
    font-size: 18px; font-weight: 800; letter-spacing: -0.4px;
    color: var(--text); text-decoration: none;
  }
  .brand em { color: var(--primary); font-style: normal; }
  .top-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
  .pill.available { background: rgba(52,211,153,.12); color: var(--primary); border-color: rgba(52,211,153,.35); }
  .hero {
    position: relative; overflow: hidden; min-height: 220px;
    background-color: var(--card); background-size: cover; background-position: center;
    border-radius: 26px; padding: 30px;
    border: 1px solid var(--border); box-shadow: var(--shadow);
  }
  .hero .avatar {
    width: 112px; height: 112px; border-radius: 28px;
    border: 2px solid var(--card); box-shadow: 0 12px 30px rgba(0,0,0,.28);
  }
  .hero-copy { flex: 1; min-width: 0; }
  .hero--cover h1, .hero--cover .headline { color: #fff; }
  .hero--cover .pill.neutral {
    color: #e8eef7; border-color: rgba(255,255,255,.22);
    background: rgba(255,255,255,.10);
  }
  .hero--cover .stats .stat strong { color: #fff; }
  .hero--cover .stats .stat span { color: rgba(255,255,255,.68); }
  .hero h1 { font-size: 36px; line-height: 1.08; letter-spacing: -0.8px; }
  .hero .headline { font-size: 15px; line-height: 1.45; }
  .cta-main, .cta-secondary { display: flex; flex-wrap: wrap; gap: 9px; align-items: center; }
  .cta-main { margin-top: 18px; }
  .cta-secondary { margin-top: 10px; }
  .cta-secondary .social { padding: 8px 11px; font-size: 11.5px; }
  .socials { display: flex; flex-wrap: wrap; gap: 7px; }
  .trust-bar {
    display: flex; flex-wrap: wrap; gap: 10px 22px; align-items: center;
    margin-top: 14px; padding: 12px 18px;
    background: var(--card); border: 1px solid var(--border);
    border-radius: 16px;
  }
  .trust-item { display: flex; align-items: baseline; gap: 6px; }
  .trust-item strong { font-size: 14px; color: var(--text); }
  .trust-item span { font-size: 10.5px; color: var(--muted); }
  .profile-grid {
    display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(280px, 1fr);
    gap: 18px; margin-top: 18px; align-items: start;
  }
  .profile-main { min-width: 0; }
  .profile-side { display: flex; flex-direction: column; gap: 14px; position: sticky; top: 16px; }
  .side-card { padding: 16px; }
  .side-card h2 { margin-bottom: 8px; }
  .side-card .rate { font-size: 30px; }
  .rate-note { margin-top: 4px; font-size: 11px; color: var(--muted); }
  .side-cta { display: flex; flex-direction: column; gap: 8px; background: linear-gradient(150deg, var(--card-2), var(--card)); }
  .side-cta strong { font-size: 14px; }
  .side-cta .btn { width: 100%; padding: 11px 12px; font-size: 12.5px; }
  .section-card { margin-top: 16px; padding: 20px; }
  .section-kicker {
    display: block; font-size: 10px; letter-spacing: .12em;
    text-transform: uppercase; color: var(--primary); font-weight: 800;
    margin-bottom: 4px;
  }
  .section-card h2 { font-size: 20px; font-weight: 800; letter-spacing: -0.3px; margin: 0 0 14px; color: var(--text); text-transform: none; }
  .section-card p { font-size: 13.5px; line-height: 1.7; }
  .reviews-wrap { display: grid; gap: 14px; }
  .rating-summary { display: flex; align-items: center; gap: 14px; padding: 14px; border-radius: 14px; background: var(--card-2); border: 1px solid var(--border); }
  .rating-big { font-size: 40px; font-weight: 800; color: var(--text); line-height: 1; }
  .rating-stars { color: #fbbf24; letter-spacing: 2px; font-size: 15px; }
  .rating-count { font-size: 11px; color: var(--muted); margin-top: 2px; }
  .muted { color: var(--muted); font-size: 12px; }
  .footer-cta { display: flex; flex-direction: column; gap: 3px; margin-bottom: 10px; }
  .footer-cta strong { color: var(--text); font-size: 15px; }
  .footer-cta span, .footer-note { font-size: 11.5px; color: var(--muted); }
  .mobile-cta { display: none; }
  @media (max-width: 900px) {
    .profile-grid { grid-template-columns: 1fr; }
    .profile-side { position: static; order: -1; }
  }
  @media (max-width: 640px) {
    .wrap { padding-bottom: 96px; }
    .brand { font-size: 16px; }
    .top-actions .pill.available { display: none; }
    .hero { padding: 22px 18px; min-height: 0; }
    .hero .avatar { width: 92px; height: 92px; border-radius: 24px; }
    .hero h1 { font-size: 27px; }
    .cta-main .btn, .cta-secondary .btn { flex: 1 1 auto; }
    .trust-bar { justify-content: center; }
    .mobile-cta {
      display: flex; gap: 9px; position: fixed; left: 12px; right: 12px; bottom: 12px;
      padding: 8px; background: var(--card); border: 1px solid var(--border);
      border-radius: 18px; box-shadow: var(--shadow); z-index: 20;
    }
    .mobile-cta .btn { flex: 1; padding: 11px 10px; font-size: 12.5px; }
  }
</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="wrap">
  <div class="topbar">
    <a class="brand" href="/">Li<em>vocal</em></a>
    <div class="top-actions">
      ${availablePill}
      <button class="theme-btn" id="themeToggle" type="button" aria-label="Toggle theme">◐ Theme</button>
      <button class="theme-btn" id="shareBtn" type="button" aria-label="Share profile">Share</button>
    </div>
  </div>

  <header class="hero${cover ? ' hero--cover' : ''}"${heroStyle}>
    ${avatar}
    <div class="hero-copy">
      <h1>${esc(name)}</h1>
      <p class="headline">${esc(headline)}</p>
      <div class="meta">
        ${verified ? '<span class="pill">✓ Verified</span>' : ''}
        ${ratingCount > 0 ? `<span class="pill neutral">★ ${ratingAvg.toFixed(1)} · ${ratingCount}</span>` : ''}
        ${languageCount > 0 ? `<span class="pill neutral">${languageCount} languages</span>` : ''}
        ${responsePill}
      </div>
      ${stats ? `<div class="stats">${stats}</div>` : ''}
      <div class="cta-main">
        <a class="btn btn-primary" href="${bookingUrl}">Book a call</a>
        <a class="btn btn-ghost" href="${callUrl}">Call in browser</a>
        <a class="btn btn-ghost" href="${messageUrl}">Message</a>
      </div>
      <div class="cta-secondary">
        ${saveBlock}
        ${socials}
      </div>
    </div>
  </header>

  <div class="trust-bar">
    ${
      ratingCount > 0
        ? `<div class="trust-item"><strong>★ ${ratingAvg.toFixed(1)}</strong><span>${ratingCount} reviews</span></div>`
        : ''
    }
    ${
      languageCount > 0
        ? `<div class="trust-item"><strong>${languageCount}</strong><span>languages</span></div>`
        : ''
    }
    ${
      Number(p.projectsDone) > 0
        ? `<div class="trust-item"><strong>${esc(p.projectsDone)}+</strong><span>projects</span></div>`
        : ''
    }
    ${responsePill ? `<div class="trust-item">${responsePill}</div>` : ''}
  </div>

  <div class="profile-grid">
    <main class="profile-main" id="main">
      ${sectionsHtml}
    </main>

    <aside class="profile-side">
      <section class="card side-card">
        <span class="section-kicker">Pricing</span>
        <div class="rate">${rate || 'Ask for a quote'}</div>
        <div class="rate-note">${rate ? 'Starting rate' : 'Custom quote'}</div>
      </section>

      <section class="card side-card">
        <span class="section-kicker">Availability</span>
        <h2>Next open</h2>
        ${availability || '<p class="muted">Message to schedule.</p>'}
      </section>

      <section class="card side-card">
        <span class="section-kicker">Languages</span>
        <div class="chips">${languages || '<span class="chip">English</span>'}</div>
      </section>

      <section class="card side-card">
        <span class="section-kicker">Links</span>
        <div class="socials">
          <a class="social" href="${cvUrl}">View CV</a>
          ${socials}
        </div>
      </section>

      <section class="card side-card side-cta">
        <strong>Work with ${esc(name)}</strong>
        <a class="btn btn-primary" href="${bookingUrl}">Book a call</a>
        <a class="btn btn-ghost" href="${callUrl}">Call in browser</a>
      </section>
    </aside>
  </div>

  <footer>
    <div class="footer-cta">
      <strong>Work with ${esc(name)}</strong>
      <span>Book a call or talk in the browser.</span>
    </div>
    <div class="footer-note">Powered by Livocal · live voice translation for freelancers</div>
  </footer>
</div>

<div class="mobile-cta">
  <a class="btn btn-primary" href="${bookingUrl}">Book a call</a>
  <a class="btn btn-ghost" href="${callUrl}">Call</a>
</div>
<script>
  document.getElementById('themeToggle').addEventListener('click', function () {
    var root = document.documentElement;
    var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('livocal-theme', next); } catch (e) {}
  });
  document.getElementById('shareBtn').addEventListener('click', async function () {
    var data = { title: ${JSON.stringify(name).replace(/</g, '\\u003c')}, text: ${JSON.stringify(headline).replace(/</g, '\\u003c')}, url: location.href };
    try {
      if (navigator.share) { await navigator.share(data); return; }
      await navigator.clipboard.writeText(location.href);
      this.textContent = 'Link copied';
    } catch (e) {}
  });
</script>
</body>
</html>`;
}



export function renderCvPage({ profile, username, origin }) {
  const p = profile || {};
  const name = p.displayName || 'Freelancer';
  const rate = rateLine(p.rate);
  const skills = (Array.isArray(p.skills) ? p.skills : [])
    .map((skill) => `<span class="chip">${esc(skill)}</span>`)
    .join('');
  const languages = (Array.isArray(p.languages) ? p.languages : [])
    .map((l) => `${l.code || l}${l.level ? ` (${l.level})` : ''}`)
    .join(' · ');

  const block = (title, body) =>
    body
      ? `<section><h2>${esc(title)}</h2>${body}</section>`
      : '';

  const experienceHtml = (Array.isArray(p.experience) ? p.experience : [])
    .map((item) => `<div class="row">
      <div>
        <div class="role">${esc(item.role || '')}</div>
        ${item.company ? `<div class="sub">${esc(item.company)}</div>` : ''}
        ${item.summary ? `<p>${esc(item.summary)}</p>` : ''}
      </div>
      <div class="when">${esc(item.start || '')}${item.start ? ' – ' : ''}${esc(item.end || (item.start ? 'Present' : ''))}</div>
    </div>`)
    .join('');

  const educationHtml = (Array.isArray(p.education) ? p.education : [])
    .map((item) => `<div class="row">
      <div>
        <div class="role">${esc(item.school || '')}</div>
        ${item.degree ? `<div class="sub">${esc(item.degree)}</div>` : ''}
      </div>
      <div class="when">${esc(item.start || '')}${item.start && item.end ? ' – ' : ''}${esc(item.end || '')}</div>
    </div>`)
    .join('');

  const certHtml = (Array.isArray(p.certifications) ? p.certifications : [])
    .map((item) => `<div class="row">
      <div>
        <div class="role">${esc(item.name || '')}</div>
        ${item.issuer ? `<div class="sub">${esc(item.issuer)}</div>` : ''}
      </div>
      <div class="when">${esc(item.year || '')}</div>
    </div>`)
    .join('');

  const workHtml = (Array.isArray(p.caseStudies) ? p.caseStudies : [])
    .map((item) => `<div class="row">
      <div>
        <div class="role">${esc(item.title || '')}</div>
        ${item.client ? `<div class="sub">${esc(item.client)}</div>` : ''}
        ${item.result ? `<p>${esc(item.result)}</p>` : ''}
        ${caseFileLinks(item.files)}
      </div>
    </div>`)
    .join('');

  const links = (Array.isArray(p.portfolio) ? p.portfolio : [])
    .map((item) => `<li>${esc(item.label || '')}${item.url ? ` — ${esc(item.url)}` : ''}</li>`)
    .join('');

  const contactLinks = [
    p.githubUrl ? `GitHub — ${esc(p.githubUrl)}` : '',
    p.linkedinUrl ? `LinkedIn — ${esc(p.linkedinUrl)}` : '',
    p.websiteUrl ? `Website — ${esc(p.websiteUrl)}` : '',
  ].filter(Boolean);

  const photo = p.avatarUrl
    ? `<img class="photo" src="${esc(p.avatarUrl)}" alt="${esc(name)}">`
    : `<div class="photo photo-fallback">${esc(initial(name))}</div>`;

  const metaLine = [
    esc(`livocal.app/u/${username}`),
    rate,
    p.responseTime
      ? esc(`Replies ${String(p.responseTime).toLowerCase()}`)
      : '',
  ]
    .filter(Boolean)
    .join(' <span class="dot">·</span> ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(name)} — CV</title>
<meta name="description" content="${esc(
    `${name} — ${p.headline || 'Freelancer'} · CV`
  )}">
<link rel="canonical" href="${esc(origin || '')}/cv/${esc(username)}">
<meta property="og:type" content="profile">
<meta property="og:title" content="${esc(name)} — CV">
<meta property="og:url" content="${esc(origin || '')}/cv/${esc(username)}">
<meta property="og:image" content="${esc(`${origin || ''}/static/og-image.png`)}">
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#eef2f7;color:#0b1220;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Bengali',sans-serif;line-height:1.55;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .sheet{max-width:820px;margin:28px auto;background:#fff;border-radius:16px;padding:46px 52px;box-shadow:0 18px 60px rgba(15,40,70,.14)}
  header{display:flex;justify-content:space-between;gap:24px;align-items:flex-start}
  h1{font-size:31px;margin:0;letter-spacing:-.6px;text-transform:uppercase;line-height:1.15}
  .headline{color:#0f9d76;font-weight:700;font-size:13px;margin:4px 0 0}
  .meta{color:#64748b;font-size:10.5px;margin-top:8px}
  .meta .dot{color:#cbd5e1}
  .rule{height:2px;background:#0f9d76;margin-top:18px}
  .photo{width:86px;height:86px;border-radius:12px;object-fit:cover;background:#e2e8f0;flex:none}
  .photo-fallback{display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:800;color:#0f9d76}
  section{margin-top:20px;break-inside:avoid}
  h2{font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;color:#0f9d76;font-weight:800;margin:0 0 4px;padding-bottom:4px;border-bottom:1px solid #e2e8f0}
  p{margin:0;font-size:12.5px;color:#334155;line-height:1.6}
  .chips{display:flex;flex-wrap:wrap;gap:5px}
  .chip{background:#ecfdf5;color:#0b1220;font-size:10.5px;font-weight:600;padding:3px 8px;border-radius:5px}
  .row{display:flex;justify-content:space-between;gap:16px;padding:7px 0;break-inside:avoid}
  .row+.row{border-top:1px solid #f1f5f9}
  .row .role{font-size:12.5px;font-weight:700;color:#0b1220}
  .row .sub{font-size:11px;color:#64748b;font-weight:600}
  .row .when{font-size:10.5px;color:#64748b;white-space:nowrap;font-variant-numeric:tabular-nums}
  .row p{font-size:11.5px;margin-top:3px;color:#475569}
  .case-files{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:5px;font-size:10.5px;color:#64748b}
  .case-file{background:#ecfdf5;color:#0b5f4a;border:1px solid #d1fae5;border-radius:5px;padding:2px 7px;text-decoration:none;font-weight:600}
  ul.links{margin:0;padding:0;list-style:none;font-size:11.5px}
  ul.links li{padding:2px 0;color:#334155;word-break:break-all}
  .actions{display:flex;gap:10px;margin-bottom:18px}
  .btn{border:0;background:#0f9d76;color:#fff;border-radius:10px;padding:10px 16px;font-weight:800;font-size:12.5px;cursor:pointer;text-decoration:none}
  footer{margin-top:26px;padding-top:10px;border-top:1px solid #e2e8f0;text-align:center;color:#94a3b8;font-size:10px}
  @page{size:A4;margin:14mm}
  @media(max-width:640px){.sheet{margin:10px;padding:24px;border-radius:12px}header{flex-direction:column-reverse}.photo{width:64px;height:64px}h1{font-size:24px}.actions{display:none}}
  @media print{body{background:#fff}.sheet{box-shadow:none;margin:0;border-radius:0;padding:0;max-width:none}.actions{display:none}section{margin-top:16px}}
</style>
</head>
<body>
<div class="sheet">
  <div class="actions">
    <button class="btn" onclick="window.print()">Print / Save PDF</button>
    <a class="btn" style="background:#0b1220" href="/u/${esc(username)}">View profile</a>
  </div>
  <header>
    <div>
      <h1>${esc(name)}</h1>
      ${p.headline ? `<p class="headline">${esc(p.headline)}</p>` : ''}
      <div class="meta">${metaLine}</div>
    </div>
    ${photo}
  </header>
  <div class="rule"></div>

  ${block('Summary', p.bio ? `<p>${esc(p.bio)}</p>` : '')}
  ${block('Core skills', skills ? `<div class="chips">${skills}</div>` : '')}
  ${block('Experience', experienceHtml)}
  ${block('Education', educationHtml)}
  ${block('Certifications', certHtml)}
  ${block('Selected work', workHtml)}
  ${block('Languages', languages ? `<p>${esc(languages)}</p>` : '')}
  ${block('Links', (contactLinks.length || links) ? `<ul class="links">${contactLinks.map((line) => `<li>${line}</li>`).join('')}${links}</ul>` : '')}

  <footer>Generated from Livocal · livocal.app/u/${esc(username)}</footer>
</div>
</body>
</html>`;
}