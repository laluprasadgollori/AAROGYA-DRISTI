import { AppointmentScheduleLock } from '../models/index.js';

function localDate(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function datesForInterval(startsAt, endsAt) {
  const dates = new Set([localDate(startsAt), localDate(new Date(endsAt.getTime() - 1))]);
  return [...dates].sort();
}

export async function ensureAppointmentScheduleLocks(doctorRef, startsAt, endsAt) {
  for (const date of datesForInterval(startsAt, endsAt)) {
    try {
      await AppointmentScheduleLock.updateOne(
        { doctorRef, date },
        { $setOnInsert: { doctorRef, date } },
        { upsert: true },
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }
}

export async function acquireAppointmentScheduleLock(doctorRef, startsAt, endsAt, session) {
  for (const date of datesForInterval(startsAt, endsAt)) {
    const result = await AppointmentScheduleLock.updateOne(
      { doctorRef, date },
      { $inc: { version: 1 } },
      { session },
    );
    if (result.matchedCount !== 1) {
      throw new Error('Appointment schedule lock was not initialized.');
    }
  }
}
