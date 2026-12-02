import { activeDelivery } from './delivery-access';
import { deliveryActivities } from './enquiry-activity';
import { estimateAnswersSchema } from '@/lib/validation/estimate';
import { calculateEstimate } from '@/lib/calculator';
import { reopenStage } from './enquiry-workflow';
import type { CloseReason, OpenOutcome, DeliveryActivity, InstallerPortalData, InstallerDelivery, InstallerInboxQuery, InstallerInboxTab } from './portal-contract';
import {provinceOptions} from '@/config/provinces';
import {districtsByProvince} from '@/config/districts';
import { deliveryLocation } from './presentation';
import { parseJson, type Row } from './deliveries';
import { getPlatformSettings, installerTermsFor } from './settings';
import { getRuntimeEnv } from '@/lib/server/runtime';
import { enabledPaymentMethods,paymentCheckoutReady } from './providers/payment';
export { activeDelivery } from './delivery-access';

export async function membership(db:D1Database,userId:string) {
  return db.prepare(`SELECT p.*,m.role FROM installer_memberships m JOIN solar_company_partners p ON p.id=m.company_id WHERE m.user_id=? AND p.archived_at IS NULL`).bind(userId).first<Row>();
}
function planningEstimate(answers:Record<string,unknown>) {
  const validated=estimateAnswersSchema.safeParse(answers);
  if (!validated.success) return;
  try {
    const estimate=calculateEstimate({
      ...validated.data,
      // Same frozen input defaults as the homeowner results page for historical submissions.
      estimateModelVersion:validated.data.estimateModelVersion ?? 'legacy-v5',
      calculationReferenceDate:validated.data.calculationReferenceDate ?? '2026-10-17',
    });
    if (estimate.modelStatus && !['supported','conditional'].includes(estimate.modelStatus)) return;
    if (estimate.planningSystemKw<=0 || ![estimate.planningSystemKw,estimate.planningInstalledCostThb,estimate.planningMonthlySavingsThb].every(Number.isFinite)) return;
    return {systemKw:estimate.planningSystemKw,installedCostThb:estimate.planningInstalledCostThb,
      monthlySavingsThb:estimate.planningMonthlySavingsThb,paybackYears:estimate.planningPaybackYears};
  } catch { return; }
}
export function deliveryProjection(row:Row,options?:{detail?:boolean;activity?:DeliveryActivity[];activityHasMore?:boolean;hasActiveShareLink?:boolean}):InstallerDelivery {
  // If a previously active row disappears from the subsequent independently
  // scoped activity query, suppress its stale personal fields as well.
  const lostAccess=!!options?.detail && !options.activity && !row.archived_at && ['delivered','accepted'].includes(String(row.delivery_status));
  const withdrawn=lostAccess||Number(row.withdrawal_suppressed??0)===1||Number(row.lead_suppressed??0)===1||!!row.enquiry_suppressed_at||!!row.consent_withdrawn_at||!!row.purged_at||!!row.deleted_at;
  const fields=parseJson<string[]>(row.fields_disclosed_json,[]);const allowed=(field:string)=>!withdrawn&&fields.includes(field);
  const answers=parseJson<Record<string,unknown>>(row.answers_json,{});
  const assessment:Record<string,unknown>={};
  const safeKeys=['propertyType','ownershipStatus','monthlyBillThb','daytimePattern','daytimeLoads','airConditionerCount','roofArea','roofMaterial','shade','planningTimeframe','projectType'];
  if(allowed('assessmentAnswers')) for(const key of safeKeys) if(answers[key]!==undefined) assessment[key]=answers[key];
  if(allowed('assessmentAnswers')&&answers.consumptionInput==='kwh') {
    delete assessment.monthlyBillThb;
    assessment.monthlyConsumptionKwh=answers.monthlyConsumptionKwh;
    assessment.billingPeriodDays=answers.billingPeriodDays??365/12;
    assessment.billInputStatus='not-supplied';
  }
  const active=!withdrawn && !row.archived_at && ['delivered','accepted'].includes(String(row.delivery_status));
  // Before migration 0020 a closed delivery kept its preceding open stage only in the audit.
  const previousOpen=options?.activity?.find(event=>['open','contacted','site_visit','quoted'].includes(String(event.detail?.outcome)))?.detail?.outcome;
  const workflow=active ? {
    siteVisitAt:row.portal_site_visit_at ? String(row.portal_site_visit_at) : null,
    quoteAmountThb:row.portal_quote_amount_thb==null ? null : Number(row.portal_quote_amount_thb),
    closeReason:row.portal_close_reason as CloseReason|null,workflowRevision:Number(row.portal_workflow_revision??0),
    reopenOutcome:reopenStage({portal_progress_stage:row.portal_progress_stage as OpenOutcome|null,portal_last_open_stage:(row.portal_last_open_stage ?? previousOpen) as OpenOutcome|null,
      portal_quote_amount_thb:row.portal_quote_amount_thb as number|null,portal_site_visit_at:row.portal_site_visit_at as string|null}),
    activity:options?.activity,activityHasMore:options?.activityHasMore,hasActiveShareLink:options?.hasActiveShareLink,
    estimate:options?.detail && allowed('assessmentAnswers') ? planningEstimate(answers) : undefined,
  } : {};
  return {...workflow,id:String(row.id),enquiryId:String(row.enquiry_id),reference:`SM-${String(row.id).slice(0,8).toUpperCase()}`,product:String(row.product),fundingSource:String(row.funding_source),creditCost:Number(row.credit_cost),deliveredAt:String(row.available_at),notificationStatus:String(row.notification_status),claimDeadline:String(row.claim_deadline),withdrawn,homeownerName:[allowed('legalFirstName')?row.legal_first_name:'',allowed('legalLastName')?row.legal_last_name:''].filter(Boolean).join(' '),phone:allowed('phone')?String(row.phone_e164??''):'',location:allowed('assessmentAnswers')?deliveryLocation({province:String(row.province??''),district:String(answers.district??''),customArea:String(row.custom_location??''),location:''},true):'',requestedAt:withdrawn?'':String(row.requested_at),assessment,qualification:'',province:allowed('assessmentAnswers')?String(row.province??''):'',district:allowed('assessmentAnswers')?String(answers.district??''):'',customArea:allowed('assessmentAnswers')?String(row.custom_location??''):'',teamNotes:!withdrawn?String(row.portal_team_notes??''):'',notesRevision:Number(row.portal_notes_revision??0),notesUpdatedAt:!withdrawn&&row.portal_notes_updated_at?String(row.portal_notes_updated_at):null,outcome:!withdrawn&&(row.portal_progress_stage||row.outcome_status)?String(row.portal_progress_stage||row.outcome_status):null};
}
const deliveryFrom='FROM lead_recipient_deliveries d JOIN leads l ON l.id=d.lead_id JOIN installer_enquiries e ON e.id=d.enquiry_id';
export const deliverySelect=`SELECT d.*,l.legal_first_name,l.legal_last_name,l.phone_e164,l.province,l.custom_location,l.answers_json,l.archived_at,l.created_at AS requested_at,l.hard_eligible,
 l.suppressed AS lead_suppressed,l.consent_withdrawn_at,l.purged_at,l.deleted_at,e.suppressed_at AS enquiry_suppressed_at ${deliveryFrom}`;
const inboxGroup=`CASE WHEN NOT(${activeDelivery}) OR COALESCE(d.portal_progress_stage,d.outcome_status,'') IN('won','lost','not-suitable','not-interested') THEN 'closed'
 WHEN COALESCE(d.portal_progress_stage,d.outcome_status,'') IN('','open','not-recorded') THEN 'waiting' ELSE 'active' END`;
const disclosed=(field:string)=>`EXISTS(SELECT 1 FROM json_each(d.fields_disclosed_json) WHERE value='${field}')`;
// Only trusted configuration enters these literals. Search terms are bound separately.
const sqlText=(value:string)=>"'"+value.replaceAll("'","''")+"'";
const provinceSearch=`CASE l.province ${provinceOptions.map(p=>`WHEN ${sqlText(p.value)} THEN ${sqlText(`${p.en} ${p.th}`)}`).join(' ')} ELSE COALESCE(l.province,'') END`;
const districtSearch=`CASE l.province||':'||COALESCE(json_extract(l.answers_json,'$.district'),'') ${Object.entries(districtsByProvince).flatMap(([province,items])=>items.map(d=>`WHEN ${sqlText(province+':'+d.value)} THEN ${sqlText(`${d.en} ${d.th}`)}`)).join(' ')} ELSE COALESCE(json_extract(l.answers_json,'$.district'),'') END`;
async function inboxPage(db:D1Database,companyId:string,options:InstallerInboxQuery){
  const query=(options.query??'').trim();
  const where=["d.partner_id=? AND d.delivery_channel='portal'"];
  const values:(string|number)[]=[companyId];
  if(options.tab){where.push(`(${inboxGroup})=?`);values.push(options.tab);}
  if(query){
    // Searching must not reveal even the existence of a name or area after withdrawal.
    // Token matching handles Thai/English district labels and multiword names without SQL wildcards.
    const name=`CASE WHEN ${disclosed('legalFirstName')} THEN COALESCE(l.legal_first_name,'') ELSE '' END||' '||CASE WHEN ${disclosed('legalLastName')} THEN COALESCE(l.legal_last_name,'') ELSE '' END`;
    const area=`${provinceSearch}||' '||${districtSearch}||' '||COALESCE(l.custom_location,'')`;
    where.push(`NOT EXISTS(SELECT 1 FROM json_each(?) term WHERE NOT(
      instr(lower('SM-'||substr(d.id,1,8)),term.value)>0 OR ((${activeDelivery}) AND (
        instr(lower(${name}),term.value)>0 OR (${disclosed('assessmentAnswers')} AND instr(lower(${area}),term.value)>0)))))`);
    values.push(JSON.stringify(query.toLocaleLowerCase().split(/[\s,]+/u).filter(Boolean)));
  }
  if(options.cursor){
    const anchor=await db.prepare("SELECT available_at FROM lead_recipient_deliveries WHERE id=? AND partner_id=? AND delivery_channel='portal'").bind(options.cursor,companyId).first<{available_at:string}>();
    if(anchor){where.push(`(d.available_at${options.tab==='waiting'?'>':'<'}? OR (d.available_at=? AND d.id>?))`);values.push(anchor.available_at,anchor.available_at,options.cursor);}
    else where.push('0=1');
  }
  const [rows,groups]=await Promise.all([
    db.prepare(`${deliverySelect} WHERE ${where.join(' AND ')} ORDER BY d.available_at ${options.tab==='waiting'?'ASC':'DESC'},d.id ASC LIMIT 101`).bind(...values).all<Row>(),
    db.prepare(`SELECT ${inboxGroup} AS bucket,COUNT(*) AS n ${deliveryFrom} WHERE d.partner_id=? AND d.delivery_channel='portal' GROUP BY bucket`).bind(companyId).all<{bucket:InstallerInboxTab;n:number}>(),
  ]);
  const counts={waiting:0,active:0,closed:0};for(const group of groups.results)counts[group.bucket]=group.n;
  const deliveries=rows.results.slice(0,100);
  return {results:deliveries,page:{ids:deliveries.map(row=>String(row.id)),nextCursor:rows.results.length>100?String(deliveries.at(-1)!.id):null,counts,tab:options.tab,query}};
}

export async function getPortalData(db:D1Database,session:InstallerPortalData['session'],deliveryId?:string,inbox:InstallerInboxQuery={}):Promise<InstallerPortalData> {
  const settings=await getPlatformSettings(db);const company=await membership(db,session.user.id);const id=String(company?.id??'');
  const installerTerms=installerTermsFor(settings);
  const env=getRuntimeEnv();
  const mode=env.INSTALLER_PLATFORM_MODE==='local-test'?'local-test'
    :env.INSTALLER_PLATFORM_MODE==='production'&&env.OMISE_PROVIDER_MODE==='live'?'live'
    :env.INSTALLER_PLATFORM_MODE==='sandbox'&&env.OMISE_PROVIDER_MODE==='sandbox'?'sandbox':'off';
  const paymentsAvailable=settings.paymentsEnabled&&!settings.platformPaused&&paymentCheckoutReady({
    mode,sandboxEnabled:settings.paymentsEnabled,liveEnabled:settings.paymentsEnabled&&env.OMISE_LIVE_ENABLED==='true',
    publicKey:env.OMISE_PUBLIC_KEY,secretKey:env.OMISE_SECRET_KEY,activatedMethods:settings.paymentMethods,activatedCardBrands:settings.paymentCardBrands,
  });
  const [balance,deliveries,orders,ledger,claims]=await Promise.all([
    db.prepare('SELECT * FROM installer_credit_accounts WHERE company_id=?').bind(id).first<Row>(),
    deliveryId?db.prepare(`${deliverySelect} WHERE d.partner_id=? AND d.delivery_channel='portal' AND d.id=? LIMIT 1`).bind(id,deliveryId).all<Row>():inboxPage(db,id,inbox),
    db.prepare('SELECT * FROM installer_payment_orders WHERE company_id=? ORDER BY created_at DESC LIMIT 100').bind(id).all<Row>(),
    db.prepare('SELECT * FROM installer_credit_ledger WHERE company_id=? ORDER BY created_at DESC LIMIT 100').bind(id).all<Row>(),
    db.prepare(`SELECT c.*,d.delivery_channel,NOT(${activeDelivery}) AS financial_only FROM installer_claims c
      JOIN lead_recipient_deliveries d ON d.id=c.delivery_id JOIN leads l ON l.id=d.lead_id
      JOIN installer_enquiries e ON e.id=d.enquiry_id WHERE c.company_id=? AND d.partner_id=?
      ORDER BY c.submitted_at DESC LIMIT 100`).bind(id,id).all<Row>(),
  ]);
  const detail=deliveryId && deliveries.results.length ? await deliveryActivities(db,id,deliveryId,session.user.id) : undefined;
  return {session,company:company?{id,name:String(company.trading_name||company.legal_name_en),approvalStatus:String(company.approval_status),contactName:String(company.portal_contact_name),phone:String(company.portal_phone),serviceAreas:parseJson(company.service_provinces_json,[]),supportedProducts:parseJson(company.supported_products_json,[]),dailyLimit:Number(company.daily_limit),paused:company.paused===1,lineLinked:!!company.line_user_id,termsAcceptedVersion:company.terms_version?String(company.terms_version):null}:null,
    products:[{id:'shared_residential',nameEn:'Shared residential enquiry',nameTh:'คำขอโซลาร์บ้านแบบแชร์',creditCost:settings.sharedCredits,enabled:true},{id:'exclusive_residential',nameEn:'Exclusive residential enquiry (unavailable)',nameTh:'คำขอโซลาร์บ้านแบบเฉพาะราย (ยังไม่เปิดให้บริการ)',creditCost:settings.exclusiveCredits,enabled:false}],
    packages:[{id:'credits-20',nameEn:`${settings.packageCredits} credits`,nameTh:`${settings.packageCredits} เครดิต`,credits:settings.packageCredits,amountMinor:settings.packageAmountMinor,currency:'THB',taxLabel:settings.taxLabel}],balance:{available:Number(balance?.available??0),reserved:Number(balance?.reserved??0),trialRemaining:Number(balance?.trial_remaining??0),debt:Number(balance?.debt??0)},deliveries:deliveries.results.map(row=>deliveryProjection(row,{detail:!!deliveryId,...detail})),
    ...('page' in deliveries?{deliveryPage:deliveries.page}:{}),
    orders:orders.results.map(r=>({id:String(r.id),status:String(r.status),amountMinor:Number(r.amount_minor),currency:String(r.currency),credits:Number(r.credits),createdAt:String(r.created_at),refundedMinor:Number(r.refunded_minor??0),reversedCredits:Number(r.reversed_credits??0),receiptReference:r.receipt_reference?String(r.receipt_reference):null})),
    ledger:ledger.results.map(r=>({id:String(r.id),kind:String(r.kind),units:Number(r.available_delta)-Number(r.debt_delta),sourceId:r.source_id?String(r.source_id):null,availableDelta:Number(r.available_delta),reservedDelta:Number(r.reserved_delta),trialDelta:Number(r.trial_delta),debtDelta:Number(r.debt_delta),reason:String(r.reason),createdAt:String(r.created_at)})),
    // Free-text reasons/decisions can themselves contain homeowner identity.
    // Keep them for protected adjudication, but never return them after withdrawal.
    // The current inbox page need not contain a claim's delivery. Its company-scoped
    // portal reference also keeps withdrawn financial records reachable without PII.
    claims:claims.results.map(r=>({id:String(r.id),deliveryId:String(r.delivery_id),enquiryReference:r.delivery_channel==='portal'?`SM-${String(r.delivery_id).slice(0,8).toUpperCase()}`:undefined,reason:r.financial_only?'withdrawn-claim':String(r.reason),status:String(r.status),submittedAt:String(r.submitted_at),decision:!r.financial_only&&r.decision_notes?String(r.decision_notes):null})),
    terms:{version:settings.termsVersion,textEn:installerTerms.en,textTh:installerTerms.th,acceptedAt:company?.terms_version===settings.termsVersion&&company?.terms_accepted_at?String(company.terms_accepted_at):null},
    integrations:{paymentsEnabled:paymentsAvailable,paymentMethods:enabledPaymentMethods({activatedMethods:settings.paymentMethods,activatedCardBrands:settings.paymentCardBrands}),lineConfigured:!!getRuntimeEnv().LINE_CHANNEL_ACCESS_TOKEN,mode:getRuntimeEnv().INSTALLER_PLATFORM_MODE??'off'},
    availability:{platformPaused:settings.platformPaused,allocationPaused:settings.deliveryPaused,notificationsEnabled:settings.notificationsEnabled,canManage:company?.role==='owner'},
    commercial:{creditValueMinor:settings.creditValueMinor,sharedCredits:settings.sharedCredits,claimDays:settings.claimDays,trialDeliveries:settings.trialDeliveries,recipientLimit:settings.recipientLimit},
  };
}
