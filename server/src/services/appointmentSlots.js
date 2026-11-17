import { Appointment, SlotBlock, SlotTemplate } from '../models/index.js';
import { HttpError } from '../utils/httpError.js';

export function appointmentIntervalsOverlap(firstStart, firstEnd, secondStart, secondEnd) {
  return new Date(firstStart) < new Date(secondEnd) && new Date(firstEnd) > new Date(secondStart);
}

export function getIndiaDateString(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export async function getAvailableDoctorSlots(
  profile,
  date,
  session,
  excludeAppointmentId,
  department,
) {
  const [year, month, day] = date.split('-').map(Number);
  const dateCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    dateCheck.getUTCFullYear() !== year ||
    dateCheck.getUTCMonth() !== month - 1 ||
    dateCheck.getUTCDate() !== day
  ) {
    throw new HttpError(
      400,
      'Enter a valid calendar date in YYYY-MM-DD format.',
      'VALIDATION_ERROR',
    );
  }

  const utcStart = new Date(Date.UTC(year, month - 1, day) - 330 * 60 * 1000);
  const utcEnd = new Date(utcStart.getTime() + 24 * 60 * 60 * 1000);
  const queryOptions = session ? { session } : {};
  const [allTemplates, blocks, booked] = await Promise.all([
    SlotTemplate.find({
      hospitalRef: profile.hospitalRef,
      isActive: true,
      $or: [{ doctorRef: profile.userRef }, { doctorRef: null }],
    })
      .setOptions(queryOptions)
      .lean(),
    SlotBlock.find({
      hospitalRef: profile.hospitalRef,
      startsAt: { $lt: utcEnd },
      endsAt: { $gt: utcStart },
      $or: [{ doctorRef: profile.userRef }, { doctorRef: null }],
    })
      .setOptions(queryOptions)
      .select('startsAt endsAt')
      .lean(),
    Appointment.find({
      doctorRef: profile.userRef,
      ...(excludeAppointmentId ? { _id: { $ne: excludeAppointmentId } } : {}),
      startsAt: { $lt: utcEnd },
      status: { $in: ['requested', 'scheduled'] },
      $or: [
        { endsAt: { $gt: utcStart } },
        {
          endsAt: { $exists: false },
          startsAt: { $gte: new Date(utcStart.getTime() - 4 * 60 * 60 * 1000) },
        },
      ],
    })
      .setOptions(queryOptions)
      .select('startsAt endsAt')
      .lean(),
  ]);
  const templates = department
    ? allTemplates.filter((template) => template.department === department)
    : allTemplates;
  const schedules =
    allTemplates.length === 0
      ? [{ startTime: '09:00', endTime: '17:00', slotLengthMinutes: 30, weekdays: null }]
      : templates.filter((template) => template.weekdays.includes(dateCheck.getUTCDay()));
  const now = new Date();
  const slotsByStart = new Map();

  for (const schedule of schedules) {
    const [startHour, startMinute] = schedule.startTime.split(':').map(Number);
    const [endHour, endMinute] = schedule.endTime.split(':').map(Number);
    const startMinutes = startHour * 60 + startMinute;
    const endMinutes = endHour * 60 + endMinute;

    for (
      let minutes = startMinutes;
      minutes + schedule.slotLengthMinutes <= endMinutes;
      minutes += schedule.slotLengthMinutes
    ) {
      const startsAt = new Date(Date.UTC(year, month - 1, day, 0, minutes) - 330 * 60 * 1000);
      const endsAt = new Date(startsAt.getTime() + schedule.slotLengthMinutes * 60 * 1000);
      const overlapsAppointment = booked.some((appointment) => {
        const appointmentStart = new Date(appointment.startsAt);
        const appointmentEnd = appointment.endsAt
          ? new Date(appointment.endsAt)
          : new Date(appointmentStart.getTime() + schedule.slotLengthMinutes * 60 * 1000);
        return appointmentIntervalsOverlap(startsAt, endsAt, appointmentStart, appointmentEnd);
      });
      const overlapsBlock = blocks.some((block) =>
        appointmentIntervalsOverlap(startsAt, endsAt, block.startsAt, block.endsAt),
      );
      if (startsAt <= now || overlapsAppointment || overlapsBlock) continue;

      slotsByStart.set(startsAt.toISOString(), {
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        localTime: `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`,
      });
    }
  }

  return [...slotsByStart.values()].sort(
    (first, second) => new Date(first.startsAt) - new Date(second.startsAt),
  );
}
