// Thai workflow copy is a draft and needs native review.
export const stages = [
  ['open', 'ใหม่', 'New'], ['contacted', 'ติดต่อแล้ว', 'Contacted'],
  ['site_visit', 'สำรวจ', 'Visit'], ['quoted', 'เสนอราคา', 'Quoted'], ['won', 'ตกลงซื้อ', 'Won'],
] as const;

export const closeReasons = [
  ['other-company', 'เลือกบริษัทอื่น', 'Chose another company'], ['price', 'ราคา', 'Price'],
  ['not-ready', 'ยังไม่พร้อม', 'Not ready yet'], ['unreachable', 'ติดต่อไม่ได้', 'Couldn’t reach them'],
  ['not-suitable', 'ไม่เหมาะกับการติดโซลาร์', 'Not suitable for solar'],
] as const;

export function textTemplate(name: string, company: string, attempted: boolean, en: boolean) {
  if (en) return attempted
    ? `Hi ${name}, ${company} here. We got your solar request from SolarMatch and tried to call you. When can we call back?`
    : `Hi ${name}, ${company} here. We got your solar request from SolarMatch and will call you shortly from this number.`;
  // “ทาง” introduces the sender, so a Latin homeowner name never runs into the company name.
  return attempted
    ? `สวัสดี${khun(name)} ทาง ${company} ได้รับคำขอโซลาร์จาก SolarMatch โทรไม่ติด สะดวกคุยช่วงไหน?`
    : `สวัสดี${khun(name)} ทาง ${company} ได้รับคำขอโซลาร์จาก SolarMatch จะโทรหาคุณจากเบอร์นี้`;
}

const bangkokOffset = 7 * 60 * 60 * 1000;
export function visitDays(now: number, savedVisit?: string | null) {
  const first = new Date(now + bangkokOffset).toISOString().slice(0, 10);
  const days = Array.from({length: 5}, (_, index) =>
    new Date(Date.parse(first + 'T00:00:00Z') + index * 86400000).toISOString().slice(0, 10));
  if (savedVisit) {
    const saved = new Date(Date.parse(savedVisit) + bangkokOffset).toISOString().slice(0, 10);
    if (!days.includes(saved)) days.push(saved);
  }
  return days;
}

export function localizedTime(iso: string, en: boolean, withDate = true) {
  return new Intl.DateTimeFormat(en ? 'en-GB' : 'th-TH', {
    timeZone: 'Asia/Bangkok', ...(withDate ? {weekday: 'short', day: 'numeric', month: 'short'} as const : {}),
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(iso));
}

/** Weekday, day and month in Thailand time, as in “Tue 24 Nov”. */
export function localizedDate(iso: string, en: boolean) {
  return new Intl.DateTimeFormat(en ? 'en-GB' : 'th-TH', {
    timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short',
  }).format(new Date(iso));
}

/** Time alone for a call made today in Thailand; the day as well for an earlier one. */
export function lastCallTime(iso: string, now: number, en: boolean) {
  const day = (time: number) => new Date(time + bangkokOffset).toISOString().slice(0, 10);
  if (day(Date.parse(iso)) !== day(now)) return localizedTime(iso, en);
  return (en ? 'at ' : '') + localizedTime(iso, en, false);
}

/** Thai honorific before a first name. Thai names join คุณ directly; other scripts get a space. */
export function khun(name: string) {
  return 'คุณ' + (/^[฀-๿]/.test(name) ? '' : ' ') + name;
}

/** Space between a name and the Thai text that follows it, needed only after other scripts. */
export function nameGap(name: string) {
  return /[฀-๿]$/.test(name) ? '' : ' ';
}

export function calendarFile(start: string, deliveryId: string, en: boolean, now: number) {
  const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  // Only opaque IDs and dates enter the file. A stable UID lets calendar clients match repeat exports.
  const uid = deliveryId.replace(/[^a-z0-9-]/gi, '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SolarMatch//Installers//EN', 'BEGIN:VEVENT',
    'UID:' + uid + '@installers.solarmatch', 'DTSTAMP:' + stamp(new Date(now)),
    'DTSTART:' + stamp(new Date(start)), 'DTEND:' + stamp(new Date(Date.parse(start) + 3600000)),
    'SUMMARY:' + (en ? 'SolarMatch site visit' : 'นัดสำรวจหน้างาน SolarMatch'),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

export const callKey = 'solarmatch-installer-call';
const callLifetime = 30 * 60000;
type PendingCall = { deliveryId: string; startedAt: number };
// A phone may end the app while the dialer is in front, which also ends sessionStorage.
// Keep only the opaque delivery ID and start time, in local storage, for 30 minutes.
function stores(): Storage[] {
  const found: Storage[] = [];
  for (const read of [() => window.localStorage, () => window.sessionStorage]) {
    try { const store = read(); if (store) found.push(store); } catch { /* Storage may be disabled. */ }
  }
  return found;
}
export function savePendingCall(deliveryId: string, now = Date.now()) {
  const available = stores();
  const calls = new Map<string, PendingCall>();
  for (const store of available) for (const call of readCalls(store)) {
    if (remainingCall(call, now) > 0) calls.set(call.deliveryId, call);
  }
  calls.set(deliveryId, { deliveryId, startedAt: now });
  const value = JSON.stringify([...calls.values()]);
  for (const store of available) {
    try { store.setItem(callKey, value); return; } catch { /* Try the next store; the in-memory flow still works. */ }
  }
}
function readCalls(store: Storage): PendingCall[] {
  try {
    const value: unknown = JSON.parse(store.getItem(callKey) || 'null');
    // Accept the previous single-call shape so an app update does not drop a call in progress.
    return (Array.isArray(value) ? value : [value]).flatMap((call: unknown) => {
      if (!call || typeof call !== 'object' || !('deliveryId' in call) || !('startedAt' in call) ||
        typeof call.deliveryId !== 'string' || typeof call.startedAt !== 'number' || !Number.isFinite(call.startedAt)) return [];
      return [{ deliveryId: call.deliveryId, startedAt: call.startedAt }];
    });
  } catch { return []; }
}
function remainingCall(call: PendingCall, now: number) {
  const remaining = call.startedAt + callLifetime - now;
  return remaining > 0 && remaining <= callLifetime ? remaining : 0;
}
function writeCalls(store: Storage, calls: PendingCall[]) {
  try {
    if (calls.length) store.setItem(callKey, JSON.stringify(calls));
    else store.removeItem(callKey);
  } catch { /* Storage may be disabled. */ }
}
/**
 * The pending call for this delivery and the milliseconds it remains valid; 'expired' once a
 * call for this delivery has lapsed; otherwise null. Invalid and expired entries are removed.
 */
export function pendingCall(deliveryId: string, now = Date.now()): { remaining: number } | 'expired' | null {
  let expired = false;
  for (const store of stores()) {
    const calls = readCalls(store);
    const valid = calls.filter(call => remainingCall(call, now) > 0);
    writeCalls(store, valid);
    const pending = valid.find(call => call.deliveryId === deliveryId);
    if (pending) return { remaining: remainingCall(pending, now) };
    expired ||= calls.some(call => call.deliveryId === deliveryId);
  }
  return expired ? 'expired' : null;
}
export function clearPendingCall(deliveryId?: string) {
  for (const store of stores()) {
    writeCalls(store, deliveryId === undefined ? [] : readCalls(store).filter(call => call.deliveryId !== deliveryId));
  }
}
