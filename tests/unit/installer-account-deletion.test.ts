import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from 'better-auth/crypto';
const state=vi.hoisted(()=>({db:null as D1Database|null,userId:'owner1'}));
vi.mock('@/lib/server/runtime',()=>({getRuntimeEnv:()=>({INSTALLER_PLATFORM_MODE:'local-test',INSTALLER_BASE_URL:'http://localhost:3000',INSTALLER_AUTH_SECRET:'synthetic-signing-secret-at-least-32-characters',PHONE_VERIFICATION_SECRET:'synthetic-phone-secret-at-least-32-characters'}),requireDatabase:()=>state.db}));
vi.mock('@/lib/installer/auth',()=>({getInstallerSession:async()=>({user:{id:state.userId,name:'Synthetic person',email:`${state.userId}@example.test`,emailVerified:true},session:{id:'session-'+state.userId}})}));
import { FixtureDatabase, seedFixture, seedLead } from '../installer/fixtures';
import { POST } from '@/app/api/installer/portal/route';
import { deleteInstallerAccount, deletedInstallerEmail } from '@/lib/installer/account-deletion';
import { allocateEnquiry } from '@/lib/installer/deliveries';
import { readShareLink, rotateShareLink } from '@/lib/installer/share';

const company='synthetic-company-1';
let fixture:FixtureDatabase;
let passwordHash:string;
const post=(body:unknown)=>POST(new Request('http://localhost:3000/api/installer/portal?lang=en',{method:'POST',headers:{Origin:'http://localhost:3000','Content-Type':'application/json'},body:JSON.stringify(body)}));
const one=(sql:string,...args:unknown[])=>fixture.sqlite.prepare(sql).get(...args as never[]) as Record<string,unknown>|undefined;
const count=(sql:string,...args:unknown[])=>Number(one(sql,...args)?.n);

beforeAll(async()=>{passwordHash=await hashPassword('correct horse battery');});

beforeEach(async()=>{
  fixture=new FixtureDatabase();state.db=fixture.d1();state.userId='owner1';
  await seedFixture(state.db);
  for(const [user,id,role] of [['owner1',company,'owner'],['owner2','synthetic-company-2','owner'],['member',company,'member']]) {
    fixture.sqlite.prepare('INSERT INTO installer_auth_user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').run(user,'Synthetic '+user,`${user}@example.test`,1,Date.now(),Date.now());
    fixture.sqlite.prepare("INSERT INTO installer_auth_account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,'credential',?,?,?,?)").run('account-'+user,user,user,passwordHash,Date.now(),Date.now());
    fixture.sqlite.prepare('INSERT INTO installer_auth_session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,?,?,?,?)').run('session-'+user,Date.now()+86400000,'token-'+user,Date.now(),Date.now(),user);
    fixture.sqlite.prepare('INSERT INTO installer_memberships(id,company_id,user_id,role) VALUES(?,?,?,?)').run(`membership-${user}`,id,user,role);
  }
  fixture.sqlite.prepare("INSERT INTO installer_auth_verification(id,identifier,value,expiresAt,createdAt,updatedAt) VALUES('reset-1','reset-password:synthetic','owner2',?,?,?)").run(Date.now()+3600000,Date.now(),Date.now());
  fixture.sqlite.prepare('UPDATE solar_company_partners SET paused=0,line_user_id=?,updated_by=? WHERE id=?').run(`U${'c'.repeat(32)}`,'owner2@example.test','synthetic-company-2');
  fixture.sqlite.prepare("INSERT INTO audit_events(id,actor_email,action,entity_type,entity_id,created_at) VALUES('audit-1','owner2@example.test','installer.company-updated','installer_platform','synthetic-company-2',?)").run(new Date().toISOString());
});
afterEach(()=>{fixture.close();state.db=null;vi.useRealTimers();});

describe('self-service installer account deletion',()=>{
  it('requires the current password and changes nothing when it is wrong',async()=>{
    state.userId='owner2';
    const wrong=await post({action:'delete-account',password:'not the password'});
    expect(wrong.status).toBe(403);
    expect(await wrong.json()).toEqual({error:'password_incorrect'});
    expect((await post({action:'delete-account'})).status).toBe(400);
    expect(one('SELECT email FROM installer_auth_user WHERE id=?','owner2')?.email).toBe('owner2@example.test');
    expect(count('SELECT COUNT(*) AS n FROM installer_auth_session WHERE userId=?','owner2')).toBe(1);
    expect(count('SELECT COUNT(*) AS n FROM installer_account_deletions')).toBe(0);
  });

  it('erases the last member’s sign-in, pauses the company and marks it for operator review',async()=>{
    state.userId='owner2';
    const response=await post({action:'delete-account',password:'correct horse battery'});
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ok:true,companyReviewRequired:true});
    expect(one('SELECT name,email,emailVerified FROM installer_auth_user WHERE id=?','owner2')).toEqual({name:'',email:deletedInstallerEmail('owner2'),emailVerified:0});
    for(const table of ['installer_auth_session','installer_auth_account']) expect(count(`SELECT COUNT(*) AS n FROM ${table} WHERE userId=?`,'owner2')).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM installer_auth_verification WHERE value='owner2'")).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM installer_memberships WHERE user_id=?','owner2')).toBe(0);
    expect(one('SELECT paused,line_user_id,updated_by FROM solar_company_partners WHERE id=?','synthetic-company-2')).toEqual({paused:1,line_user_id:null,updated_by:'installer-user:owner2'});
    expect(count("SELECT COUNT(*) AS n FROM audit_events WHERE actor_email='owner2@example.test'")).toBe(0);
    const record=one('SELECT * FROM installer_account_deletions WHERE user_id=?','owner2')!;
    expect(record).toMatchObject({company_id:'synthetic-company-2',company_review_required:1,reviewed_at:null});
    expect(JSON.stringify(record)).not.toContain('@');
    expect(count("SELECT COUNT(*) AS n FROM audit_events WHERE action='installer.account-deleted' AND actor_email='installer-user:owner2'")).toBe(1);
    // Other people are untouched.
    expect(one('SELECT email FROM installer_auth_user WHERE id=?','owner1')?.email).toBe('owner1@example.test');
    expect(count('SELECT COUNT(*) AS n FROM installer_auth_session WHERE userId<>?','owner2')).toBe(2);
  });

  it('leaves a company with remaining members running',async()=>{
    fixture.sqlite.prepare('UPDATE solar_company_partners SET paused=0 WHERE id=?').run(company);
    state.userId='member';
    const response=await post({action:'delete-account',password:'correct horse battery'});
    expect(await response.json()).toEqual({ok:true,companyReviewRequired:false});
    expect(one('SELECT paused FROM solar_company_partners WHERE id=?',company)?.paused).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM installer_memberships WHERE company_id=?',company)).toBe(1);
    expect(one('SELECT company_review_required FROM installer_account_deletions WHERE user_id=?','member')?.company_review_required).toBe(0);
  });

  it('limits repeated password attempts',async()=>{
    state.userId='owner2';
    for(let attempt=0;attempt<5;attempt++) expect((await post({action:'delete-account',password:'wrong '+attempt})).status).toBe(403);
    expect((await post({action:'delete-account',password:'correct horse battery'})).status).toBe(429);
    expect(one('SELECT email FROM installer_auth_user WHERE id=?','owner2')?.email).toBe('owner2@example.test');
  });

  it('checks remaining owners inside the transaction when the final two accounts delete together',async()=>{
    fixture.sqlite.prepare("UPDATE installer_memberships SET role='owner' WHERE user_id='member'").run();
    // Release both verified requests together to reproduce the read-before-batch interleaving.
    let verified=0;
    let release!:()=>void;
    const ready=new Promise<void>(resolve=>{release=resolve;});
    const verify=async()=>{if(++verified===2)release();await ready;return true;};
    const results=await Promise.all(['owner1','member'].map(id=>deleteInstallerAccount(fixture.d1(),{id,email:`${id}@example.test`},'correct horse battery',verify)));
    expect(results).toEqual(expect.arrayContaining([{ok:true,companyReviewRequired:false},{ok:true,companyReviewRequired:true}]));
    expect(count('SELECT COUNT(*) AS n FROM installer_memberships WHERE company_id=?',company)).toBe(0);
    expect(one('SELECT paused FROM solar_company_partners WHERE id=?',company)?.paused).toBe(1);
    expect(count('SELECT COUNT(*) AS n FROM installer_account_deletions WHERE company_id=? AND company_review_required=1',company)).toBe(1);
  });

  it('rolls back LINE disconnection together with account deletion when a statement fails',async()=>{
    fixture.sqlite.exec("CREATE TRIGGER fail_account_deletion BEFORE UPDATE OF email ON installer_auth_user WHEN OLD.id='owner2' BEGIN SELECT RAISE(ABORT,'synthetic deletion failure'); END;");
    await expect(deleteInstallerAccount(fixture.d1(),{id:'owner2',email:'owner2@example.test'},'correct horse battery')).rejects.toThrow('synthetic deletion failure');
    expect(one('SELECT line_user_id,line_link_generation FROM solar_company_partners WHERE id=?','synthetic-company-2')).toEqual({line_user_id:`U${'c'.repeat(32)}`,line_link_generation:0});
    expect(count('SELECT COUNT(*) AS n FROM installer_memberships WHERE user_id=?','owner2')).toBe(1);
    expect(count('SELECT COUNT(*) AS n FROM installer_auth_session WHERE userId=?','owner2')).toBe(1);
    expect(count('SELECT COUNT(*) AS n FROM installer_account_deletions')).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM audit_events WHERE action='installer.line-unlinked'")).toBe(0);
  });

  it('pauses and flags an ownerless company without promoting staff when its last owner deletes',async()=>{
    state.userId='owner1';
    const response=await post({action:'delete-account',password:'correct horse battery'});
    expect(await response.json()).toEqual({ok:true,companyReviewRequired:true});
    expect(one('SELECT paused FROM solar_company_partners WHERE id=?',company)?.paused).toBe(1);
    expect(one('SELECT role FROM installer_memberships WHERE company_id=?',company)?.role).toBe('member');
    expect(one('SELECT company_review_required FROM installer_account_deletions WHERE user_id=?','owner1')?.company_review_required).toBe(1);
  });

  it.each([false,true])('revokes staff access when the last owner leaves, but preserves it if another owner remains: %s',async anotherOwner=>{
    vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-11T03:00:00.000Z'));
    if(anotherOwner)fixture.sqlite.prepare("UPDATE installer_memberships SET company_id=? WHERE user_id='owner1'").run('synthetic-company-2');
    const {enquiryId}=await seedLead(fixture.d1());
    const {allocated}=await allocateEnquiry(fixture.d1(),enquiryId,'fixture',['synthetic-company-2']);
    expect(allocated).toHaveLength(1);
    const {url}=await rotateShareLink(fixture.d1(),'synthetic-company-2',allocated[0],'owner2@example.test','http://localhost:3000');
    const token=new URLSearchParams(new URL(url).hash.slice(1)).get('token')!;
    expect((await readShareLink(fixture.d1(),token))?.delivery.phone).toBeTruthy();
    const deleted=await deleteInstallerAccount(fixture.d1(),{id:'owner2',email:'owner2@example.test'},'correct horse battery');
    expect(deleted).toEqual({ok:true,companyReviewRequired:!anotherOwner});
    const access=await readShareLink(fixture.d1(),token);
    if(anotherOwner){
      expect(access?.delivery.phone).toBeTruthy();
      expect(one('SELECT line_user_id FROM solar_company_partners WHERE id=?','synthetic-company-2')?.line_user_id).toBe(`U${'c'.repeat(32)}`);
    }else expect(access).toBeNull();
  });

  it('blocks a staff-link rotation that passed preflight before the final owner deleted',async()=>{
    vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-11T03:00:00.000Z'));
    const {enquiryId}=await seedLead(fixture.d1());
    const {allocated}=await allocateEnquiry(fixture.d1(),enquiryId,'fixture',['synthetic-company-2']);
    expect(allocated).toHaveLength(1);
    const prepare=fixture.prepare.bind(fixture);let deleted=false;
    fixture.prepare=((sql:string)=>{
      const statement=prepare(sql);
      // Rotation has already authorized the delivery when it awaits the settings read.
      if(sql.includes('SELECT config_json'))return {...statement,first:async<T>()=>{
        const value=await statement.first<T>();
        if(!deleted){deleted=true;await deleteInstallerAccount(fixture.d1(),{id:'owner2',email:'owner2@example.test'},'correct horse battery');}
        return value;
      }};
      return statement;
    }) as typeof fixture.prepare;
    const result=await rotateShareLink(fixture.d1(),'synthetic-company-2',allocated[0],'owner2@example.test','http://localhost:3000')
      .then(()=> 'unexpected_success',error=>error instanceof Error?error.message:'unexpected_error');
    expect(result).toBe('delivery_unavailable');
    expect(deleted).toBe(true);
    expect(count('SELECT COUNT(*) AS n FROM installer_share_tokens WHERE delivery_id=? AND revoked_at IS NULL',allocated[0])).toBe(0);
  });

  it('keeps ownerless company access closed even if an unrevoked staff token survives another writer',async()=>{
    vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-11T03:00:00.000Z'));
    const {enquiryId}=await seedLead(fixture.d1());
    const {allocated}=await allocateEnquiry(fixture.d1(),enquiryId,'fixture',['synthetic-company-2']);
    const {url}=await rotateShareLink(fixture.d1(),'synthetic-company-2',allocated[0],'owner2@example.test','http://localhost:3000');
    const token=new URLSearchParams(new URL(url).hash.slice(1)).get('token')!;
    await deleteInstallerAccount(fixture.d1(),{id:'owner2',email:'owner2@example.test'},'correct horse battery');
    // Models an in-flight/older writer retaining a capability after the revocation batch.
    fixture.sqlite.prepare('UPDATE installer_share_tokens SET revoked_at=NULL WHERE delivery_id=?').run(allocated[0]);
    expect(await readShareLink(fixture.d1(),token)).toBeNull();
  });

  it('does not return a staff-link projection read just before final-owner deletion',async()=>{
    vi.useFakeTimers();vi.setSystemTime(new Date('2026-10-11T03:00:00.000Z'));
    const {enquiryId}=await seedLead(fixture.d1());
    const {allocated}=await allocateEnquiry(fixture.d1(),enquiryId,'fixture',['synthetic-company-2']);
    const {url}=await rotateShareLink(fixture.d1(),'synthetic-company-2',allocated[0],'owner2@example.test','http://localhost:3000');
    const token=new URLSearchParams(new URL(url).hash.slice(1)).get('token')!;
    const batch=fixture.batch.bind(fixture);let deleted=false;
    fixture.batch=async statements=>{
      if(!deleted){deleted=true;await deleteInstallerAccount(fixture.d1(),{id:'owner2',email:'owner2@example.test'},'correct horse battery');}
      return batch(statements);
    };
    expect(await readShareLink(fixture.d1(),token)).toBeNull();
    expect(deleted).toBe(true);
  });
});
