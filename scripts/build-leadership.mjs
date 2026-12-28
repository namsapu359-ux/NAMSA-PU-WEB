// Builds the NAMSA activities pages that Google can read, from the activities you add in the admin
// (Archives tab > NAMSA activities). It reads only the PUBLISHED activities, which are public anyway, and writes:
//   activities.html           the list of all activities (with a live refresh in the browser)
//   activities/<name>.html    one page for every activity: its own link, all its pictures, full details
//   sitemap.xml               the address of each of these pages
// No password is needed. Run by GitHub Actions (.github/workflows/update-leadership.yml).
// BUILD_TEMPLATE=1 writes only an empty activities.html shell (used once to create the first file).
import {readFileSync,writeFileSync,existsSync,mkdirSync,readdirSync,unlinkSync} from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {dirname,join} from "node:path";

const TEMPLATE_V="1";
const ROOT=join(dirname(fileURLToPath(import.meta.url)),"..");
const SITE="https://namsapu.com/";
const ORG="Nursing and Midwifery Students\u2019 Association, Pentecost University (NAMSA-PU)";
const idx=readFileSync(join(ROOT,"index.html"),"utf8");
const url=(process.env.SUPABASE_URL||(/SUPABASE_URL:\s*"([^"]+)"/.exec(idx)||[])[1]||"").replace(/\/+$/,"");
const key=process.env.SUPABASE_ANON_KEY||(/SUPABASE_ANON_KEY:\s*"([^"]+)"/.exec(idx)||[])[1]||"";
const table=(/ASSOC:\s*"([^"]+)"/.exec(idx)||[])[1]||"namsa_portal_assoc_activities";
if(!url||!key){console.error("Could not find the Supabase address and public key in index.html");process.exit(1)}
const listPath=join(ROOT,"activities.html"),dirPath=join(ROOT,"activities"),smPath=join(ROOT,"sitemap.xml");

/* ONE function builds the list text. The server (here) and the browser (inside activities.html) both use it. */
const RENDER_SRC=String.raw`function(rows,SITE,known){
  var CATS={outreach:"Outreach",programme:"Programme",workshop:"Workshop",meeting:"Meeting",social:"Sports and social",other:"Other"};
  var esc=function(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
  var safe=function(u){u=String(u||"").trim();return /^https:\/\//i.test(u)?u:""};
  var day=function(d){try{return new Date(String(d).slice(0,10)+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})}catch(e){return ""}};
  var slugify=function(t){return String(t||"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,60).replace(/-+$/,"")||"activity"};
  var list=rows.filter(function(a){return a.published!==false}).sort(function(a,b){return String(b.activity_date).localeCompare(String(a.activity_date))||String(b.created_at||"").localeCompare(String(a.created_at||""))});
  var used={},slugs={};
  list.forEach(function(a){var s=String(a.activity_date).slice(0,10)+"-"+slugify(a.title);if(used[s])s+="-"+String(a.id).replace(/[^a-z0-9]/gi,"").slice(0,6).toLowerCase();used[s]=1;slugs[a.id]=s});
  var years=[];list.forEach(function(a){var y=String(a.activity_date).slice(0,4);if(years.indexOf(y)<0)years.push(y)});
  var html="";
  years.forEach(function(y){
    html+="<section><h2>"+esc(y)+"</h2><div class=\"grid\">";
    list.filter(function(a){return String(a.activity_date).slice(0,4)===y}).forEach(function(a){
      var ph=(Array.isArray(a.photos)?a.photos:[]).map(safe).filter(Boolean),href=(known&&known.indexOf(slugs[a.id])>=0)?"activities/"+slugs[a.id]+".html":"#"+slugs[a.id];
      var more=String(a.description||"").trim();if(more.length>180)more=more.slice(0,177).replace(/\s+\S*$/,"")+"\u2026";
      html+="<article class=\"card\" id=\""+esc(slugs[a.id])+"\"><a class=\"ph\" href=\""+esc(href)+"\">"+(ph[0]?"<img src=\""+esc(ph[0])+"\" alt=\""+esc("Photo of the activity: "+a.title)+"\" loading=\"lazy\" decoding=\"async\">":"<span class=\"noimg\">📋</span>")+"<span class=\"tag\">"+esc(CATS[a.category]||"Other")+"</span></a><div class=\"body\"><h3><a href=\""+esc(href)+"\">"+esc(a.title)+"</a></h3><p class=\"meta\">"+esc([day(a.activity_date),a.venue].filter(Boolean).join(" \u00b7 "))+"</p>"+(more?"<p>"+esc(more)+"</p>":"")+(ph.length>1?"<p class=\"cnt\">📷 "+ph.length+" pictures</p>":"")+"</div></article>";
    });
    html+="</div></section>";
  });
  if(!list.length)html="<p class=\"empty\">The official activity records will appear here as the association adds them.</p>";
  return {html:html,slugs:slugs,list:list,CATS:CATS,esc:esc,safe:safe,day:day};
}`;
const renderActs=new Function("return ("+RENDER_SRC+")")();

let rows=[];
if(!process.env.BUILD_TEMPLATE){
  const headers={apikey:key};if(key.startsWith("eyJ"))headers.Authorization="Bearer "+key;
  const res=await fetch(`${url}/rest/v1/${table}?select=*&published=eq.true&order=activity_date.desc,created_at.desc`,{headers});
  if(!res.ok){console.error("Could not read the activities:",res.status,await res.text());process.exit(1)}
  rows=await res.json();
  if(!Array.isArray(rows)){console.error("Unexpected answer from the database");process.exit(1)}
}
const R=renderActs(rows,SITE,[]);
const {esc,safe,day,CATS}=R;
const slugList=R.list.map(a=>R.slugs[a.id]);
const R2=renderActs(rows,SITE,slugList);                 /* cards link to their own page */
const hash=createHash("sha256").update(TEMPLATE_V+JSON.stringify(R.list)).digest("hex").slice(0,16);
const today=new Date().toISOString().slice(0,10);

const CSS=`:root{--navy:#0c3a66;--green:#059669;--ink:#0f2a3d;--muted:#4f6577;--line:#d9e6ea;--bg:#f3f9fa;--card:#fff}
@media (prefers-color-scheme:dark){:root{--ink:#e7f0f5;--muted:#a9bccb;--line:#26435a;--bg:#0b1a26;--card:#10283a}}
*{box-sizing:border-box}body{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:var(--ink);background:var(--bg)}
header{background:linear-gradient(135deg,#082b4d,#0f5c93);color:#fff;padding:26px 5% 32px}
header a{color:#bae6fd}header h1{margin:10px 0 6px;font-size:clamp(1.6rem,4.5vw,2.4rem)}header p{margin:0;max-width:760px;color:#d6e9f7}
main{max-width:1040px;margin:0 auto;padding:22px 5% 60px}
h2{color:var(--navy);margin:30px 0 12px;font-size:1.35rem;border-bottom:3px solid var(--green);padding-bottom:6px}@media (prefers-color-scheme:dark){h2{color:#8fd3ff}}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;overflow:hidden;display:flex;flex-direction:column}
.ph{position:relative;display:block;aspect-ratio:4/3;background:rgba(5,150,105,.12)}.ph img{width:100%;height:100%;object-fit:cover;display:block}.noimg{display:grid;place-items:center;height:100%;font-size:3rem}
.tag{position:absolute;left:10px;top:10px;background:rgba(12,58,102,.9);color:#fff;font-size:.78rem;font-weight:700;padding:3px 10px;border-radius:999px}
.body{padding:12px 16px 16px}.body h3{margin:0 0 4px;font-size:1.08rem}.body h3 a{color:inherit;text-decoration:none}.body h3 a:hover{text-decoration:underline}
.meta{color:var(--muted);margin:0 0 6px;font-size:.92rem}.body p{margin:0 0 6px}.cnt{color:var(--green);font-weight:700;font-size:.9rem}
.empty{padding:24px;border:1px dashed var(--line);border-radius:16px;color:var(--muted)}
.back{margin-top:34px}.gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px;margin:18px 0}
.gal img{width:100%;border-radius:14px;display:block;background:rgba(5,150,105,.12)}.desc{white-space:pre-line;max-width:760px}
.crumb{font-size:.92rem;color:#bae6fd}`;
const fav=`<link rel="icon" href="/favicon.ico" sizes="any">\n<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png">\n<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">`;
const head=(title,desc,canon,img)=>`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="${canon}">
${fav}
<meta property="og:type" content="website">
<meta property="og:site_name" content="NAMSA-PU Nursing and Midwifery Students\u2019 Association, Pentecost University Official Website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canon}">
${img?`<meta property="og:image" content="${esc(img)}">\n`:""}`;

/* ---------- the list page ---------- */
const listLd={"@context":"https://schema.org","@type":"CollectionPage","name":"NAMSA Activities","url":SITE+"activities.html","isPartOf":{"@type":"WebSite","name":"NAMSA-PU Nursing and Midwifery Students\u2019 Association, Pentecost University Official Website","url":SITE},
  "mainEntity":{"@type":"ItemList","itemListElement":R.list.map((a,i)=>({"@type":"ListItem","position":i+1,"name":a.title,"url":SITE+"activities/"+R.slugs[a.id]+".html"}))}};
const listDesc="The official record of what the Nursing and Midwifery Students\u2019 Association of Pentecost University (NAMSA-PU) has done: outreaches, programmes, workshops and meetings, with pictures and full details.";
const listPage=head("NAMSA Activities | NAMSA-PU Nursing and Midwifery Students\u2019 Association, Pentecost University",listDesc,SITE+"activities.html",R.list[0]&&safe((R.list[0].photos||[])[0]))+
`${process.env.BUILD_TEMPLATE?"":`<meta name="activities-hash" content="${hash}">\n`}<script type="application/ld+json" id="ldActs">${JSON.stringify(listLd).replace(/</g,"\\u003c")}</script>
<style>${CSS}</style>
</head>
<body>
<header>
<a href="/">&larr; NAMSA-PU home</a>
<h1>NAMSA Activities</h1>
<p>${esc(listDesc)}</p>
</header>
<main id="actMain">
${R2.html}
</main>
<p class="back" style="max-width:1040px;margin:0 auto;padding:0 5% 50px"><a href="/">Back to the NAMSA-PU website</a> &middot; <a href="/#archives">NAMSA Archives</a></p>
<script>
/* Keeps this page up to date in the browser, using the same public list and the same rules as the text above. */
(function(){
  var RA=${RENDER_SRC},SITE=${JSON.stringify(SITE)},KNOWN=${JSON.stringify(slugList)};
  var h={apikey:${JSON.stringify(key)}};if(${JSON.stringify(key)}.indexOf("eyJ")===0)h.Authorization="Bearer "+${JSON.stringify(key)};
  fetch(${JSON.stringify(url)}+"/rest/v1/"+${JSON.stringify(table)}+"?select=*&published=eq.true&order=activity_date.desc,created_at.desc",{headers:h})
    .then(function(r){return r.ok?r.json():Promise.reject()})
    .then(function(rows){if(!rows)return;document.getElementById("actMain").innerHTML=RA(rows,SITE,KNOWN).html}).catch(function(){});
})();
</script>
</body>
</html>
`;
if(process.env.BUILD_TEMPLATE){writeFileSync(listPath,listPage);console.log("Wrote an empty activities.html shell.");process.exit(0)}
if(existsSync(listPath)&&readFileSync(listPath,"utf8").includes('content="'+hash+'"')){console.log("No activity changes. Nothing to update.");process.exit(0)}
writeFileSync(listPath,listPage);

/* ---------- one page per activity ---------- */
mkdirSync(dirPath,{recursive:true});
const keep=new Set();
for(const a of R.list){
  const slug=R.slugs[a.id],ph=(Array.isArray(a.photos)?a.photos:[]).map(safe).filter(Boolean),cat=CATS[a.category]||"Other";
  const desc=String(a.description||"").replace(/\s+/g," ").trim().slice(0,155)||`${a.title}, a NAMSA-PU activity on ${day(a.activity_date)}.`;
  const title=`${a.title} | NAMSA-PU Activities`;
  const ev={"@context":"https://schema.org","@type":"Event","name":a.title,"startDate":String(a.activity_date).slice(0,10),
    "eventStatus":"https://schema.org/EventScheduled","eventAttendanceMode":"https://schema.org/OfflineEventAttendanceMode",
    "location":{"@type":"Place","name":a.venue||"Pentecost University","address":{"@type":"PostalAddress","addressCountry":"GH"}},
    "description":String(a.description||a.title).slice(0,500),"organizer":{"@type":"Organization","name":ORG,"url":SITE}};
  if(ph.length)ev.image=ph;
  const crumbs={"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"NAMSA-PU","item":SITE},{"@type":"ListItem","position":2,"name":"Activities","item":SITE+"activities.html"},{"@type":"ListItem","position":3,"name":a.title,"item":SITE+"activities/"+slug+".html"}]};
  const page=head(title,desc,SITE+"activities/"+slug+".html",ph[0])+
`<script type="application/ld+json">${JSON.stringify(ev).replace(/</g,"\\u003c")}</script>
<script type="application/ld+json">${JSON.stringify(crumbs).replace(/</g,"\\u003c")}</script>
<style>${CSS}</style>
</head>
<body>
<header>
<a class="crumb" href="/">NAMSA-PU</a> <span class="crumb">&rsaquo;</span> <a class="crumb" href="/activities.html">Activities</a>
<h1>${esc(a.title)}</h1>
<p>${esc([day(a.activity_date),a.venue,cat].filter(Boolean).join(" \u00b7 "))}</p>
</header>
<main>
${a.description?`<p class="desc">${esc(a.description)}</p>`:""}
${ph.length?`<div class="gal">${ph.map((u,i)=>`<img src="${esc(u)}" alt="${esc("Photo "+(i+1)+" of "+ph.length+": "+a.title)}" loading="lazy" decoding="async">`).join("")}</div>`:""}
<p class="back"><a href="/activities.html">&larr; All NAMSA activities</a> &middot; <a href="/">NAMSA-PU home</a></p>
</main>
</body>
</html>
`;
  writeFileSync(join(dirPath,slug+".html"),page);keep.add(slug+".html");
}
for(const f of readdirSync(dirPath))if(f.endsWith(".html")&&!keep.has(f))unlinkSync(join(dirPath,f));   /* removed or hidden activities disappear */

/* ---------- sitemap.xml ---------- */
if(existsSync(smPath)){
  let sm=readFileSync(smPath,"utf8");
  sm=sm.replace(/\s*<url>\s*<loc>https:\/\/namsapu\.com\/activities(?:\.html|\/[^<]*)<\/loc>[\s\S]*?<\/url>/g,"");
  const ent=(loc,pr)=>`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${pr}</priority>\n  </url>\n`;
  sm=sm.replace("</urlset>",ent(SITE+"activities.html","0.8")+R.list.map(a=>ent(SITE+"activities/"+R.slugs[a.id]+".html","0.6")).join("")+"</urlset>");
  writeFileSync(smPath,sm);
}
console.log(`Updated: ${R.list.length} activity page${R.list.length===1?"":"s"} and the list.`);
