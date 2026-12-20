/** Calibrazione V5.2 sull'analisi reale LTS (1–19 dicembre 2026). Solo parametri derivati: nessun dato grezzo, autista o cliente. */
export const CALIBRATION = Object.freeze({
  weekdayTarget: 38.57, saturdayTarget: 65.73, monthTarget: 980, weekdays: 22, saturdays: 2,
  tripsPerDriverDay: 1.47, meanTariff: 20.17, meanExtraPerTrip: 4.82, saturdayRatio: 1.9,
});
const C = CALIBRATION;
/** 22 feriali × 38,57 + 2 sabati × 65,73 = 980 (arrotondato al centesimo). */
export const monthFromTargets = (c = C) => Math.round((c.weekdays * c.weekdayTarget + c.saturdays * c.saturdayTarget) * 100) / 100;
/** Applica gli obiettivi alla configurazione senza toccare il motore: obiettivo giornaliero feriale, mese di 24 giornate (22 feriali + 2 sabati). */
export function applyCalibration(cfg) {
  return Object.assign(cfg, { targetSaturday: C.saturdayTarget, targetDay: C.weekdayTarget, targetMonth: C.monthTarget, monthDays: C.weekdays + C.saturdays, remainingDays: C.weekdays + C.saturdays, workSaturdays: true, saturdaysWorked: C.saturdays });
}
