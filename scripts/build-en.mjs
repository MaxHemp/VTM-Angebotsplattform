import {readFileSync,writeFileSync} from 'node:fs';
const translations=JSON.parse(readFileSync('scripts/en.json','utf8'));
const unchanged=new Set(JSON.parse(readFileSync('scripts/en-unchanged.json','utf8')));
const missing=new Set();
function translate(s){
 const key=s.trim().replace(/\s+/g,' ');
 if(!/[a-zA-Zäöüß€]/.test(key))return s;
 if(unchanged.has(key))return s;
 if(!Object.hasOwn(translations,key)){missing.add(key);return s}
 return s.replace(s.trim(),()=>translations[key]);
}
let src=readFileSync('index.html','utf8');
const parts=src.split(/(<style[^>]*>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>|<!--[\s\S]*?-->)/g);
const html=parts.map((part,i)=>{
 if(i%2 && !part.startsWith('<script>'))return part;
 if(i%2)return part.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\x60[^\x60]*\x60|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,t=>{
 if(t.startsWith('/'))return t;
 const s=t.slice(1,-1);
 if(!/[\säöüÄÖÜß€]|^[A-Z]|^de-DE$/.test(s)||s.startsWith('http')||s.startsWith('['))return t;
 return t[0]+translate(s)+t[0];
 });
 return part.replace(/<[^>]*>|[^<]+/g,t=>t.startsWith('<')?t.replace(/\b(alt|aria-label|title|placeholder|content|label)="([^"]*)"/g,(_,k,s)=>k+'="'+translate(s)+'"'):translate(t));
}).join('');
if(missing.size){throw Error('Missing English translations: '+[...missing].slice(0,3))}
const english=html
 .replace('<html lang="de"', '<html lang="en"')
 .replace('rel="canonical" href="https://angebote.versicherungstech-magazin.de/"','rel="canonical" href="https://angebote.versicherungstech-magazin.de/en.html"')
 .replace(/<div class="languages".*?<\/div>/,'<div class="languages" role="group" aria-label="Language"><a lang="de" hreflang="de" href="./" aria-label="Deutsch">DE</a><span lang="en" aria-current="true">EN</span></div>')
 .replace(/>(6|20|35)\.000</g,'>$1,000<')
 .replaceAll('(item.qtyLabel || "×")','quantityUnit(item,val)')
 .replaceAll('(item.qtyLabel || "")','quantityUnit(item,val)')
 .replace('const priceText =','function quantityUnit(item,val){return item.qtyLabel ? item.qtyLabel+(val>1?"s":"") : "×"}\n    const priceText =')
 .replace('item.name+" remove"','"Remove "+item.name');
writeFileSync('en.html',english);
