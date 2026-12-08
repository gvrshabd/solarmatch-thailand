import {describe,expect,it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import DeleteInstallerAccount from '@/app/installers/delete-account/page';
import {InstallerAccountSection} from '@/components/installers/account-section';

describe('account deletion explains loss of company ownership in both languages',()=>{
  it.each([false,true])('public deletion instructions: English=%s',async en=>{
    const html=renderToStaticMarkup(await DeleteInstallerAccount({searchParams:Promise.resolve({lang:en?'en':'th'})}));
    expect(html).toContain(en?'If no company account owner remains':'หากไม่มีเจ้าของบัญชีบริษัทเหลืออยู่');
    expect(html).toContain(en?'staff access links are revoked':'เพิกถอนลิงก์เข้าถึงของทีมงาน');
  });
  it.each([false,true])('confirmation before permanent deletion: English=%s',en=>{
    const html=renderToStaticMarkup(createElement(InstallerAccountSection,{en,email:'synthetic@example.test',hasCompany:true,busy:false,onSignOut:()=>{},onDelete:async()=>({ok:true as const})}));
    expect(html).toContain(en?'If no company account owner remains':'หากไม่มีเจ้าของบัญชีบริษัทเหลืออยู่');
    expect(html).toContain(en?'staff access links are revoked':'เพิกถอนลิงก์เข้าถึงของทีมงาน');
  });
});
