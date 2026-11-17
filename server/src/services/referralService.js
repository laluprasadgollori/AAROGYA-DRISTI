import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { generateReferralReference } from '../models/Referral.js';
import { Patient, User, Hospital } from '../models/index.js';

const teluguFontPath = fileURLToPath(
  new URL(
    '../../node_modules/@fontsource/noto-serif-telugu/files/noto-serif-telugu-telugu-400-normal.woff',
    import.meta.url,
  ),
);

/**
 * Approved sample rules to suggest a triage priority.
 * Always recorded as a rule suggestion, NEVER as a diagnosis.
 */
export function evaluateReferralPriorityRules({ symptoms = {}, findings = {} } = {}) {
  const allFindings = { ...findings };
  const allSymptoms = { ...symptoms };

  const lesionKeys = ['ulcer', 'whitePatch', 'redPatch', 'visibleGrowth'];
  const hasPersistentLesion = lesionKeys.some((key) => {
    const finding = allFindings[key] || allSymptoms[key];
    return Boolean(finding?.present && finding.durationDays != null && finding.durationDays > 14);
  });

  const hasBleeding = Boolean(allFindings.bleeding?.present || allSymptoms.bleeding?.present);
  const hasSwallowingDifficulty = Boolean(
    allFindings.swallowingDifficulty?.present || allSymptoms.swallowingDifficulty?.present,
  );

  // Urgent rule: lesion persisted over 2 weeks with swallowing difficulty or bleeding
  if (hasPersistentLesion && (hasSwallowingDifficulty || hasBleeding)) {
    const reasons = [];
    if (hasBleeding) reasons.push('bleeding');
    if (hasSwallowingDifficulty) reasons.push('swallowing difficulty');
    return {
      suggestedPriority: 'urgent',
      reason: `Automated priority rule suggestion: Lesion persisted over 2 weeks with ${reasons.join(' and ')}. Urgent specialist triage advised.`,
      isDiagnosis: false,
      evaluatedAt: new Date(),
    };
  }

  // Specialist rule: persistent lesion without red flags, or severe risk habits
  if (hasPersistentLesion) {
    return {
      suggestedPriority: 'specialist',
      reason:
        'Automated priority rule suggestion: Mucosal finding persisted over 2 weeks. Specialist evaluation advised.',
      isDiagnosis: false,
      evaluatedAt: new Date(),
    };
  }

  // Routine default
  return {
    suggestedPriority: 'routine',
    reason: 'Automated priority rule suggestion: Standard routine specialist appointment.',
    isDiagnosis: false,
    evaluatedAt: new Date(),
  };
}

/**
 * Generate a printable Telugu and English referral slip PDF.
 */
export async function createReferralSlipPdf(referral) {
  const [patient, doctor, hospital] = await Promise.all([
    Patient.findById(referral.patientRef).lean(),
    User.findById(referral.referredBy).select('name phone email hospitalRef').lean(),
    referral.hospitalRef ? Hospital.findById(referral.hospitalRef).lean() : null,
  ]);

  const document = new PDFDocument({
    size: 'A4',
    margins: { top: 40, bottom: 40, left: 45, right: 45 },
    info: {
      Title: `Referral Slip - ${referral.referenceNumber || 'Aarogya Drishti'}`,
      Author: 'Aarogya Drishti Healthcare Platform',
    },
  });

  const chunks = [];

  return new Promise((resolve, reject) => {
    document.on('data', (chunk) => chunks.push(chunk));
    document.on('error', reject);
    document.on('end', () => resolve(Buffer.concat(chunks)));

    try {
      document.registerFont('NotoSerifTelugu', teluguFontPath);
    } catch {
      // Fallback to standard Helvetica if font registration fails
    }

    // Header banner
    document.rect(45, 40, 505, 60).fill('#0f766e');
    document.fillColor('#ffffff').fontSize(16).text('AAROGYA DRISHTI / ఆరోగ్య దృష్టి', 60, 50);
    document.fontSize(11).text('CLINICAL REFERRAL SLIP / రోగి రిఫెరల్ పత్రం', 60, 72);

    document.fillColor('#1f2937');
    document.moveDown(3);

    // Reference & Date Box
    const refNum = referral.referenceNumber || generateReferralReference();
    const refDate = referral.referredAt
      ? new Date(referral.referredAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
      : new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

    document
      .fontSize(10)
      .fillColor('#4b5563')
      .text(`Reference No / రిఫరెన్స్ సంఖ్య: ${refNum}`, 50, 115)
      .text(`Date & Time / తేదీ మరియు సమయం: ${refDate}`, 50, 130);

    document.moveTo(45, 150).lineTo(550, 150).stroke('#d1d5db');

    // Patient Details Section
    document.moveDown(2);
    document.fontSize(12).fillColor('#0f766e').text('PATIENT INFORMATION / రోగి వివరాలు', 50, 160);

    const ptName = patient?.name || 'N/A';
    const ptCode = patient?.patientCode || 'N/A';
    const ptAge = patient?.age != null ? `${patient.age} yrs` : '—';
    const ptSex = patient?.sex || '—';
    const ptVillage = patient?.village || '—';

    document
      .fontSize(10)
      .fillColor('#1f2937')
      .text(`Name / పేరు: ${ptName}`, 50, 180)
      .text(`Patient Code / రోగి సంకేతం: ${ptCode}`, 300, 180)
      .text(`Age / Sex / వయస్సు / లింగం: ${ptAge} / ${ptSex}`, 50, 198)
      .text(`Village / District / గ్రామం: ${ptVillage}`, 300, 198);

    document.moveTo(45, 220).lineTo(550, 220).stroke('#d1d5db');

    // Referral Details Section
    document.fontSize(12).fillColor('#0f766e').text('REFERRAL DETAILS / రిఫెరల్ వివరాలు', 50, 230);

    const specialty = referral.specialty || 'Specialist Consultation';
    const dest = referral.destinationName || hospital?.name || 'Tertiary Care Center';
    const priority = referral.priority || referral.urgency || 'routine';
    const priorityTelugu =
      priority === 'urgent'
        ? 'అత్యవసరం (Urgent)'
        : priority === 'specialist'
          ? 'నిపుణుల పరిశీలన (Specialist)'
          : 'సాధారణ (Routine)';

    document
      .fontSize(10)
      .fillColor('#1f2937')
      .text(`Specialty Requested / సూచించిన విభాగం: ${specialty}`, 50, 250)
      .text(`Destination Hospital / ఆసుపత్రి: ${dest}`, 50, 268)
      .text(`Priority Level / ప్రాధాన్యత: ${priority.toUpperCase()} - ${priorityTelugu}`, 50, 286);

    // Reason
    document
      .fontSize(10)
      .fillColor('#1f2937')
      .text('Clinical Reason / రిఫెరల్ కారణం:', 50, 310)
      .fontSize(10)
      .fillColor('#374151')
      .text(referral.reason || 'Specialist evaluation and management requested.', 60, 326, {
        width: 480,
      });

    // Rule Suggestion Note (Non-diagnostic disclaimer)
    document.rect(45, 380, 505, 55).fill('#fef3c7');
    document
      .fillColor('#92400e')
      .fontSize(9)
      .text('TRIAGE PRIORITY RULE SUGGESTION / ట్రయాజ్ ప్రాధాన్యత సూచన:', 55, 388)
      .fontSize(9)
      .text(
        referral.ruleSuggestion?.reason ||
          'Sample rule evaluated based on lesion duration and presenting symptoms. Editable by clinician.',
        55,
        402,
        { width: 485 },
      )
      .fontSize(8)
      .text(
        'Notice: This is an automated priority suggestion for scheduling triage only. NEVER a clinical diagnosis / ఇది ప్రాధాన్యత సూచన మాత్రమే, వైద్య నిర్ధారణ కాదు.',
        55,
        418,
        { width: 485 },
      );

    // Clinician Signature Section
    document.moveDown(3);
    const referringDocName = doctor?.name ? `Dr. ${doctor.name}` : 'Attending Clinician';
    document
      .fontSize(10)
      .fillColor('#1f2937')
      .text(`Referring Clinician / రిఫర్ చేసిన వైద్యులు: ${referringDocName}`, 50, 470)
      .text('Doctor Signature / వైద్యుని సంతకం: ___________________________', 50, 520)
      .text(`Signed At / సంతకం చేసిన సమయం: ${refDate}`, 50, 540);

    // Footer
    document
      .fontSize(8)
      .fillColor('#6b7280')
      .text(
        'Aarogya Drishti Telemedicine & Healthcare Support Network • Confidential Clinical Record',
        50,
        750,
        { align: 'center', width: 500 },
      );

    document.end();
  });
}
