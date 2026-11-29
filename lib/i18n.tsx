"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type Locale = "en" | "hi";

const EN = {
  "lang.switch": "हिन्दी",
  "nav.report": "Report an animal",
  "nav.track": "Track a case",
  "nav.how": "How it works",
  "nav.responder": "Responder login",
  "nav.reportNow": "Report now",

  "hero.eyebrow": "Verified NGOs · Veterinarians · Authorities - one network",
  "hero.h1a": "Every animal in need,",
  "hero.h1b": "reached faster.",
  "hero.sub": "See an injured, trapped or sick animal? Report it in under a minute. JeevRaksha triages the case, alerts the nearest verified rescuer, and lets you follow it live all the way to recovery.",
  "hero.cta1": "Report an animal",
  "hero.cta2": "Track a case",
  "hero.trust1": "Under a minute to report",
  "hero.trust2": "Verified responders only",
  "hero.trust3": "Live updates to recovery",
  "hero.safety": "Safety first: never attempt a dangerous rescue yourself. Keep your distance and let trained responders handle it.",
  "hero.live": "Live network",
  "hero.reconnecting": "Reconnecting…",
  "legend.responder": "Responder",

  "stats.active": "Active cases",
  "stats.critical": "Critical right now",
  "stats.helped": "Animals helped",
  "stats.avg": "Average response time",

  "how.title": "From “someone should help” to help on the way",
  "how.sub": "Three simple steps, with every step visible to everyone involved.",
  "step1.t": "Report in a minute",
  "step1.b": "Share a photo, what you see and the exact spot. Search an address or drop a pin - no account needed.",
  "step2.t": "Triaged and matched",
  "step2.b": "The case is scored Critical to Low and sent to the nearest verified NGO that can handle that animal.",
  "step3.t": "Follow it live",
  "step3.b": "Watch the rescuer's route and ETA, then every step through vet care, recovery and release.",

  "feat.eyebrow": "Built for trust",
  "feat.title": "Designed so no animal falls through the cracks",
  "f1.t": "Instant triage",
  "f1.b": "Symptoms, species and hazards are scored so the most urgent animals are handled first.",
  "f2.t": "Nearest verified help",
  "f2.b": "Only approved, available responders that can handle the species are ever alerted.",
  "f3.t": "Never ignored",
  "f3.b": "No response within the time limit? The case moves to the next NGO, then to the authorities.",
  "f4.t": "Real routes & ETA",
  "f4.b": "Road directions and arrival estimates for rescuers - and for you, while you wait.",
  "f5.t": "Animal digital record",
  "f5.b": "Each animal gets an ID and QR code carrying its rescue and treatment history.",
  "f6.t": "Trusted & private",
  "f6.b": "Verified organisations, audit trails, fake-report screening. Your phone number is never public.",

  "cta.eyebrow": "For NGOs, veterinarians and government bodies",
  "cta.title": "Join the rescue network",
  "cta.body": "Register your organisation, get verified by the Animal Welfare authority, and start receiving nearby cases with routes, resource assignment and full case tracking.",
  "cta.register": "Register organisation",
  "cta.signin": "Sign in",

  "rep.title": "Report an animal in need",
  "rep.sub": "It takes under a minute. The nearest verified rescuer is alerted straight away.",
  "rep.alert": "Stay at a safe distance. Do not touch injured, frightened or aggressive animals, and never enter water, traffic, wells or burning areas to help. Trained rescuers are on the way.",
  "rep.s1": "What happened?",
  "rep.s1sub": "Pick the closest match",
  "type.injured": "Injured",
  "type.injured.h": "Wound, limp, hit by vehicle",
  "type.trapped": "Trapped",
  "type.trapped.h": "Stuck in a drain, well, net",
  "type.sick": "Sick / weak",
  "type.sick.h": "Not eating, shivering, fits",
  "type.attacked": "Attacked / abused",
  "type.attacked.h": "Bitten, beaten, cruelty",
  "type.abandoned": "Abandoned",
  "type.abandoned.h": "Orphaned young, left behind",
  "type.other": "Something else",
  "type.other.h": "Anything that needs help",
  "rep.animal": "Animal",
  "species.dog": "Dog",
  "species.cat": "Cat",
  "species.cow": "Cow",
  "species.buffalo": "Buffalo",
  "species.horse": "Horse",
  "species.bird": "Bird",
  "species.monkey": "Monkey",
  "species.snake": "Snake",
  "species.wildlife": "Wildlife",
  "species.other": "Other",
  "rep.desc": "What do you see?",
  "rep.descPh": "e.g. Dog hit by a car, bleeding from the back leg and can't stand up",
  "rep.photo": "Photo (optional, helps rescuers prepare)",
  "rep.addPhoto": "Add a photo",
  "rep.s3": "Your contact details",
  "rep.s3sub": "Only the assigned rescuer sees your number",
  "rep.name": "Your name (optional)",
  "rep.phone": "Phone number *",
  "rep.email": "Email for updates (optional)",
  "rep.ack": "I will keep a safe distance and will not attempt a dangerous rescue myself.",
  "rep.send": "Send report",
  "rep.sending": "Sending report…",
  "rep.s2": "Where is the animal?",
  "rep.s2sub": "Search, use GPS, or tap the map",
  "rep.search": "Search address, area or landmark…",
  "rep.useLoc": "Use my current location",
  "rep.locating": "Locating…",
  "rep.landmark": "Landmark / directions",
  "rep.triage": "Live triage",
  "rep.triageHint": "Describe the situation and we'll show how urgent it looks.",
  "rep.urgency": "urgency score",
  "err.loc": "Tell us where the animal is: search for an address, use your current location, or tap the map.",
  "err.desc": "Please describe what you see (a few words is enough).",
  "err.phone": "Please enter a valid phone number so the rescuer can reach you.",
  "err.ack": "Please confirm the safety notice.",

  "rcpt.title": "Report received",
  "rcpt.sub": "Your report was triaged and sent to the nearest verified rescuer. Keep your phone nearby: they may call for directions.",
  "rcpt.id": "Your case ID",
  "rcpt.copy": "Copy ID",
  "rcpt.copied": "Copied!",
  "rcpt.save": "Save this ID to check progress at any time.",
  "rcpt.track": "Track this case live",
  "rcpt.home": "Back to home",
  "rcpt.offlineT": "Saved on your phone",
  "rcpt.offlineB": "You're offline, so this report is stored on your device and will be sent automatically as soon as you're back online.",

  "offline.banner": "You're offline. You can still write a report - it will be sent automatically.",
  "offline.queued": "You're offline. {n} report(s) saved - they'll be sent when you're back online.",
  "offline.sending": "Sending {n} saved report(s)…",
  "offline.sent": "Your saved report was sent:",
  "offline.track": "Track",

  "trk.status": "Status",
  "trk.responder": "Responder",
  "trk.rescuer": "Rescuer",
  "trk.vehicle": "Vehicle",
  "trk.vet": "Veterinarian",
  "trk.animalId": "Animal ID",
  "trk.waiting": "Waiting for",
  "trk.none": "Not assigned yet",
  "trk.reported": "What was reported",
  "trk.timeline": "Timeline",
  "trk.advice": "Safety advice",
  "trk.live": "live",
  "trk.help": "Help is about {m} away",
  "trk.etaSub": "{km} km by road from {name} (estimate)",
  "trk.title": "Track a case",
  "trk.desc": "Enter the case ID you received when you reported (it looks like JR-AB12CD).",
  "trk.mine": "Your recent reports",
  "trk.noneMine": "No reports on this device yet.",

  "msg.title": "Message the rescue team",
  "msg.sub": "Private chat - no phone numbers are shared.",
  "msg.ph": "Write a message…",
  "msg.send": "Send",
  "msg.empty": "No messages yet. Use this to share a gate code, directions, or if the animal moves.",
  "msg.you": "You",
  "msg.team": "Rescue team",
  "erase.btn": "Delete my data",
  "erase.confirm": "This permanently removes your name, phone, email, photo and messages from this case. Continue?",
  "erase.done": "Your personal data was erased.",

  "stage.reported": "Reported",
  "stage.assigned": "Assigned",
  "stage.rescue": "Rescue",
  "stage.treatment": "Vet treatment",
  "stage.recovery": "Recovery",
  "stage.shelter": "Shelter / Release",
  "stage.closed": "Closed",
  "prio.critical": "critical",
  "prio.high": "high",
  "prio.medium": "medium",
  "prio.low": "low",

  "foot.citizens": "For citizens",
  "foot.responders": "For responders",
  "foot.blurb": "A coordination platform that connects citizens with verified NGOs, veterinarians, shelters and authorities, so every animal in need is reached faster and followed until recovery.",
  "foot.emergency": "In an emergency, call your local animal helpline or veterinarian. Never put yourself at risk to rescue an animal. JeevRaksha is a coordination tool and does not replace emergency services.",
  "foot.privacy": "Privacy",
  "foot.terms": "Terms",
} as const;

export type Key = keyof typeof EN;

const HI: Partial<Record<Key, string>> = {
  "lang.switch": "English",
  "nav.report": "जानवर की रिपोर्ट करें",
  "nav.track": "केस ट्रैक करें",
  "nav.how": "यह कैसे काम करता है",
  "nav.responder": "रेस्क्यू टीम लॉगिन",
  "nav.reportNow": "अभी रिपोर्ट करें",

  "hero.eyebrow": "सत्यापित एनजीओ · पशु चिकित्सक · प्रशासन - एक नेटवर्क",
  "hero.h1a": "हर ज़रूरतमंद जानवर तक,",
  "hero.h1b": "अब और तेज़ी से मदद।",
  "hero.sub": "किसी घायल, फँसे या बीमार जानवर को देखा? एक मिनट से कम में रिपोर्ट करें। JeevRaksha मामले की प्राथमिकता तय करता है, सबसे नज़दीकी सत्यापित रेस्क्यूअर को सूचित करता है और रिकवरी तक आप इसे लाइव देख सकते हैं।",
  "hero.cta1": "जानवर की रिपोर्ट करें",
  "hero.cta2": "केस ट्रैक करें",
  "hero.trust1": "रिपोर्ट में एक मिनट से कम",
  "hero.trust2": "केवल सत्यापित रेस्क्यूअर",
  "hero.trust3": "रिकवरी तक लाइव अपडेट",
  "hero.safety": "पहले सुरक्षा: कभी भी खुद ख़तरनाक रेस्क्यू की कोशिश न करें। दूरी बनाए रखें और प्रशिक्षित रेस्क्यूअर को संभालने दें।",
  "hero.live": "लाइव नेटवर्क",
  "hero.reconnecting": "दोबारा जुड़ रहे हैं…",
  "legend.responder": "रेस्क्यू टीम",

  "stats.active": "सक्रिय मामले",
  "stats.critical": "अभी गंभीर",
  "stats.helped": "मदद पाए जानवर",
  "stats.avg": "औसत प्रतिक्रिया समय",

  "how.title": "“कोई मदद करे” से “मदद रास्ते में है” तक",
  "how.sub": "तीन आसान चरण, और हर चरण सभी को दिखाई देता है।",
  "step1.t": "एक मिनट में रिपोर्ट करें",
  "step1.b": "फोटो, जो दिख रहा है और सटीक जगह बताएँ। पता खोजें या पिन लगाएँ - अकाउंट की ज़रूरत नहीं।",
  "step2.t": "प्राथमिकता तय, सही टीम से मिलान",
  "step2.b": "मामले को गंभीर से सामान्य तक आँका जाता है और उस जानवर को संभालने वाले सबसे नज़दीकी सत्यापित एनजीओ को भेजा जाता है।",
  "step3.t": "लाइव ट्रैक करें",
  "step3.b": "रेस्क्यूअर का रास्ता और पहुँचने का समय देखें, फिर इलाज, रिकवरी और रिहाई तक हर चरण।",

  "feat.eyebrow": "भरोसे के लिए बना",
  "feat.title": "ताकि कोई भी जानवर छूट न जाए",
  "f1.t": "तुरंत प्राथमिकता",
  "f1.b": "लक्षण, प्रजाति और जोखिम को आँका जाता है ताकि सबसे ज़रूरी जानवरों को पहले मदद मिले।",
  "f2.t": "सबसे नज़दीकी सत्यापित मदद",
  "f2.b": "केवल स्वीकृत, उपलब्ध और उस प्रजाति को संभालने वाली टीमों को ही सूचित किया जाता है।",
  "f3.t": "कभी अनदेखा नहीं",
  "f3.b": "तय समय में जवाब नहीं मिला? मामला अगले एनजीओ और फिर प्रशासन के पास चला जाता है।",
  "f4.t": "असली रास्ते और पहुँचने का समय",
  "f4.b": "रेस्क्यूअर के लिए और इंतज़ार करते आपके लिए भी सड़क के रास्ते और अनुमानित समय।",
  "f5.t": "जानवर का डिजिटल रिकॉर्ड",
  "f5.b": "हर जानवर को एक ID और QR कोड मिलता है जिसमें रेस्क्यू और इलाज का इतिहास होता है।",
  "f6.t": "भरोसेमंद और निजी",
  "f6.b": "सत्यापित संगठन, ऑडिट रिकॉर्ड और फ़र्ज़ी रिपोर्ट की जाँच। आपका फ़ोन नंबर कभी सार्वजनिक नहीं होता।",

  "cta.eyebrow": "एनजीओ, पशु चिकित्सकों और सरकारी निकायों के लिए",
  "cta.title": "रेस्क्यू नेटवर्क से जुड़ें",
  "cta.body": "अपना संगठन पंजीकृत करें, पशु कल्याण प्राधिकरण से सत्यापित हों और रास्तों, संसाधन आवंटन तथा पूरी केस ट्रैकिंग के साथ नज़दीकी मामले पाएँ।",
  "cta.register": "संगठन पंजीकृत करें",
  "cta.signin": "साइन इन",

  "rep.title": "ज़रूरतमंद जानवर की रिपोर्ट करें",
  "rep.sub": "एक मिनट से कम लगता है। सबसे नज़दीकी सत्यापित रेस्क्यूअर को तुरंत सूचना जाती है।",
  "rep.alert": "सुरक्षित दूरी बनाए रखें। घायल, डरे हुए या आक्रामक जानवरों को न छुएँ, और मदद के लिए कभी पानी, ट्रैफ़िक, कुएँ या जलते स्थान में न जाएँ। प्रशिक्षित रेस्क्यूअर रास्ते में हैं।",
  "rep.s1": "क्या हुआ?",
  "rep.s1sub": "सबसे नज़दीकी विकल्प चुनें",
  "type.injured": "घायल",
  "type.injured.h": "चोट, लंगड़ाना, वाहन से टक्कर",
  "type.trapped": "फँसा हुआ",
  "type.trapped.h": "नाली, कुएँ या जाल में फँसा",
  "type.sick": "बीमार / कमज़ोर",
  "type.sick.h": "खा नहीं रहा, काँप रहा, दौरे",
  "type.attacked": "हमला / क्रूरता",
  "type.attacked.h": "काटा गया, पीटा गया, क्रूरता",
  "type.abandoned": "छोड़ दिया गया",
  "type.abandoned.h": "अनाथ बच्चा, पीछे छूटा हुआ",
  "type.other": "कुछ और",
  "type.other.h": "कोई भी मदद की ज़रूरत",
  "rep.animal": "जानवर",
  "species.dog": "कुत्ता",
  "species.cat": "बिल्ली",
  "species.cow": "गाय",
  "species.buffalo": "भैंस",
  "species.horse": "घोड़ा",
  "species.bird": "पक्षी",
  "species.monkey": "बंदर",
  "species.snake": "साँप",
  "species.wildlife": "जंगली जानवर",
  "species.other": "अन्य",
  "rep.desc": "आपको क्या दिख रहा है?",
  "rep.descPh": "जैसे: कुत्ते को कार ने टक्कर मारी, पिछले पैर से खून बह रहा है और खड़ा नहीं हो पा रहा",
  "rep.photo": "फोटो (वैकल्पिक, रेस्क्यूअर को तैयारी में मदद)",
  "rep.addPhoto": "फोटो जोड़ें",
  "rep.s3": "आपकी संपर्क जानकारी",
  "rep.s3sub": "केवल नियुक्त रेस्क्यूअर आपका नंबर देखता है",
  "rep.name": "आपका नाम (वैकल्पिक)",
  "rep.phone": "फ़ोन नंबर *",
  "rep.email": "अपडेट के लिए ईमेल (वैकल्पिक)",
  "rep.ack": "मैं सुरक्षित दूरी रखूँगा/रखूँगी और खुद ख़तरनाक रेस्क्यू की कोशिश नहीं करूँगा/करूँगी।",
  "rep.send": "रिपोर्ट भेजें",
  "rep.sending": "रिपोर्ट भेजी जा रही है…",
  "rep.s2": "जानवर कहाँ है?",
  "rep.s2sub": "खोजें, GPS इस्तेमाल करें, या मैप पर टैप करें",
  "rep.search": "पता, इलाका या लैंडमार्क खोजें…",
  "rep.useLoc": "मेरी मौजूदा लोकेशन",
  "rep.locating": "ढूँढ रहे हैं…",
  "rep.landmark": "लैंडमार्क / रास्ता",
  "rep.triage": "लाइव प्राथमिकता",
  "rep.triageHint": "स्थिति बताइए, हम दिखाएँगे कि यह कितनी ज़रूरी लगती है।",
  "rep.urgency": "गंभीरता स्कोर",
  "err.loc": "बताइए जानवर कहाँ है: पता खोजें, मौजूदा लोकेशन इस्तेमाल करें, या मैप पर टैप करें।",
  "err.desc": "कृपया बताइए आपको क्या दिख रहा है (कुछ शब्द काफ़ी हैं)।",
  "err.phone": "कृपया सही फ़ोन नंबर दें ताकि रेस्क्यूअर आपसे संपर्क कर सके।",
  "err.ack": "कृपया सुरक्षा सूचना की पुष्टि करें।",

  "rcpt.title": "रिपोर्ट मिल गई",
  "rcpt.sub": "आपकी रिपोर्ट की प्राथमिकता तय कर सबसे नज़दीकी सत्यापित रेस्क्यूअर को भेज दी गई है। फ़ोन पास रखें: वे रास्ते के लिए कॉल कर सकते हैं।",
  "rcpt.id": "आपका केस ID",
  "rcpt.copy": "ID कॉपी करें",
  "rcpt.copied": "कॉपी हो गया!",
  "rcpt.save": "प्रगति देखने के लिए यह ID सहेज लें।",
  "rcpt.track": "केस लाइव ट्रैक करें",
  "rcpt.home": "होम पर लौटें",
  "rcpt.offlineT": "आपके फ़ोन में सहेजा गया",
  "rcpt.offlineB": "आप ऑफ़लाइन हैं, इसलिए यह रिपोर्ट आपके डिवाइस में सहेजी गई है और ऑनलाइन होते ही अपने-आप भेज दी जाएगी।",

  "offline.banner": "आप ऑफ़लाइन हैं। आप रिपोर्ट लिख सकते हैं - वह अपने-आप भेज दी जाएगी।",
  "offline.queued": "आप ऑफ़लाइन हैं। {n} रिपोर्ट सहेजी गई - ऑनलाइन होते ही भेज दी जाएँगी।",
  "offline.sending": "{n} सहेजी रिपोर्ट भेजी जा रही हैं…",
  "offline.sent": "आपकी सहेजी रिपोर्ट भेज दी गई:",
  "offline.track": "ट्रैक करें",

  "trk.status": "स्थिति",
  "trk.responder": "रेस्क्यू टीम",
  "trk.rescuer": "रेस्क्यूअर",
  "trk.vehicle": "वाहन",
  "trk.vet": "पशु चिकित्सक",
  "trk.animalId": "जानवर ID",
  "trk.waiting": "इंतज़ार है",
  "trk.none": "अभी नियुक्त नहीं",
  "trk.reported": "रिपोर्ट में क्या बताया गया",
  "trk.timeline": "टाइमलाइन",
  "trk.advice": "सुरक्षा सलाह",
  "trk.live": "लाइव",
  "trk.help": "मदद लगभग {m} दूर है",
  "trk.etaSub": "{name} से सड़क मार्ग से {km} किमी (अनुमान)",
  "trk.title": "केस ट्रैक करें",
  "trk.desc": "रिपोर्ट करते समय मिला केस ID दर्ज करें (जैसे JR-AB12CD)।",
  "trk.mine": "आपकी हाल की रिपोर्ट",
  "trk.noneMine": "इस डिवाइस पर अभी कोई रिपोर्ट नहीं।",

  "msg.title": "रेस्क्यू टीम को संदेश भेजें",
  "msg.sub": "निजी चैट - फ़ोन नंबर साझा नहीं होते।",
  "msg.ph": "संदेश लिखें…",
  "msg.send": "भेजें",
  "msg.empty": "अभी कोई संदेश नहीं। गेट या रास्ते की जानकारी, या जानवर के हिलने पर यहाँ लिखें।",
  "msg.you": "आप",
  "msg.team": "रेस्क्यू टीम",
  "erase.btn": "मेरा डेटा हटाएँ",
  "erase.confirm": "यह इस केस से आपका नाम, फ़ोन, ईमेल, फोटो और संदेश हमेशा के लिए हटा देगा। जारी रखें?",
  "erase.done": "आपका निजी डेटा हटा दिया गया।",

  "stage.reported": "रिपोर्ट हुई",
  "stage.assigned": "नियुक्त",
  "stage.rescue": "रेस्क्यू",
  "stage.treatment": "पशु चिकित्सा",
  "stage.recovery": "रिकवरी",
  "stage.shelter": "शेल्टर / रिहाई",
  "stage.closed": "बंद",
  "prio.critical": "गंभीर",
  "prio.high": "उच्च",
  "prio.medium": "मध्यम",
  "prio.low": "सामान्य",

  "foot.citizens": "नागरिकों के लिए",
  "foot.responders": "रेस्क्यू टीमों के लिए",
  "foot.blurb": "एक समन्वय मंच जो नागरिकों को सत्यापित एनजीओ, पशु चिकित्सकों, शेल्टरों और प्रशासन से जोड़ता है, ताकि हर ज़रूरतमंद जानवर तक जल्दी पहुँचा जा सके और रिकवरी तक उसका ध्यान रखा जा सके।",
  "foot.emergency": "आपात स्थिति में अपनी स्थानीय पशु हेल्पलाइन या पशु चिकित्सक को कॉल करें। किसी जानवर को बचाने के लिए कभी खुद को जोखिम में न डालें। JeevRaksha एक समन्वय उपकरण है, आपातकालीन सेवा का विकल्प नहीं।",
  "foot.privacy": "गोपनीयता",
  "foot.terms": "शर्तें",
};

const DICT: Record<Locale, Partial<Record<Key, string>>> = { en: EN, hi: HI };
const STORE = "jr:lang";

interface Ctx {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: Key, vars?: Record<string, string | number>) => string;
}

const LocaleCtx = createContext<Ctx>({ locale: "en", setLocale: () => {}, t: (k) => EN[k] });

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORE);
    } catch {
      /* storage blocked */
    }
    const l: Locale = saved === "hi" || saved === "en" ? saved : navigator.language?.toLowerCase().startsWith("hi") ? "hi" : "en";
    setLocaleState(l);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    try {
      localStorage.setItem(STORE, l);
    } catch {
      /* ignore */
    }
  }, []);

  const t = useCallback(
    (key: Key, vars?: Record<string, string | number>) => {
      let s = DICT[locale][key] ?? EN[key];
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
      return s;
    },
    [locale],
  );

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);
  return <LocaleCtx.Provider value={value}>{children}</LocaleCtx.Provider>;
}

export const useT = () => useContext(LocaleCtx).t;
export const useLocale = () => {
  const { locale, setLocale } = useContext(LocaleCtx);
  return { locale, setLocale };
};
