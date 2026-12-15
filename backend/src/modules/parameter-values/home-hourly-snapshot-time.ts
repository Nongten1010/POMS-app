import { isAnnualMonitoringPointCode } from '../../shared/utils/monitoring-point-code';
import type { HourlyMeasurementCutoff } from './parameter-values.types';

const HOUR_MS = 60 * 60 * 1000;
const bangkokDateHourFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok',
  calendar: 'gregory',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

export function toBangkokDateHour(date: Date): HourlyMeasurementCutoff | null {
  if (!Number.isFinite(date.getTime())) return null;
  const parts = bangkokDateHourFormatter.formatToParts(date);
  const valueByType = new Map(parts.map((part) => [part.type, part.value]));
  const year = valueByType.get('year');
  const month = valueByType.get('month');
  const day = valueByType.get('day');
  const hour = Number(valueByType.get('hour'));
  if (!year || !month || !day || !Number.isInteger(hour) || hour < 0 || hour > 23) return null;

  return { date: `${year}-${month}-${day}`, hour };
}

export function latestCompletedBangkokHourAt(now: Date): HourlyMeasurementCutoff | null {
  return toBangkokDateHour(new Date(now.getTime() - HOUR_MS));
}

export function formatHomeHourlyCutoff({ date, hour }: HourlyMeasurementCutoff): string {
  return `${date}T${String(hour).padStart(2, '0')}:00:00`;
}

export function isHomeHourlyStationId(stationId: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]*$/.test(stationId) || isAnnualMonitoringPointCode(stationId);
}
