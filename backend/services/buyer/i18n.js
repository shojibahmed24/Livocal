export const BUYER_LANGUAGES = [
  ['en', 'English'],
  ['bn', 'বাংলা'],
  ['hi', 'हिन्दी'],
  ['ar', 'العربية'],
  ['es', 'Español'],
  ['fr', 'Français'],
  ['de', 'Deutsch'],
];

const MESSAGES = {
  en: {
    dashboard: 'Dashboard',
    freelancers: 'Find freelancers',
    saved: 'Saved',
    bookings: 'Bookings',
    receipts: 'Receipts',
    support: 'Support',
    profile: 'Profile',
    logout: 'Log out',
    loginTitle: 'Buyer sign in',
    loginSubtitle: 'Sign in with your phone number. We will send a 6-digit code.',
    phoneLabel: 'Phone number',
    sendCode: 'Send code',
    codeTitle: 'Verify your number',
    codeSubtitle: 'Enter the 6-digit code sent to your phone.',
    codeLabel: 'Verification code',
    verify: 'Verify & continue',
    resend: 'Resend code',
    loginHint: 'Phone verification only. No password to remember.',
    sessionExpired: 'Session expired. Reload and try again.',
    invalidPhone: 'Enter a valid phone number with the country code.',
    sendFailed: 'Could not send the code. Try again.',
    upcoming: 'Upcoming bookings',
    savedFreelancers: 'Saved freelancers',
    recentReceipts: 'Recent receipts',
    needHelp: 'Need help?',
    supportText: 'Questions about a booking, payment, or call? Open a support thread and we will reply here.',
    noUpcoming: 'No upcoming bookings.',
    noSaved: 'Nothing saved yet.',
    noReceipts: 'No receipts yet.',
    findFreelancer: 'Find a freelancer',
    browseFreelancers: 'Browse freelancers',
    searchPlaceholder: 'Search name, skill, headline…',
    search: 'Search',
    viewProfile: 'View profile',
    save: 'Save',
    remove: 'Remove',
    noFreelancers: 'No published freelancers found.',
    noSavedLong: 'No saved freelancers yet.',
    claimBookings: 'Claim guest bookings',
    cancel: 'Cancel',
    noBookings: 'No bookings yet.',
    backToBookings: 'Back to bookings',
    start: 'Start',
    end: 'End',
    note: 'Your note',
    reference: 'Reference',
    viewFreelancer: 'View freelancer',
    cancelBooking: 'Cancel booking',
    bookingDetails: 'Booking details',
    date: 'Date',
    description: 'Description',
    amount: 'Amount',
    status: 'Status',
    yourThreads: 'Your threads',
    newThread: 'New support thread',
    subject: 'Subject',
    category: 'Category',
    message: 'Message',
    sendToSupport: 'Send to support',
    reply: 'Reply',
    resolved: 'This thread is resolved. Create a new thread if you need more help.',
    backToSupport: 'Back to support',
    noThreads: 'No support threads yet.',
    booking: 'Booking',
    payment: 'Payment',
    call: 'Call',
    account: 'Account',
    other: 'Other',
    profileTitle: 'Your profile',
    displayName: 'Display name',
    language: 'Language',
    timezone: 'Timezone',
    saveProfile: 'Save profile',
    phoneVerified: 'Your phone is verified. It is never shown publicly.',
    all: 'All', callsHistory: 'Call history', noCalls: 'No calls yet.', duration: 'Duration', browserCall: 'Browser call', appCall: 'In-app call', notifications: 'Notifications', noNotifications: 'No notifications yet.', bookingConfirmedTitle: 'Booking confirmed', bookingConfirmedBody: '{host} confirmed your booking.', bookingCancelledTitle: 'Booking cancelled', bookingCancelledBody: '{host} cancelled your booking.', supportReplyTitle: 'Support replied', supportReplyBody: 'You have a new reply about {subject}.',
  },
  bn: {
    dashboard: 'ড্যাশবোর্ড', freelancers: 'ফ্রিল্যান্সার খুঁজুন', saved: 'সেভ করা', bookings: 'বুকিং', receipts: 'রিসিট', support: 'সাপোর্ট', profile: 'প্রোফাইল', logout: 'লগ আউট',
    loginTitle: 'বায়ার সাইন ইন', loginSubtitle: 'ফোন নম্বর দিয়ে সাইন ইন করুন। ৬ ডিজিটের কোড পাঠানো হবে।', phoneLabel: 'ফোন নম্বর', sendCode: 'কোড পাঠান',
    codeTitle: 'নম্বর যাচাই করুন', codeSubtitle: 'ফোনে পাঠানো ৬ ডিজিটের কোড দিন।', codeLabel: 'ভেরিফিকেশন কোড', verify: 'যাচাই করে এগিয়ে যান', resend: 'আবার কোড পাঠান',
    loginHint: 'শুধু ফোন ভেরিফিকেশন। পাসওয়ার্ড মনে রাখতে হবে না।', sessionExpired: 'সেশন শেষ। পেজ রিলোড করে আবার চেষ্টা করুন।', invalidPhone: 'দেশের কোডসহ সঠিক ফোন নম্বর দিন।', sendFailed: 'কোড পাঠানো যায়নি। আবার চেষ্টা করুন।',
    upcoming: 'আসন্ন বুকিং', savedFreelancers: 'সেভ করা ফ্রিল্যান্সার', recentReceipts: 'সাম্প্রতিক রিসিট', needHelp: 'সাহায্য দরকার?', supportText: 'বুকিং, পেমেন্ট বা কল নিয়ে প্রশ্ন? সাপোর্ট থ্রেড খুলুন, আমরা এখানে উত্তর দেব।',
    noUpcoming: 'কোনো আসন্ন বুকিং নেই।', noSaved: 'এখনো কিছু সেভ করা হয়নি।', noReceipts: 'এখনো কোনো রিসিট নেই।', findFreelancer: 'ফ্রিল্যান্সার খুঁজুন', browseFreelancers: 'ফ্রিল্যান্সার দেখুন',
    searchPlaceholder: 'নাম, স্কিল, হেডলাইন খুঁজুন…', search: 'খুঁজুন', viewProfile: 'প্রোফাইল দেখুন', save: 'সেভ', remove: 'সরান', noFreelancers: 'কোনো পাবলিশড ফ্রিল্যান্সার পাওয়া যায়নি।', noSavedLong: 'এখনো কোনো ফ্রিল্যান্সার সেভ করা হয়নি।',
    claimBookings: 'গেস্ট বুকিং ক্লেইম করুন', cancel: 'বাতিল', noBookings: 'এখনো কোনো বুকিং নেই।', backToBookings: 'বুকিংয়ে ফিরে যান', start: 'শুরু', end: 'শেষ', note: 'আপনার নোট', reference: 'রেফারেন্স', viewFreelancer: 'ফ্রিল্যান্সার দেখুন', cancelBooking: 'বুকিং বাতিল', bookingDetails: 'বুকিংয়ের বিবরণ',
    date: 'তারিখ', description: 'বিবরণ', amount: 'পরিমাণ', status: 'স্ট্যাটাস', yourThreads: 'আপনার থ্রেড', newThread: 'নতুন সাপোর্ট থ্রেড', subject: 'বিষয়', category: 'ক্যাটাগরি', message: 'বার্তা', sendToSupport: 'সাপোর্টে পাঠান', reply: 'উত্তর', resolved: 'থ্রেডটি সমাধান হয়েছে। আরও সাহায্য লাগলে নতুন থ্রেড খুলুন।', backToSupport: 'সাপোর্টে ফিরে যান', noThreads: 'এখনো কোনো সাপোর্ট থ্রেড নেই।',
    booking: 'বুকিং', payment: 'পেমেন্ট', call: 'কল', account: 'অ্যাকাউন্ট', other: 'অন্যান্য', profileTitle: 'আপনার প্রোফাইল', displayName: 'প্রদর্শিত নাম', language: 'ভাষা', timezone: 'টাইমজোন', saveProfile: 'প্রোফাইল সেভ', phoneVerified: 'আপনার ফোন ভেরিফায়েড। এটি কখনো পাবলিকলি দেখানো হয় না।', all: 'সব', callsHistory: 'কল হিস্ট্রি', noCalls: 'এখনো কোনো কল নেই।', duration: 'সময়কাল', browserCall: 'ব্রাউজার কল', appCall: 'অ্যাপ কল', notifications: 'নোটিফিকেশন', noNotifications: 'এখনো কোনো নোটিফিকেশন নেই।', bookingConfirmedTitle: 'বুকিং কনফার্ম', bookingConfirmedBody: '{host} আপনার বুকিং কনফার্ম করেছেন।', bookingCancelledTitle: 'বুকিং বাতিল', bookingCancelledBody: '{host} আপনার বুকিং বাতিল করেছেন।', supportReplyTitle: 'সাপোর্টের উত্তর', supportReplyBody: '{subject} নিয়ে নতুন উত্তর এসেছে।',
  },
  hi: {
    dashboard: 'डैशबोर्ड', freelancers: 'फ्रीलांसर खोजें', saved: 'सेव किए गए', bookings: 'बुकिंग', receipts: 'रसीदें', support: 'सहायता', profile: 'प्रोफ़ाइल', logout: 'लॉग आउट',
    loginTitle: 'खरीदार साइन इन', loginSubtitle: 'अपने फ़ोन नंबर से साइन इन करें। 6 अंकों का कोड भेजा जाएगा।', phoneLabel: 'फ़ोन नंबर', sendCode: 'कोड भेजें',
    codeTitle: 'अपना नंबर सत्यापित करें', codeSubtitle: 'फ़ोन पर भेजा गया 6 अंकों का कोड दर्ज करें।', codeLabel: 'सत्यापन कोड', verify: 'सत्यापित करें', resend: 'कोड फिर भेजें',
    loginHint: 'केवल फ़ोन सत्यापन। कोई पासवर्ड याद रखने की ज़रूरत नहीं।', sessionExpired: 'सत्र समाप्त। पेज रीलोड करें।', invalidPhone: 'देश कोड के साथ सही फ़ोन नंबर दर्ज करें।', sendFailed: 'कोड नहीं भेजा जा सका। फिर कोशिश करें।',
    upcoming: 'आने वाली बुकिंग', savedFreelancers: 'सेव किए गए फ्रीलांसर', recentReceipts: 'हाल की रसीदें', needHelp: 'मदद चाहिए?', supportText: 'बुकिंग, भुगतान या कॉल के बारे में सवाल? सहायता थ्रेड खोलें।',
    noUpcoming: 'कोई आने वाली बुकिंग नहीं।', noSaved: 'अभी कुछ सेव नहीं है।', noReceipts: 'अभी कोई रसीद नहीं।', findFreelancer: 'फ्रीलांसर खोजें', browseFreelancers: 'फ्रीलांसर देखें',
    searchPlaceholder: 'नाम, कौशल, हेडलाइन खोजें…', search: 'खोजें', viewProfile: 'प्रोफ़ाइल देखें', save: 'सेव', remove: 'हटाएं', noFreelancers: 'कोई प्रकाशित फ्रीलांसर नहीं मिला।', noSavedLong: 'अभी कोई फ्रीलांसर सेव नहीं है।',
    claimBookings: 'गेस्ट बुकिंग क्लेम करें', cancel: 'रद्द करें', noBookings: 'अभी कोई बुकिंग नहीं।', backToBookings: 'बुकिंग पर वापस', start: 'शुरू', end: 'अंत', note: 'आपका नोट', reference: 'संदर्भ', viewFreelancer: 'फ्रीलांसर देखें', cancelBooking: 'बुकिंग रद्द करें', bookingDetails: 'बुकिंग विवरण',
    date: 'तारीख', description: 'विवरण', amount: 'राशि', status: 'स्थिति', yourThreads: 'आपके थ्रेड', newThread: 'नया सहायता थ्रेड', subject: 'विषय', category: 'श्रेणी', message: 'संदेश', sendToSupport: 'सहायता को भेजें', reply: 'जवाब', resolved: 'यह थ्रेड हल हो गया है।', backToSupport: 'सहायता पर वापस', noThreads: 'अभी कोई सहायता थ्रेड नहीं।',
    booking: 'बुकिंग', payment: 'भुगतान', call: 'कॉल', account: 'खाता', other: 'अन्य', profileTitle: 'आपकी प्रोफ़ाइल', displayName: 'प्रदर्शित नाम', language: 'भाषा', timezone: 'समय क्षेत्र', saveProfile: 'प्रोफ़ाइल सेव करें', phoneVerified: 'आपका फ़ोन सत्यापित है। यह सार्वजनिक रूप से नहीं दिखता।', all: 'सभी', callsHistory: 'कॉल इतिहास', noCalls: 'अभी कोई कॉल नहीं।', duration: 'अवधि', browserCall: 'ब्राउज़र कॉल', appCall: 'ऐप कॉल', notifications: 'सूचनाएं', noNotifications: 'अभी कोई सूचना नहीं।', bookingConfirmedTitle: 'बुकिंग की पुष्टि', bookingConfirmedBody: '{host} ने आपकी बुकिंग की पुष्टि की।', bookingCancelledTitle: 'बुकिंग रद्द', bookingCancelledBody: '{host} ने आपकी बुकिंग रद्द की।', supportReplyTitle: 'सहायता का जवाब', supportReplyBody: '{subject} पर नया जवाब है।',
  },
  ar: {
    dashboard: 'لوحة التحكم', freelancers: 'ابحث عن مستقل', saved: 'المحفوظات', bookings: 'الحجوزات', receipts: 'الإيصالات', support: 'الدعم', profile: 'الملف الشخصي', logout: 'تسجيل الخروج',
    loginTitle: 'دخول المشتري', loginSubtitle: 'سجّل الدخول برقم هاتفك. سنرسل رمزًا من 6 أرقام.', phoneLabel: 'رقم الهاتف', sendCode: 'إرسال الرمز',
    codeTitle: 'تأكيد رقمك', codeSubtitle: 'أدخل الرمز المكوّن من 6 أرقام المرسل إلى هاتفك.', codeLabel: 'رمز التحقق', verify: 'تحقق ومتابعة', resend: 'إعادة إرسال الرمز',
    loginHint: 'تحقق بالهاتف فقط. لا حاجة لكلمة مرور.', sessionExpired: 'انتهت الجلسة. أعد تحميل الصفحة.', invalidPhone: 'أدخل رقم هاتف صحيحًا مع رمز الدولة.', sendFailed: 'تعذر إرسال الرمز. حاول مرة أخرى.',
    upcoming: 'الحجوزات القادمة', savedFreelancers: 'المستقلون المحفوظون', recentReceipts: 'أحدث الإيصالات', needHelp: 'تحتاج مساعدة؟', supportText: 'أسئلة حول حجز أو دفع أو مكالمة؟ افتح تذكرة دعم.',
    noUpcoming: 'لا توجد حجوزات قادمة.', noSaved: 'لا شيء محفوظ بعد.', noReceipts: 'لا توجد إيصالات بعد.', findFreelancer: 'ابحث عن مستقل', browseFreelancers: 'تصفح المستقلين',
    searchPlaceholder: 'ابحث بالاسم أو المهارة…', search: 'بحث', viewProfile: 'عرض الملف', save: 'حفظ', remove: 'إزالة', noFreelancers: 'لا يوجد مستقلون منشورون.', noSavedLong: 'لم تحفظ أي مستقل بعد.',
    claimBookings: 'استلام حجوزات الضيوف', cancel: 'إلغاء', noBookings: 'لا توجد حجوزات بعد.', backToBookings: 'العودة إلى الحجوزات', start: 'البداية', end: 'النهاية', note: 'ملاحظتك', reference: 'المرجع', viewFreelancer: 'عرض المستقل', cancelBooking: 'إلغاء الحجز', bookingDetails: 'تفاصيل الحجز',
    date: 'التاريخ', description: 'الوصف', amount: 'المبلغ', status: 'الحالة', yourThreads: 'تذاكرك', newThread: 'تذكرة دعم جديدة', subject: 'الموضوع', category: 'الفئة', message: 'الرسالة', sendToSupport: 'إرسال إلى الدعم', reply: 'رد', resolved: 'تم حل هذه التذكرة.', backToSupport: 'العودة إلى الدعم', noThreads: 'لا توجد تذاكر دعم بعد.',
    booking: 'حجز', payment: 'دفع', call: 'مكالمة', account: 'حساب', other: 'أخرى', profileTitle: 'ملفك الشخصي', displayName: 'الاسم المعروض', language: 'اللغة', timezone: 'المنطقة الزمنية', saveProfile: 'حفظ الملف', phoneVerified: 'هاتفك موثّق. لا يظهر علنًا أبدًا.', all: 'الكل', callsHistory: 'سجل المكالمات', noCalls: 'لا توجد مكالمات بعد.', duration: 'المدة', browserCall: 'مكالمة متصفح', appCall: 'مكالمة داخل التطبيق', notifications: 'الإشعارات', noNotifications: 'لا توجد إشعارات بعد.', bookingConfirmedTitle: 'تم تأكيد الحجز', bookingConfirmedBody: '{host} أكد حجزك.', bookingCancelledTitle: 'تم إلغاء الحجز', bookingCancelledBody: '{host} ألغى حجزك.', supportReplyTitle: 'رد الدعم', supportReplyBody: 'لديك رد جديد بخصوص {subject}.',
  },
  es: {
    dashboard: 'Panel', freelancers: 'Buscar freelancers', saved: 'Guardados', bookings: 'Reservas', receipts: 'Recibos', support: 'Soporte', profile: 'Perfil', logout: 'Cerrar sesión',
    loginTitle: 'Acceso de comprador', loginSubtitle: 'Inicia sesión con tu teléfono. Enviaremos un código de 6 dígitos.', phoneLabel: 'Número de teléfono', sendCode: 'Enviar código',
    codeTitle: 'Verifica tu número', codeSubtitle: 'Introduce el código de 6 dígitos enviado a tu teléfono.', codeLabel: 'Código de verificación', verify: 'Verificar y continuar', resend: 'Reenviar código',
    loginHint: 'Solo verificación por teléfono. Sin contraseña.', sessionExpired: 'Sesión expirada. Recarga la página.', invalidPhone: 'Introduce un número válido con el código de país.', sendFailed: 'No se pudo enviar el código. Inténtalo de nuevo.',
    upcoming: 'Próximas reservas', savedFreelancers: 'Freelancers guardados', recentReceipts: 'Recibos recientes', needHelp: '¿Necesitas ayuda?', supportText: '¿Preguntas sobre una reserva, pago o llamada? Abre un hilo de soporte.',
    noUpcoming: 'No hay próximas reservas.', noSaved: 'Nada guardado aún.', noReceipts: 'Aún no hay recibos.', findFreelancer: 'Buscar un freelancer', browseFreelancers: 'Ver freelancers',
    searchPlaceholder: 'Buscar nombre, habilidad, titular…', search: 'Buscar', viewProfile: 'Ver perfil', save: 'Guardar', remove: 'Quitar', noFreelancers: 'No se encontraron freelancers publicados.', noSavedLong: 'Aún no has guardado freelancers.',
    claimBookings: 'Reclamar reservas de invitado', cancel: 'Cancelar', noBookings: 'Aún no hay reservas.', backToBookings: 'Volver a reservas', start: 'Inicio', end: 'Fin', note: 'Tu nota', reference: 'Referencia', viewFreelancer: 'Ver freelancer', cancelBooking: 'Cancelar reserva', bookingDetails: 'Detalles de la reserva',
    date: 'Fecha', description: 'Descripción', amount: 'Importe', status: 'Estado', yourThreads: 'Tus hilos', newThread: 'Nuevo hilo de soporte', subject: 'Asunto', category: 'Categoría', message: 'Mensaje', sendToSupport: 'Enviar a soporte', reply: 'Responder', resolved: 'Este hilo está resuelto.', backToSupport: 'Volver a soporte', noThreads: 'Aún no hay hilos de soporte.',
    booking: 'Reserva', payment: 'Pago', call: 'Llamada', account: 'Cuenta', other: 'Otro', profileTitle: 'Tu perfil', displayName: 'Nombre visible', language: 'Idioma', timezone: 'Zona horaria', saveProfile: 'Guardar perfil', phoneVerified: 'Tu teléfono está verificado. Nunca se muestra públicamente.', all: 'Todos', callsHistory: 'Historial de llamadas', noCalls: 'Aún no hay llamadas.', duration: 'Duración', browserCall: 'Llamada del navegador', appCall: 'Llamada en la app', notifications: 'Notificaciones', noNotifications: 'Aún no hay notificaciones.', bookingConfirmedTitle: 'Reserva confirmada', bookingConfirmedBody: '{host} confirmó tu reserva.', bookingCancelledTitle: 'Reserva cancelada', bookingCancelledBody: '{host} canceló tu reserva.', supportReplyTitle: 'Respuesta de soporte', supportReplyBody: 'Tienes una nueva respuesta sobre {subject}.',
  },
  fr: {
    dashboard: 'Tableau de bord', freelancers: 'Trouver des freelances', saved: 'Enregistrés', bookings: 'Réservations', receipts: 'Reçus', support: 'Assistance', profile: 'Profil', logout: 'Déconnexion',
    loginTitle: 'Connexion acheteur', loginSubtitle: 'Connectez-vous avec votre téléphone. Nous enverrons un code à 6 chiffres.', phoneLabel: 'Numéro de téléphone', sendCode: 'Envoyer le code',
    codeTitle: 'Vérifiez votre numéro', codeSubtitle: 'Saisissez le code à 6 chiffres envoyé sur votre téléphone.', codeLabel: 'Code de vérification', verify: 'Vérifier et continuer', resend: 'Renvoyer le code',
    loginHint: 'Vérification par téléphone uniquement. Pas de mot de passe.', sessionExpired: 'Session expirée. Rechargez la page.', invalidPhone: 'Saisissez un numéro valide avec l’indicatif pays.', sendFailed: 'Impossible d’envoyer le code. Réessayez.',
    upcoming: 'Réservations à venir', savedFreelancers: 'Freelances enregistrés', recentReceipts: 'Reçus récents', needHelp: 'Besoin d’aide ?', supportText: 'Des questions sur une réservation, un paiement ou un appel ? Ouvrez un ticket d’assistance.',
    noUpcoming: 'Aucune réservation à venir.', noSaved: 'Rien d’enregistré.', noReceipts: 'Aucun reçu pour le moment.', findFreelancer: 'Trouver un freelance', browseFreelancers: 'Parcourir les freelances',
    searchPlaceholder: 'Rechercher un nom, une compétence…', search: 'Rechercher', viewProfile: 'Voir le profil', save: 'Enregistrer', remove: 'Retirer', noFreelancers: 'Aucun freelance publié trouvé.', noSavedLong: 'Aucun freelance enregistré.',
    claimBookings: 'Réclamer les réservations invité', cancel: 'Annuler', noBookings: 'Aucune réservation.', backToBookings: 'Retour aux réservations', start: 'Début', end: 'Fin', note: 'Votre note', reference: 'Référence', viewFreelancer: 'Voir le freelance', cancelBooking: 'Annuler la réservation', bookingDetails: 'Détails de la réservation',
    date: 'Date', description: 'Description', amount: 'Montant', status: 'Statut', yourThreads: 'Vos tickets', newThread: 'Nouveau ticket d’assistance', subject: 'Sujet', category: 'Catégorie', message: 'Message', sendToSupport: 'Envoyer à l’assistance', reply: 'Répondre', resolved: 'Ce ticket est résolu.', backToSupport: 'Retour à l’assistance', noThreads: 'Aucun ticket d’assistance.',
    booking: 'Réservation', payment: 'Paiement', call: 'Appel', account: 'Compte', other: 'Autre', profileTitle: 'Votre profil', displayName: 'Nom affiché', language: 'Langue', timezone: 'Fuseau horaire', saveProfile: 'Enregistrer le profil', phoneVerified: 'Votre téléphone est vérifié. Il n’est jamais affiché publiquement.', all: 'Tout', callsHistory: 'Historique des appels', noCalls: 'Aucun appel pour le moment.', duration: 'Durée', browserCall: 'Appel navigateur', appCall: 'Appel dans l’app', notifications: 'Notifications', noNotifications: 'Aucune notification pour le moment.', bookingConfirmedTitle: 'Réservation confirmée', bookingConfirmedBody: '{host} a confirmé votre réservation.', bookingCancelledTitle: 'Réservation annulée', bookingCancelledBody: '{host} a annulé votre réservation.', supportReplyTitle: 'Réponse du support', supportReplyBody: 'Vous avez une nouvelle réponse concernant {subject}.',
  },
  de: {
    dashboard: 'Übersicht', freelancers: 'Freelancer finden', saved: 'Gespeichert', bookings: 'Buchungen', receipts: 'Belege', support: 'Support', profile: 'Profil', logout: 'Abmelden',
    loginTitle: 'Käufer-Anmeldung', loginSubtitle: 'Melde dich mit deiner Telefonnummer an. Wir senden einen 6-stelligen Code.', phoneLabel: 'Telefonnummer', sendCode: 'Code senden',
    codeTitle: 'Nummer bestätigen', codeSubtitle: 'Gib den 6-stelligen Code von deinem Telefon ein.', codeLabel: 'Bestätigungscode', verify: 'Bestätigen und weiter', resend: 'Code erneut senden',
    loginHint: 'Nur Telefonverifizierung. Kein Passwort nötig.', sessionExpired: 'Sitzung abgelaufen. Seite neu laden.', invalidPhone: 'Gültige Nummer mit Ländercode eingeben.', sendFailed: 'Code konnte nicht gesendet werden. Erneut versuchen.',
    upcoming: 'Kommende Buchungen', savedFreelancers: 'Gespeicherte Freelancer', recentReceipts: 'Letzte Belege', needHelp: 'Brauchst du Hilfe?', supportText: 'Fragen zu Buchung, Zahlung oder Anruf? Öffne ein Support-Ticket.',
    noUpcoming: 'Keine kommenden Buchungen.', noSaved: 'Noch nichts gespeichert.', noReceipts: 'Noch keine Belege.', findFreelancer: 'Freelancer finden', browseFreelancers: 'Freelancer durchsuchen',
    searchPlaceholder: 'Name, Fähigkeit, Titel suchen…', search: 'Suchen', viewProfile: 'Profil ansehen', save: 'Speichern', remove: 'Entfernen', noFreelancers: 'Keine veröffentlichten Freelancer gefunden.', noSavedLong: 'Noch keine Freelancer gespeichert.',
    claimBookings: 'Gastbuchungen übernehmen', cancel: 'Abbrechen', noBookings: 'Noch keine Buchungen.', backToBookings: 'Zurück zu Buchungen', start: 'Beginn', end: 'Ende', note: 'Deine Notiz', reference: 'Referenz', viewFreelancer: 'Freelancer ansehen', cancelBooking: 'Buchung stornieren', bookingDetails: 'Buchungsdetails',
    date: 'Datum', description: 'Beschreibung', amount: 'Betrag', status: 'Status', yourThreads: 'Deine Tickets', newThread: 'Neues Support-Ticket', subject: 'Betreff', category: 'Kategorie', message: 'Nachricht', sendToSupport: 'An Support senden', reply: 'Antworten', resolved: 'Dieses Ticket ist gelöst.', backToSupport: 'Zurück zum Support', noThreads: 'Noch keine Support-Tickets.',
    booking: 'Buchung', payment: 'Zahlung', call: 'Anruf', account: 'Konto', other: 'Sonstiges', profileTitle: 'Dein Profil', displayName: 'Anzeigename', language: 'Sprache', timezone: 'Zeitzone', saveProfile: 'Profil speichern', phoneVerified: 'Deine Telefonnummer ist verifiziert. Sie wird nie öffentlich gezeigt.', all: 'Alle', callsHistory: 'Anrufverlauf', noCalls: 'Noch keine Anrufe.', duration: 'Dauer', browserCall: 'Browser-Anruf', appCall: 'In-App-Anruf', notifications: 'Benachrichtigungen', noNotifications: 'Noch keine Benachrichtigungen.', bookingConfirmedTitle: 'Buchung bestätigt', bookingConfirmedBody: '{host} hat deine Buchung bestätigt.', bookingCancelledTitle: 'Buchung storniert', bookingCancelledBody: '{host} hat deine Buchung storniert.', supportReplyTitle: 'Support-Antwort', supportReplyBody: 'Du hast eine neue Antwort zu {subject}.',
  },
};

export function buyerLang(value) {
  const code = String(value || '').toLowerCase().slice(0, 2);
  return MESSAGES[code] ? code : 'en';
}

export function buyerT(lang, key, params = {}) {
  const table = MESSAGES[buyerLang(lang)] || MESSAGES.en;
  let text = table[key] ?? MESSAGES.en[key] ?? key;
  Object.keys(params).forEach((name) => {
    text = text.replaceAll(`{${name}}`, String(params[name]));
  });
  return text;
}

export function buyerDir(lang) {
  return buyerLang(lang) === 'ar' ? 'rtl' : 'ltr';
}

export function buyerLangOptions(selected) {
  const active = buyerLang(selected);
  return BUYER_LANGUAGES.map(
    ([code, label]) =>
      `<option value="${code}"${code === active ? ' selected' : ''}>${label}</option>`
  ).join('');
}
