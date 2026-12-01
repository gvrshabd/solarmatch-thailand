import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({db:null as D1Database|null,signedIn:true}));
vi.mock('@/lib/server/runtime',()=>({getRuntimeEnv:()=>({INSTALLER_PLATFORM_MODE:'local-test'}),requireDatabase:()=>state.db}));
vi.mock('@/lib/installer/auth',()=>({getInstallerSession:async()=>state.signedIn?{user:{id:'reader',name:'Synthetic',email:'reader@example.test',emailVerified:true},session:{id:'synthetic-session'}}:null}));
import {FixtureDatabase,seedFixture} from '../installer/fixtures';
import {POST} from '@/app/api/installer/inbox/route';
import type {InstallerPortalData} from '@/lib/installer/portal-contract';
let fixture:FixtureDatabase;
const read=(body:unknown,origin='http://localhost:3000')=>POST(new Request('http://localhost:3000/api/installer/inbox',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}));
beforeEach(async()=>{fixture=new FixtureDatabase();state.db=fixture.d1();state.signedIn=true;await seedFixture(state.db);});
afterEach(()=>{fixture.close();state.db=null;});

describe('private inbox read endpoint',()=>{
  it('authenticates and scopes reads without requiring owner write permissions',async()=>{
    const response=await read({tab:'waiting',query:'Synthetic home'});
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const body=await response.json() as InstallerPortalData;
    expect(body.deliveries).toEqual([]);
    state.signedIn=false;
    expect((await read({tab:'waiting'})).status).toBe(401);
  });
  it('rejects foreign origins, malformed cursors and oversized searches',async()=>{
    expect((await read({tab:'waiting'},'https://foreign.example.test')).status).toBe(400);
    expect((await read({cursor:'foreign-or-malformed'})).status).toBe(400);
    expect((await read({query:'x'.repeat(161)})).status).toBe(400);
    expect((await read({companyId:'synthetic-company-2'})).status).toBe(400);
  });
});
