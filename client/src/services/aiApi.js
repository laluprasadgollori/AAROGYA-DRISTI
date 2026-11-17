import { apiClient } from './apiClient.js';

export const aiApi = {
  status: () => apiClient.get('/ai-doctor/status').then(({ data }) => data),
  modelTransparency: () => apiClient.get('/ai/model-transparency').then(({ data }) => data),
  languages: () => apiClient.get('/ai/languages').then(({ data }) => data.languages),
  start: (language) =>
    apiClient.post('/ai/sessions', { language, consentConfirmed: true }).then(({ data }) => data),
  end: (id) => apiClient.post(`/ai/sessions/${id}/end`).then(({ data }) => data),
  summary: (id) =>
    apiClient.post('/ai-doctor/summary', { sessionId: id }).then(({ data }) => data.summary),
  history: () => apiClient.get('/ai-doctor/history').then(({ data }) => data.sessions),
  historySession: (id) =>
    apiClient.get(`/ai-doctor/history/${id}`).then(({ data }) => data.session),
  feedback: (id, rating, comment) =>
    apiClient
      .post('/ai-doctor/feedback', { sessionId: id, rating, ...(comment ? { comment } : {}) })
      .then(({ data }) => data.feedback),
  appointments: () =>
    apiClient
      .get('/appointments')
      .then(({ data }) =>
        data.appointments.filter(
          (appointment) =>
            ['requested', 'scheduled'].includes(appointment.status) &&
            new Date(appointment.startsAt) >= new Date(),
        ),
      ),
  attach: (id, appointmentId) =>
    apiClient.post(`/ai/sessions/${id}/attach`, { appointmentId }).then(({ data }) => data),
  transcribe: async (id, audio) => {
    const response = await apiClient.post('/ai-doctor/speech-to-text', audio, {
      params: { sessionId: id },
      headers: { 'Content-Type': audio.type || 'audio/webm' },
      timeout: 30000,
    });
    return response.data.transcript;
  },
  synthesize: async (id, text) => {
    const response = await apiClient.post(
      '/ai-doctor/text-to-speech',
      { sessionId: id, text },
      { responseType: 'blob', timeout: 30000 },
    );
    return response.data;
  },
  voice: async (id, audio) => {
    const response = await apiClient.post('/ai-doctor/voice', audio, {
      params: { sessionId: id },
      headers: { 'Content-Type': audio.type || 'audio/webm' },
      timeout: 60000,
    });
    return response.data;
  },
  download: async (id) => {
    const response = await apiClient.get(`/ai/sessions/${id}/summary.pdf`, {
      responseType: 'blob',
    });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'aarogya-ai-summary.pdf';
    link.click();
    URL.revokeObjectURL(url);
  },
  chat: async (id, message, onText) => {
    try {
      const { data } = await apiClient.post('/ai-doctor/chat', { sessionId: id, message });
      onText(data.reply);
      return data.reply;
    } catch (error) {
      if (error.code === 'ERR_NETWORK' || !error.response) throw error;
      throw new Error(
        error.response?.data?.error?.message || 'The assistant could not respond. Try again.',
      );
    }
  },
};
