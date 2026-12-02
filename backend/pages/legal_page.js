'use strict';

/**
 * Public account-deletion page.
 * Google Play requires an externally reachable URL where users can request
 * deletion of their account and data, even without the app installed.
 */
export function renderDeleteAccountPage({ origin, supportEmail, assetVersion = '' }) {
  const mail = supportEmail || 'support@livocal.app';
  const brandHref = `/site/brand.css${assetVersion ? `?v=${assetVersion}` : ''}`;
  const logoHref = `/site/logo.svg${assetVersion ? `?v=${assetVersion}` : ''}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Delete your Livocal account</title>
<meta name="description" content="How to delete your Livocal account and data, or request deletion by email.">
<link rel="canonical" href="${origin}/delete-account">
<meta name="theme-color" content="#04070d">
<link rel="stylesheet" href="${brandHref}">
</head>
<body class="pub legal-page">
<a class="skip" href="#main">Skip to content</a>
<div class="container" id="main">
  <div class="top-bar">
    <a class="pub-brand" href="${origin}" aria-label="Livocal">
      <img src="${logoHref}" alt="" width="30" height="30">
      <span>Li<em>vocal</em></span>
    </a>
    <span class="badge" style="margin:0">com.livocal.app</span>
  </div>

  <h1>Delete your Livocal account</h1>
  <p class="updated">This page explains how to delete your Livocal account and the data linked to it.</p>

  <h2>Delete from inside the app (fastest)</h2>
  <ol>
    <li>Open Livocal and go to <strong>Settings</strong>.</li>
    <li>Open <strong>Account</strong> → <strong>Delete account</strong>.</li>
    <li>Confirm the deletion prompt. Deletion starts immediately.</li>
  </ol>
  <p>If you cannot sign in, email us from the address or phone number linked to the account.</p>

  <h2>What is deleted</h2>
  <ul>
    <li>Profile, display name, photo, headline, skills and portfolio content</li>
    <li>Public freelancer profile, bookings, invoices, proposals, reviews and feedback</li>
    <li>Chats, contacts, status updates and call summaries stored for you</li>
    <li>Private chat attachments, status images, avatars and portfolio media you own</li>
    <li>Freelancer data: clients, invoices, proposals, bookings, time entries, reviews</li>
    <li>Wallet balance and payment settings</li>
    <li>Your Firebase Authentication record (the sign-in itself)</li>
  </ul>

  <h2>What is kept</h2>
  <ul>
    <li>Financial ledgers required for accounting and tax (call billing, transfers) — kept in anonymised form where the law allows.</li>
    <li>Abuse and safety reports, until the case is closed.</li>
    <li>A device fingerprint used only to prevent repeated free-trial abuse, not for advertising.</li>
  </ul>
  <p>Nothing else is retained, and retained records are never used for marketing.</p>

  <h2>Email request</h2>
  <p>Send a message to <a href="mailto:${mail}?subject=Delete%20my%20Livocal%20account">${mail}</a>
  with the subject “Delete my Livocal account” and the phone number you signed up with.
  We verify ownership and complete deletion within <strong>7 days</strong>.</p>

  <div class="card">
    <h2 style="margin-top:0;border:0;padding:0">বাংলায়</h2>
    <p>অ্যাপে <strong>Settings → Account → Delete account</strong> থেকে অ্যাকাউন্ট মুছে ফেলতে পারবেন।
    অ্যাপে ঢুকতে না পারলে উপরের ইমেইলে আপনার ফোন নম্বরসহ লিখুন — ৭ দিনের মধ্যে অ্যাকাউন্ট ও সব ডেটা মুছে ফেলা হবে।</p>
  </div>

  <footer>
    <a href="${origin}/pricing">Pricing</a> ·
    <a href="${origin}/privacy-policy">Privacy Policy</a> ·
    <a href="${origin}/terms-of-service">Terms of Service</a> ·
    <a href="${origin}">Livocal</a>
  </footer>
</div>
</body>
</html>`;
}
