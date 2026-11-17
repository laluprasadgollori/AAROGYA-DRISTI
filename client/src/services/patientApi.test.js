import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient.js';
import { patientApi } from './patientApi.js';

vi.mock('./apiClient.js', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

afterEach(() => vi.resetAllMocks());

describe('patient location API', () => {
  it('uses the nearby hospitals endpoint with requested coordinates and filters', async () => {
    apiClient.get.mockResolvedValueOnce({ data: { hospitals: [] } });
    const params = {
      latitude: 17.7,
      longitude: 83.2,
      radius: 8000,
      department: 'Cardiology',
    };

    await patientApi.getNearbyHospitals(params);

    expect(apiClient.get).toHaveBeenCalledWith('/locations/nearby-hospitals', { params });
  });

  it('uses text search, details, and directions endpoints without constructing provider URLs', async () => {
    apiClient.get.mockResolvedValue({ data: { hospitals: [], hospital: {}, url: '' } });

    await patientApi.searchHospitals({ query: '530001' });
    await patientApi.getLocationHospital('ChIJsyntheticPlaceId');
    await patientApi.getHospitalDirections({ placeId: 'ChIJsyntheticPlaceId' });

    expect(apiClient.get).toHaveBeenNthCalledWith(1, '/locations/search', {
      params: { query: '530001' },
    });
    expect(apiClient.get).toHaveBeenNthCalledWith(2, '/locations/hospital/ChIJsyntheticPlaceId');
    expect(apiClient.get).toHaveBeenNthCalledWith(3, '/locations/directions', {
      params: { placeId: 'ChIJsyntheticPlaceId' },
    });
  });

  it('uses the medical records, prescription, notifications, department, video, and progress APIs', async () => {
    apiClient.get.mockResolvedValue({
      data: {
        records: [],
        prescriptions: [],
        notifications: [],
        departments: [],
        videos: [],
        progress: [],
      },
    });
    apiClient.post.mockResolvedValue({ data: { report: {}, progress: {} } });

    await patientApi.getMedicalRecords();
    await patientApi.getPrescriptions();
    await patientApi.getNotifications();
    await patientApi.getDepartments();
    await patientApi.getEducationVideos('te', 'wellbeing', 'Cardiology');
    await patientApi.getEducationProgress();
    await patientApi.getContent('en', undefined, 'Cardiology');
    await patientApi.updateProgress('507f1f77bcf86cd799439011', 75);

    expect(apiClient.get).toHaveBeenNthCalledWith(1, '/medical-records');
    expect(apiClient.get).toHaveBeenNthCalledWith(2, '/prescriptions');
    expect(apiClient.get).toHaveBeenNthCalledWith(3, '/notifications');
    expect(apiClient.get).toHaveBeenNthCalledWith(4, '/departments');
    expect(apiClient.get).toHaveBeenNthCalledWith(5, '/education/videos', {
      params: { language: 'te', topic: 'wellbeing', department: 'Cardiology' },
    });
    expect(apiClient.get).toHaveBeenNthCalledWith(6, '/education/progress');
    expect(apiClient.get).toHaveBeenNthCalledWith(7, '/content', {
      params: { language: 'en', department: 'Cardiology' },
    });
    expect(apiClient.post).toHaveBeenCalledWith('/education/progress', {
      contentId: '507f1f77bcf86cd799439011',
      progressPercent: 75,
    });
  });

  it('uploads medical files through the protected medical records endpoint', async () => {
    apiClient.post.mockResolvedValueOnce({ data: { report: { id: 'report-id' } } });
    const file = new File(['%PDF-1.7'], 'lab-report.pdf', { type: 'application/pdf' });

    await patientApi.uploadReport(file, 'Lab report');

    expect(apiClient.post).toHaveBeenCalledWith(
      '/medical-records',
      file,
      expect.objectContaining({
        headers: {
          'Content-Type': 'application/pdf',
          'X-Report-Title': 'Lab report',
          'X-Report-Filename': 'lab-report.pdf',
        },
        timeout: 30000,
      }),
    );
  });
});
