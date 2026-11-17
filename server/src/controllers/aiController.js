import {
  AiChatSession,
  AiConfiguration,
  Appointment,
  CareAssignment,
  Consent,
  Patient,
} from '../models/index.js';
import { writeAuditLog } from '../services/auditService.js';
import { generateAiReply } from '../services/aiConversationService.js';
import {
  deriveStructuredState,
  detectMedicineRequest,
  detectRedFlag,
  emergencyReply,
  filterUnsafeReply,
  identityReply,
  isIdentityQuestion,
  safeRefusal,
} from '../services/aiSafetyService.js';
import { createAiSummary, createAiSummaryPdf } from '../services/aiSummaryService.js';
import { HttpError } from '../utils/httpError.js';
import { env } from '../config/env.js';
import { aiLanguages, getAiLanguage } from '../config/aiLanguages.js';
import { synthesizeSpeech, transcribeAudio } from '../services/aiSpeechService.js';

const defaultConfiguration = {
  provider: env.AI_PROVIDER,
  modelName: env.AI_MODEL,
  enabledLanguages: Object.keys(aiLanguages),
  safetyText:
    'AI is an assistant, not a human doctor. It cannot diagnose, prescribe, or replace a clinician.',
  avatarProviderEnabled: false,
  emergencyNumber: '112',
};

async function getPatient(req) {
  const patient = await Patient.findOne({ userRef: req.user._id });
  if (!patient)
    throw new HttpError(404, 'Patient profile not found. Contact support.', 'PATIENT_NOT_FOUND');
  return patient;
}

async function getConfiguration() {
  const saved = await AiConfiguration.findOne({ key: 'global' }).lean();
  return saved || defaultConfiguration;
}

async function getOwnedSession(req, patient) {
  return getOwnedSessionById(req, patient, req.params.id, true);
}

async function getOwnedSessionById(req, patient, sessionId, requireUnexpired = false) {
  const filter = {
    _id: sessionId,
    patientRef: patient._id,
    userRef: req.user._id,
  };
  if (requireUnexpired) filter.expiresAt = { $gt: new Date() };
  const session = await AiChatSession.findOne({
    ...filter,
  });
  if (!session)
    throw new HttpError(404, 'Conversation not found. Check the link and try again.', 'NOT_FOUND');
  return session;
}

async function assertAiConversationConsent(session) {
  const consent = await Consent.findOne({
    _id: session.consentRef,
    patientRef: session.patientRef,
    consentType: 'ai_conversation',
  })
    .select('_id status createdAt')
    .lean();
  if (!consent || consent.status !== 'granted') {
    throw new HttpError(
      403,
      'Active consent is required to continue this AI conversation.',
      'AI_CONSENT_REQUIRED',
    );
  }
  const laterWithdrawal = await Consent.exists({
    _id: { $ne: consent._id },
    patientRef: session.patientRef,
    consentType: 'ai_conversation',
    status: { $in: ['revoked', 'declined'] },
    createdAt: { $gte: consent.createdAt },
  });
  if (laterWithdrawal) {
    throw new HttpError(
      403,
      'AI conversation consent was withdrawn. Start a new session only after reviewing consent.',
      'AI_CONSENT_REQUIRED',
    );
  }
}

function assertActiveAiSession(session) {
  if (session.status !== 'active') {
    throw new HttpError(
      409,
      'This conversation has ended. Start a new conversation to continue.',
      'AI_SESSION_CLOSED',
    );
  }
}

function isAiConfigured(configuration) {
  return configuration.provider !== 'disabled' && Boolean(env.AI_API_KEY && env.AI_API_URL);
}

export async function getAiDoctorStatus(req, res, next) {
  try {
    const configuration = await getConfiguration();
    res.json({
      aiConfigured: isAiConfigured(configuration),
      speechToTextConfigured: Boolean(env.AI_STT_URL && env.AI_API_KEY),
      textToSpeechConfigured: Boolean(env.AI_TTS_URL && env.AI_API_KEY),
    });
  } catch (error) {
    next(error);
  }
}

export async function startAiSession(req, res, next) {
  try {
    const patient = await getPatient(req);
    const configuration = await getConfiguration();
    if (!isAiConfigured(configuration)) {
      throw new HttpError(
        503,
        'The AI conversation service is not configured. Contact the administrator.',
        'AI_SERVICE_UNAVAILABLE',
      );
    }
    if (
      !configuration.enabledLanguages.includes(req.body.language) ||
      !getAiLanguage(req.body.language)
    ) {
      throw new HttpError(
        400,
        'This language is not enabled. Select another language.',
        'AI_LANGUAGE_DISABLED',
      );
    }

    const consent = await Consent.create({
      patientRef: patient._id,
      consentType: 'ai_conversation',
      status: 'granted',
      method: 'digital',
      grantedAt: new Date(),
      recordedBy: req.user._id,
      isSynthetic: patient.isSynthetic,
    });
    const welcome = getAiLanguage(req.body.language).welcome;
    const session = await AiChatSession.create({
      patientRef: patient._id,
      userRef: req.user._id,
      consentRef: consent._id,
      language: req.body.language,
      status: 'active',
      messages: [
        {
          role: 'assistant',
          content: welcome,
          source: 'online_ai',
          isAiAssistant: true,
          advisoryOnly: true,
        },
      ],
      structuredState: {},
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      isSynthetic: patient.isSynthetic,
    });
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'create',
      resourceType: 'AiChatSession',
      resourceId: session._id,
    });
    res.status(201).json({
      session: { id: String(session._id), language: session.language, messages: session.messages },
      settings: {
        enabledLanguages: configuration.enabledLanguages,
        avatarProviderEnabled: configuration.avatarProviderEnabled,
        aiConfigured: isAiConfigured(configuration),
        cloudTtsEnabled: Boolean(env.AI_TTS_URL && env.AI_API_KEY),
        cloudSttEnabled: Boolean(env.AI_STT_URL && env.AI_API_KEY),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function listAiSessions(req, res, next) {
  try {
    const patient = await getPatient(req);
    const sessions = await AiChatSession.find({ patientRef: patient._id, userRef: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .select('status language createdAt updatedAt messages');
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'read',
      resourceType: 'AiChatSession',
    });
    res.json({
      sessions: sessions.map((session) => ({
        id: String(session._id),
        status: session.status,
        language: session.language,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        messageCount: session.messages.length,
      })),
    });
  } catch (error) {
    next(error);
  }
}

export async function listAiDoctorHistory(req, res, next) {
  try {
    const patient = await getPatient(req);
    const sessions = await AiChatSession.aggregate([
      {
        $match: {
          patientRef: patient._id,
          userRef: req.user._id,
          consentRef: { $exists: true },
        },
      },
      { $sort: { createdAt: -1 } },
      { $limit: 50 },
      {
        $project: {
          status: 1,
          language: 1,
          createdAt: 1,
          updatedAt: 1,
          messageCount: { $size: { $ifNull: ['$messages', []] } },
        },
      },
    ]);
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'read',
      resourceType: 'AiChatSession',
      reasonCode: 'consented_ai_history_view',
    });
    res.json({
      sessions: sessions.map((session) => ({
        id: String(session._id),
        status: session.status,
        language: session.language,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        messageCount: session.messageCount,
      })),
    });
  } catch (error) {
    next(error);
  }
}

export async function getAiDoctorHistorySession(req, res, next) {
  try {
    const patient = await getPatient(req);
    const session = await getOwnedSessionById(req, patient, req.params.id);
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'read',
      resourceType: 'AiChatSession',
      resourceId: session._id,
      reasonCode: 'consented_ai_history_view',
    });
    res.json({
      session: {
        id: String(session._id),
        status: session.status,
        language: session.language,
        createdAt: session.createdAt,
        messages: session.messages,
        summary: createAiSummary(session),
        feedback: session.feedback,
      },
    });
  } catch (error) {
    next(error);
  }
}

async function createAiReply(req, session, userMessage) {
  assertActiveAiSession(session);
  await assertAiConversationConsent(session);
  const configuration = await getConfiguration();
  const language = session.language;
  const turns = [
    ...session.messages.map(({ role, content }) => ({ role, content })),
    { role: 'user', content: userMessage },
  ].slice(-12);
  let responseText;
  let safetyReason;

  if (detectRedFlag(userMessage, language)) {
    responseText = emergencyReply(language).replaceAll(
      '112',
      configuration.emergencyNumber || '112',
    );
    safetyReason = 'emergency_red_flag';
  } else if (detectMedicineRequest(userMessage, language)) {
    responseText = safeRefusal(language);
    safetyReason = 'medicine_request';
  } else if (isIdentityQuestion(userMessage, language)) {
    responseText = identityReply(language);
  } else {
    const generated = await generateAiReply({
      turns,
      structuredState: session.structuredState,
      language,
      config: configuration,
    });
    const filtered = filterUnsafeReply(generated, language);
    responseText = filtered.text;
    if (filtered.filtered) safetyReason = 'unsafe_model_reply';
  }

  const previousQuestion = session.messages
    .slice()
    .reverse()
    .find((message) => message.role === 'assistant' && message.content.includes('?'));
  session.structuredState = deriveStructuredState(
    session.structuredState,
    userMessage,
    responseText,
    previousQuestion?.content,
  );
  session.messages.push(
    {
      role: 'user',
      content: userMessage,
      source: 'online_ai',
      isAiAssistant: false,
      advisoryOnly: false,
    },
    {
      role: 'assistant',
      content: responseText,
      source: 'online_ai',
      isAiAssistant: true,
      advisoryOnly: true,
    },
  );
  await session.save();
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'create',
    resourceType: 'AiChatSession',
    resourceId: session._id,
    reasonCode: 'patient_message',
  });
  if (safetyReason) {
    req.log?.warn(
      { requestId: req.id, reason: safetyReason },
      'AI conversation safety filter activated',
    );
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'read',
      resourceType: 'AiChatSession',
      resourceId: session._id,
      reasonCode: safetyReason,
    });
  }
  await writeAuditLog({
    req,
    actor: req.user,
    action: 'create',
    resourceType: 'AiChatSession',
    resourceId: session._id,
    reasonCode: 'assistant_message',
  });
  return responseText;
}

export async function chatWithAiDoctor(req, res, next) {
  try {
    const patient = await getPatient(req);
    const session = await getOwnedSessionById(req, patient, req.body.sessionId, true);
    const reply = await createAiReply(req, session, req.body.message);
    res.json({ sessionId: String(session._id), reply });
  } catch (error) {
    next(error);
  }
}

export async function streamAiMessage(req, res, next) {
  try {
    const patient = await getPatient(req);
    const session = await getOwnedSession(req, patient);
    const responseText = await createAiReply(req, session, req.body.message);

    res.status(200).set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    for (let index = 0; index < responseText.length; index += 36) {
      res.write(
        `data: ${JSON.stringify({ type: 'delta', text: responseText.slice(index, index + 36) })}\n\n`,
      );
    }
    res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
    res.end();
  } catch (error) {
    next(error);
  }
}

export async function endAiSession(req, res, next) {
  try {
    const patient = await getPatient(req);
    const session = await getOwnedSession(req, patient);
    if (session.status !== 'closed') {
      session.status = 'closed';
      await session.save();
    }
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'update',
      resourceType: 'AiChatSession',
      resourceId: session._id,
    });
    res.json({ session: { id: String(session._id), status: session.status } });
  } catch (error) {
    next(error);
  }
}

export async function getAiSummary(req, res, next) {
  try {
    const patient = await getPatient(req);
    const session = await getOwnedSessionById(req, patient, req.params.id);
    const summary = createAiSummary(session);
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'read',
      resourceType: 'AiChatSession',
      resourceId: session._id,
    });
    res.json({ summary });
  } catch (error) {
    next(error);
  }
}

export async function createAiDoctorSummary(req, res, next) {
  try {
    const patient = await getPatient(req);
    const session = await getOwnedSessionById(req, patient, req.body.sessionId);
    const summary = createAiSummary(session);
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'read',
      resourceType: 'AiChatSession',
      resourceId: session._id,
      reasonCode: 'ai_summary_generated',
    });
    res.json({ summary });
  } catch (error) {
    next(error);
  }
}

export async function submitAiDoctorFeedback(req, res, next) {
  try {
    const patient = await getPatient(req);
    const session = await getOwnedSessionById(req, patient, req.body.sessionId);
    session.feedback = {
      rating: req.body.rating,
      comment: req.body.comment,
      submittedAt: new Date(),
    };
    await session.save();
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'update',
      resourceType: 'AiChatSession',
      resourceId: session._id,
      reasonCode: 'ai_consultation_feedback',
      metadata: { rating: session.feedback.rating },
    });
    res.json({ feedback: session.feedback });
  } catch (error) {
    next(error);
  }
}

export async function downloadAiSummary(req, res, next) {
  try {
    const patient = await getPatient(req);
    const session = await getOwnedSession(req, patient);
    const pdf = await createAiSummaryPdf(createAiSummary(session), session.language);
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'export',
      resourceType: 'AiChatSession',
      resourceId: session._id,
      metadata: { exportFormat: 'pdf' },
    });
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="aarogya-ai-summary.pdf"',
      'Content-Length': pdf.length,
    });
    res.send(pdf);
  } catch (error) {
    next(error);
  }
}

export async function attachAiSummary(req, res, next) {
  try {
    const patient = await getPatient(req);
    const session = await getOwnedSession(req, patient);
    await assertAiConversationConsent(session);
    const appointment = await Appointment.findOneAndUpdate(
      {
        _id: req.body.appointmentId,
        patientRef: patient._id,
        startsAt: { $gte: new Date() },
        status: { $in: ['requested', 'scheduled'] },
      },
      { $set: { aiChatSessionRef: session._id } },
      { new: true },
    ).select('_id startsAt hospitalRef status');
    if (!appointment) {
      throw new HttpError(
        404,
        'Upcoming appointment not found. Choose one of your scheduled visits.',
        'APPOINTMENT_NOT_FOUND',
      );
    }
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'update',
      resourceType: 'Appointment',
      resourceId: appointment._id,
      reasonCode: 'ai_summary_attached',
    });
    res.json({ appointment });
  } catch (error) {
    next(error);
  }
}

export async function getAiConfiguration(req, res, next) {
  try {
    const config = await getConfiguration();
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'read',
      resourceType: 'AiConfiguration',
      resourceId: config._id,
    });
    res.json({
      provider: config.provider,
      enabledLanguages: config.enabledLanguages,
      safetyText: config.safetyText,
      avatarProviderEnabled: config.avatarProviderEnabled,
    });
  } catch (error) {
    next(error);
  }
}

export async function listAiLanguages(req, res, next) {
  try {
    const configuration = await getConfiguration();
    const languages = configuration.enabledLanguages.filter((language) => getAiLanguage(language));
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'read',
      resourceType: 'AiConfiguration',
      reasonCode: 'enabled_ai_languages_view',
    });
    res.json({ languages });
  } catch (error) {
    next(error);
  }
}

export async function updateAiConfiguration(req, res, next) {
  try {
    const config = await AiConfiguration.findOneAndUpdate(
      { key: 'global' },
      { ...req.body, updatedBy: String(req.user._id) },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'update',
      resourceType: 'AiConfiguration',
      resourceId: config._id,
    });
    res.json({
      configuration: {
        provider: config.provider,
        enabledLanguages: config.enabledLanguages,
        safetyText: config.safetyText,
        avatarProviderEnabled: config.avatarProviderEnabled,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function transcribeAiSpeech(req, res, next) {
  try {
    const patient = await getPatient(req);
    const sessionId = req.params.id || req.query.sessionId;
    const session = await getOwnedSessionById(req, patient, sessionId, true);
    assertActiveAiSession(session);
    await assertAiConversationConsent(session);
    const mimeType = req.get('content-type')?.split(';')[0];
    const transcript = await transcribeAudio({
      audio: req.body,
      mimeType,
      language: session.language,
    });
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'create',
      resourceType: 'AiChatSession',
      resourceId: session._id,
      reasonCode: 'speech_transcription_requested',
    });
    res.json({ transcript });
  } catch (error) {
    next(error);
  }
}

export async function voiceWithAiDoctor(req, res, next) {
  try {
    const patient = await getPatient(req);
    const session = await getOwnedSessionById(req, patient, req.query.sessionId, true);
    assertActiveAiSession(session);
    await assertAiConversationConsent(session);
    const mimeType = req.get('content-type')?.split(';')[0];
    const transcript = await transcribeAudio({
      audio: req.body,
      mimeType,
      language: session.language,
    });
    const reply = await createAiReply(req, session, transcript);
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'create',
      resourceType: 'AiChatSession',
      resourceId: session._id,
      reasonCode: 'voice_conversation_turn',
    });
    res.json({ sessionId: String(session._id), transcript, reply });
  } catch (error) {
    next(error);
  }
}

export async function synthesizeAiSpeech(req, res, next) {
  try {
    const patient = await getPatient(req);
    const sessionId = req.body.sessionId || req.params.id;
    const session = await getOwnedSessionById(req, patient, sessionId, true);
    assertActiveAiSession(session);
    await assertAiConversationConsent(session);
    const audio = await synthesizeSpeech(req.body.text);
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'create',
      resourceType: 'AiChatSession',
      resourceId: session._id,
      reasonCode: 'cloud_voice_requested',
    });
    res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' }).send(audio);
  } catch (error) {
    next(error);
  }
}
export async function getDoctorAiSummary(req, res, next) {
  try {
    const appointment = await Appointment.findOne({
      _id: req.params.appointmentId,
      doctorRef: req.user._id,
      status: { $in: ['requested', 'scheduled', 'completed'] },
    });
    if (!appointment?.aiChatSessionRef) {
      throw new HttpError(
        404,
        'No patient-attached AI summary was found for this appointment.',
        'NOT_FOUND',
      );
    }
    const assignment = await CareAssignment.findOne({
      patientRef: appointment.patientRef,
      assigneeRef: req.user._id,
      status: 'active',
    });
    if (!assignment) {
      throw new HttpError(
        403,
        'You are not assigned to this patient. Contact your care team.',
        'FORBIDDEN',
      );
    }
    const session = await AiChatSession.findOne({
      _id: appointment.aiChatSessionRef,
      patientRef: appointment.patientRef,
      status: 'closed',
    });
    if (!session) throw new HttpError(404, 'The attached summary is unavailable.', 'NOT_FOUND');
    await writeAuditLog({
      req,
      actor: req.user,
      action: 'read',
      resourceType: 'AiChatSession',
      resourceId: session._id,
      reasonCode: 'assigned_doctor_read_attached_summary',
    });
    res.json({ summary: createAiSummary(session) });
  } catch (error) {
    next(error);
  }
}
