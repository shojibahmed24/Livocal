/** Hosted public privacy and terms pages. */

export function renderPrivacyPage({ origin, assetVersion = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Livocal - Privacy Policy | গোপনীয়তা নীতি</title>
  <meta name="description" content="How Livocal collects, uses and protects your data, including private calls, chat media and account deletion.">
  <meta name="theme-color" content="#04070d">
  <link rel="canonical" href="${origin}/privacy-policy">
  <link rel="stylesheet" href="/site/brand.css?v=${assetVersion}">
</head>
<body class="pub legal-page">
<a class="skip" href="#main">Skip to content</a>
  <main class="container" id="main">
    <div class="top-bar">
      <a class="pub-brand" href="/" aria-label="Livocal">
        <img src="/site/logo.svg?v=${assetVersion}" alt="" width="30" height="30">
        <span>Li<em>vocal</em></span>
      </a>
      <div class="badge" style="margin:0">Privacy Policy</div>
      <div class="lang-switch">
        <button id="btn-en" class="lang-btn active" type="button" aria-pressed="true" data-set-lang="en">English</button>
        <button id="btn-bn" class="lang-btn" type="button" aria-pressed="false" data-set-lang="bn">বাংলা</button>
      </div>
    </div>

    <!-- English Content -->
    <div id="content-en">
      <h1>Livocal Privacy Policy</h1>
      <div class="updated">Last updated: December 2026 | Effective immediately</div>

      <p>Welcome to <strong>Livocal</strong> ("we", "our", or "the App"). We are committed to safeguarding your privacy and ensuring your communications remain secure, private, and confidential.</p>

      <h2>1. Ephemeral Real-Time Voice Translation</h2>
      <div class="card">
        <p><strong>Strict Ephemeral Processing:</strong> During live cross-lingual calls, spoken audio is streamed ephemerally in-memory through our secure gateway. Voice-to-voice translation is performed by the third-party AI speech translation provider configured by Livocal for the call — currently <strong>Google Gemini 4 Live Translate</strong>, <strong>Palabra.ai</strong> or <strong>Soniox.ai</strong>. All three process audio in real time and do not store or train on it. Text translation and AI summaries are currently processed by Google Gemini.</p>
        <ul>
          <li>Audio frames are processed entirely in volatile RAM and are <strong>never written to persistent disk storage</strong>.</li>
          <li>Livocal does <strong>not</strong> use voice data for AI model training or profiling; upstream processing is governed by the active provider's API terms (Google Gemini, Palabra.ai or Soniox.ai), and all process audio in real time without storing or training on it.</li>
          <li>When both participants speak the same language, the AI interpreter is automatically bypassed for 100% direct peer-to-peer WebRTC audio.</li>
          <li><strong>Temporary transcripts:</strong> Live captions/transcripts (the text of spoken content) may be stored for up to 24 hours so participants can follow the call; audio itself is never stored. Call summaries are saved only when a participant chooses.</li>
        </ul>
      </div>

      <h2>2. Information We Collect and Process</h2>
      <ul>
        <li><strong>Account Credentials:</strong> Your verified phone number, processed via Firebase Authentication for secure SMS OTP verification at registration and password reset; everyday sign-in uses your password.</li>
        <li><strong>Profile Information:</strong> Optional display name, about text, avatar, cover and portfolio media. Profile text is stored in Cloud Firestore; public profile/portfolio images are stored in Cloudinary. The spoken language you choose for live call translation is stored on your user profile.</li>
        <li><strong>Contacts (Hashed Matching):</strong> When you look up friends on Livocal, phone numbers are normalized and hashed with SHA-256 on your device before matching; raw address-book entries are never uploaded. We do <em>not</em> store or sell your personal address book.</li>
        <li><strong>Messages & Media:</strong> Chat messages are scoped to the chat participants. Chat photos, voice notes and documents are stored in a private Supabase bucket and are streamed only to the two participants after authentication. Public profile/portfolio media is public by design.</li>
        <li><strong>Ephemeral Status Updates:</strong> Status stories and their media are stored in a private Supabase bucket, served only to the author and the selected audience, and automatically purged by a server-side sweeper after 24 hours.</li>
        <li><strong>Diagnostics:</strong> Release builds use Firebase Crashlytics for crash reports and Firebase Analytics for product-usage events (no advertising ID and no cross-app tracking). Debug builds keep collection disabled.</li>
      </ul>

      <h2>3. Device Permissions & Purpose</h2>
      <ul>
        <li><strong>Microphone:</strong> Required to capture voice for live calls and audio voice notes.</li>
        <li><strong>Camera & Photo Library:</strong> Required for capturing and sharing photos, videos, and updating your profile picture.</li>
        <li><strong>Contacts:</strong> Optional permission used solely to identify which of your contacts are already registered on Livocal.</li>
        <li><strong>Notifications:</strong> Required to alert you of incoming voice calls and chat messages when the app is in the background or device is locked.</li>
      </ul>

      <h2>4. Security Standards</h2>
      <p>All network traffic between Livocal and backend services is encrypted using <strong>TLS</strong>. Peer-to-peer audio streams use <strong>DTLS-SRTP</strong> encryption. App security PINs are protected using hardware-backed keychains (Android Keystore / iOS Keychain) and stored only as salted hashes.</p>
      <h2>5. Service Providers</h2>
      <ul>
        <li><strong>Google Gemini / Google Cloud</strong> — voice-to-voice translation (Gemini 4 Live Translate) when selected, text translation and AI summaries.</li>
        <li><strong>Palabra.ai</strong> — voice-to-voice translation when selected as the active live translation provider.</li>
        <li><strong>Soniox.ai</strong> — voice-to-voice translation when selected as the active live translation provider.</li>
        <li><strong>Cloudinary</strong> — public profile and portfolio media.</li>
        <li><strong>Supabase</strong> — private chat, status and voice-note storage.</li>
        <li><strong>Firebase / Google Cloud</strong> — authentication, Firestore, push notifications, and release crash diagnostics/analytics (no advertising ID, no cross-app tracking).</li>
        <li><strong>Render</strong> — relay and website hosting; <strong>Resend</strong> — transactional email.</li>
      </ul>

      <h2>6. Data Deletion and Account Removal</h2>
      <p>You have full ownership of your data. You may delete individual messages, clear chat histories, or permanently delete your account at any time via <strong>Settings &gt; Account &gt; Delete my account</strong>. Account deletion erases your profile, your inbox, attachments you own (including private chat files and public profile/portfolio media), freelancer profile, bookings, invoices, proposals, reviews and feedback, and your authentication record. Copies of messages already delivered to another user's inbox remain with that recipient, as with any messaging service.</p>

      <h2>7. Contact Us</h2>
      <p>If you have any questions or privacy inquiries regarding Livocal, please contact our support team at:</p>
      <p><strong>Email:</strong> <a href="mailto:support@livocal.app">support@livocal.app</a></p>
      <p>Livocal is operated from Bangladesh. This policy is governed by the laws of Bangladesh without limiting mandatory consumer or privacy rights available where you live.</p>
    </div>

    <!-- Bengali Content -->
    <div id="content-bn" style="display: none;">
      <h1>Livocal গোপনীয়তা নীতি</h1>
      <div class="updated">সর্বশেষ আপডেট: ডিসেম্বর ২০২৬ | অবিলম্বে কার্যকর</div>

      <p><strong>Livocal</strong> ("আমরা", "আমাদের", বা "অ্যাপ") এ আপনাকে স্বাগতম। আমরা আপনার ব্যক্তিগত তথ্যের গোপনীয়তা রক্ষা করতে এবং আপনার প্রতিটি যোগাযোগ সম্পূর্ণরূপে সুরক্ষিত, ব্যক্তিগত এবং গোপনীয় রাখতে প্রতিশ্রুতিবদ্ধ।</p>

      <h2>১. ক্ষণস্থায়ী লাইভ ভয়েস অনুবাদ</h2>
      <div class="card">
        <p><strong>সম্পূর্ণ ক্ষণস্থায়ী প্রসেসিং:</strong> লাইভ দ্বিভাষিক কলের সময়, ব্যবহারকারীর কথ্য অডিও শুধুমাত্র ক্ষণস্থায়ী সুরক্ষিত র‍্যামে (RAM) প্রক্রিয়া করা হয়। ভয়েস-টু-ভয়েস অনুবাদ Livocal-এর কনফিগার করা তৃতীয় পক্ষের AI স্পিচ অনুবাদ প্রোভাইডার (বর্তমানে Google Gemini 4 Live Translate, Palabra.ai অথবা Soniox.ai) করে। তিনটিই রিয়েল টাইমে অডিও প্রক্রিয়া করে এবং তা সংরক্ষণ বা প্রশিক্ষণে ব্যবহার করে না। টেক্সট অনুবাদ ও AI সারাংশ বর্তমানে Google Gemini দ্বারা প্রক্রিয়া করা হয়।</p>
        <ul>
          <li>কথোপকথনের অডিও ফ্রেম কখনোই <strong>কোনো স্থায়ী ডিস্ক স্টোরেজে সংরক্ষণ বা রেকর্ড করা হয় না</strong>।</li>
          <li>Livocal আপনার ভয়েস ডেটা <strong>এআই মডেল প্রশিক্ষণ বা প্রোফাইলিং-এ ব্যবহার করে না</strong>; আপনার কথা সক্রিয় প্রোভাইডারের (Google Gemini, Palabra.ai বা Soniox.ai) API শর্তাবলী অনুযায়ী প্রক্রিয়া হয়, এবং প্রতিটিই রিয়েল টাইমে অডিও প্রক্রিয়া করে ও তা সংরক্ষণ বা প্রশিক্ষণে ব্যবহার করে না।</li>
          <li>কলের উভয় পক্ষ একই ভাষায় কথা বললে, এআই অনুবাদক স্বয়ংক্রিয়ভাবে বাইপাস হয়ে ১০০% সরাসরি P2P WebRTC সংযোগে চলে।</li>
          <li><strong>সাময়িক ট্রান্সক্রিপ্ট:</strong> লাইভ ক্যাপশন/ট্রান্সক্রিপ্ট (বলা কথার টেক্সট) সর্বোচ্চ ২৪ ঘণ্টা সংরক্ষিত থাকতে পারে, যাতে অংশগ্রহণকারীরা কল অনুসরণ করতে পারেন; অডিও কখনো সংরক্ষিত হয় না। কল সারাংশ শুধু অংশগ্রহণকারী চাইলে সংরক্ষিত হয়।</li>
        </ul>
      </div>

      <h2>২. যে সকল তথ্য আমরা সংগ্রহ ও প্রক্রিয়া করি</h2>
      <ul>
        <li><strong>অ্যাকাউন্ট প্রমাণীকরণ:</strong> আপনার যাচাইকৃত ফোন নম্বর, যা Firebase Authentication-এর মাধ্যমে নিবন্ধন ও পাসওয়ার্ড রিসেটে SMS OTP যাচাইয়ের জন্য ব্যবহৃত হয়; প্রতিদিনের লগইনে পাসওয়ার্ড ব্যবহৃত হয়।</li>
        <li><strong>প্রোফাইল তথ্য:</strong> আপনার ডিসপ্লে নাম, স্ট্যাটাস বায়ো, প্রোফাইল ছবি, কভার ও পোর্টফোলিও মিডিয়া। প্রোফাইল টেক্সট Cloud Firestore-এ এবং পাবলিক প্রোফাইল/পোর্টফোলিও ছবি Cloudinary-তে সংরক্ষিত থাকে। লাইভ কল অনুবাদের জন্য নির্বাচিত কথ্য ভাষা আপনার user profile-এ সংরক্ষিত থাকে।</li>
        <li><strong>কন্টাক্ট তালিকা (হ্যাশড ম্যাচিং):</strong> বন্ধুদের খুঁজে পেতে ফোন নম্বর আপনার ডিভাইসেই SHA-256 হ্যাশ করে নিরাপদ সার্ভার এন্ডপয়েন্টে পাঠানো হয়; কাঁচা অ্যাড্রেস বুক কখনো আপলোড হয় না। আপনার সম্পূর্ণ অ্যাড্রেস বুক সংরক্ষণ বা কারো কাছে বিক্রি করা হয় না।</li>
        <li><strong>মেসেজ ও মিডিয়া:</strong> চ্যাট মেসেজ শুধুমাত্র চ্যাট অংশগ্রহণকারীদের মধ্যেই সীমাবদ্ধ। চ্যাটের ছবি, ভয়েস নোট ও ডকুমেন্ট প্রাইভেট Supabase বাকেটে থাকে এবং শুধু দুই অংশগ্রহণকারী authentication-এর পর দেখতে পারেন। পাবলিক প্রোফাইল/পোর্টফোলিও মিডিয়া স্বাভাবিকভাবেই পাবলিক।</li>
        <li><strong>২৪-ঘণ্টার স্ট্যাটাস:</strong> স্ট্যাটাস পোস্ট এবং তার Supabase ছবি সার্ভার-সাইড sweeper দ্বারা ২৪ ঘণ্টা পর স্থায়ীভাবে মুছে ফেলা হয়।</li>
      </ul>

      <h2>৩. ডিভাইসের অনুমতিসমূহ ও ব্যবহারের উদ্দেশ্য</h2>
      <ul>
        <li><strong>মাইক্রোফোন:</strong> লাইভ ভয়েস কল এবং অডিও ভয়েস নোট রেকর্ডিংয়ের জন্য প্রয়োজন।</li>
        <li><strong>ক্যামেরা ও গ্যালারি:</strong> ছবি তোলা, ভিডিও পাঠানো এবং প্রোফাইল ছবি পরিবর্তনের জন্য প্রয়োজন।</li>
        <li><strong>কন্টাক্টস:</strong> আপনার পরিচিতদের মধ্যে কারা Livocal ব্যবহার করছেন তা শনাক্ত করতে ঐচ্ছিক অনুমতি।</li>
        <li><strong>নোটিফিকেশন:</strong> অ্যাপ বন্ধ থাকলে বা স্ক্রিন লক থাকলে ইনকামিং কল ও বার্তার অ্যালার্ট প্রদানের জন্য প্রয়োজন।</li>
      </ul>

      <h2>৪. নিরাপত্তা মানদণ্ড</h2>
      <p>অ্যাপ এবং সার্ভারের মধ্যকার সমস্ত যোগাযোগ <strong>TLS</strong> দ্বারা এনক্রিপ্ট করা। সরাসরি অডিও স্ট্রিমগুলো <strong>DTLS-SRTP</strong> এনক্রিপশন ব্যবহার করে। অ্যাপ সিকিউরিটি পিন ডিভাইসের হার্ডওয়্যার-সমর্থিত Keystore/Keychain-এ শুধুমাত্র সল্টেড হ্যাশ হিসেবে সংরক্ষিত হয়।</p>

      <h2>৫. সেবা প্রদানকারী</h2>
      <ul>
        <li><strong>Google Gemini / Google Cloud</strong> — নির্বাচিত হলে ভয়েস-টু-ভয়েস অনুবাদ (Gemini 4 Live Translate), টেক্সট অনুবাদ ও এআই সারাংশ।</li>
        <li><strong>Palabra.ai</strong> — সক্রিয় লাইভ অনুবাদ প্রোভাইডার হিসেবে নির্বাচিত হলে ভয়েস-টু-ভয়েস অনুবাদ।</li>
        <li><strong>Soniox.ai</strong> — সক্রিয় লাইভ অনুবাদ প্রোভাইডার হিসেবে নির্বাচিত হলে ভয়েস-টু-ভয়েস অনুবাদ।</li>
        <li><strong>Cloudinary</strong> — পাবলিক প্রোফাইল ও পোর্টফোলিও মিডিয়া।</li>
        <li><strong>Supabase</strong> — প্রাইভেট চ্যাট, স্ট্যাটাস ও ভয়েস-নোট স্টোরেজ।</li>
        <li><strong>Firebase / Google Cloud</strong> — authentication, Firestore, পুশ নোটিফিকেশন এবং রিলিজ ক্র্যাশ ডায়াগনস্টিকস/অ্যানালিটিক্স (কোনো বিজ্ঞাপন আইডি বা ক্রস-অ্যাপ ট্র্যাকিং নেই)।</li>
        <li><strong>Render</strong> — রিলে ও ওয়েবসাইট হোস্টিং; <strong>Resend</strong> — ট্রানজ্যাকশনাল ইমেইল।</li>
      </ul>

      <h2>৬. অ্যাকাউন্ট ও ডেটা অপসারণ</h2>
      <p>আপনার তথ্যের সম্পূর্ণ নিয়ন্ত্রণ আপনার হাতে। আপনি যেকোনো সময় নির্দিষ্ট বার্তা মুছতে, চ্যাট হিস্ট্রি পরিষ্কার করতে বা <strong>Settings &gt; Account &gt; Delete my account</strong> থেকে আপনার অ্যাকাউন্ট স্থায়ীভাবে মুছে ফেলতে পারেন। অ্যাকাউন্ট মুছলে আপনার প্রোফাইল, ইনবক্স, আপনার মালিকানাধীন অ্যাটাচমেন্ট (প্রাইভেট চ্যাট ফাইল ও পাবলিক প্রোফাইল/পোর্টফোলিও মিডিয়া), ফ্রিল্যান্সার প্রোফাইল, বুকিং, ইনভয়েস, প্রপোজাল, রিভিউ, ফিডব্যাক এবং লগইন রেকর্ড মুছে যায়। অন্য ব্যবহারকারীর ইনবক্সে ইতিমধ্যে পৌঁছে যাওয়া বার্তার কপি তাদের কাছে থাকে।</p>

      <h2>৭. যোগাযোগ</h2>
      <p>গোপনীয়তা সংক্রান্ত যেকোনো জিজ্ঞাসা বা অনুরোধের জন্য আমাদের সাপোর্ট টিমের সাথে যোগাযোগ করুন:</p>
      <p><strong>ইমেইল:</strong> <a href="mailto:support@livocal.app">support@livocal.app</a></p>
      <p>Livocal বাংলাদেশ থেকে পরিচালিত হয়। এই নীতিটি বাংলাদেশের আইন অনুযায়ী প্রযোজ্য, তবে আপনার বসবাসের দেশের বাধ্যতামূলক ভোক্তা বা গোপনীয়তা অধিকার সীমিত করে না।</p>
    </div>

    <footer>
      &copy; 2026 Livocal. All rights reserved. সুরক্ষিত বৈশ্বিক যোগাযোগের জন্য নিবেদিত।
      · <a href="/pricing">Pricing</a>
      · <a href="/terms-of-service">Terms</a>
      · <a href="/delete-account">Delete account</a>
    </footer>
  </main>

  <script src="/site/legal.js?v=${assetVersion}" defer></script>
</body>
</html>`;
}

export function renderTermsPage({ assetVersion = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Livocal - Terms of Service | সেবার শর্তাবলী</title>
  <link rel="stylesheet" href="/site/brand.css?v=${assetVersion}">
</head>
<body class="pub legal-page">
  <header class="legal-head">
    <a class="pub-brand" href="/" aria-label="Livocal">
      <img src="/site/logo.svg?v=${assetVersion}" alt="" width="30" height="30">
      <span>Li<em>vocal</em></span>
    </a>
    <h1 style="margin-top:20px">Terms of Service</h1>
    <div class="sub">Livocal · Last updated: 25 November 2026</div>
  </header>
  <main id="main">
    <section>
      <h2>1. Acceptance</h2>
      <p>By creating an account or using Livocal you agree to these terms. If you do not agree, please do not use the app.</p>
    </section>
    <section>
      <h2>2. What Livocal does</h2>
      <p>Livocal provides messaging, voice calls and real-time AI speech translation. Translation is generated automatically by third-party AI models and may contain mistakes, especially with names, numbers, accents and technical terms. Always confirm critical information yourself.</p>
    </section>
    <section>
      <h2>3. Accounts</h2>
      <ul>
        <li>You must be at least 13 years old (or the minimum age in your country).</li>
        <li>Keep your phone number and verification codes private.</li>
        <li>You are responsible for activity on your account.</li>
      </ul>
    </section>
    <section>
      <h2>4. Acceptable use</h2>
      <ul>
        <li>No harassment, threats, hate speech, or illegal content.</li>
        <li>No impersonation, spam, or automated abuse of the service.</li>
        <li>No attempts to bypass usage limits, billing or security controls.</li>
      </ul>
      <p>We may suspend accounts that break these rules.</p>
    </section>
    <section>
      <h2>5. Translation minutes and payments</h2>
      <p>Translated calls use prepaid minutes. Free trial minutes and premium minutes are shown in the app. Purchases may be completed through Google Play Billing where available, or through the manual bKash, Nagad, Binance Pay or USDT gateways shown in the app. Manual payments are verified by our team before minutes are credited.</p>
      <p>Google Play purchases follow Google Play's refund policy. For manual payments, unused minutes may be refunded within 7 days of purchase by contacting support; blockchain network fees are non-refundable. Purchased minutes can be transferred to other Livocal users through the in-app P2P transfer feature where available. Paid minutes do not expire unless stated at purchase; promotional and trial minutes expire as shown in the app.</p>
      <p><strong>No escrow:</strong> Livocal is not a party to agreements between freelancers and clients and does not hold client funds in escrow. Payments made directly between users are at their own risk. Use the in-app report and support tools if a dispute arises.</p>
      <p><strong>Crypto notice:</strong> USDT/Binance Pay availability depends on your local law and the policies of your wallet or exchange. You are responsible for confirming that crypto payments are lawful where you live.</p>
    </section>
    <section>
      <h2>6. Privacy</h2>
      <p>How we handle data is described in our <a href="/privacy-policy">Privacy Policy</a>, which forms part of these terms.</p>
    </section>
    <section>
      <h2>7. Availability</h2>
      <p>The service depends on network connectivity and third-party providers. We may change, suspend or discontinue features, and we do not guarantee uninterrupted availability.</p>
    </section>
    <section>
      <h2>8. Limitation of liability</h2>
      <p>To the extent permitted by law, Livocal is not liable for indirect or consequential losses, or for decisions made based on machine translation output.</p>
    </section>
    <section>
      <h2>9. Termination</h2>
      <p>You may delete your account at any time from Settings → Account. We may terminate accounts that violate these terms.</p>
    </section>
    <section>
      <h2>10. Contact</h2>
      <p>Questions about these terms: <a href="mailto:support@livocal.app">support@livocal.app</a>. Livocal is operated from Bangladesh and these terms are governed by the laws of Bangladesh, without limiting mandatory consumer rights where you live.</p>
    </section>
  </main>
  <footer>
    © 2026 Livocal. All rights reserved.
    · <a href="/pricing">Pricing</a>
    · <a href="/privacy-policy">Privacy</a>
    · <a href="/delete-account">Delete account</a>
  </footer>
</body>
</html>`;
}
