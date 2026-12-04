(() => {
  const widget = document.createElement('section');
  widget.className = 'school-chat';
  widget.id = 'assistant';
  widget.innerHTML = `
    <button class="school-chat-launcher" type="button" aria-label="Ouvrir l’assistant Smart School" aria-expanded="false">
      <span class="chat-launcher-icon" aria-hidden="true">✦</span><span>Assistant</span>
    </button>
    <section class="school-chat-panel" aria-label="Assistant Smart School" hidden>
      <header class="school-chat-header"><div><span class="chat-avatar" aria-hidden="true">S</span><div><b>Assistant Smart School</b><small>Guide rapide de la plateforme</small></div></div><button class="school-chat-close" type="button" aria-label="Fermer l’assistant">×</button></header>
      <div class="school-chat-messages" role="log" aria-live="polite" aria-relevant="additions text"></div>
      <div class="school-chat-suggestions" aria-label="Questions rapides"><button type="button">Créer une classe</button><button type="button">Rejoindre une classe</button><button type="button">Réserver une salle</button><button type="button">Demander un document</button></div>
      <p class="school-chat-privacy">Ne partage pas ton mot de passe ni tes informations bancaires.</p>
      <form class="school-chat-form"><label class="visually-hidden" for="school-chat-input">Ta question</label><input id="school-chat-input" name="question" maxlength="500" autocomplete="off" placeholder="Écris ta question…" required><button type="submit" aria-label="Envoyer">↑</button></form>
    </section>`;
  document.body.append(widget);

  const launcher = widget.querySelector('.school-chat-launcher');
  const panel = widget.querySelector('.school-chat-panel');
  const messages = widget.querySelector('.school-chat-messages');
  const input = widget.querySelector('#school-chat-input');
  const suggestions = widget.querySelector('.school-chat-suggestions');

  const accentFold = value => value.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const has = (value, pattern) => pattern.test(value);

  function detectLanguage(question) {
    if (/[\u0600-\u06ff]/.test(question)) return 'ar';
    if (/\b(kifach|kifash|bghit|bghiti|bghina|fin|wach|chno|chnu|3lach|3afak|salam|daba|mzyan|kayn|makay|ma kay|dyal|bghit ndir|n9der|nqder)\b/i.test(question)) return 'ary';
    if (/\b(the|how|where|what|can|please|class|assignment|attendance|schedule|room|field|document|help|join|create)\b/i.test(question)) return 'en';
    const pageLanguage = document.documentElement.lang;
    return ['fr', 'en', 'ar'].includes(pageLanguage) ? pageLanguage : 'fr';
  }

  const replies = {
    fr: {
      greeting: 'Bonjour ! Je peux te guider pour utiliser Smart School. Pose ta question ou choisis un sujet ci-dessous.',
      create: 'Pour créer une classe, connecte-toi avec le rôle Enseignant, ouvre « Mes classes », puis choisis « Créer une classe ». Le code d’invitation apparaîtra sur la carte de la classe.',
      join: 'Pour rejoindre une classe, connecte-toi avec le rôle Étudiant, ouvre « Mes classes », choisis « Rejoindre une classe », puis saisis le code reçu de ton enseignant.',
      qr: 'L’enseignant peut afficher un QR temporaire depuis la carte de sa classe. Le QR change régulièrement; les élèves doivent être connectés au même réseau local si le lien utilise une adresse locale.',
      course: 'Les cours sont dans l’onglet « Cours » de la classe. L’enseignant peut publier un chapitre, un lien ou un fichier; les étudiants peuvent ouvrir ou télécharger les supports.',
      td: 'Les supports de TD sont dans l’onglet « TD » de la classe. L’enseignant peut y ajouter un fichier ou un lien, et les étudiants peuvent le télécharger.',
      tp: 'Les supports de TP sont dans l’onglet « TP » de la classe. L’enseignant peut y ajouter un fichier ou un lien, et les étudiants peuvent le télécharger.',
      assignment: 'Ouvre « Devoirs / Examens » dans la classe. L’étudiant peut répondre et joindre un fichier; l’enseignant peut corriger le dépôt et écrire un commentaire.',
      grades: 'Les notes liées aux devoirs et examens sont affichées dans leurs cartes. L’étudiant voit ses résultats; l’enseignant saisit la note et son commentaire sur le dépôt.',
      attendance: 'Dans « Présence », l’enseignant choisit le jour et indique présent, absent ou en retard pour chaque étudiant. Les filtres permettent de retrouver un nom ou un jour.',
      absence: 'Dans « Absences », l’étudiant peut envoyer un motif et un justificatif PDF ou image. L’enseignant peut répondre dans la même rubrique.',
      schedule: 'L’emploi du temps se trouve dans l’onglet du même nom dans chaque classe. L’enseignant ajoute les créneaux; les étudiants consultent la grille hebdomadaire.',
      video: 'Dans « Visio », l’enseignant lance la séance et les étudiants rejoignent la salle Jitsi associée à la classe.',
      reservation: 'Pour demander une salle ou le terrain, ouvre « Contacter l’administration » dans la barre latérale, choisis « Réserver un espace », puis indique le lieu, le jour et l’horaire souhaités.',
      insurance: 'Ouvre « Contacter l’administration » puis « Assurance scolaire ». La demande et les consignes de paiement hors ligne restent dans Smart School. N’entre aucune donnée bancaire dans le chat.',
      document: 'Ouvre « Contacter l’administration », choisis « Demander un document », puis sélectionne l’attestation ou le relevé souhaité. Tu pourras suivre la réponse sur cette page.',
      admin: 'Dans « Contacter l’administration », choisis ce dont tu as besoin et envoie la demande. Les demandes et les réponses sont suivies dans Smart School.',
      settings: 'Les paramètres du compte sont dans la barre latérale : tu peux y modifier le nom, le mot de passe et le thème clair ou sombre. Le choix de langue est dans la barre du haut.',
      account: 'Depuis la page de connexion, choisis « Inscription », renseigne ton nom et ton e-mail, puis sélectionne le rôle Étudiant ou Enseignant. Ne partage jamais ton mot de passe.',
      people: 'L’onglet « Personnes » d’une classe affiche l’enseignant et les étudiants inscrits.',
      pro: 'Smart Class Pro est une offre annuelle de démonstration affichée à 20 $ pour 12 mois. Le paiement en ligne n’est pas activé; la page indique les conditions disponibles.',
      unknown: 'Je n’ai pas trouvé la réponse dans mon guide. Essaie : « rejoindre une classe », « déposer un devoir », « support TD », « absence » ou « réserver une salle ».',
      action: 'Ouvrir les services administratifs',
    },
    en: {
      greeting: 'Hello! I can help you use Smart School. Ask a question or choose a topic below.',
      create: 'To create a class, sign in as a Teacher, open “My classes”, then choose “Create a class”. The invitation code will appear on the class card.',
      join: 'To join a class, sign in as a Student, open “My classes”, choose “Join a class”, then enter the code from your teacher.',
      qr: 'A teacher can show a temporary QR code from the class card. Students may need to be on the same local network when the link uses a local address.',
      course: 'Course materials are in the class “Course materials” tab. Teachers can post chapters, links, and files; students can open or download them.',
      td: 'Tutorial supports are in the class “TD” tab. Teachers can add a file or link for students to download.',
      tp: 'Practical supports are in the class “TP” tab. Teachers can add a file or link for students to download.',
      assignment: 'Open “Assignments / Exams” in the class. Students can submit text or a file; teachers can grade and comment on submissions.',
      grades: 'Grades appear on the related assignment or exam cards. Students see their own results; teachers grade and comment on submissions.',
      attendance: 'In “Attendance”, teachers choose a day and mark each student present, absent, or late. Filters help find a student or day.',
      absence: 'In “Absences”, students can send a reason and a PDF or image. Teachers can respond in the same section.',
      schedule: 'Open “Timetable” in a class to view the weekly schedule. Teachers add time slots; students can view them.',
      video: 'Open “Video call” in the class. The teacher starts the session and students join the class Jitsi room.',
      reservation: 'To request a room or field, open “Contact administration” in the sidebar, choose “Reserve a space”, and enter the place, day, and time.',
      insurance: 'Open “Contact administration”, then “School insurance”. The request and offline payment instructions stay in Smart School. Do not enter banking details in chat.',
      document: 'Open “Contact administration”, choose “Request a document”, and select the certificate or report. You can track the reply there.',
      admin: 'Open “Contact administration”, choose what you need, and send the request. Requests and replies are tracked in Smart School.',
      settings: 'Account settings are in the sidebar. You can change your display name, password, and light/dark theme. Language is in the top bar.',
      account: 'On the sign-in page, choose “Sign up”, enter your name and email, then select Student or Teacher. Never share your password.',
      people: 'The class “People” tab lists the teacher and enrolled students.',
      pro: 'Smart Class Pro is a demo annual offer displayed at $20 for 12 months. Online payment is not enabled.',
      unknown: 'I could not find that in my guide. Try “join a class”, “submit work”, “TD support”, “absence”, or “reserve a room”.',
      action: 'Open administration services',
    },
    ar: {
      greeting: 'مرحباً! أستطيع إرشادك لاستخدام Smart School. اكتب سؤالك أو اختر موضوعاً أدناه.',
      create: 'لإنشاء قسم، سجّل الدخول بدور الأستاذ، وافتح «أقسامي» ثم اختر «إنشاء قسم». سيظهر رمز الدعوة على بطاقة القسم.',
      join: 'للانضمام إلى قسم، سجّل الدخول بدور الطالب، وافتح «أقسامي» ثم «الانضمام إلى قسم» وأدخل الرمز الذي أعطاك الأستاذ.',
      qr: 'يمكن للأستاذ عرض رمز QR مؤقت من بطاقة القسم. قد يحتاج الطلاب إلى الاتصال بالشبكة المحلية نفسها إذا كان الرابط محلياً.',
      course: 'تجد الدروس في تبويب «الدروس» داخل القسم. يستطيع الأستاذ نشر الفصول والروابط والملفات، ويمكن للطلاب فتحها أو تنزيلها.',
      td: 'تجد موارد TD في تبويب TD بالقسم. يستطيع الأستاذ إضافة ملف أو رابط ليحمّله الطلاب.',
      tp: 'تجد موارد TP في تبويب TP بالقسم. يستطيع الأستاذ إضافة ملف أو رابط ليحمّله الطلاب.',
      assignment: 'افتح «الواجبات والامتحانات» داخل القسم. يرسل الطالب إجابته أو ملفاً، ويستطيع الأستاذ التصحيح وإضافة تعليق.',
      grades: 'تظهر النقط في بطاقة الواجب أو الامتحان المرتبط بها. يرى الطالب نتائجه فقط، ويضيف الأستاذ النقطة والتعليق.',
      attendance: 'في «الحضور»، يختار الأستاذ اليوم ويسجل حاضر أو غائب أو متأخر لكل طالب. تساعد المرشحات في البحث بالاسم أو اليوم.',
      absence: 'في «الغياب»، يستطيع الطالب إرسال السبب ووثيقة PDF أو صورة، ويستطيع الأستاذ الرد في القسم نفسه.',
      schedule: 'افتح «جدول الحصص» داخل القسم لرؤية الأسبوع. يضيف الأستاذ الأوقات ويشاهدها الطلاب.',
      video: 'افتح «الفصل المرئي» داخل القسم. يبدأ الأستاذ الاجتماع وينضم الطلاب إلى غرفة Jitsi الخاصة بالقسم.',
      reservation: 'لطلب حجز قاعة أو ملعب، افتح «الاتصال بالإدارة» من القائمة، واختر حجز مكان ثم أدخل المكان واليوم والوقت.',
      insurance: 'افتح «الاتصال بالإدارة» ثم «التأمين المدرسي». يبقى الطلب وتعليمات الدفع خارج المنصة داخل Smart School. لا تكتب معلومات بنكية في المحادثة.',
      document: 'افتح «الاتصال بالإدارة»، واختر «طلب وثيقة»، ثم حدد الشهادة أو بيان النقط. يمكنك متابعة الرد هناك.',
      admin: 'افتح «الاتصال بالإدارة»، واختر ما تحتاجه وأرسل الطلب. تبقى الطلبات والردود داخل Smart School.',
      settings: 'إعدادات الحساب في القائمة الجانبية: يمكنك تغيير الاسم وكلمة المرور والمظهر الفاتح أو الداكن. اللغة في الشريط العلوي.',
      account: 'في صفحة الدخول اختر «التسجيل»، وأدخل اسمك وبريدك الإلكتروني ثم اختر دور الطالب أو الأستاذ. لا تشارك كلمة المرور.',
      people: 'يعرض تبويب «الأشخاص» داخل القسم الأستاذ والطلاب المسجلين.',
      pro: 'Smart Class Pro عرض تجريبي سنوي بسعر 20 دولاراً لمدة 12 شهراً. الدفع عبر الإنترنت غير مفعّل.',
      unknown: 'لم أجد الإجابة في الدليل. جرّب: «الانضمام إلى قسم»، «إرسال واجب»، «دعم TD»، «الغياب» أو «حجز قاعة».',
      action: 'فتح خدمات الإدارة',
    },
    ary: {
      greeting: 'Salam! nقدر n3awnk f Smart School. Sowelni 3la chi haja wla khtar men lmawadi3 li ta7t.',
      create: 'Bach tsayb classe, dkhol b rôle enseignant, sir l «Mes classes» w khtar «Créer une classe». Code dyal l’invitation ghadi yban f carte.',
      join: 'Bach tdkhol l classe, dkhol b rôle étudiant, sir l «Mes classes» w «Rejoindre une classe», w kteb code li 3tak l’enseignant.',
      qr: 'L’enseignant y9der yweri QR temporaire mn carte dyal classe. Ila lien fih adresse locale, khas talaba ykono f nafs réseau.',
      course: 'Les cours kaynin f tab «Cours». L’enseignant y9der yzid chapitre, lien wla fichier; talaba y9dro y7ello wla ytelechargiw support.',
      td: 'Support TD kayn f tab «TD». L’enseignant y9der yzid fichier wla lien, w talaba ytelechargiw.',
      tp: 'Support TP kayn f tab «TP». L’enseignant y9der yzid fichier wla lien, w talaba ytelechargiw.',
      assignment: 'Dkhol l «Devoirs / Examens» f classe. T9der tkteb jawb wla tzid fichier; l’enseignant y9der ysa7e7 w ykteb commentaire.',
      grades: 'Notes kaybano f carte dyal devoir/examen. Talib kaychof ghir natayjo, w l’enseignant kayzid note w commentaire.',
      attendance: 'F «Présence», l’enseignant kaykhtar nhar w kay3lem présent, absent wla retard 3la kol talib. T9der t9elleb b smiya w nhar.',
      absence: 'F «Absences», talib y9der yseft sabab w justificatif PDF wla tswira; l’enseignant kayjawbo tema.',
      schedule: 'Planning kayn f tab «Emploi du temps» dyal classe. L’enseignant kayzid les horaires w talaba kaychofhom.',
      video: 'Dkhol l «Visio» f classe. L’enseignant kaybda séance w talaba kaydkhlo l salle Jitsi.',
      reservation: 'Bach tطلب salle wla terrain, dkhol l «Contacter l’administration» f sidebar, khtar «Réserver un espace», w 3mer blassa, nhar w sa3a.',
      insurance: 'Dkhol l «Contacter l’administration» w khtar «Assurance scolaire». Talab w ta3limat dyal khlass hors ligne kayb9aw f Smart School. Matkteb 7ta ma3loma bancaire f chat.',
      document: 'Dkhol l «Contacter l’administration», khtar «Demander un document», w 3yen chno bghiti. T9der ttab3 réponse tema.',
      admin: 'Dkhol l «Contacter l’administration», khtar chno mehtaj w seft talab. Talabat w jawab kayb9aw f Smart School.',
      settings: 'Paramètres kaynin f sidebar: t9der tbdel smiya, mot de passe w theme clair/sombre. Logha f header fo9.',
      account: 'F page connexion khtar «Inscription», dkhel smitek w email, w khtar rôle étudiant wla enseignant. Mat3tich mot de passe l chi wa7ed.',
      people: 'Tab «Personnes» kayweri l’enseignant w talaba li dakhlin l classe.',
      pro: 'Smart Class Pro offre de démo dyal 3am b 20 dollar. Paiement online mazal ma mفعّلch.',
      unknown: 'Ma l9itch jawab f guide dyali. Jرب: «code dyal classe», «devoir», «support TD», «absence» wla «réserver salle».',
      action: '7ell services dyal l’administration',
    },
  };

  function identifyIntent(question) {
    const raw = question.toLocaleLowerCase('fr');
    const q = accentFold(question);
    if (/\b(مرحبا|سلام|السلام عليكم|صباح الخير|مساء الخير)\b/.test(raw) || /\b(salam|bonjour|hello|hi|sba7|sbah)\b/.test(q)) return 'greeting';
    if (/assurance|تأمين|التأمين|insurance/.test(raw) || /assurance|insurance|khallas.*assur/.test(q)) return 'insurance';
    if (/reserv|حجز|احجز|réserver|reserve/.test(raw) || /reserv|salle|terrain|terrain/.test(q)) return 'reservation';
    if (/وثيقة|شهادة|وثائق|document|attestation|relevé|releve/.test(raw) || /document|attestation|releve|wati9|watiqa|war9a/.test(q)) return 'document';
    if (/إدارة|الادارة|الإدارة|administration|admin|contact/.test(raw) || /administration|contact admin|contacter l admin/.test(q)) return 'admin';
    if (/\bqr\b|رمز|باركود/.test(raw) || /\bqr\b|qrcode|code.*qr/.test(q)) return 'qr';
    if (/\btd\b/.test(q) || /travaux dirigés/.test(raw)) return 'td';
    if (/\btp\b/.test(q) || /travaux pratiques/.test(raw)) return 'tp';
    if (/واجب|امتحان|اختبار|devoir|examen|assignment|submit|rendre|déposer|deposer/.test(raw) || /devoir|examen|assignment|rendre|deposer|nsift.*devoir/.test(q)) return 'assignment';
    if (/معدل|نقطة|النقط|ملاحظات|grade|moyenne|note/.test(raw) || /grade|moyenne|note|n9ta|no9ta|noqat/.test(q)) return 'grades';
    if (/غياب|حضور|متأخر|تبرير|absence|présence|presence|retard|justificatif|attendance/.test(raw) || /absence|presence|retard|justificatif|attendance|ghiyab|7odour/.test(q)) return 'absence';
    if (/جدول|توقيت|emploi du temps|horaire|planning|timetable/.test(raw) || /emploi|horaire|planning|timetable|plannig/.test(q)) return 'schedule';
    if (/فيديو|اجتماع|visioconférence|visio|jitsi|meet/.test(raw) || /video|visio|jitsi|meet|zoom/.test(q)) return 'video';
    if (/cours|دروس|درس|support|chapitre|fichier|pdf|دعم/.test(raw) || /cours|support|chapitre|fichier|pdf|dars/.test(q)) return 'course';
    if (/شعبة|مسلك|module|filière|filiere|مادة/.test(raw) || /filiere|module|madda|homa|grs|\bge\b/.test(q)) return 'course';
    if (/إنشاء.*قسم|إنشاء.*صف|انشاء.*قسم|أنشئ.*قسم/.test(raw) || /cree|creer.*classe|nouvelle classe|create.*class|sayb.*classe/.test(q)) return 'create';
    if (/الانضمام|انضم|code|رمز الدعوة|invitation|join/.test(raw) || /rejoindre|invitation|join|code.*classe|code.*classe|dkhol.*classe/.test(q)) return 'join';
    if (/إعدادات|كلمة المرور|كلمة السر|اللغة|المظهر|paramètres|mot de passe|langue|thème|theme/.test(raw) || /parametre|mot de passe|password|langue|language|theme|setting|settings/.test(q)) return 'settings';
    if (/شخص|أستاذ|طالب|personnes|enseignant|étudiant|etudiant|people/.test(raw) || /personne|enseignant|etudiant|people|teacher|student/.test(q)) return 'people';
    if (/pro|20\s*\$|smart class/.test(q)) return 'pro';
    if (/حساب|تسجيل|دخول|inscription|connexion|login|sign up|account/.test(raw) || /inscri|connexion|login|account|mot de passe|sign up/.test(q)) return 'account';
    return 'unknown';
  }

  function addMessage(text, author, action = null) {
    const bubble = document.createElement('div');
    bubble.className = `school-chat-message ${author}`;
    const copy = document.createElement('p');
    copy.textContent = text;
    bubble.append(copy);
    if (action) {
      const link = document.createElement('a');
      link.className = 'school-chat-action';
      link.href = action.href;
      link.textContent = action.label;
      bubble.append(link);
    }
    messages.append(bubble);
    messages.scrollTop = messages.scrollHeight;
  }

  function responseFor(question) {
    const language = detectLanguage(question);
    const copy = replies[language] || replies.fr;
    const intent = identifyIntent(question);
    const response = {text: copy[intent] || copy.unknown};
    if (['reservation','insurance','document','admin'].includes(intent)) {
      response.action = {href:'/pages/services.html', label:copy.action};
    }
    return response;
  }

  function openChat() {
    panel.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    if (!messages.childElementCount) {
      const language = detectLanguage('');
      addMessage((replies[language] || replies.fr).greeting, 'bot');
    }
    input.focus();
  }

  function closeChat() {
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    launcher.focus();
  }

  function send(question) {
    const value = question.trim();
    if (!value) return;
    addMessage(value, 'user');
    const typing = document.createElement('p');
    typing.className = 'school-chat-message bot chat-typing';
    typing.textContent = '…';
    typing.setAttribute('aria-label', 'Réponse en préparation');
    messages.append(typing);
    messages.scrollTop = messages.scrollHeight;
    input.value = '';
    window.setTimeout(() => {
      const response = responseFor(value);
      typing.remove();
      addMessage(response.text, 'bot', response.action);
    }, 180);
  }

  launcher.addEventListener('click', () => panel.hidden ? openChat() : closeChat());
  widget.querySelector('.school-chat-close').addEventListener('click', closeChat);
  widget.querySelector('.school-chat-form').addEventListener('submit', event => {
    event.preventDefault();
    send(input.value);
  });
  suggestions.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button) send(button.textContent);
  });
  document.querySelectorAll('[data-open-chat]').forEach(link => link.addEventListener('click', event => {
    event.preventDefault();
    openChat();
    if (link.hasAttribute('data-admin-contact')) send('Je souhaite contacter l’administration');
  }));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) closeChat();
  });
})();
