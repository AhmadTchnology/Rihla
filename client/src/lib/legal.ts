/**
 * Baseline legal pages that describe how this site actually works (manual ticketing, passport data, Fly4all as
 * fare source). They are a starting point, not legal advice: have a lawyer review them, then set
 * VITE_LEGAL_REVIEWED=true in Netlify to remove the "draft" notice shown on these pages.
 */
export type Doc = { ar: string[]; en: string[] };

export const LEGAL: Record<'privacy' | 'terms' | 'refund', Doc> = {
  privacy: {
    en: [
      'What we collect. To book flights we collect your name, email, phone number, and, for each traveler, date of birth, nationality, passport number and passport expiry. If you create an account we also store your email and a hashed password. Agencies provide company details.',
      'Why. We use this data only to search and price flights, make and issue your bookings, contact you about them, process payments you arrange with us, prevent abuse, and meet legal duties.',
      'Who receives it. Airlines and the ticketing/booking services we use to issue your tickets (including Fly4all) receive the traveler details needed for the ticket. Our hosting, database and email providers process data on our behalf. We do not sell your data.',
      'Cookies. We use one essential cookie to keep you signed in. We do not use advertising cookies.',
      'Retention. Booking records are kept as long as needed for tickets, accounting and legal requirements. You can ask us to correct or delete your data where the law allows.',
      'Security. Connections use HTTPS, passwords are hashed, and access to booking data is limited to authorised staff. Passport numbers are masked on screens shown to customers.',
      'Contact. Use the Contact page to ask about your data.',
    ],
    ar: [
      'ما الذي نجمعه. لحجز الطيران نجمع اسمك وبريدك الإلكتروني ورقم هاتفك، ولكل مسافر تاريخ الميلاد والجنسية ورقم الجواز وتاريخ انتهائه. عند إنشاء حساب نخزّن بريدك وكلمة مرور مشفّرة. وتقدّم الوكالات بيانات شركتها.',
      'لماذا. نستخدم البيانات فقط للبحث عن الرحلات وتسعيرها، وإنشاء الحجوزات وإصدار التذاكر، والتواصل معك بشأنها، ومعالجة المدفوعات التي ترتبها معنا، ومنع إساءة الاستخدام، والالتزام بالمتطلبات القانونية.',
      'من يستلمها. تستلم شركات الطيران وخدمات الحجز والإصدار التي نستخدمها (ومنها Fly4all) بيانات المسافرين اللازمة للتذكرة. ويعالج مزوّدو الاستضافة وقواعد البيانات والبريد البيانات نيابةً عنا. لا نبيع بياناتك.',
      'ملفات تعريف الارتباط. نستخدم ملفاً أساسياً واحداً لإبقائك مسجّلاً الدخول، ولا نستخدم ملفات إعلانية.',
      'الاحتفاظ. نحتفظ بسجلات الحجز للمدة اللازمة للتذاكر والمحاسبة والمتطلبات القانونية. يمكنك طلب تصحيح بياناتك أو حذفها حيث يسمح القانون.',
      'الأمان. الاتصال عبر HTTPS، وكلمات المرور مشفّرة، والوصول إلى بيانات الحجز محصور بالموظفين المخوّلين. تُخفى أرقام الجوازات في الشاشات المعروضة للعملاء.',
      'التواصل. استخدم صفحة «تواصل معنا» لأي استفسار عن بياناتك.',
    ],
  },
  terms: {
    en: [
      'Who we are. Rihla is a booking service that arranges flights for travelers. Tickets are issued by our team through our ticketing partners after your booking is accepted and payment is arranged.',
      'Prices. Prices are shown in US dollars (dinar amounts are approximate) per traveler, with taxes and fees included, for Economy class. Airline fares change quickly: we re-check the fare when you book, and if it changed you will see the new price and must confirm it again. The price you confirm is the price you pay.',
      'Your booking. After you book you receive a booking reference and our team contacts you to arrange payment and issue the tickets. If a fare is no longer available when we issue the ticket, we will contact you with alternatives or cancel without charge.',
      'Traveler details. Names must match the passport exactly. You are responsible for correct details, valid passports (we require 6 months of validity after the trip), visas and entry requirements. Name changes after ticketing depend on the airline and may not be possible.',
      'Children and infants. Children (2 to 11) are priced at the adult fare. Infants (under 2) are not priced online; we confirm the infant fare with you.',
      'Agencies. Agency rates and the shared wallet are available to approved agencies only. Wallet balances are added after we confirm that payment arrived.',
      'Changes to these terms. We may update these terms; the version on this page applies to bookings made after the update.',
    ],
    ar: [
      'من نحن. رحلة خدمة حجز ترتّب رحلات الطيران للمسافرين. تُصدر تذاكرك فرقنا عبر شركائنا في الإصدار بعد قبول الحجز وترتيب الدفع.',
      'الأسعار. تُعرض الأسعار بالدولار الأمريكي (مبالغ الدينار تقريبية) للمسافر الواحد شاملة الضرائب والرسوم للدرجة الاقتصادية. أسعار شركات الطيران تتغير بسرعة: نتحقق من السعر عند الحجز، وإذا تغيّر سترى السعر الجديد ويجب أن تؤكده من جديد. السعر الذي تؤكده هو السعر الذي تدفعه.',
      'حجزك. بعد الحجز تصلك مرجعية الحجز ويتواصل معك فريقنا لترتيب الدفع وإصدار التذاكر. إذا لم يعد السعر متاحاً عند إصدار التذكرة سنتواصل معك لعرض بدائل أو نلغي الحجز دون أي رسوم.',
      'بيانات المسافرين. يجب أن تطابق الأسماء الجواز تماماً. أنت مسؤول عن صحة البيانات وصلاحية الجوازات (نشترط 6 أشهر بعد الرحلة) والتأشيرات ومتطلبات الدخول. تعديل الأسماء بعد الإصدار يعتمد على شركة الطيران وقد لا يكون ممكناً.',
      'الأطفال والرضّع. يُحتسب الأطفال (2 إلى 11 سنة) بسعر البالغ. لا يُسعَّر الرضّع (أقل من سنتين) عبر الموقع، ونؤكد سعرهم معك.',
      'الوكالات. أسعار الوكالات والمحفظة المشتركة متاحة للوكالات المعتمدة فقط. يُضاف رصيد المحفظة بعد تأكيدنا وصول المبلغ.',
      'تعديل الشروط. قد نحدّث هذه الشروط، وتسري النسخة المنشورة هنا على الحجوزات التي تتم بعد التحديث.',
    ],
  },
  refund: {
    en: [
      'Before tickets are issued. You can cancel a confirmed booking from My bookings, or by contacting us, free of charge. If you already paid, we refund the full amount.',
      'After tickets are issued. Airline fare rules apply. Many fares are non-refundable or charge change fees. We pass on to you whatever the airline refunds; contact us to start a cancellation.',
      'If we cannot issue your ticket. If the fare is no longer available or we cannot issue the ticket for any reason on our side, you are not charged. Any amount you paid is refunded in full.',
      'Agency wallets. When a booking paid from an agency wallet is cancelled before ticketing, the amount is returned to the wallet immediately.',
      'How refunds are paid. Refunds go back through the method you used to pay us, or to your wallet for agencies.',
    ],
    ar: [
      'قبل إصدار التذاكر. يمكنك إلغاء الحجز المؤكد من «حجوزاتي» أو بالتواصل معنا دون أي رسوم. وإذا كنت قد دفعت نعيد لك المبلغ كاملاً.',
      'بعد إصدار التذاكر. تسري شروط شركة الطيران. كثير من الأسعار غير قابلة للاسترداد أو تفرض رسوم تغيير. نحوّل لك ما تستردّه من شركة الطيران، وتواصل معنا لبدء الإلغاء.',
      'إذا تعذّر إصدار تذكرتك. إذا لم يعد السعر متاحاً أو تعذّر الإصدار لسبب من جانبنا فلن يُحاسَب عليك شيء، ويُعاد أي مبلغ دفعته كاملاً.',
      'محافظ الوكالات. عند إلغاء حجز مدفوع من محفظة وكالة قبل الإصدار يُعاد المبلغ إلى المحفظة فوراً.',
      'طريقة الاسترداد. يُعاد المبلغ بالطريقة التي دفعت بها، أو إلى المحفظة للوكالات.',
    ],
  },
};
