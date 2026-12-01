/** Localized copy for transactional email. Keep the layout in English-neutral
 *  markup; only the visible strings change. */

const EN = {
  dir: 'ltr',
  open: 'Open Livocal',
  footer: 'This is a transactional message about your Livocal activity.',
  labels: {
    time: 'Time (UTC)',
    amount: 'Amount',
    minutes: 'Minutes',
    method: 'Method',
    reference: 'Reference',
    host: 'Host',
  },
  booking: {
    request: {
      subject: 'Booking request received',
      title: 'Your booking request is in',
      intro: '{host} received your request. They will confirm it in the app.',
    },
    confirmed: {
      subject: 'Booking confirmed',
      title: 'Your booking is confirmed',
      intro: '{host} confirmed your booking.',
    },
    cancelled: {
      subject: 'Booking cancelled',
      title: 'Your booking was cancelled',
      intro: '{host} cancelled this booking.',
    },
    rescheduled: {
      subject: 'New booking time',
      title: 'Your booking time changed',
      intro: '{host} approved the new time.',
    },
    declined: {
      subject: 'Reschedule request declined',
      title: 'The new time was declined',
      intro: '{host} kept the original booking time.',
    },
  },
  support: {
    subject: 'Livocal support replied',
    title: 'Support replied',
    intro: 'There is a new reply about "{subject}".',
  },
  payment: {
    subject: 'Payment receipt',
    title: 'Payment approved',
    intro: 'Your payment was approved and your minutes were added.',
  },
  recharge: {
    subject: 'Recharge receipt',
    title: 'Minutes added',
    intro: 'Your wallet was recharged.',
  },
  trial: {
    subject: 'Free trial activated',
    title: 'Your free trial is active',
    intro: '20 trial minutes are active for 14 days.',
  },
  reminder: {
    subject: 'Booking reminder',
    title: 'Your booking is coming up',
    intro: 'Your booking with {host} starts soon.',
  },
};

const BN = {
  ...EN,
  open: 'Livocal খুলুন',
  footer: 'এটি আপনার Livocal কার্যকলাপ সম্পর্কিত একটি transactional বার্তা।',
  labels: {
    time: 'সময় (UTC)',
    amount: 'পরিমাণ',
    minutes: 'মিনিট',
    method: 'মাধ্যম',
    reference: 'রেফারেন্স',
    host: 'হোস্ট',
  },
  booking: {
    request: { subject: 'বুকিং অনুরোধ পাওয়া গেছে', title: 'আপনার বুকিং অনুরোধ জমা হয়েছে', intro: '{host} আপনার অনুরোধ পেয়েছেন। অ্যাপে কনফার্ম করবেন।' },
    confirmed: { subject: 'বুকিং কনফার্ম হয়েছে', title: 'আপনার বুকিং কনফার্ম হয়েছে', intro: '{host} আপনার বুকিং কনফার্ম করেছেন।' },
    cancelled: { subject: 'বুকিং বাতিল', title: 'আপনার বুকিং বাতিল হয়েছে', intro: '{host} এই বুকিং বাতিল করেছেন।' },
    rescheduled: { subject: 'নতুন বুকিং সময়', title: 'বুকিংয়ের সময় বদলেছে', intro: '{host} নতুন সময় অনুমোদন করেছেন।' },
    declined: { subject: 'সময় পরিবর্তন অনুমোদিত হয়নি', title: 'নতুন সময় গ্রহণ করা হয়নি', intro: '{host} আগের সময় রেখেছেন।' },
  },
  support: { subject: 'Livocal সাপোর্ট উত্তর দিয়েছে', title: 'সাপোর্ট উত্তর', intro: '"{subject}" সম্পর্কে নতুন উত্তর আছে।' },
  payment: { subject: 'পেমেন্ট রিসিপ্ট', title: 'পেমেন্ট অনুমোদিত', intro: 'আপনার পেমেন্ট অনুমোদিত হয়েছে এবং মিনিট যোগ হয়েছে।' },
  recharge: { subject: 'রিচার্জ রিসিপ্ট', title: 'মিনিট যোগ হয়েছে', intro: 'আপনার ওয়ালেটে মিনিট যোগ করা হয়েছে।' },
  trial: { subject: 'ফ্রি ট্রায়াল চালু', title: 'আপনার ফ্রি ট্রায়াল চালু', intro: '২০ মিনিটের ফ্রি ট্রায়াল ১৪ দিনের জন্য চালু হয়েছে।' },
  reminder: { subject: 'বুকিং রিমাইন্ডার', title: 'আপনার বুকিং শীঘ্রই', intro: '{host}-এর সাথে আপনার বুকিং শীঘ্রই শুরু হবে।' },
};

const HI = {
  ...EN,
  open: 'Livocal खोलें',
  footer: 'यह आपकी Livocal गतिविधि के बारे में एक ट्रांज़ैक्शनल संदेश है।',
  labels: { time: 'समय (UTC)', amount: 'राशि', minutes: 'मिनट', method: 'तरीका', reference: 'रेफ़रेंस', host: 'होस्ट' },
  booking: {
    request: { subject: 'बुकिंग अनुरोध प्राप्त', title: 'आपका बुकिंग अनुरोध दर्ज है', intro: '{host} को आपका अनुरोध मिला। वे ऐप में पुष्टि करेंगे।' },
    confirmed: { subject: 'बुकिंग पुष्ट', title: 'आपकी बुकिंग पुष्ट हो गई', intro: '{host} ने आपकी बुकिंग पुष्ट की।' },
    cancelled: { subject: 'बुकिंग रद्द', title: 'आपकी बुकिंग रद्द हुई', intro: '{host} ने यह बुकिंग रद्द की।' },
    rescheduled: { subject: 'नया बुकिंग समय', title: 'बुकिंग का समय बदला', intro: '{host} ने नया समय स्वीकार किया।' },
    declined: { subject: 'समय परिवर्तन अस्वीकृत', title: 'नया समय स्वीकार नहीं हुआ', intro: '{host} ने पुराना समय रखा है।' },
  },
  support: { subject: 'Livocal सपोर्ट ने जवाब दिया', title: 'सपोर्ट जवाब', intro: '"{subject}" पर नया जवाब है।' },
  payment: { subject: 'भुगतान रसीद', title: 'भुगतान स्वीकृत', intro: 'आपका भुगतान स्वीकृत हुआ और मिनट जोड़े गए।' },
  recharge: { subject: 'रिचार्ज रसीद', title: 'मिनट जोड़े गए', intro: 'आपके वॉलेट में मिनट जोड़े गए।' },
  trial: { subject: 'फ्री ट्रायल चालू', title: 'आपका फ्री ट्रायल चालू है', intro: '20 ट्रायल मिनट 14 दिनों के लिए चालू हैं।' },
  reminder: { subject: 'बुकिंग रिमाइंडर', title: 'आपकी बुकिंग जल्द है', intro: '{host} के साथ आपकी बुकिंग जल्द शुरू होगी।' },
};

const AR = {
  ...EN,
  dir: 'rtl',
  open: 'افتح Livocal',
  footer: 'هذه رسالة معاملاتية حول نشاطك على Livocal.',
  labels: { time: 'الوقت (UTC)', amount: 'المبلغ', minutes: 'الدقائق', method: 'الطريقة', reference: 'المرجع', host: 'المضيف' },
  booking: {
    request: { subject: 'تم استلام طلب الحجز', title: 'طلب الحجز قيد المراجعة', intro: 'استلم {host} طلبك وسيؤكده في التطبيق.' },
    confirmed: { subject: 'تم تأكيد الحجز', title: 'تم تأكيد حجزك', intro: 'أكد {host} حجزك.' },
    cancelled: { subject: 'تم إلغاء الحجز', title: 'تم إلغاء حجزك', intro: 'ألغى {host} هذا الحجز.' },
    rescheduled: { subject: 'موعد حجز جديد', title: 'تغير موعد الحجز', intro: 'وافق {host} على الموعد الجديد.' },
    declined: { subject: 'تم رفض تغيير الموعد', title: 'لم يتم قبول الموعد الجديد', intro: 'احتفظ {host} بالموعد الأصلي.' },
  },
  support: { subject: 'رد دعم Livocal', title: 'رد الدعم', intro: 'يوجد رد جديد حول "{subject}".' },
  payment: { subject: 'إيصال الدفع', title: 'تمت الموافقة على الدفع', intro: 'تمت الموافقة على دفعتك وإضافة الدقائق.' },
  recharge: { subject: 'إيصال الشحن', title: 'تمت إضافة الدقائق', intro: 'تم شحن محفظتك.' },
  trial: { subject: 'تم تفعيل التجربة المجانية', title: 'تجربتك المجانية نشطة', intro: '20 دقيقة تجريبية نشطة لمدة 14 يومًا.' },
  reminder: { subject: 'تذكير بالحجز', title: 'حجزك قريب', intro: 'حجزك مع {host} سيبدأ قريبًا.' },
};

const ES = {
  ...EN,
  open: 'Abrir Livocal',
  footer: 'Este es un mensaje transaccional sobre tu actividad en Livocal.',
  labels: { time: 'Hora (UTC)', amount: 'Importe', minutes: 'Minutos', method: 'Método', reference: 'Referencia', host: 'Anfitrión' },
  booking: {
    request: { subject: 'Solicitud de reserva recibida', title: 'Tu solicitud está registrada', intro: '{host} recibió tu solicitud y la confirmará en la app.' },
    confirmed: { subject: 'Reserva confirmada', title: 'Tu reserva está confirmada', intro: '{host} confirmó tu reserva.' },
    cancelled: { subject: 'Reserva cancelada', title: 'Tu reserva fue cancelada', intro: '{host} canceló esta reserva.' },
    rescheduled: { subject: 'Nueva hora de reserva', title: 'La hora de tu reserva cambió', intro: '{host} aprobó la nueva hora.' },
    declined: { subject: 'Cambio de hora rechazado', title: 'La nueva hora fue rechazada', intro: '{host} mantuvo la hora original.' },
  },
  support: { subject: 'Respuesta de soporte de Livocal', title: 'Soporte respondió', intro: 'Hay una nueva respuesta sobre "{subject}".' },
  payment: { subject: 'Recibo de pago', title: 'Pago aprobado', intro: 'Tu pago fue aprobado y se añadieron los minutos.' },
  recharge: { subject: 'Recibo de recarga', title: 'Minutos añadidos', intro: 'Tu monedero fue recargado.' },
  trial: { subject: 'Prueba gratuita activada', title: 'Tu prueba gratuita está activa', intro: '20 minutos de prueba están activos durante 14 días.' },
  reminder: { subject: 'Recordatorio de reserva', title: 'Tu reserva se acerca', intro: 'Tu reserva con {host} comenzará pronto.' },
};

const FR = {
  ...EN,
  open: 'Ouvrir Livocal',
  footer: "Ceci est un message transactionnel concernant votre activité sur Livocal.",
  labels: { time: 'Heure (UTC)', amount: 'Montant', minutes: 'Minutes', method: 'Méthode', reference: 'Référence', host: 'Hôte' },
  booking: {
    request: { subject: 'Demande de réservation reçue', title: 'Votre demande est enregistrée', intro: '{host} a reçu votre demande et la confirmera dans l’app.' },
    confirmed: { subject: 'Réservation confirmée', title: 'Votre réservation est confirmée', intro: '{host} a confirmé votre réservation.' },
    cancelled: { subject: 'Réservation annulée', title: 'Votre réservation a été annulée', intro: '{host} a annulé cette réservation.' },
    rescheduled: { subject: 'Nouvel horaire de réservation', title: 'L’horaire de votre réservation a changé', intro: '{host} a approuvé le nouvel horaire.' },
    declined: { subject: 'Changement d’horaire refusé', title: 'Le nouvel horaire a été refusé', intro: '{host} a conservé l’horaire d’origine.' },
  },
  support: { subject: 'Réponse du support Livocal', title: 'Le support a répondu', intro: 'Il y a une nouvelle réponse concernant « {subject} ».' },
  payment: { subject: 'Reçu de paiement', title: 'Paiement approuvé', intro: 'Votre paiement a été approuvé et les minutes ont été ajoutées.' },
  recharge: { subject: 'Reçu de recharge', title: 'Minutes ajoutées', intro: 'Votre portefeuille a été rechargé.' },
  trial: { subject: 'Essai gratuit activé', title: 'Votre essai gratuit est actif', intro: '20 minutes d’essai sont actives pendant 14 jours.' },
  reminder: { subject: 'Rappel de réservation', title: 'Votre réservation approche', intro: 'Votre réservation avec {host} commence bientôt.' },
};

const DE = {
  ...EN,
  open: 'Livocal öffnen',
  footer: 'Dies ist eine Transaktionsnachricht zu deiner Livocal-Aktivität.',
  labels: { time: 'Zeit (UTC)', amount: 'Betrag', minutes: 'Minuten', method: 'Methode', reference: 'Referenz', host: 'Host' },
  booking: {
    request: { subject: 'Buchungsanfrage erhalten', title: 'Deine Anfrage ist eingegangen', intro: '{host} hat deine Anfrage erhalten und bestätigt sie in der App.' },
    confirmed: { subject: 'Buchung bestätigt', title: 'Deine Buchung ist bestätigt', intro: '{host} hat deine Buchung bestätigt.' },
    cancelled: { subject: 'Buchung storniert', title: 'Deine Buchung wurde storniert', intro: '{host} hat diese Buchung storniert.' },
    rescheduled: { subject: 'Neue Buchungszeit', title: 'Deine Buchungszeit wurde geändert', intro: '{host} hat die neue Zeit bestätigt.' },
    declined: { subject: 'Verschiebung abgelehnt', title: 'Die neue Zeit wurde abgelehnt', intro: '{host} behält die ursprüngliche Zeit.' },
  },
  support: { subject: 'Livocal-Support hat geantwortet', title: 'Support-Antwort', intro: 'Es gibt eine neue Antwort zu „{subject}“. ' },
  payment: { subject: 'Zahlungsbeleg', title: 'Zahlung bestätigt', intro: 'Deine Zahlung wurde bestätigt und die Minuten wurden gutgeschrieben.' },
  recharge: { subject: 'Aufladebeleg', title: 'Minuten gutgeschrieben', intro: 'Dein Wallet wurde aufgeladen.' },
  trial: { subject: 'Kostenlose Testphase aktiviert', title: 'Deine Testphase ist aktiv', intro: '20 Testminuten sind 14 Tage lang aktiv.' },
  reminder: { subject: 'Buchungserinnerung', title: 'Deine Buchung steht bevor', intro: 'Deine Buchung mit {host} beginnt bald.' },
};

const COPY = { en: EN, bn: BN, hi: HI, ar: AR, es: ES, fr: FR, de: DE };

export function normalizeLocale(value) {
  const code = String(value || '').toLowerCase().slice(0, 2);
  return COPY[code] ? code : 'en';
}

export function emailCopy(locale) {
  return COPY[normalizeLocale(locale)];
}
