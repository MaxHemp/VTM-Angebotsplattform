/* Touch navigation and form recovery. No traffic is sent to the form provider. */
const {webkit, devices}=require('playwright');
const assert=require('node:assert/strict');
const base=process.env.TEST_URL||'http://127.0.0.1:8765/';
(async()=>{
 const browser=await webkit.launch({executablePath:webkit.executablePath()});
 try {
  const page=await browser.newPage({...devices['iPhone 15'],viewport:{width:393,height:852},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(16000);
  const errors=[], sent=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',async r=>{
    const req=r.request();
    if(req.method()==='POST'&&new URL(req.url()).hostname==='formspree.io'){
      sent.push(req.postDataJSON());
      return r.fulfill({status:sent.length===1?503:200,json:{ok:sent.length>1},headers:{'access-control-allow-origin':'*'}});
    }
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST','access-control-allow-headers':'content-type'}});
    return req.method()==='GET'&&new URL(req.url()).origin===new URL(base).origin?r.continue():r.abort();
  });
  await page.goto(base,{waitUntil:'networkidle',timeout:60000});
  const noOverflow=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'layout overflow');
  const clear=async()=>{await page.tap('.recap-edit');await page.tap('#reset-config');};
  console.log('Initial height',await page.evaluate(()=>document.body.scrollHeight));
  await page.tap('.hero-actions a:first-child');
  for(const item of await page.locator('.entry-paths .product').all()){
    const btn=item.locator('.offer-title');
    if(await btn.getAttribute('aria-expanded')==='false')await btn.tap();
    assert.equal(await page.locator('.product-info:visible').count(),1);
    const title=(await btn.locator('.offer-name').innerText()).split('\n')[0];
    await item.locator('[data-go]').tap();
    assert((await page.innerText('#recap-list')).includes(title),title);
    await noOverflow();await clear();
  }
  console.log('PASS 4 inquiries');
  await page.tap('#browse');
  for(const row of await page.locator('.discovery-card').all()){
    await row.locator('summary').tap();
    const name=await row.locator('h3').innerText();
    await row.locator('[data-go]').tap();
    assert((await page.innerText('#recap-list')).includes(name),name);
    await noOverflow();await clear();
  }
  console.log('PASS all individual services');
  for(const el of await page.locator('.rules>summary,.faq-item>summary,.next-steps>summary').all()){
    await el.tap();assert(await el.evaluate(e=>e.parentElement.open));await noOverflow();await el.tap();
  }
  await page.tap('.nav-toggle');await page.tap('.nav-audio a');assert(await page.isVisible('#podcast'));
  await page.tap('.scope-library>summary');
  await page.tap('.event-description [data-go]');
  assert.match(await page.innerText('#recap-list'),/25 EXPERTS/);
  await page.tap('#submit-btn');assert.equal(sent.length,0);
  await page.fill('#f-name','Simulation');await page.fill('#f-company','VTM-Test');
  await page.fill('#f-email','test@example.org');await page.fill('#f-message','Nicht versenden');
  await page.tap('#submit-btn');await page.waitForSelector('#form-error a');
  assert.match(decodeURIComponent(await page.getAttribute('#form-error a','href')),/25 EXPERTS/);
  await page.tap('#submit-btn');await page.waitForSelector('#form-success');assert.equal(sent.length,2);
  assert.match(sent[1].konfiguration,/25 EXPERTS/);assert.deepEqual(errors,[]);
  console.log('PASS disclosure, navigation, validation, simulated failure and success');
 } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
