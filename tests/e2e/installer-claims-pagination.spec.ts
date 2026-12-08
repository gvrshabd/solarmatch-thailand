import {expect,test} from '@playwright/test';
import {signalFixture} from './signal-fixtures';

// Keep synthetic API interceptions deterministic; the real offline-worker case runs separately.
test.use({serviceWorkers:'block'});

for(const en of [false,true])test(`claim links survive a paged inbox (${en?'English':'Thai'})`,async({page})=>{
  const data=signalFixture('approved',en?'en':'th');
  const active=data.deliveries.find(item=>!item.withdrawn)!;
  const withdrawn=data.deliveries.find(item=>item.withdrawn)!;
  data.claims=data.claims.map(claim=>({...claim,
    deliveryId:claim.deliveryId===withdrawn.id?withdrawn.id:active.id,
    reason:claim.deliveryId===withdrawn.id?'withdrawn-claim':claim.reason,
    enquiryReference:claim.deliveryId===withdrawn.id?withdrawn.reference:active.reference,
  }));
  // The claims belong to this company, but neither delivery is on the waiting page.
  data.deliveries=[];
  data.deliveryPage={ids:[],nextCursor:null,counts:{waiting:0,active:1,closed:1},tab:'waiting',query:''};
  await page.route('**/api/installer/portal**',route=>route.fulfill({json:data}));
  await page.goto(`/installers/app?view=claims&lang=${en?'en':'th'}`);
  const links=page.getByRole('link',{name:en?'Open enquiry':'เปิดคำขอ',exact:true});
  await expect(links).toHaveCount(2);
  for(const delivery of [active,withdrawn]){
    const row=page.locator('.clist>div').filter({hasText:delivery.reference});
    await expect(row.getByRole('link')).toHaveAttribute('href',`/installers/app/enquiry/${delivery.id}?lang=${en?'en':'th'}&tab=closed`);
  }
  await expect(page.getByText(en?'Claim for withdrawn enquiry — personal details hidden':'คำร้องสำหรับคำขอที่ถอนแล้ว — ไม่แสดงข้อมูลส่วนบุคคล',{exact:true})).toBeVisible();
});
