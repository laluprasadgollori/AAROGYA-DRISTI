import { Notification } from '../models/Notification.js';
import { SimulatedMessage } from '../models/SimulatedMessage.js';
import { publishNotification } from './notificationSocket.js';

export const reminderTemplates = {
  appointment_confirmation: {
    en: 'Your appointment has been confirmed. Check your schedule for details.',
    te: 'మీ అపాయింట్‌మెంట్ నిర్ధారించబడింది. వివరాల కోసం మీ షెడ్యూల్‌ని తనిఖీ చేయండి.',
  },
  appointment_reminder: {
    en: 'You have an upcoming appointment. Check your schedule for details.',
    te: 'మీకు త్వరలో అపాయింట్‌మెంట్ ఉంది. వివరాల కోసం మీ షెడ్యూల్‌ని తనిఖీ చేయండి.',
  },
  appointment_reschedule: {
    en: 'Your appointment time has changed. Check your schedule for details.',
    te: 'మీ అపాయింట్‌మెంట్ సమయం మారింది. వివరాల కోసం మీ షెడ్యూల్‌ని తనిఖీ చేయండి.',
  },
  missed_visit: {
    en: 'We could not connect at your scheduled appointment. Please contact your care team.',
    te: 'నిర్ణయించిన అపాయింట్‌మెంట్‌కు మీరు హాజరు కాలేకపోయారు. మీ సంరక్షణ బృందాన్ని సంప్రదించండి.',
  },
};

export async function recordSimulatedReminder(
  userRef,
  templateId,
  language = 'en',
  isSynthetic = false,
) {
  const message = reminderTemplates[templateId]?.[language] || reminderTemplates[templateId]?.en;
  if (!message) return [];
  return SimulatedMessage.create(
    ['sms', 'whatsapp'].map((channel) => ({
      userRef,
      channel,
      templateId,
      language: language === 'te' ? 'te' : 'en',
      message,
      isSynthetic,
    })),
  );
}

/**
 * Standard non-sensitive notification templates.
 * Explicitly guards against leaking any clinical condition name,
 * diagnosis, symptom, or sensitive medical terminology.
 */
const TEMPLATES = {
  appointment_update: {
    type: 'appointment',
    en: {
      title: 'Appointment Update',
      body: 'You have an appointment update. Check your schedule for details.',
    },
    te: {
      title: 'అపాయింట్‌మెంట్ అప్‌డేట్',
      body: 'మీ అపాయింట్‌మెంట్ అప్‌డేట్ చేయబడింది. వివరాల కోసం మీ షెడ్యూల్‌ని తనిఖీ చేయండి.',
    },
  },
  consultation_confirmed: {
    type: 'appointment',
    en: {
      title: 'Appointment Update',
      body: 'You have an appointment update. Your consultation has been confirmed.',
    },
    te: {
      title: 'అపాయింట్‌మెంట్ అప్‌డేట్',
      body: 'మీ సంప్రదింపు నిర్ధారించబడింది. షెడ్యూల్ ప్రకారం సమయానికి చేరండి.',
    },
  },
  consultation_rescheduled: {
    type: 'appointment',
    en: {
      title: 'Appointment Update',
      body: 'You have an appointment update. Your consultation has been rescheduled.',
    },
    te: {
      title: 'అపాయింట్‌మెంట్ అప్‌డేట్',
      body: 'మీ సంప్రదింపు సమయం మార్చబడింది. కొత్త సమయాన్ని తనిఖీ చేయండి.',
    },
  },
  consultation_cancelled: {
    type: 'appointment',
    en: {
      title: 'Appointment Update',
      body: 'You have an appointment update. Your consultation has been cancelled.',
    },
    te: {
      title: 'అపాయింట్‌మెంట్ అప్‌డేట్',
      body: 'మీ సంప్రదింపు రద్దు చేయబడింది.',
    },
  },
  task_recapture_requested: {
    type: 'task',
    en: {
      title: 'Patient Care Update',
      body: 'You have a patient update. Image recapture has been requested for a case in your village.',
    },
    te: {
      title: 'రోగి సంరక్షణ అప్‌డేట్',
      body: 'మీకు ఒక కేస్ అప్‌డేట్ ఉంది. చిత్రం పునఃగ్రహణం అవసరం.',
    },
  },
  task_more_info_requested: {
    type: 'task',
    en: {
      title: 'Patient Care Update',
      body: 'You have a patient update. Additional clinical details requested.',
    },
    te: {
      title: 'రోగి సంరక్షణ అప్‌డేట్',
      body: 'మీకు రోగి వివరాల అప్‌డేట్ ఉంది. అదనపు సమాచారం అందించండి.',
    },
  },
  referral_issued: {
    type: 'referral',
    en: {
      title: 'Care Referral Update',
      body: 'You have a referral update. A clinical referral slip is available.',
    },
    te: {
      title: 'రిఫెరల్ అప్‌డేట్',
      body: 'మీకు రిఫెరల్ అప్‌డేట్ ఉంది. క్లినికల్ రిఫెరల్ స్లిప్ సిద్ధంగా ఉంది.',
    },
  },
  doctor_access_request: {
    type: 'system',
    en: {
      title: 'Patient access request',
      body: 'A doctor has requested permission to view specific information. Review the request in your consent centre.',
    },
    te: {
      title: 'రోగి సమాచారం యాక్సెస్ అభ్యర్థన',
      body: 'నిర్దిష్ట సమాచారాన్ని చూడటానికి ఒక వైద్యుడు అనుమతి కోరారు. మీ సమ్మతి కేంద్రంలో అభ్యర్థనను పరిశీలించండి.',
    },
  },
  doctor_access_approved: {
    type: 'system',
    en: {
      title: 'Patient access decision',
      body: 'The patient approved an access request. You may view only the approved information while your care assignment remains active.',
    },
    te: {
      title: 'రోగి యాక్సెస్ నిర్ణయం',
      body: 'రోగి యాక్సెస్ అభ్యర్థనను ఆమోదించారు. మీ సంరక్షణ కేటాయింపు చురుకుగా ఉన్నంతవరకు ఆమోదించిన సమాచారాన్ని మాత్రమే చూడండి.',
    },
  },
  doctor_access_rejected: {
    type: 'system',
    en: {
      title: 'Patient access decision',
      body: 'The patient declined an access request. Patient information remains unavailable.',
    },
    te: {
      title: 'రోగి యాక్సెస్ నిర్ణయం',
      body: 'రోగి యాక్సెస్ అభ్యర్థనను తిరస్కరించారు. రోగి సమాచారం అందుబాటులో ఉండదు.',
    },
  },
  doctor_access_revoked: {
    type: 'system',
    en: {
      title: 'Patient access revoked',
      body: 'The patient revoked access approval. Patient information is no longer available.',
    },
    te: {
      title: 'రోగి యాక్సెస్ ఉపసంహరించబడింది',
      body: 'రోగి యాక్సెస్ అనుమతిని ఉపసంహరించారు. రోగి సమాచారం ఇకపై అందుబాటులో ఉండదు.',
    },
  },
  prescription_available: {
    type: 'system',
    en: {
      title: 'Health record update',
      body: 'A new health record is available. Sign in to view your records.',
    },
    te: {
      title: 'ఆరోగ్య రికార్డు అప్‌డేట్',
      body: 'కొత్త ఆరోగ్య రికార్డు అందుబాటులో ఉంది. మీ రికార్డులను చూడటానికి సైన్ ఇన్ చేయండి.',
    },
  },
};

/**
 * Creates and persists a strictly non-sensitive notification for a user.
 */
export async function sendNonSensitiveNotification(userRef, templateKey, language = 'en') {
  if (!userRef) return null;
  const template = TEMPLATES[templateKey] || TEMPLATES.appointment_update;
  const content = template[language] || template.en;

  const notification = await Notification.create({
    userRef,
    type: template.type,
    title: content.title,
    body: content.body,
    language: language === 'te' ? 'te' : 'en',
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
  });
  publishNotification(userRef, notification.toJSON());
  return notification;
}
