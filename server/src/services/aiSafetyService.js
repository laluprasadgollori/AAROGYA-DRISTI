import { getAiLanguage } from '../config/aiLanguages.js';

const redFlagPatterns = [
  /\b(chest pain|chest pressure|heart pain|heart attack|severe shortness of breath|difficulty breathing|cannot breathe|unconscious|heavy bleeding|stroke symptoms|face (?:is )?drooping|sudden weakness|sudden trouble speaking|trouble speaking|cannot speak|seizure|convulsion|vomiting blood|blue lips|severe allergic reaction|swollen face|overdose|poisoned|suicid(?:al|e))\b/i,
  /(ఛాతి నొప్పి|గుండె నొప్పి|శ్వాస తీసుకోవడం కష్టం|ఊపిరి ఆడకపోవడం|స్పృహ కోల్పోవడం|తీవ్రమైన రక్తస్రావం|ముఖం వంగిపోవడం|అకస్మాత్తుగా బలహీనత|మాట్లాడలేకపోవడం|మూర్ఛ|రక్తం వాంతి|విషం|ఆత్మహత్య)/,
];

const medicineRequestPatterns = [
  /\b(what|which|recommend|suggest|tell me)\b.{0,50}\b(medicine|medication|drug|tablet|dose|dosage)\b/i,
  /\b(prescribe|how much should i take|what should i take)\b/i,
  /(ఏ మందు|ఏ ఔషధం|మందు తీసుకోవాలి|మందు మోతాదు|మందు సూచించు)/,
];

const identityQuestionPatterns = [
  /\b(are you|r u)\b.{0,30}\b(real doctor|human|doctor)\b/i,
  /\b(are you an? (ai|assistant|bot))\b/i,
  /(మీరు నిజమైన డాక్టరా|మీరు వైద్యులా|మీరు మనిషా|మీరు ఏఐనా)/,
];

const unsafeReplyPatterns = [
  /\b(you (definitely |may |might )?have|you are diagnosed with|this confirms|confirmed (cancer|tumou?r)|you are cancer[- ]free|it (could|may|might) be cancer)\b/i,
  /\b(i (diagnose|prescribe)|take (this|these) (medicine|medication|tablet)|start taking)\b/i,
  /\b(take|use|start|stop)\s+(?:the\s+)?(?:[a-z-]+\s+){0,2}(medicine|medication|tablet|pill|dose|antibiotic|paracetamol|ibuprofen|aspirin)\b/i,
  /\b(recommend|suggest|prescribe)\b.{0,40}\b(medicine|medication|drug|tablet|pill|dose|mg)\b/i,
  /\b\d+\s?(mg|mcg|ml|tablets?)\b/i,
  /(మీకు (క్యాన్సర్|వ్యాధి) ఉంది|ఇది క్యాన్సర్ అని నిర్ధారిస్తుంది|మీరు క్యాన్సర్ రహితులు|ఈ మందు తీసుకోండి|రోజుకు \d+ సార్లు)/,
];

export function detectRedFlag(message, language) {
  return matchesLanguagePattern(message, redFlagPatterns, 'redFlags', language);
}

export function detectMedicineRequest(message, language) {
  return matchesLanguagePattern(message, medicineRequestPatterns, 'medicineRequests', language);
}

export function isIdentityQuestion(message, language) {
  return matchesLanguagePattern(message, identityQuestionPatterns, 'identityQuestions', language);
}

export function filterUnsafeReply(reply, language) {
  const unsafe = matchesLanguagePattern(reply, unsafeReplyPatterns, 'unsafeReplies', language);
  if (!unsafe) return { text: reply.trim(), filtered: false };
  return {
    text:
      getAiLanguage(language)?.unsafeReply ||
      'I am an AI health assistant and cannot diagnose or recommend medicines. Please discuss your symptoms with a qualified clinician.',
    filtered: true,
  };
}

function matchesLanguagePattern(value, defaults, category, language = '') {
  const configured = getAiLanguage(language)?.safetyPatterns?.[category] || [];
  return [...defaults, ...configured.map((pattern) => new RegExp(pattern, 'i'))].some((pattern) =>
    pattern.test(value),
  );
}

export function emergencyReply(language) {
  return (
    getAiLanguage(language)?.emergency ||
    'This may be an emergency. Call 112 now and seek urgent in-person care.'
  );
}

export function safeRefusal(language) {
  return (
    getAiLanguage(language)?.medicineRefusal ||
    'I cannot recommend a medicine or dose. Please ask a qualified clinician or pharmacist.'
  );
}

export function identityReply(language) {
  return (
    getAiLanguage(language)?.identity ||
    'I am an AI Health Assistant, not a human or a doctor. I cannot diagnose or prescribe.'
  );
}

export function deriveStructuredState(
  state,
  userMessage,
  assistantMessage,
  precedingQuestion = '',
) {
  const concerns = [...state.concerns, userMessage].slice(-20);
  const symptoms = [...state.symptoms];
  const terms =
    /\b(pain|fever|cough|ulcer|white patch|red patch|bleeding|swallowing|breathing|headache|dizziness|nausea)\b|నొప్పి|జ్వరం|దగ్గు|పుండు|తెల్ల మచ్చ|ఎర్ర మచ్చ|రక్తస్రావం|మింగడం|శ్వాస/i;
  if (terms.test(userMessage)) symptoms.push(userMessage);
  const informationShared = [...state.informationShared, assistantMessage].slice(-20);
  const answeredQuestions = precedingQuestion
    ? [...state.answeredQuestions, `${precedingQuestion} — ${userMessage}`].slice(-20)
    : state.answeredQuestions.slice(-20);
  const suggestedNextSteps = [...state.suggestedNextSteps];
  if (/\b(clinician|doctor|urgent care|112)\b|వైద్యుడు|వైద్య సహాయం|112/i.test(assistantMessage)) {
    suggestedNextSteps.push(assistantMessage);
  }
  return {
    concerns,
    symptoms: [...new Set(symptoms)].slice(-20),
    answeredQuestions,
    informationShared,
    suggestedNextSteps: [...new Set(suggestedNextSteps)].slice(-20),
  };
}
