const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const url=process.env.TEST_URL||'http://127.0.0.1:8765/';
fs.mkdirSync('test-results',{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--disable-webgl']});
 try {
 for(const width of [390,1440,320,768,430,1024]){
  const p=await browser.newPage({viewport:{width,height:844},isMobile:width<800,hasTouch:width<800,reducedMotion:'reduce'});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(6000);
  await p.route('**/*',r=>r.request().method()==='GET'?r.continue():r.abort());
  await p.goto(url,{waitUntil:'networkidle',timeout:45000});
  const snap=async label=>{
   await p.screenshot({path:'test-results/'+label+width+'.png'});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+label+width);
  };
  await snap('top');
  for(const [i,brand] of ['BSI','adesso','vobapay'].entries()){
   const tab=p.locator('.journey-tabs button').nth(i);
   assert((await tab.innerText()).includes(brand));
   await tab.click();
   const panel=p.locator('.journey-panel:visible');
   assert((await panel.innerText()).toLowerCase().includes(brand.toLowerCase()));
   await panel.locator('img').evaluate(img=>img.decode());
   assert.equal(await panel.locator('a').first().getAttribute('href'),await panel.locator('.btn').getAttribute('href'));
   await snap(brand);
  }
  assert(!await p.isVisible('#konfigurator'));
  await p.click('.hero-actions a:first-child');
  await snap('offers');
  for(const path of ['partnerschaft','kampagne','spotlight']){
   await p.click('.entry-paths [data-path="'+path+'"]');
   assert.equal(await p.locator('.discovery-card:visible details[open]').count(),1);
  }
  await snap('product');
  await p.click('[data-offer="spotlight"] [data-add]');
  assert.match(await p.innerText('#total-value'),/790/);
  if(width<980)await p.click('#mobile-bar a');
  await p.click('#zusammenfassung a[href="#anfrage"]');
  await snap('request');
  assert.match(await p.innerText('#recap-total-value'),/790/);
  await p.click('.recap-edit');
  await p.click('#reset-config');
  assert(!await p.isVisible('#konfigurator'));
  if(width<=1050)await p.click('.nav-toggle');
  await p.click('#primary-menu a[href="#experts"]');
  assert(await p.isVisible('#experts'));
  await snap('sponsor');
  assert.deepEqual(errors,[]);
  console.log('PASS',width,await p.title());
  await p.close();
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
