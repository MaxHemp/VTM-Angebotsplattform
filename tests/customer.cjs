const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const url=process.env.TEST_URL||'http://127.0.0.1:8765/';
fs.mkdirSync('test-results',{recursive:true});
(async()=>{
 const safari=!!process.env.WEBKIT;
 const browser=safari?await webkit.launch({executablePath:webkit.executablePath()}):await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--disable-webgl']});
 try {
 for(const width of (safari?[393,375,430,320]:[390,1440,320,768,430,1024,900,1280])){
  const p=await browser.newPage({viewport:{width,height:safari?852:844},deviceScaleFactor:safari?3:1,isMobile:width<800,hasTouch:width<800,reducedMotion:'reduce'});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(15000);
  await p.route('**/*',r=>r.request().method()==='GET'&&new URL(r.request().url()).origin===new URL(url).origin?r.continue():r.abort());
  await p.goto(url,{waitUntil:'networkidle',timeout:45000});
  const snap=async label=>{
   await p.screenshot({scale:'css',path:'test-results/'+(safari?'webkit-':'')+label+width+'.png'});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+label+width);
  };
  await p.evaluate(()=>document.fonts.ready);
  await p.locator('.issue img').evaluate(i=>i.decode());
  await snap('top');
  const activate=selector=>width<800?p.tap(selector):p.click(selector);
  if(width<900){
   assert.equal(await p.locator('.offer-title:visible').count(),4);
   assert.equal(await p.locator('.product-info:visible').count(),1);
   assert.equal(await p.locator('.offer-title[aria-expanded=true]').count(),1);
   assert.equal(await p.locator('#medien').isVisible(),false);
   const main=await p.locator('.hero-actions .btn').boundingBox();
   assert.equal(main.height,50);
   if(width<600)assert.equal(main.width,width-40);
   else assert(main.width>=180&&main.width<width/2);
  }
  if(width<=1050) {
   if(width<800)await p.tap('.quick-contact');else await p.click('.quick-contact');
   assert(await p.locator('#f-name').evaluate(el=>el.getBoundingClientRect().top<innerHeight),'contact field in view');
   await p.click('.logo-link');
  }
  for(const [i,brand] of ['BSI','adesso','vobapay'].entries()){
   const tab=p.locator('.journey-tabs button').nth(i);
   assert((await tab.innerText()).includes(brand));
   await tab.click();
   const panel=p.locator('.journey-panel:visible');
   assert((await panel.innerText()).toLowerCase().includes(brand.toLowerCase()));
   await panel.locator('img').scrollIntoViewIfNeeded();
   await p.waitForFunction(()=>[...document.querySelectorAll('.journey-panel img')].some(i=>i.offsetWidth&&i.complete&&i.naturalWidth));
   assert.equal(await panel.locator('a').first().getAttribute('href'),await panel.locator('.btn').getAttribute('href'));
   await snap(brand);
  }
  assert(!await p.isVisible('#konfigurator'));
  await p.click('.hero-actions a:first-child');
  await snap('offers');
  await p.waitForSelector('[data-nav=angebotsfinder][aria-current=location]',{state:'attached'});
  for(const path of ['partnerschaft','kampagne','einzelartikel','spotlight']){
   const product=p.locator('.product').filter({has:p.locator('[data-path="'+path+'"]')});
   if(!await product.locator('.product-info').isVisible())await product.locator('.offer-title').click();
   await product.locator('img').scrollIntoViewIfNeeded();
   await p.waitForFunction(()=>[...document.querySelectorAll('.product-info img')].filter(i=>i.offsetWidth).every(i=>i.complete&&i.naturalWidth>0));
   assert.equal(await product.locator('[data-go]').evaluate(e=>e.offsetHeight),50);
   await activate('.entry-paths [data-path="'+path+'"]');
   assert.equal(await p.locator('.discovery-card:visible details[open]').count(),1);
  }
  await snap('product');
  await p.click('[data-offer="spotlight"] [data-go]');
  assert.match(await p.innerText('#recap-total-value'),/790/);
  await snap('request');
  await p.click('.recap-edit');
  await p.click('#reset-config');
  for(const [goal,budget,period,expected] of [
    ['dialog','5000','einmal','Moderiertes Webinar'],
    ['expertise','2500','einmal','Fachartikel'],
    ['loesung','1000','einmal','Insurance Spotlight'],
    ['sichtbarkeit','10000','quartal','Themenkampagne'],
    ['dauer','m3000','laufend','Medienpartnerschaft'],
    ['erkenntnisse','5000','einmal','Markt-Check'],
    ['dialog','1000','einmal',null],
    ['dialog','individuell','einmal','25 EXPERTS']
  ]){
    if(await p.isVisible('.chosen button'))await activate('.chosen button');
    const choice='[data-choice="'+goal+'"]';
    if(!await p.isVisible(choice))await activate('.other-goals summary');
    assert(!await p.isVisible('#finder-budget'));
    await activate(choice);
    assert(await p.isVisible('#finder-budget'));
    assert.equal(await p.inputValue('#finder-goal'),goal);
    await p.selectOption('#finder-budget',budget);
    await p.selectOption('#timeline',period);
    if(expected==='Moderiertes Webinar'){
      for(const field of ['#finder-budget','#timeline']){
        const styles=await p.locator(field).evaluate(el=>{const c=getComputedStyle(el);return [c.backgroundColor,c.color,c.webkitTextFillColor,c.appearance]});
        assert.deepEqual(styles,['rgb(255, 255, 255)','rgb(10, 22, 56)','rgb(10, 22, 56)','none']);
      }
      await p.locator('#beratung').screenshot({scale:'css',path:'test-results/fields'+width+'.png'});
    }
    await activate('#recommend');
    assert.equal(await p.isVisible('#advice'),!!expected);
    if(expected)assert((await p.innerText('#advice h4')).includes(expected));
    else assert(await p.isVisible('#finder-empty'));
    if(expected==='Moderiertes Webinar'){
      assert(!await p.locator('#alternative').innerText());
      await p.locator('#beratung').evaluate(e=>e.scrollIntoView());
      await snap('advice');
      await activate('#adjust');
      assert.equal(await p.inputValue('#finder-budget'),'5000');
      await activate('#recommend');
      await activate('#advice-more');
      assert(await p.isVisible('[data-offer="fachwebinar"] .customer-input'));
    }
  }
  await p.click('#advice-ask');
  assert.match(await p.innerText('#recap-list'),/25 EXPERTS/);
  await p.click('.recap-edit');
  await p.click('#reset-config');
  await p.click('.journey-panel:visible .journey-more');
  assert.match(await p.innerText('#recap-total-value'),/2.000/);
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
