// Makes the leaders' names readable by Google and AI tools WITHOUT changing how the website looks.
// It reads the PUBLIC leaders list from Supabase (the same list the website shows) and writes:
//   1. index.html: the President / Vice President / Secretary line (LEADFACTS markers) and the Person data
//      for EVERY leader, current and past (LDLEADERS markers, in the page head)
//   2. leadership.html: a standalone page listing everyone (static text, plus a live refresh in the browser)
//   3. llms.txt: a plain-text list of everyone, for AI tools
//   4. sitemap.xml: an entry for leadership.html
// Nothing private is read and no password is needed. Run by GitHub Actions (.github/workflows/update-leadership.yml).
// BUILD_TEMPLATE=1 writes only an empty leadership.html shell (used once to create the first file).
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {dirname,join} from "node:path";

const TEMPLATE_V="4";
const DEFAULT_BODIES=["Chief Justice\u2019s Office","Electoral Commission (EC)","Welfare Committee","Examination Committee","Editorial Committee","Clinical Committee","Health and Education Committee","Financial Committee","Organizing Committee","Women\u2019s Commissioners Committee"];
const ROOT=join(dirname(fileURLToPath(import.meta.url)),"..");
const SITE="https://namsapu.com/";
const ORG="Nursing and Midwifery Students\u2019 Association, Pentecost University (NAMSA-PU)";
const idxPath=join(ROOT,"index.html"),lhPath=join(ROOT,"leadership.html"),smPath=join(ROOT,"sitemap.xml");
const idx=readFileSync(idxPath,"utf8");
const url=(process.env.SUPABASE_URL||(/SUPABASE_URL:\s*"([^"]+)"/.exec(idx)||[])[1]||"").replace(/\/+$/,"");
const key=process.env.SUPABASE_ANON_KEY||(/SUPABASE_ANON_KEY:\s*"([^"]+)"/.exec(idx)||[])[1]||"";
const table=(/PEOPLE:\s*"([^"]+)"/.exec(idx)||[])[1]||"namsa_portal_people";
const settingsTable=(/SETTINGS:\s*"([^"]+)"/.exec(idx)||[])[1]||"namsa_portal_settings";
const POSITIONS=JSON.parse((/const POSITIONS=(\[[^\]]*\])/.exec(idx)||[])[1]||"[]");
if(!url||!key){console.error("Could not find the Supabase address and public key in index.html");process.exit(1)}

/* ---------- ONE function builds the page text. The server (here) and the browser (inside leadership.html) both use it. ---------- */
const RENDER_SRC=String.raw`function(people,POS,SITE,ORG,BODIES){
  var esc=function(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
  var safeUrl=function(u){u=String(u||"").trim();if(/^https:\/\//i.test(u))return u;if(u.charAt(0)==="/"&&u.charAt(1)!=="/")return SITE.replace(/\/$/,"")+u;return ""};
  var desc=function(a,b){return b.localeCompare(a,undefined,{numeric:true})};
  var rank=function(p){var i=POS.findIndex(function(x){return x.toLowerCase()===(p.position||"").trim().toLowerCase()});return i<0?99:i};
  BODIES=BODIES||[];
  var RR={head:0,deputy:1,financial:2,secretary:3,member:4};
  var bi=function(p){var i=BODIES.indexOf(p.committee||"");return i>=0?i:(p.committee?BODIES.length:BODIES.length+1)};
  var apCmp=function(a,b){return bi(a)-bi(b)||(RR[a.committee_role]!=null?RR[a.committee_role]:9)-(RR[b.committee_role]!=null?RR[b.committee_role]:9)||(a.sort_order||0)-(b.sort_order||0)||String(a.name).localeCompare(String(b.name))};
  var byRole=function(a,b){return (a.role===b.role?0:a.role==="executive"?-1:1)||(a.role==="appointee"&&b.role==="appointee"?apCmp(a,b):0)||rank(a)-rank(b)||(a.sort_order||0)-(b.sort_order||0)};
  var staff=people.filter(function(p){return p.role!=="patron"});
  var years=[];staff.forEach(function(p){if(!p.archived&&p.year_label&&years.indexOf(p.year_label)<0)years.push(p.year_label)});years.sort(desc);
  var cur=years[0]||"";
  var live=staff.filter(function(p){return !p.archived&&p.year_label===cur});
  var ex=live.filter(function(p){return p.role==="executive"}).sort(byRole), ap=live.filter(function(p){return p.role==="appointee"}).sort(byRole);
  var past=staff.filter(function(p){return p.archived||p.year_label!==cur});
  var patrons=people.filter(function(p){return p.role==="patron"&&!p.archived});
  var pastYears=[];past.forEach(function(p){var y=p.year_label||"Earlier";if(pastYears.indexOf(y)<0)pastYears.push(y)});pastYears.sort(desc);
  var nameList=function(a){return a.map(function(p){return esc(p.name)+(p.position?" ("+esc(p.position)+")":"")}).join("; ")};
  var card=function(p){var u=safeUrl(p.photo_url),pos=p.position||(p.role==="patron"?"Patron":"");
    var ini=String(p.name||"").split(/\s+/).filter(Boolean).slice(0,2).map(function(w){return w.charAt(0)}).join("").toUpperCase();
    return '<li class="card">'+(u?'<img src="'+esc(u)+'" alt="'+esc("Photo of "+p.name+(pos?", "+pos+" of NAMSA-PU":""))+'" width="84" height="84" loading="lazy" decoding="async">':'<span class="ini" aria-hidden="true">'+esc(ini)+'</span>')+'<div><b>'+esc(p.name)+'</b><small>'+esc(pos)+'</small></div></li>'};
  var group=function(title,arr){return arr.length?'<section><h2>'+title+'</h2><ul class="cards">'+arr.map(card).join("")+'</ul></section>':""};
  var yr=cur?" ("+esc(cur)+")":"";
  var html="";
  if(ex.length)html+='<p class="sentence">The current executives of NAMSA-PU'+(cur?" for the "+esc(cur)+" administration":"")+" are: "+nameList(ex)+".</p>";
  if(ap.length)html+='<p class="sentence">The current appointees are: '+nameList(ap)+".</p>";
  var apGroups=function(){
    var names=BODIES.slice();ap.forEach(function(p){if(p.committee&&names.indexOf(p.committee)<0)names.push(p.committee)});
    var out="";names.forEach(function(b){var g=ap.filter(function(p){return p.committee===b});if(g.length)out+="<h3>"+esc(b)+'</h3><ul class="cards">'+g.map(card).join("")+"</ul>"});
    var rest=ap.filter(function(p){return !p.committee});if(rest.length)out+='<h3>Other appointees</h3><ul class="cards">'+rest.map(card).join("")+"</ul>";
    return out?"<section><h2>Appointees"+yr+"</h2>"+out+"</section>":"";
  };
  html+=group("Current executives"+yr,ex)+apGroups()+group("Patrons",patrons);
  if(pastYears.length){html+="<h2>Past executives and appointees</h2>";
    pastYears.forEach(function(y){html+="<section><h3>"+esc(y)+" administration</h3><ul class=\"cards\">"+past.filter(function(p){return (p.year_label||"Earlier")===y}).sort(byRole).map(card).join("")+"</ul></section>"})}
  if(!people.length)html='<p class="sentence">The list of executives, appointees and patrons is loading.</p>';
  var pres=ex.filter(function(p){return /^\s*(the\s+)?president\s*$/i.test(p.position||"")})[0];
  var vice=ex.filter(function(p){return /vice[\s-]*president/i.test(p.position||"")})[0];
  var sec=ex.filter(function(p){return /general\s*secretary/i.test(p.position||"")})[0]||ex.filter(function(p){return /^\s*secretary\s*$/i.test(p.position||"")})[0]||ex.filter(function(p){return /secretary/i.test(p.position||"")&&!/(financial|organi[sz]ing|assistant|vice)/i.test(p.position||"")})[0];
  var three=[pres,vice,sec].filter(Boolean);
  var facts=three.map(function(p,i){return (i===0?"The current ":"The ")+esc(p.position||"Executive")+" is <b>"+esc(p.name)+"</b>."}).join(" ");
  var all=[].concat(patrons,ex,ap,past);
  var nodes=all.map(function(p){var isPast=past.indexOf(p)>=0,pos=p.position||(p.role==="patron"?"Patron":"");
    var n={"@type":"Person","@id":SITE+"#leader-"+p.id,"name":p.name,"jobTitle":pos,"memberOf":{"@id":SITE+"#organization"},
      "description":p.name+(isPast?" served as ":" serves as ")+(pos||"a leader")+" of the "+ORG+(p.role!=="patron"&&p.year_label?" for the "+p.year_label+" administration":"")+"."};
    if(!isPast)n.worksFor={"@id":SITE+"#organization"};
    var u=safeUrl(p.photo_url);if(u)n.image={"@type":"ImageObject","url":u,"contentUrl":u,"caption":"Photo of "+p.name+(pos?", "+pos+" of NAMSA-PU":"")};
    return n});
  var ld={"@context":"https://schema.org","@graph":nodes.concat([{"@type":"Organization","@id":SITE+"#organization","member":nodes.map(function(n){return {"@id":n["@id"]}})}])};
  var pres0=pres?esc(pres.name):"";
  return {html:html,facts:facts,ld:ld,cur:cur,ex:ex,ap:ap,patrons:patrons,past:past,pastYears:pastYears,president:pres0,sentenceCount:ex.length+ap.length};
}`;
const renderLeaders=new Function("return ("+RENDER_SRC+")")();

/* ---------- read the list ---------- */
let people=[],BODIES=DEFAULT_BODIES;
if(!process.env.BUILD_TEMPLATE){
  const headers={apikey:key};if(key.startsWith("eyJ"))headers.Authorization="Bearer "+key;
  const res=await fetch(`${url}/rest/v1/${table}?select=*&order=sort_order.asc,created_at.asc`,{headers});
  if(!res.ok){console.error("Could not read the leaders list:",res.status,await res.text());process.exit(1)}
  people=await res.json();
  try{const sr=await fetch(`${url}/rest/v1/${settingsTable}?key=eq.appointee_bodies&select=value`,{headers});if(sr.ok){const a=JSON.parse(((await sr.json())[0]||{}).value||"null");if(Array.isArray(a)&&a.length)BODIES=a.map(String)}}catch{}
  if(!Array.isArray(people)||!people.length){console.log("The leaders list is empty. Nothing was changed.");process.exit(0)}
}
const R=renderLeaders(people,POSITIONS,SITE,ORG,BODIES);
const ldJson=JSON.stringify(R.ld).replace(/</g,"\\u003c");
const hash=createHash("sha256").update(TEMPLATE_V+JSON.stringify(BODIES)+R.html+R.facts+ldJson).digest("hex").slice(0,16);
const today=new Date().toISOString().slice(0,10);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* ---------- leadership.html ---------- */
const title=`Current Executives of NAMSA-PU${R.cur?" ("+R.cur+")":""} | Nursing and Midwifery Students\u2019 Association, Pentecost University`;
const metaDesc=(R.president?`${R.president} is the current President of NAMSA-PU. `:"")+`The current executives${R.cur?" ("+R.cur+")":""}, appointees, patrons and past executives of the ${ORG}.`;
const page=`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(metaDesc)}">
${process.env.BUILD_TEMPLATE?"":`<meta name="leadership-hash" content="${hash}">\n`}<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="${SITE}leadership.html">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(metaDesc)}">
<meta property="og:url" content="${SITE}leadership.html">
<script type="application/ld+json" id="ldLeaders">${ldJson}</script>
<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"NAMSA-PU","item":SITE},{"@type":"ListItem","position":2,"name":"Leadership","item":SITE+"leadership.html"}]})}</script>
<style>
:root{--navy:#0c3a66;--green:#059669;--ink:#0f2a3d;--muted:#4f6577;--line:#d9e6ea;--bg:#f3f9fa}
@media (prefers-color-scheme:dark){:root{--ink:#e7f0f5;--muted:#a9bccb;--line:#26435a;--bg:#0b1a26}}
*{box-sizing:border-box}body{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:var(--ink);background:var(--bg)}
header{background:linear-gradient(135deg,#082b4d,#0f5c93);color:#fff;padding:28px 5% 34px}
header a{color:#bae6fd}header h1{margin:10px 0 6px;font-size:clamp(1.7rem,4.5vw,2.5rem)}header p{margin:0;max-width:720px;color:#d6e9f7}
main{max-width:960px;margin:0 auto;padding:24px 5% 60px}
h2{color:var(--navy);margin:34px 0 12px;font-size:1.35rem;border-bottom:3px solid var(--green);padding-bottom:6px}
h3{margin:18px 0 8px}
@media (prefers-color-scheme:dark){h2{color:#8fd3ff}}
.cards{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.card{display:flex;gap:12px;align-items:center;padding:12px;border:1px solid var(--line);border-radius:16px;background:rgba(255,255,255,.04)}
.card img,.ini{flex:none;width:84px;height:84px;border-radius:50%;object-fit:cover;background:var(--line)}
.ini{display:grid;place-items:center;font-weight:800;color:var(--navy)}
.card b{display:block}.card small{color:var(--muted)}
.sentence{background:rgba(5,150,105,.1);border-left:5px solid var(--green);padding:12px 16px;border-radius:12px;margin:18px 0}
</style>
</head>
<body>
<header>
<a href="/">&larr; NAMSA-PU home</a>
<h1>Current Executives of NAMSA-PU</h1>
<p>The current executives, appointees, patrons and past executives of the ${esc(ORG)}.</p>
</header>
<main id="leadMain">
${R.html}
</main>
<p style="max-width:960px;margin:0 auto;padding:0 5% 50px"><a href="/">Back to the NAMSA-PU website</a> &middot; <a href="/#leadership">See the leaders on the home page</a></p>
<script>
/* Keeps this page up to date in the browser, using the same public list and the same rules as the page text above. */
(function(){
  var RL=${RENDER_SRC};
  var POS=${JSON.stringify(POSITIONS)},SITE=${JSON.stringify(SITE)},ORG=${JSON.stringify(ORG)};
  var h={apikey:${JSON.stringify(key)}};if(${JSON.stringify(key)}.indexOf("eyJ")===0)h.Authorization="Bearer "+${JSON.stringify(key)};
  var BODIES=${JSON.stringify(BODIES)};
  fetch(${JSON.stringify(url)}+"/rest/v1/"+${JSON.stringify(settingsTable)}+"?key=eq.appointee_bodies&select=value",{headers:h})
    .then(function(r){return r.ok?r.json():[]}).then(function(a){try{var v=JSON.parse((a[0]||{}).value||"null");if(v&&v.length)BODIES=v}catch(e){}}).catch(function(){})
    .then(function(){return fetch(${JSON.stringify(url)}+"/rest/v1/"+${JSON.stringify(table)}+"?select=*&order=sort_order.asc,created_at.asc",{headers:h})})
    .then(function(r){return r.ok?r.json():Promise.reject()})
    .then(function(rows){
      if(!rows||!rows.length)return;
      var r=RL(rows,POS,SITE,ORG,BODIES);
      document.getElementById("leadMain").innerHTML=r.html;
      var ld=document.getElementById("ldLeaders");if(ld)ld.textContent=JSON.stringify(r.ld);
      if(r.cur)document.title="Current Executives of NAMSA-PU ("+r.cur+") | Nursing and Midwifery Students\\u2019 Association, Pentecost University";
    }).catch(function(){});
})();
</script>
</body>
</html>
`;
if(process.env.BUILD_TEMPLATE){writeFileSync(lhPath,page);console.log("Wrote an empty leadership.html shell.");process.exit(0)}

/* ---------- nothing changed? then stop (no new commit) ---------- */
if(existsSync(lhPath)&&readFileSync(lhPath,"utf8").includes('content="'+hash+'"')){console.log("No leadership changes. Nothing to update.");process.exit(0)}

/* ---------- index.html ---------- */
const ldBlock=`<!--LDLEADERS:START-->\n<script type="application/ld+json" id="ldLeaders">${ldJson}</script>\n<!--LDLEADERS:END-->`;
const factsHtml=`<!--LEADFACTS:START-->${R.facts}<!--LEADFACTS:END-->`;
let out=idx;
if(!/<!--LEADFACTS:START-->[\s\S]*?<!--LEADFACTS:END-->/.test(out)||!/<!--LDLEADERS:START-->[\s\S]*?<!--LDLEADERS:END-->/.test(out)){console.error("The LEADFACTS or LDLEADERS markers are missing from index.html");process.exit(1)}
out=out.replace(/<!--LEADFACTS:START-->[\s\S]*?<!--LEADFACTS:END-->/,()=>factsHtml).replace(/<!--LDLEADERS:START-->[\s\S]*?<!--LDLEADERS:END-->/,()=>ldBlock);
writeFileSync(idxPath,out);
writeFileSync(lhPath,page);

/* ---------- llms.txt (plain text for AI tools) ---------- */
const plain=p=>p.name+(p.position?": "+p.position:(p.role==="patron"?": Patron":""));
let llms=`# NAMSA-PU Official Website\n\n> The official website of the ${ORG}. Not related to the US company called NAMSA.\n\n`;
if(R.ex.length)llms+=`## Current executives${R.cur?" ("+R.cur+")":""}\n${R.ex.map(p=>"- "+plain(p)).join("\n")}\n\n`;
if(R.ap.length)llms+=`## Current appointees${R.cur?" ("+R.cur+")":""}\n${R.ap.map(p=>"- "+plain(p)).join("\n")}\n\n`;
if(R.patrons.length)llms+=`## Patrons\n${R.patrons.map(p=>"- "+plain(p)).join("\n")}\n\n`;
if(R.past.length){llms+="## Past executives and appointees\n\n";for(const y of R.pastYears)llms+=`### ${y} administration\n${R.past.filter(p=>(p.year_label||"Earlier")===y).map(p=>"- "+plain(p)).join("\n")}\n\n`}
llms+=`## Pages\n- [Home](${SITE})\n- [Current executives](${SITE}leadership.html)\n`;
writeFileSync(join(ROOT,"llms.txt"),llms);

/* ---------- sitemap.xml ---------- */
if(existsSync(smPath)){
  let sm=readFileSync(smPath,"utf8");
  const entry=`  <url>\n    <loc>${SITE}leadership.html</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;
  if(sm.includes(SITE+"leadership.html"))sm=sm.replace(/(<loc>https:\/\/namsapu\.com\/leadership\.html<\/loc>\s*<lastmod>)[^<]*(<\/lastmod>)/,`$1${today}$2`);
  else sm=sm.replace("</urlset>",entry+"</urlset>");
  writeFileSync(smPath,sm);
}
console.log(`Updated: ${R.ex.length} current executives, ${R.ap.length} appointees, ${R.patrons.length} patrons, ${R.past.length} past leaders.`);
