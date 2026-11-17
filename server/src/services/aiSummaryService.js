import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const teluguFontPath = fileURLToPath(
  new URL(
    '../../node_modules/@fontsource/noto-serif-telugu/files/noto-serif-telugu-telugu-400-normal.woff',
    import.meta.url,
  ),
);

function appendSection(document, heading, entries, fallback) {
  document.moveDown(0.5).font('NotoSerifTelugu').fontSize(13).text(heading);
  document.moveDown(0.2).fontSize(11);
  const items = entries.length ? entries : [fallback];
  for (const entry of items) {
    document.text(`• ${entry}`, { indent: 12, paragraphGap: 4 });
  }
}

export function createAiSummary(session) {
  const userMessages = session.messages.filter((message) => message.role === 'user');
  const assistantMessages = session.messages.filter((message) => message.role === 'assistant');
  return {
    sessionId: String(session._id),
    concerns: session.structuredState.concerns,
    symptoms: session.structuredState.symptoms,
    followUp: session.structuredState.answeredQuestions,
    informationShared: assistantMessages.map((message) => message.content),
    suggestedNextSteps: session.structuredState.suggestedNextSteps,
    dateTime: session.createdAt,
    suggestedDepartment:
      session.language === 'te'
        ? 'సాధారణ వైద్యం (తగిన విభాగాన్ని వైద్యుడు సూచిస్తారు)'
        : 'General medicine (a clinician can direct you to a suitable department)',
    patientReportedText: userMessages.map((message) => message.content),
    disclaimer: 'AI-generated informational summary. Not a medical diagnosis.',
  };
}

export function createAiSummaryPdf(summary, language) {
  const document = new PDFDocument({
    size: 'A4',
    margins: { top: 48, bottom: 48, left: 48, right: 48 },
    info: { Title: 'Aarogya Drishti AI summary' },
  });
  const chunks = [];

  return new Promise((resolve, reject) => {
    document.on('data', (chunk) => chunks.push(chunk));
    document.on('error', reject);
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.registerFont('NotoSerifTelugu', teluguFontPath);
    document.font('NotoSerifTelugu').fontSize(20).text('Aarogya Drishti AI summary');
    document.moveDown(0.4).fontSize(11).text(summary.disclaimer);
    document
      .moveDown(0.25)
      .fontSize(10)
      .text(
        `${language === 'te' ? 'తేదీ / సమయం' : 'Date / time'}: ${new Date(summary.dateTime).toLocaleString(language === 'te' ? 'te-IN' : 'en-IN', { timeZone: 'Asia/Kolkata' })}`,
      );
    appendSection(
      document,
      language === 'te' ? 'రోగి తెలిపిన విషయాలు' : 'Patient-reported concerns',
      summary.patientReportedText.slice(0, 10),
      language === 'te' ? 'ఏవీ నమోదు కాలేదు' : 'None recorded',
    );
    appendSection(
      document,
      language === 'te' ? 'వివరించిన లక్షణాలు' : 'Symptoms described',
      summary.symptoms.slice(0, 10),
      language === 'te' ? 'ఏవీ నమోదు కాలేదు' : 'None recorded',
    );
    appendSection(
      document,
      language === 'te' ? 'ప్రశ్నలు' : 'Follow-up questions and answers',
      summary.followUp.slice(-10).map(({ question, answer }) => `${question}: ${answer}`),
      language === 'te' ? 'ఏవీ నమోదు కాలేదు' : 'None recorded',
    );
    appendSection(
      document,
      language === 'te' ? 'పంచుకున్న సాధారణ సమాచారం' : 'General information shared',
      summary.informationShared.slice(-10),
      language === 'te' ? 'ఏదీ నమోదు కాలేదు' : 'None recorded',
    );
    appendSection(
      document,
      language === 'te' ? 'సూచించిన తదుపరి చర్యలు' : 'Suggested next steps',
      summary.suggestedNextSteps.slice(-5),
      language === 'te'
        ? 'అర్హత కలిగిన వైద్య నిపుణుడితో మీ ప్రశ్నలను చర్చించండి.'
        : 'Discuss your questions with a qualified clinician.',
    );
    document
      .moveDown(0.5)
      .fontSize(11)
      .text(
        `${language === 'te' ? 'సూచించిన వైద్య విభాగం' : 'Suggested department'}: ${summary.suggestedDepartment}`,
      );
    document.end();
  });
}
