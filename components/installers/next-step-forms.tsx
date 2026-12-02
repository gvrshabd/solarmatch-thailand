'use client';

import { useState } from 'react';
import { closeReasons, visitDays } from './next-step-helpers';

type FormProps = { en: boolean; disabled: boolean; onCancel: () => void };
export type CloseReason = typeof closeReasons[number][0];
export type VisitDraft = { day: string; time: string; revision: number };
export type QuoteDraft = { amount: string; revision: number };

export function VisitForm({ en, disabled, onCancel, saved, now, revision, onSave, onQuote, onClose, draft, onDraft }: FormProps & {
  saved?: string | null; now: number; revision: number; onSave: (when: string, revision: number) => void; onQuote: () => void; onClose: () => void;
  draft?: VisitDraft; onDraft?: (draft: VisitDraft) => void;
}) {
  const [days] = useState(() => visitDays(now || Date.now(), saved));
  // A refresh may bring a teammate's newer workflow while this form stays open.
  // Submit against the revision that supplied its values, including after a call.
  const [draftRevision] = useState(draft?.revision ?? revision);
  const savedLocal = saved && new Date(Date.parse(saved) + 7 * 3600000).toISOString();
  const [day, setDay] = useState(draft?.day ?? (savedLocal ? savedLocal.slice(0, 10) : days[1]));
  const [time, setTime] = useState(draft?.time ?? (savedLocal ? savedLocal.slice(11, 16) : '10:00'));
  const changeDay = (value: string) => { setDay(value); onDraft?.({ day: value, time, revision: draftRevision }); };
  const changeTime = (value: string) => { setTime(value); onDraft?.({ day, time: value, revision: draftRevision }); };
  const times = Array.from({length: 21}, (_, i) => String(8 + Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00'));
  if (!times.includes(time)) times.push(time);
  const fmt = new Intl.DateTimeFormat(en ? 'en-GB' : 'th-TH', {month: 'short', timeZone:'UTC'});
  const weekday = new Intl.DateTimeFormat(en ? 'en-GB' : 'th-TH', {weekday:'short', timeZone:'UTC'});
  return <form className="ns-form" onSubmit={e => { e.preventDefault(); onSave(new Date(day + 'T' + time + ':00+07:00').toISOString(), draftRevision); }}>
    <fieldset disabled={disabled}><legend>{en ? 'Visit day' : 'วันนัดสำรวจ'}</legend><div className="ns-days">
      {days.map((value, i) => { const date = new Date(value + 'T12:00:00Z'); return <label key={value}>
        <input type="radio" name="visit-day" value={value} checked={day === value} onChange={() => changeDay(value)} />
        <span>{i === 0 ? (en ? 'Today' : 'วันนี้') : weekday.format(date)}<b>{date.getUTCDate()}</b>{fmt.format(date)}</span>
      </label>; })}
    </div></fieldset>
    {/* Thai draft: needs native review. Quick dates remain available for one-handed booking. */}
    <label className="ns-field">{en ? 'Another date' : 'เลือกวันอื่น'}<input type="date" required disabled={disabled} value={day} onInput={e => changeDay(e.currentTarget.value)} onChange={e => changeDay(e.target.value)}/></label>
    <label className="ns-field">{en ? 'Time in Thailand' : 'เวลาประเทศไทย'}<select disabled={disabled} value={time} onChange={e => changeTime(e.target.value)}>{times.sort().map(v => <option key={v}>{v}</option>)}</select></label>
    <button disabled={disabled} type="submit" className="ns-primary">{en ? 'Save visit' : 'บันทึกนัดหมาย'}</button>
    <div className="ns-links"><button type="button" onClick={saved ? onCancel : onQuote}>{saved ? (en ? 'Cancel' : 'ยกเลิก') : (en ? 'Already sent a quote?' : 'ส่งใบเสนอราคาแล้ว?')}</button><button type="button" onClick={onClose}>{en ? 'Close enquiry…' : 'ปิดคำขอ…'}</button></div>
  </form>;
}

export function QuoteForm({ en, disabled, onCancel, amount, estimate, revision, onSave, draft, onDraft }: FormProps & {
  amount?: number | null; estimate?: number; revision: number; onSave: (amount: number | null, revision: number) => void;
  draft?: QuoteDraft; onDraft?: (draft: QuoteDraft) => void;
}) {
  const [value, setValue] = useState(draft?.amount ?? amount?.toString() ?? '');
  const [draftRevision] = useState(draft?.revision ?? revision);
  return <form className="ns-form" onSubmit={e => { e.preventDefault(); onSave(value === '' ? null : Number(value), draftRevision); }}>
    <label className="ns-field">{en ? 'Quote amount (฿, optional)' : 'ยอดใบเสนอราคา (฿ ไม่บังคับ)'}
      <input type="text" inputMode="numeric" pattern="[0-9]{0,12}" maxLength={12} value={value} placeholder={estimate === undefined ? undefined : String(Math.round(estimate))} onChange={e => { setValue(e.target.value); onDraft?.({ amount: e.target.value, revision: draftRevision }); }} disabled={disabled}/>
    </label><button type="submit" disabled={disabled} className="ns-primary">{en ? 'Save quote' : 'บันทึกใบเสนอราคา'}</button>
    <div className="ns-links"><button type="button" onClick={onCancel}>{en ? 'Cancel' : 'ยกเลิก'}</button></div>
  </form>;
}

export function CloseForm({ en, disabled, onCancel, onSave }: FormProps & { onSave: (reason: CloseReason) => void }) {
  const [selected, setSelected] = useState<CloseReason | null>(null);
  const [missing, setMissing] = useState(false);
  // Keep the button usable so a tap always explains what is needed, rather than silently doing nothing.
  return <form className="ns-form" noValidate onSubmit={e => {
    e.preventDefault();
    if (selected) { onSave(selected); return; }
    setMissing(true);
    e.currentTarget.querySelector<HTMLInputElement>('input[name=close-reason]')?.focus();
  }}>
    <fieldset disabled={disabled} className="ns-reasons" aria-describedby={missing ? 'close-reason-missing' : undefined}><legend>{en ? 'Reason for closing' : 'เหตุผลที่ปิดคำขอ'}</legend>
      {closeReasons.map(([id, th, english]) => <label key={id}><input type="radio" name="close-reason" checked={id === selected} onChange={() => { setSelected(id); setMissing(false); }} required/>{en ? english : th}</label>)}
    </fieldset>
    {missing && <p className="ns-error" id="close-reason-missing" role="alert">{en ? 'Choose a reason first.' : 'เลือกเหตุผลก่อนปิดคำขอ'}</p>}
    <button type="submit" disabled={disabled} className="ns-primary">{en ? 'Close enquiry' : 'ปิดคำขอ'}</button>
    <div className="ns-links"><button type="button" onClick={onCancel}>{en ? 'Cancel' : 'ยกเลิก'}</button></div>
  </form>;
}
