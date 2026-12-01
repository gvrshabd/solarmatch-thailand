import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
vi.mock('@/lib/server/runtime',()=>({getRuntimeEnv:()=>({INSTALLER_PLATFORM_MODE:'local-test',PHONE_VERIFICATION_SECRET:'fixture-phone-secret-thirty-two-characters'})}));
import {FixtureDatabase,seedFixture,seedLead} from '../installer/fixtures';
import {allocateEnquiry,suppressEnquiry} from '@/lib/installer/deliveries';
import {getPortalData} from '@/lib/installer/portal-data';

let fixture:FixtureDatabase;
let ids:string[];
let enquiryIds:string[];
const company='synthetic-company-1';
const session=(id='owner1')=>({user:{id,name:'Synthetic',email:`${id}@example.test`,emailVerified:true}});

beforeEach(async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-11T03:00:00.000Z'));
  fixture=new FixtureDatabase();const db=fixture.d1();await seedFixture(db);
  for(const [user,companyId] of [['owner1',company],['owner2','synthetic-company-2']]){
    fixture.sqlite.prepare('INSERT INTO installer_auth_user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').run(user,'Synthetic',`${user}@example.test`,1,Date.now(),Date.now());
    fixture.sqlite.prepare("INSERT INTO installer_memberships(id,company_id,user_id,role) VALUES(?,?,?,'owner')").run(`member-${user}`,companyId,user);
  }
  fixture.sqlite.prepare("INSERT INTO installer_credit_ledger(id,company_id,kind,available_delta,idempotency_key,reason,actor,created_at) VALUES('pagination-credit',?,'fixture-purchase',1000,'pagination-credit','Synthetic credits','fixture',?)").run(company,new Date().toISOString());
  ids=[];enquiryIds=[];
  for(let index=0;index<102;index++){
    // Two business days, so the real 100/day allocation guard stays in force.
    const at=new Date(Date.UTC(2026,9,index<51?11:12,3,0,index%51));
    vi.setSystemTime(at);fixture.now=at.toISOString();
    const lead=await seedLead(db,`+668${String(index).padStart(8,'0')}`);
    const result=await allocateEnquiry(db,lead.enquiryId,'fixture',[company]);
    expect(result.allocated).toHaveLength(1);
    ids.push(result.allocated[0]);enquiryIds.push(lead.enquiryId);
  }
});
afterEach(()=>{fixture.close();vi.useRealTimers();});

describe('bounded installer inbox pages',()=>{
  it('shows the oldest waiting enquiries first and reaches every record beyond the first 100',async()=>{
    const first=await getPortalData(fixture.d1(),session(),undefined,{tab:'waiting'});
    expect(first.deliveries).toHaveLength(100);
    expect(first.deliveries[0].id).toBe(ids[0]);
    expect(first.deliveryPage?.counts).toEqual({waiting:102,active:0,closed:0});
    expect(first.deliveryPage?.nextCursor).toBeTruthy();
    const second=await getPortalData(fixture.d1(),session(),undefined,{tab:'waiting',cursor:first.deliveryPage!.nextCursor!});
    expect(second.deliveries).toHaveLength(2);
    expect(second.deliveryPage?.nextCursor).toBeNull();
    expect(new Set([...first.deliveries,...second.deliveries].map(row=>row.id))).toEqual(new Set(ids));
  });

  it('filters status and searches all company records before limiting the page',async()=>{
    let largestSqlBytes=0;
    const prepare=fixture.prepare.bind(fixture);
    fixture.prepare=(sql:string)=>{largestSqlBytes=Math.max(largestSqlBytes,new TextEncoder().encode(sql).length);return prepare(sql);};
    fixture.sqlite.prepare("UPDATE lead_recipient_deliveries SET outcome_status='won' WHERE partner_id=? AND id<>?").run(company,ids[0]);
    const waiting=await getPortalData(fixture.d1(),session(),undefined,{tab:'waiting'});
    expect(waiting.deliveries.map(row=>row.id)).toEqual([ids[0]]);
    expect(waiting.deliveryPage?.counts).toEqual({waiting:1,active:0,closed:101});
    const found=await getPortalData(fixture.d1(),session(),undefined,{tab:'waiting',query:`SM-${ids[0].slice(0,8)}`});
    expect(found.deliveries.map(row=>row.id)).toEqual([ids[0]]);
    const thai=await getPortalData(fixture.d1(),session(),undefined,{tab:'waiting',query:'สาทร'});
    expect(thai.deliveries.map(row=>row.id)).toEqual([ids[0]]);
    expect(largestSqlBytes).toBeLessThan(100_000);
    console.info('Largest inbox SQL statement bytes:',largestSqlBytes);
  });

  it('scopes cursors and counts to the company and never searches withdrawn personal fields',async()=>{
    expect((await getPortalData(fixture.d1(),session('owner2'),undefined,{tab:'waiting',cursor:ids[50]})).deliveries).toEqual([]);
    expect((await getPortalData(fixture.d1(),session('owner2'),undefined,{tab:'waiting'})).deliveryPage?.counts).toEqual({waiting:0,active:0,closed:0});
    await suppressEnquiry(fixture.d1(),enquiryIds[0],'Synthetic withdrawal','fixture');
    const byArea=await getPortalData(fixture.d1(),session(),undefined,{tab:'closed',query:'สาทร'});
    expect(byArea.deliveries).toEqual([]);
    const byReference=await getPortalData(fixture.d1(),session(),undefined,{tab:'closed',query:`SM-${ids[0].slice(0,8)}`});
    expect(byReference.deliveries).toHaveLength(1);
    expect(byReference.deliveries[0]).toMatchObject({withdrawn:true,homeownerName:'',phone:'',location:'',assessment:{}});
  });
});
