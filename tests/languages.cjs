const {webkit,chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const base=process.env.TEST_URL||'http://127.0.0.1:8765/';
(async()=>{
 for(const engine of [webkit,chromium]){
 const mobile=engine===webkit;
 const b=await engine.launch({executablePath:mobile?webkit.executablePath():process.env.CHROME_PATH,args:mobile?[]:['--disable-webgl']});
 try{
 const p=await b.newPage({...mobile?devices['iPhone 15']:{},reducedMotion:'reduce'});
 p.setDefaultTimeout(7500);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>r.request().method()==='GET'?r.continue():r.abort());
 for(const width of mobile?[320,375,393,430,844]:[1051,1100,1280,1440]){
 await p.setViewportSize({width,height:width===844?390:852});
 await p.goto(base,{waitUntil:'load'});
 for(const lang of ['de','en']){
 if(lang==='en')await Promise.all([p.waitForURL('**/en.html*'),p.click('.languages a')]);
 await p.evaluate(()=>document.fonts.ready);
 assert.equal(await p.getAttribute('html','lang'),lang);
 const sizes=await p.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,...['.logo-link img','.languages','.nav-toggle','.nav-links'].map(s=>Math.round(document.querySelector(s).getBoundingClientRect().width))]);
 console.log(lang,sizes);
 await p.screenshot({path:'test-results/'+lang+width+'.jpg',quality:80,scale:'css'});
 assert.equal(sizes[0],sizes[1]);
 }
 }
 await p.click('[data-choice="dialog"]');
 await p.selectOption('#finder-budget','5000');
 await p.selectOption('#timeline','einmal');
 await p.click('#recommend');
 assert.match(await p.innerText('#advice h4'),/Hosted webinar/);
 await p.click('#advice-ask');
 assert.match(await p.innerText('#recap-list'),/€4,500/);
 await p.click('.languages a');
 await p.waitForSelector('html[lang=de]');
 assert.match(await p.innerText('#recap-list'),/Moderiertes Webinar/);
 await p.click('.languages a');
 await p.waitForSelector('html[lang=en]');
 assert.match(await p.innerText('#recap-list'),/Hosted webinar/);
 if(!mobile){
 await p.emulateMedia({media:'print'});
 assert(await p.isVisible('.discovery-card'));
 assert(!await p.isVisible('.languages'));
 }
 assert.deepEqual(errors,[]);
 console.log('PASS',engine.name());
 }finally{await b.close()}
 }
})().catch(err=>{console.error(err);process.exitCode=1});
