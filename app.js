'use strict';
(() => {
const $=id=>document.getElementById(id),DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],KEY='spv-photo-timesheets-v1';
const trades=['joiner','plumber','labourer','manager'];
const WEEK_ARCHIVE_KEY='spv-photo-week-archive-v1';

function monday(){const d=new Date();d.setDate(d.getDate()-((d.getDay()+6)%7));return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
const blankDay=()=>({job:'',site:'',town:'',siteAnchor:false,siteBase:null,siteManual:false,notes:'',start:'',finish:'',break:'',hours:'',hoursManual:false,lodge:'',lodgeAuto:false,workMarked:false,amManual:null,pmManual:null,tasks:[]});
const isPhone=()=>window.matchMedia('(max-width:600px)').matches;
function setMobileStep(next){if(window.wsNavigate){window.wsNavigate(next);return;}document.body.dataset.mobileStep=next;document.body.dataset.desktopStep=next;document.body.dataset.mobileReview='false';}
let draft={employee:'',week:monday(),trade:'joiner',foreman:'',defaultSite:'',signature:null,weekTemplate:'standard',days:Array.from({length:7},blankDay)},day=0,photos=Array.from({length:7},()=>[]),suggestions=[],reviewContext='',generation=0,controller=null,processing=false,photoQueue=Promise.resolve();
let weekPicked=false;
// Older versions included example entries. Remove only those known entries
// from saved drafts; preserve work that the employee typed themselves.
const OLD_PRACTICE_TEXTS=new Set([
 'First job: a proper brew – been on the road for hours, bab! ☕',
 'Timber stud partition framing installed and aligned.',
 'Internal door frame fitted and checked for alignment.',
 'Checked door alignment and completed fitting.'
]);
function removeOldPracticeSamples(saved){
 const hadSample=saved.days.some(d=>OLD_PRACTICE_TEXTS.has(d.amManual)||OLD_PRACTICE_TEXTS.has(d.pmManual));
 if(!hadSample)return saved;
 for(const d of saved.days){
  if(OLD_PRACTICE_TEXTS.has(d.amManual))d.amManual=null;
  if(OLD_PRACTICE_TEXTS.has(d.pmManual))d.pmManual=null;
  d.tasks=d.tasks.filter(task=>!OLD_PRACTICE_TEXTS.has(task.text));
 }
 for(const d of saved.days){
  const seededSite=d.job==='5668'&&d.town==='Leeds'&&d.site==='Iceland';
  const hasOwnWork=Boolean(d.notes?.trim()||d.amManual||d.pmManual||d.tasks.length);
  if(seededSite&&!d.siteManual&&!hasOwnWork){
   d.siteAnchor=false;d.siteBase=null;d.job='';d.site='';d.town='';
  }
 }
 return saved;
}
const trim=(v,n)=>String(v??'').slice(0,n);
function validWeek(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const d=new Date(value+'T12:00:00');return !isNaN(d)&&d.getDay()===1&&`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`===value}
function storedWorkEntries(day,field){
 const entries=day?.[field+'Entries'];
 const description=day?.[field];
 if(typeof description==='string'&&description.length<=350&&Array.isArray(entries)&&entries.length<=175&&entries.every(text=>typeof text==='string'&&text.trim()===text&&text)&&entries.join('; ')===description)return entries;
 return undefined;
}
function normaliseDraft(saved){return {employee:trim(saved.employee,80),week:saved.week,foreman:trim(saved.foreman,80),defaultSite:trim(saved.defaultSite,100),weekTemplate:['standard','six','long','blank'].includes(saved.weekTemplate)?saved.weekTemplate:'standard',signature:typeof saved.signature==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(saved.signature)&&saved.signature.length<1200000?saved.signature:null,trade:trades.includes(saved.trade)?saved.trade:'joiner',days:saved.days.map(d=>({job:trim(d?.job,30),site:trim(d?.site,100),town:trim(d?.town,100),siteAnchor:d?.siteAnchor===true,siteManual:typeof d?.siteManual==='boolean'?d.siteManual:!!d?.site&&d.site!=='Iceland',siteBase:d?.siteBase&&typeof d.siteBase==='object'?{job:trim(d.siteBase.job,30),site:typeof d.siteBase.site==='string'?trim(d.siteBase.site,100):undefined,town:trim(d.siteBase.town,100)}:null,notes:trim(d?.notes,1500),start:/^\d{2}:\d{2}$/.test(d?.start)?d.start:'',finish:/^\d{2}:\d{2}$/.test(d?.finish)?d.finish:'',break:/^\d{1,4}$/.test(d?.break)?d.break:'',hours:/^\d{1,2}(\.\d{1,2})?$/.test(d?.hours)?d.hours:'',hoursManual:d?.hoursManual===true&&validManualHours(d?.hours),lodge:/^\d{1,5}(\.\d{1,2})?$/.test(d?.lodge)?d.lodge:'',lodgeAuto:d?.lodgeAuto===true,workMarked:typeof d?.workMarked==='boolean'?d.workMarked:undefined,amManual:typeof d?.amManual==='string'?trim(d.amManual,350):null,pmManual:typeof d?.pmManual==='string'?trim(d.pmManual,350):null,amManualEntries:storedWorkEntries(d,'amManual'),pmManualEntries:storedWorkEntries(d,'pmManual'),tasks:Array.isArray(d?.tasks)?d.tasks.slice(0,30).filter(t=>t&&typeof t.text==='string'&&['day','am','pm'].includes(t.period)).map(t=>({text:trim(t.text,350),period:t.period})):[]}))}}
try{const saved=JSON.parse(localStorage.getItem(KEY)||'null');if(saved&&validWeek(saved.week)&&Array.isArray(saved.days)&&saved.days.length===7){
 draft=removeOldPracticeSamples(normaliseDraft(saved));
 weekPicked=saved.weekConfirmed===true||(!Object.prototype.hasOwnProperty.call(saved,'weekConfirmed')&&Boolean(saved.employee?.trim()&&saved.foreman?.trim()));
}}catch{}
let draftToolBusy=false,workPhotoImports=0;
let freshInstall=true;
try{freshInstall=!localStorage.getItem(KEY);}catch{}
// A site is a linked trio (job no., store/business and town). A manually entered
// day starts a new assignment; subsequent unedited days inherit it until the
// next explicit assignment. Keep anchors separate from copied display values.
const LOC_KEYS=['job','town','site'];
function locationOf(d){return {job:d.job||'',town:d.town||'',site:d.site||''};}
function locationEquals(a,b){return ['job','town'].every(k=>(a[k]||'')===(b[k]||''));}
function upgradeLocationAnchors(){let previous={job:'',town:'',site:''};for(const d of draft.days){
 const current=locationOf(d);
 if(!d.siteBase){ // Old drafts: preserve distinct sites, deduplicate repeated copies.
   if((current.job||current.town)&&(!locationEquals(current,previous)||(d.siteManual&&current.site!==previous.site))){d.siteAnchor=true;d.siteBase={...current};}
   else{d.siteAnchor=false;d.siteBase=null;}
 }else if(d.siteAnchor&&typeof d.siteBase.site!=='string'){
   // Old drafts saved the job/town pair but not its business name.
   // Only use the site's explicit value; never invent "Iceland" for a new job.
   d.siteBase.site=(d.siteManual||d===draft.days[0]?d.site:'')||'';
 }
 previous=current;
 }cascadeLocations();}
function cascadeLocations(){let current={job:'',town:'',site:''};for(let i=0;i<7;i++){
 const d=draft.days[i];
 const worked=isExpectedWorkDay(i);
 if(i>=5&&!worked){
   // Keep a manually assigned site in the draft without displaying it on a day off.
   d.job='';d.town='';d.site='';
   continue;
 }
 if(d.siteAnchor&&d.siteBase){
   const assigned=locationOf(d.siteBase);
   // Older weekend copies could have the right job and town but no business.
   if(i>=5&&!assigned.site&&!d.siteManual&&locationEquals(assigned,current))assigned.site=current.site;
   current=assigned;
 }else if(d.siteManual){
   current.site=d.site||'';
 }
 const visible=worked||d.siteAnchor;
 d.job=visible?current.job:'';d.town=visible?current.town:'';
 d.site=visible?current.site:'';
 }}
const JOB_CITY_KEY='spv-worksnap-job-city-v1';
function jobCityMap(){try{return JSON.parse(localStorage.getItem(JOB_CITY_KEY)||'{}')||{}}catch{return {}}}
function rememberJobCity(job,town){
 job=String(job||'').trim();town=String(town||'').trim();if(!job||!town)return;
 const map=jobCityMap();
 // Several jobs may share a town. Never silently erase the other job numbers.
 delete map[job.toLowerCase()]; // Put the most recently used pair last.
 map[job.toLowerCase()]=town;
 for(const oldJob of Object.keys(map).slice(0,-100))delete map[oldJob];
 try{localStorage.setItem(JOB_CITY_KEY,JSON.stringify(map))}catch{}
}
function linkedTown(job){return jobCityMap()[String(job||'').trim().toLowerCase()]||''}
function templateFinish(index,template){
 return (index===4&&template==='standard')||(index===5&&template==='six')?'16:30':'19:00';
}
function changeWeekendAttendance(index,checked){
 const previousTemplate=draft.weekTemplate;
 const saturdayWasWorked=isWorked(5);
 const saturday=index===5?checked:saturdayWasWorked||checked;
 const sunday=index===6?checked:isWorked(6);
 const template=sunday?'long':saturday?'six':previousTemplate==='blank'?'blank':'standard';
 // Save the effective attendance before changing the fallback used by older drafts.
 draft.days.forEach((d,i)=>{d.workMarked=isWorked(i);});
 draft.weekTemplate=template;
 $('hoursTemplate').value=template;
 draft.days[index].workMarked=checked;
 if(index===6&&checked)draft.days[5].workMarked=true;
 for(let i=4;i<7;i++){
   const d=draft.days[i];
   if(!d.workMarked)continue;
   const finish=templateFinish(i,template);
   const previousFinish=templateFinish(i,previousTemplate);
   const usedPreviousDefault=d.start==='07:00'&&d.finish===previousFinish&&finish!==previousFinish;
   const newlyWorked=checked&&(i===index||(index===6&&i===5&&!saturdayWasWorked));
   if(newlyWorked){
     if(!d.start)d.start='07:00';
     if(!d.finish)d.finish=finish;
   }
   if(usedPreviousDefault&&!d.hoursManual)d.finish=finish;
   if(newlyWorked||usedPreviousDefault)calculateDay(d,true);
 }
 cascadeLocations();
 autoLodgeNights();
}
function extendWeekOnWork(index){
 if(!isWorked(index))changeWeekendAttendance(index,true);
}
function changeLocation(i,key,value){const d=draft.days[i];
 if(key==='site'){
   d.site=trim(value,100);d.siteManual=true;
   if(i>=5&&!d.siteBase){d.siteBase=locationOf(d);d.siteAnchor=true;}
   if(d.siteAnchor&&d.siteBase)d.siteBase.site=d.site;
   cascadeLocations();return;
 }
 if(!d.siteAnchor||!d.siteBase){d.siteAnchor=true;d.siteBase={job:'',town:'',site:d.site||''};}
 let incoming=trim(value,key==='job'?30:100);
 if(key==='job'){
   const known=linkedTown(incoming);if(known)d.siteBase.town=known;
 }else if(key==='town'){
   const known=linkedTown(d.siteBase.job);
   // A manually entered town may replace the previous association.
 }
 d.siteBase[key]=incoming;
 rememberJobCity(d.siteBase.job,d.siteBase.town);
 // Clearing the entire new assignment removes its boundary and restores inheritance.
 if(!d.siteBase.job.trim()&&!d.siteBase.town.trim()){d.siteAnchor=false;d.siteBase=null;}
 cascadeLocations();}
upgradeLocationAnchors();
function showAnalysisStatus(message,scroll=true){const el=$('analysisStatus');el.textContent=message;if(scroll&&isPhone()&&document.body.dataset.mobileStep==='photos'){requestAnimationFrame(()=>requestAnimationFrame(()=>el.scrollIntoView({behavior:'smooth',block:'center'})));}}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,5000)}
function readWeekArchive(){try{const saved=JSON.parse(localStorage.getItem(WEEK_ARCHIVE_KEY)||'{}');return saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{}}catch{return {}}}
function archiveCurrentWeek(){
 try{
  if(!validWeek(draft.week))return false;
  const archive=readWeekArchive();
  archive[draft.week]={...draft,updatedAt:Date.now()};
  const keys=Object.keys(archive).sort((a,b)=>
   Number(b===draft.week)-Number(a===draft.week)||
   (archive[b]?.updatedAt||0)-(archive[a]?.updatedAt||0)||b.localeCompare(a)
  );
  for(const old of keys.slice(12))delete archive[old];
  localStorage.setItem(WEEK_ARCHIVE_KEY,JSON.stringify(archive));
  return true;
 }catch{return false}
}
function save(){
 draft.weekConfirmed=weekPicked;
 try{localStorage.setItem(KEY,JSON.stringify(draft));}
 catch{
  $('saveState').textContent='Draft could not be saved. Check available device storage.';
  return false;
 }
 const archived=archiveCurrentWeek();
 refreshCopySites();
 $('saveState').textContent=archived
  ?'Draft saved on this device. Work photos are stored separately on this device.'
  :'Draft saved, but Recent weeks could not update. Device storage may be full; save your PDF.';
 return true;
}
function context(){cascadeLocations();return JSON.stringify({week:draft.week,day,trade:draft.trade,notes:draft.days[day].notes,site:siteInfo(draft.days[day]),photos:photos[day].map(p=>p.id)})}
function invalidate(){document.body.dataset.mobileReview='false';generation++;controller?.abort();controller=null;suggestions=[];reviewContext='';$('review').hidden=true;$('analysisStatus').textContent='';$('analyse').disabled=processing;$('analyse').textContent='Analyse photos · optional';$('analyse').hidden=!photos[day].length}
function node(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
function dateLabel(index){const d=new Date(draft.week+'T12:00:00');d.setDate(d.getDate()+index);return d.toLocaleDateString('en-GB',{day:'numeric',month:'short'})}
function renderDays(){
 const nav=$('days');nav.replaceChildren();
 DAYS.forEach((name,i)=>{
  const count=photos[i].length;
  const b=node('button',undefined,'photo-day-button');b.type='button';
  b.append(node('span',name.slice(0,3),'photo-day-name'));
  if(count){b.append(node('span',String(count),'photo-day-count'));}
  b.setAttribute('aria-label',name+' '+dateLabel(i)+(count?' · '+count+' photos':''));
  b.setAttribute('aria-pressed',String(day===i));
  b.onclick=()=>{if(processing)return toast('Please wait while your photos are prepared.');invalidate();day=i;renderEditor();};
  nav.append(b);
 });
 const status=$('photoDayLabel');if(status)status.textContent=DAYS[day]+' · '+dateLabel(day);
}
function renderPhotos(){if($('analyse'))$('analyse').textContent='Analyse photos · optional';$('analyse').hidden=!photos[day].length;const box=$('photoPreviews');box.replaceChildren();photos[day].forEach((photo,index)=>{const wrap=node('div',undefined,'photo'),img=node('img');img.src=photo.data;img.alt='Work photo '+(index+1);const b=node('button','×');b.type='button';b.setAttribute('aria-label','Remove photo '+(index+1));b.onclick=()=>{photos[day].splice(index,1);invalidate();renderPhotos();renderDays()};wrap.append(img,b);box.append(wrap)})}
function renderEditor(){cascadeLocations();renderDays();const d=draft.days[day];for(const key of ['job','site','town','notes','start','finish','break'])$(key).value=d[key];$('hoursResult').textContent=d.hours?d.hours+' net hours':'Hours not entered';$('dateLabel').textContent=DAYS[day]+' · '+dateLabel(day);renderPhotos();$('review').hidden=true}
function siteInfo(d){return [d.job,d.site,d.town].filter(Boolean).join('\n')}
function normalTask(s){return String(s||'').toLowerCase().replace(/\b(the|a|an|and|to|for|of|on|in|at|with|work|works|carried|out|completed|installed|fitted|fitting|installation)\b/g,' ').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim()}
function sameTask(x,y){const a=normalTask(x),b=normalTask(y);if(!a||!b)return false;if(a===b)return true;const A=new Set(a.split(' ').filter(t=>t.length>2)),B=new Set(b.split(' ').filter(t=>t.length>2));if(!A.size||!B.size)return false;let common=0;for(const token of A)if(B.has(token))common++;return common/Math.min(A.size,B.size)>=.83&&common/Math.max(A.size,B.size)>=.60}
function dedupeTasks(items){const out=[];for(const item of items){if(!out.some(old=>sameTask(old.description||old.text,item.description||item.text)))out.push(item)}return out}
function timeMinutes(s){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(s||''))return null;return Number(s.slice(0,2))*60+Number(s.slice(3))}
function validManualHours(value){return /^\d{1,2}(?:\.\d{1,2})?$/.test(String(value??''))&&Number(value)>=0&&Number(value)<=23}
function calculateDay(d,preserveManual=false){
 const rawBreak=String(d.break??'').trim();
 const breakMins=/^\d{1,4}$/.test(rawBreak)&&Number(rawBreak)<=1440?Number(rawBreak):60;
 d.break=String(breakMins);
 if(preserveManual&&d.hoursManual&&validManualHours(d.hours))return true;
 d.hoursManual=false;
 const start=timeMinutes(d.start),finish=timeMinutes(d.finish);
 if(start===null||finish===null||start===finish){d.hours='';return false;}
 // A finish earlier than the start means the shift ended the following morning.
 const minutes=(finish-start+1440)%1440;
 if(minutes<breakMins){d.hours='';return false;}
 d.hours=String(Math.round((minutes-breakMins)/60*100)/100);
 return true;
}
// Lodge belongs to the NIGHT of the day shown on the SPV sheet, not to the next morning.
// Standard Mon–Fri: Monday–Thursday nights = 4 x £50.
// Working Saturday adds Friday night; working Sunday adds Saturday night.
// When all seven days are worked, Sunday night is also included (7 x £50).
function isWorked(index,sheet=draft){const d=sheet.days[index];return typeof d.workMarked==='boolean'?d.workMarked:(sheet.weekTemplate==='long'||(sheet.weekTemplate==='six'&&index<6)||(sheet.weekTemplate==='standard'&&index<5));}
// Advisory only: flag overlapping shifts or less than four hours between them.
// Never change entered times, hours, or attendance as a result of a warning.
const MIN_REST_MINUTES=4*60;
function restGapWarnings(){
 const warnings=[];
 for(let i=0;i<6;i++){
  if(!isWorked(i)||!isWorked(i+1))continue;
  const previous=draft.days[i],next=draft.days[i+1];
  const start=timeMinutes(previous.start),finish=timeMinutes(previous.finish),nextStart=timeMinutes(next.start);
  if(start===null||finish===null||nextStart===null||start===finish)continue;
  const shiftMinutes=(finish-start+1440)%1440;
  if(shiftMinutes<60)continue;
  const previousEnd=i*1440+finish+(finish<start?1440:0);
  const nextBeginning=(i+1)*1440+nextStart;
  const gap=nextBeginning-previousEnd;
  if(gap>=MIN_REST_MINUTES)continue;
  const gapHours=Math.floor(Math.max(0,gap)/60),gapMins=Math.max(0,gap)%60;
  const restText=gapMins?gapHours+' h '+gapMins+' min':gapHours+' h';
  const message=gap<0
   ?DAYS[i+1]+' '+next.start+' starts '+Math.abs(gap)+' min before '+DAYS[i]+' shift finishes ('+previous.finish+').'
   :DAYS[i+1]+' '+next.start+': only '+restText+' between shifts (4 h warning threshold).';
  warnings.push({previousIndex:i,nextIndex:i+1,gap,message});
 }
 return warnings;
}
function clearNextDayTimesIfNeeded(index){
 if(index<0||index>=6)return false;
 const conflict=restGapWarnings().find(w=>w.previousIndex===index);
 if(!conflict)return false;
 const next=draft.days[index+1];
 if(!next.start&&!next.finish&&!next.hours)return false;
 // Even manually entered times must be reconsidered when the preceding shift changes.
 // Keep the day marked as worked, and preserve its job, site and descriptions.
 next.start='';next.finish='';next.break='';next.hours='';next.hoursManual=false;
 toast(DAYS[index+1]+' times cleared: less than 4 hours after '+DAYS[index]+' shift. Enter the next shift times again.');
 return true;
}
function updateDayTime(index,key,value){
 if(guardLockedWeek())return;
 const d=draft.days[index];d[key]=value;calculateDay(d);
 // Only editing the preceding day may clear the NEXT day. When the worker then
 // enters next-day times manually, retain them and show the advisory warning.
 clearNextDayTimesIfNeeded(index);autoLodgeNights();
}
function setDayWorked(index,checked){
 if(guardLockedWeek())return;
 const d=draft.days[index];
 if(!checked){
   d.start='';d.finish='';d.break='';d.hours='';d.hoursManual=false;d.lodge='';
 }
 if(index>=5){
   changeWeekendAttendance(index,checked);
 }else{
   d.workMarked=checked;
   if(checked){
     if(!d.start)d.start='07:00';
     if(!d.finish)d.finish=templateFinish(index,draft.weekTemplate);
     calculateDay(d,true);
   }
   autoLodgeNights();
 }
 save();renderEditor();renderDraft();
}
function autoLodgeNights(){const allSeven=draft.days.every((_,i)=>isWorked(i));
  draft.days.forEach((d,i)=>{if(!d.lodgeAuto)return;
    const overnight=i<6?isWorked(i+1)&&isWorked(i):(i===6&&allSeven);
    d.lodge=overnight?'50':'';
  });
}
// The Premium day cards mirror the actual SPV Timesheet Online fields, not a generic spreadsheet.
function premiumDescription(d,period){
  const manual=d[period+'Manual'];
  if(manual!==null&&manual!==undefined)return manual;
  const work=d.tasks.filter(t=>t.text&&t.text.trim());
  const explicit=work.filter(t=>t.period===period).map(t=>t.text.trim());
  const allDay=work.filter(t=>t.period==='day').map(t=>t.text.trim());
  if(explicit.length)return explicit.join('; ');
  // An explicitly confirmed all-day job covers both halves of the day.
  if(allDay.length)return period==='am'?allDay.join('; '):'Continued '+allDay.join('; ');
  // Morning work must never silently fill an empty afternoon field.
  return manual||'';
}
const RECENT_FIELDS_KEY='spv-worksnap-recent-fields-v1';
const CLEARED_PICKER_KEY='spv-worksnap-cleared-picker-values-v1';
function clearedPickerValues(){try{const v=JSON.parse(localStorage.getItem(CLEARED_PICKER_KEY)||'{}');return {job:Array.isArray(v.job)?v.job:[],town:Array.isArray(v.town)?v.town:[]}}catch{return {job:[],town:[]}}}
function isClearedPickerValue(field,value){return ['job','town'].includes(field)&&clearedPickerValues()[field].includes(String(value).trim().toLowerCase())}
function pickerPairs(){
 const map={};
 const overrides=[...savedSitePairs,...Object.entries(jobCityMap()).map(([job,town])=>({job,town}))];
 for(const pair of overrides){const job=String(pair.job||'').trim().toLowerCase(),town=String(pair.town||'').trim();if(!job||!town||isClearedPickerValue('job',job))continue;
  map[job]=town;
 }
 return map;
}
function pairedChoiceLabel(field,value){const pairs=pickerPairs();if(field==='job'){const town=pairs[value.toLowerCase()];return town?value+' – '+town:value;}if(field==='town'){const job=Object.keys(pairs).find(k=>pairs[k].toLowerCase()===value.toLowerCase());return job?value+' – '+job:value;}return value;}
function pairedChoiceValue(field,value){if(field==='job')return pickerPairs()[value.toLowerCase()]||'';if(field==='town')return Object.keys(pickerPairs()).find(k=>pickerPairs()[k].toLowerCase()===value.toLowerCase())||'';return '';}
// Only complete assignments belong in the daily site picker.
const JOB_LOCATION_RECORDS_KEY='spv-worksnap-linked-locations-v1';
function linkedLocationRecords(){try{const a=JSON.parse(localStorage.getItem(JOB_LOCATION_RECORDS_KEY)||'[]');return Array.isArray(a)?a.filter(r=>r&&typeof r.job==='string'&&typeof r.town==='string').slice(0,100):[]}catch{return []}}
function locationChoices(){
 const records=new Map();const add=(r)=>{
  const job=trim(r?.job,30).trim(),town=trim(r?.town,100).trim(),site=trim(r?.site,100).trim();
  if(!job||!town||!site||hiddenRecentSiteKeys.includes(sitePairKey({job,town,site}))||isClearedPickerValue('job',job)||isClearedPickerValue('town',town))return;
  const key=sitePairKey({job,town,site});
  if(!records.has(key))records.set(key,{job,town,site});
 };
 savedSitePairs.forEach(add);linkedLocationRecords().forEach(add);getRecentSitePairs().forEach(add);
 draft.days.forEach(add);
 return [...records.values()].slice(0,100);
}
const BUILTIN_WORK=["Material handling and site clearance","Prepare and set out work area","Remove existing fixtures","Set out and level TAGES wall uprights","Install metal pans between TAGES uprights","Fix TAGES uprights to wall","Insert and align bulkhead support arms in TAGES uprights","Check TAGES wall layout and alignment","Fit shopfront joinery","Install timber bulkheads","Install timber bulkhead frames above refrigeration units","Fit laminated board corner trims","Fix laminated boards to timber bulkhead frames","Fix laminated boards to the walls","Fix laminated boards to shopfront","Fit postformed panels to shopfront","Fit postformed panels to columns","Fit doors and frames","Install fire doors","Fit ironmongery","Install suspended ceiling grid","Fit ceiling tiles","Fit plinths and kickboards","Install kitchen units","Fit worktops","Install storage cupboards","Install wall panels","Fit laminate panels","Install MDF boxing","Fit plywood backing boards","Fit skirting and architraves","Fit timber trims","Apply silicone and finishing trims","First fix carpentry","Second fix carpentry","General snagging and finishing","Complete snagging works"];
function recentFields(){try{return JSON.parse(localStorage.getItem(RECENT_FIELDS_KEY)||'{}')||{}}catch{return {}}}
function rememberField(field,value){value=String(value||'').trim();if(!value)return;if(['job','town'].includes(field)){const cleared=clearedPickerValues();cleared[field]=cleared[field].filter(v=>v!==value.toLowerCase());try{localStorage.setItem(CLEARED_PICKER_KEY,JSON.stringify(cleared))}catch{}}const data=recentFields();const key=['amManual','pmManual'].includes(field)?'work':field;const old=Array.isArray(data[key])?data[key]:[];data[key]=[value,...old.filter(v=>v.toLowerCase()!==value.toLowerCase())].slice(0,key==='work'?12:5);try{localStorage.setItem(RECENT_FIELDS_KEY,JSON.stringify(data))}catch{}}
// Context-aware afternoon suggestions: rank related follow-on joinery tasks first.
// Suggestions are never recorded unless the worker explicitly selects them.
const FOLLOW_ON_GROUPS=[
 {test:/\b(tages|bulkhead|overhead|refrigeration|support arms|pans)\b/i,items:['Set out and level vertical TAGES wall uprights','Install metal pans between TAGES uprights','Fix vertical TAGES uprights to wall','Insert and align support arms in TAGES uprights','Check TAGES wall layout and alignment','Install timber bulkhead frames above refrigeration units','Fix timber bulkhead frames to support arms','Fix laminated boards to timber bulkhead frames','Align and finish laminated bulkhead panels']},
 {test:/\b(door|doors|doorframe|door frame|fire door|lining|jamb)\b/i, items:['Fit doors and frames','Install fire doors','Fit doors and ironmongery','Fit ironmongery','Install door locks and handles','Fit door hinges, closers and latches','Fit architraves around door frames','Adjust and align installed doors']},
 {test:/\b(timber|stud|framing|frame|partition|bulkhead)\b/i,items:['Install plasterboard','Fix plywood backing boards','Fit laminate panels','Install wall panels','Fit timber trims','Install MDF boxing','Tape and finish plasterboard joints','Fit insulation between timber studs']},
 {test:/\b(ceiling|grid|tile)\b/i,items:['Install suspended ceiling grid','Fit ceiling tiles','Install plasterboard','Fit timber bulkheads','Fit ceiling perimeter trims','Complete ceiling snagging and finishing']},
 {test:/\b(kitchen|cabinet|cupboard|unit|worktop)\b/i,items:['Install kitchen units','Fit worktops','Install storage cupboards','Fit plinths and kickboards','Apply silicone and finishing trims','Fit cabinet doors, hinges and handles']},
 {test:/\b(shelving|shelf|display|retail fixture|slatwall|counter|shopfit)\b/i,items:['Install display shelving','Fit retail counters','Install slatwall panels','Install retail fixtures','Fit cash desk units','Fit laminate panels','Complete snagging works']},
 {test:/\b(floor|skirting|architrave|trim|plinth)\b/i,items:['Fit skirting and architraves','Fit plinths and kickboards','Fit timber trims','Apply silicone and finishing trims','General snagging and finishing']},
 {test:/\b(demolition|strip out|remove|clearance|preparation|setting out)\b/i,items:['Site preparation and setting out','Install timber framing','Fit plywood backing boards','Install wall panels','Material handling and site clearance']}
];
function relatedAfternoonChoices(index){
 const day=draft.days[index];if(!day)return [];
 const morning=[day.amManual,...day.tasks.filter(t=>t.period==='am'||t.period==='day').map(t=>t.text)].filter(Boolean).join(' ');
 const out=[];
 // Put the natural NEXT stage first, before broader jobs from the same trade.
 if(/\btages\b/i.test(morning)&&/\b(upright|uprights|wall|fix|fixed|fitting)\b/i.test(morning))out.push(
  'Insert and align support arms in TAGES uprights',
  'Install metal pans between TAGES uprights',
  'Check TAGES wall layout and alignment',
  'Install timber bulkhead frames above refrigeration units',
  'Fix laminated boards to timber bulkhead frames');
 if(/\bdoor(s)?\b/i.test(morning)&&/\b(frame|frames|lining|jamb)\b/i.test(morning))out.push(
  'Fit doors and ironmongery',
  'Fit door hinges, closers and latches',
  'Install door locks and handles',
  'Adjust and align installed doors',
  'Fit architraves around door frames');
 else if(/\bdoor(s)?\b/i.test(morning))out.push(
  'Fit ironmongery',
  'Install door locks and handles',
  'Fit door hinges, closers and latches',
  'Adjust and align installed doors');
 for(const group of FOLLOW_ON_GROUPS)if(group.test.test(morning))out.push(...group.items);
 return [...new Set(out)].filter(choice=>!sameTask(choice,morning));
}
function workEntries(day,field){
 const saved=storedWorkEntries(day,field);
 if(saved)return [...saved];
 const period=field==='amManual'?'am':'pm';
 if(day[field]==null){
  const explicit=day.tasks.filter(task=>task.period===period&&task.text.trim());
  if(explicit.length)return explicit.map(task=>task.text.trim());
 }
 return premiumDescription(day,period).split(/;\s+|\r?\n/).map(text=>text.trim()).filter(Boolean);
}
function fieldChoices(field,index){const key=['amManual','pmManual'].includes(field)?'work':field;const data=recentFields();const recent=Array.isArray(data[key])?data[key]:[];
 if(key==='job'||key==='town'){
  const pairs=pickerPairs();const values=key==='job'?Object.keys(pairs):[...new Set(Object.values(pairs))];
  return values.filter(v=>!isClearedPickerValue(key,v)).slice(0,30);
 }
 const inDraft=draft.days.flatMap(d=>[...workEntries(d,'amManual'),...workEntries(d,'pmManual'),...d.tasks.map(t=>t.text)]);
 const related=field==='pmManual'?relatedAfternoonChoices(index):[];
 // One shared source of user-saved jobs: Tools → My Job List and this picker.
 const options=[...related,...(key==='work'?customWorkPhrases:[]),...recent,...(key==='work'?[...BUILTIN_WORK,...JOB_PHRASES]:[]),...inDraft];
 const seen=new Set();return options.map(v=>String(v).trim()).filter(v=>{const lower=v.toLocaleLowerCase();if(!lower||seen.has(lower)||(key==='work'&&hiddenWorkPhrases.has(lower)))return false;seen.add(lower);return true;}).slice(0,key==='work'?400:8);
}
function openFieldPicker(index,field,label){
 if(guardLockedWeek())return;
 const sheetScroll=document.querySelector('#sheetMainBody .ws-grid-scroll');
 const position={x:window.scrollX,y:window.scrollY,left:sheetScroll?.scrollLeft||0,top:sheetScroll?.scrollTop||0};
 const restorePosition=()=>{
  const scroll=document.querySelector('#sheetMainBody .ws-grid-scroll');
  if(scroll){scroll.scrollLeft=position.left;scroll.scrollTop=position.top;}
  window.scrollTo({left:position.x,top:position.y,behavior:'instant'});
 };
 let dlg=$('wsFieldPicker');
 if(!dlg){dlg=node('dialog');dlg.id='wsFieldPicker';document.body.append(dlg);}
 const isWork=field==='amManual'||field==='pmManual';
 const title=isWork?DAYS[index]+' · '+label:label;
 dlg.className='ws-field-picker ws-work-composer-dialog'+(isWork?' ws-work-entry-dialog':'');
 dlg.setAttribute('aria-label',title);
 const header=node('div',undefined,'ws-picker-head');
 const close=node('button',isWork?'Close':'✕',isWork?'ws-work-dialog-close':undefined);
 close.type='button';close.setAttribute('aria-label','Close '+label.toLowerCase());close.onclick=()=>dlg.close();
 header.append(node('strong',title),close);
 if(isWork)renderWorkComposer(dlg,header,index,field,restorePosition);
 else{
   const choices=fieldChoices(field,index);
   const apply=(value,paired=false)=>{
    if(index>=5&&value)extendWeekOnWork(index);
    if(paired){
     const other=pairedChoiceValue(field,value);
     if(other)rememberJobCity(field==='job'?value:other,field==='town'?value:other);
    }
    changeLocation(index,field,value);
    const d=draft.days[index];
    if(paired&&field==='town'){
     const job=pairedChoiceValue(field,value);
     if(job)changeLocation(index,'job',job);
    }else if(!paired&&d.job&&d.town)rememberJobCity(d.job,d.town);
    rememberField(field,value);save();dlg.close();renderDraft();
    restorePosition();requestAnimationFrame(restorePosition);
   };
   const list=node('div',undefined,'ws-picker-results');
   const input=node('input',undefined,'ws-composer-input');input.type='text';input.autocomplete='off';
   input.maxLength=field==='job'?30:100;
   input.placeholder=field==='job'?'Search job numbers or type your own…':'Search locations or type your own…';
   input.setAttribute('aria-label',field==='job'?'Search or enter a job number':'Search or enter a location');
   input.setAttribute('enterkeyhint','done');
   const cancel=node('button','×','ws-composer-add-clear ws-composer-x-toggle');cancel.type='button';
   const send=node('button','↑','ws-composer-send');send.type='button';send.disabled=true;
   send.setAttribute('aria-label','Use typed '+(field==='job'?'job number':'location'));
   const paint=()=>{
     const query=input.value.trim().toLocaleLowerCase();list.replaceChildren();
     const matched=choices.filter(choice=>!query||String(choice).toLocaleLowerCase().includes(query));
     list.append(node('p',query?`${matched.length} matching saved choices`:'Saved and suggested','ws-picker-subtitle'));
     for(const choice of matched){const b=node('button',pairedChoiceLabel(field,choice),'ws-picker-option');b.type='button';b.onclick=()=>apply(choice,true);list.append(b)}
     if(query&&!matched.length)list.append(node('p','No matching saved choice. Use the blue arrow to enter your own.','ws-picker-subtitle'));
     cancel.setAttribute('aria-label',query?'Clear search':'Close choices');
     cancel.classList.toggle('is-clear',!!input.value);
     send.disabled=!query;
   };
   cancel.onclick=()=>{if(input.value){input.value='';paint();input.focus({preventScroll:true})}else dlg.close()};
   send.onclick=()=>{const value=input.value.trim();if(value)apply(value,false)};
   input.addEventListener('input',paint);
   input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();if(!send.disabled)send.click()}});
   const scrollBody=node('div',undefined,'ws-picker-scroll-body');scrollBody.append(list);
   const dock=node('div',undefined,'ws-picker-composer-dock');
   const composer=node('div',undefined,'ws-picker-composer');composer.append(cancel,input,send);dock.append(composer);
   dlg.replaceChildren(header,scrollBody,dock);paint();
 }
 dlg.scrollTop=0;
 dlg.tabIndex=-1;window.wsShowDialog(dlg);dlg.focus({preventScroll:true});
 dlg.querySelector('.ws-picker-scroll-body').scrollTop=0;
 const viewport=window.visualViewport;
 const fit=()=>{
   if(!dlg.open)return;
   const visibleHeight=viewport?.height||window.innerHeight;
   const visibleTop=viewport?.offsetTop||0;
   const available=Math.max(175,Math.floor(visibleHeight));
   const height=Math.min(730,Math.max(160,Math.floor(available*.91)),Math.max(160,available-14));
   const top=visibleTop+Math.max(7,Math.floor((available-height)/2));
   dlg.style.setProperty('--ws-composer-height',height+'px');
   dlg.style.setProperty('--ws-composer-top',Math.round(top)+'px');
 };
 const refit=()=>{requestAnimationFrame(fit);setTimeout(fit,120);setTimeout(fit,350);};
 const input=dlg.querySelector('.ws-composer-input');
 viewport?.addEventListener('resize',fit);viewport?.addEventListener('scroll',fit);
 window.addEventListener('resize',fit);window.addEventListener('orientationchange',refit);
 input?.addEventListener('focus',refit);input?.addEventListener('blur',refit);
 dlg.addEventListener('close',()=>{
   viewport?.removeEventListener('resize',fit);viewport?.removeEventListener('scroll',fit);
   window.removeEventListener('resize',fit);window.removeEventListener('orientationchange',refit);
   input?.removeEventListener('focus',refit);input?.removeEventListener('blur',refit);
   dlg.style.removeProperty('--ws-composer-height');dlg.style.removeProperty('--ws-composer-top');
 },{once:true});
 fit();
}

function renderWorkComposer(dialog,header,index,field,restorePosition){
 const day=draft.days[index];
 let entries=workEntries(day,field);
 const beforeBreak=field==='amManual';
 const jobLimit=beforeBreak?2:3;
 let editing=null;
 let advanceAfterClose=false;
 const atJobLimit=()=>editing===null&&entries.length>=jobLimit;
 const body=node('div',undefined,'ws-picker-scroll-body');
 const recorded=node('div',undefined,'ws-work-entries');
 const suggestions=node('div',undefined,'ws-picker-results');
 body.append(recorded,suggestions);
 const dock=node('div',undefined,'ws-picker-composer-dock');
 const composer=node('div',undefined,'ws-picker-composer');
 const input=node('textarea',undefined,'ws-composer-input');
 input.rows=1;input.maxLength=350;input.placeholder='Search or type work…';
 input.setAttribute('aria-label','Search or type work');
 input.setAttribute('enterkeyhint','send');input.setAttribute('autocapitalize','sentences');
 const attachments=node('label',undefined,'ws-composer-add-clear ws-composer-x-toggle ws-work-photo-trigger');
 const camera=node('span',undefined,'ws-work-photo-icon');
 camera.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5h4l2-2.5h5l2 2.5h4v12h-17z"/><circle cx="12" cy="13.3" r="3.5"/></svg>';
 // Keep the real input over the icon so Safari anchors its picker on the left.
 const picker=node('input',undefined,'ws-work-photo-input');picker.type='file';picker.accept='image/*';picker.multiple=true;
 picker.setAttribute('aria-label','Add photos');
 picker.onchange=()=>importWorkSlotPhotos(picker,index,field);
 attachments.append(camera,picker);
 const send=node('button','Add','ws-composer-send ws-work-action');send.type='button';
 const SpeechRec=window.SpeechRecognition||window.webkitSpeechRecognition;
 let recognition=null,listening=false,speechBase='';
 let micButton=null;
 const setListeningState=active=>{
  listening=active;
  if(!micButton)return;
  micButton.classList.toggle('is-listening',active);
  micButton.setAttribute('aria-pressed',String(active));
  micButton.setAttribute('aria-label',active?'Stop voice dictation':'Dictate work description');
 };
 const stopRecognition=()=>{
  if(recognition){try{recognition.stop();}catch{}}
  setListeningState(false);
 };
 if(SpeechRec){
  micButton=node('button',undefined,'ws-composer-mic');
  micButton.type='button';
  micButton.setAttribute('aria-pressed','false');
  micButton.setAttribute('aria-label','Dictate work description');
  micButton.title='Dictate work description';
  micButton.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3M8 22h8"/></svg>';
  micButton.onclick=()=>{
   if(atJobLimit())return;
   if(listening){stopRecognition();announce('Dictation stopped.');return;}
   try{
    recognition=new SpeechRec();
    recognition.lang='en-GB';
    recognition.interimResults=true;
    recognition.continuous=false;
    speechBase=input.value.trim();
    recognition.onstart=()=>{setListeningState(true);announce('Listening… speak your work description.');};
    recognition.onresult=event=>{
     let transcript='';
     for(let i=0;i<event.results.length;i++){transcript+=event.results[i][0].transcript;}
     const combined=(speechBase?speechBase+' ':'')+transcript.trim();
     input.value=combined.slice(0,350);
     paintSuggestions();
    };
    recognition.onerror=event=>{
     setListeningState(false);
     if(event?.error==='not-allowed'||event?.error==='service-not-allowed')toast('Microphone access denied. Allow microphone permission in your browser.');
     else if(event?.error==='audio-capture')toast('No microphone found on this device.');
     else if(event?.error!=='no-speech'&&event?.error!=='aborted')announce('Could not hear that. Try again.');
    };
    recognition.onend=()=>{setListeningState(false);recognition=null;};
    recognition.start();
   }catch{
    setListeningState(false);
    toast('Voice dictation is not available in this browser.');
   }
  };
 }
 const editStatus=node('div',undefined,'ws-work-edit-status');
 const cancelEdit=node('button','Cancel');cancelEdit.type='button';
 editStatus.append(node('span','Editing work'),cancelEdit);editStatus.hidden=true;
 const status=node('p',undefined,'ws-work-entry-status');status.setAttribute('role','status');
 status.hidden=true;
 const limitNotice=node('p',beforeBreak
  ?'Two jobs in, bab. Get the kettle on! Tap Next for After break.'
  :'Three jobs, bab. Tools down! Tap Close and crack on tomorrow.',
 'ws-work-entry-status ws-work-limit-notice');
 limitNotice.setAttribute('role','status');
 limitNotice.hidden=true;
 function announce(text){
  status.textContent=text;status.hidden=!text||atJobLimit();
 }
 function resetInput(){
  editing=null;input.value='';editStatus.hidden=true;input.placeholder='Search or type work…';
  input.setAttribute('aria-label','Search or type work');
 }
 cancelEdit.onclick=()=>{resetInput();paintSuggestions();input.focus({preventScroll:true});};
 function commit(next,recent='',saveToList=false){
  const value=next.join('; ');
  if(value.length>350){toast('This work field allows 350 characters. Shorten the description to fit.');return false;}
  if(saveToList&&!ensureWorkInMyList(recent))return false;
  if(index>=5&&value)extendWeekOnWork(index);
  entries=next;day[field]=value;day[field+'Entries']=next;
  if(recent)rememberField(field,recent);
  save();renderDraft();restorePosition();
  return true;
 }
 function goToAfterBreak(){
  advanceAfterClose=true;
  dialog.close();
 }
 function submit(value,typed=false){
  const text=value.trim();if(!text||atJobLimit())return;
  if(entries.some((entry,i)=>i!==editing&&entry.toLowerCase()===text.toLowerCase())){
   toast('This work is already in this field.');return;
  }
  const next=[...entries],wasEditing=editing!==null;
  if(wasEditing)next[editing]=text;
  else next.push(text);
  if(!commit(next,text,typed&&!wasEditing))return;
  resetInput();paintEntries();paintSuggestions();
  announce(wasEditing?'Work updated.':'Work added.');
 }
 function paintEntries(){
  recorded.replaceChildren();
  if(!entries.length)return;
  recorded.append(node('h3','Recorded work','ws-picker-subtitle'));
  entries.forEach((text,i)=>{
   const item=node('details',undefined,'ws-work-entry');
   const summary=node('summary',undefined,'ws-work-entry-summary');
   const actions=node('div',undefined,'ws-work-entry-actions');
   const more=node('span','⋯','ws-work-entry-more');more.setAttribute('aria-hidden','true');
   summary.append(node('span',text),more);
   summary.setAttribute('aria-label','Actions for work '+(i+1)+': '+text);
   summary.onclick=()=>recorded.querySelectorAll('details[open]').forEach(other=>{if(other!==item)other.open=false;});
   const edit=node('button','Edit');edit.type='button';
   edit.onclick=()=>{
    item.open=false;editing=i;input.value=text;editStatus.hidden=false;
    input.setAttribute('aria-label','Edit work description');
    paintSuggestions();input.focus({preventScroll:true});
   };
   const saveToList=node('button','Save to My list');saveToList.type='button';
   saveToList.onclick=()=>{
    if(ensureWorkInMyList(text)){item.open=false;announce('Saved to My work list.');summary.focus({preventScroll:true});}
   };
   const remove=node('button','Remove work','ws-work-entry-remove');remove.type='button';
   remove.onclick=()=>{
    if(!confirm('Remove this work description?'))return;
    if(!commit(entries.filter((_,entryIndex)=>entryIndex!==i)))return;
    if(editing===i)resetInput();
    else if(editing!==null&&editing>i)editing--;
    paintEntries();paintSuggestions();announce('Work removed.');
    header.querySelector('button').focus({preventScroll:true});
   };
   actions.append(edit,saveToList,remove);
   item.append(summary,actions);recorded.append(item);
  });
 }
 function paintSuggestions(){
  const query=input.value.trim().toLocaleLowerCase();
  const full=atJobLimit();
  limitNotice.hidden=!full;
  if(full)status.hidden=true;
  const resting=editing===null&&entries.length>0&&(!query||full);
  const action=resting?(beforeBreak?'Next':'Close'):editing===null?'Add':'Save';
  send.textContent=action;
  send.disabled=!resting&&!query;
  send.setAttribute('aria-label',{Next:'Next: After break',Close:'Close work window',Add:'Add work',Save:'Save work edit'}[action]);
  send.onclick=resting?(beforeBreak?goToAfterBreak:()=>dialog.close()):()=>submit(input.value,true);
  input.readOnly=full;
  input.placeholder=full?jobLimit+' jobs maximum':editing===null?'Search or type work…':'Edit work description';
  input.setAttribute('enterkeyhint',action==='Next'?'next':action==='Close'||action==='Save'?'done':'send');
  input.style.height='auto';input.style.height=Math.min(Math.max(input.scrollHeight,38),108)+'px';
  suggestions.replaceChildren();
  recorded.hidden=!full&&editing===null&&Boolean(query);
  body.scrollTop=0;
  if(editing!==null||full)return;
  const featured=[];
  if(field==='pmManual'){
   const morning=premiumDescription(day,'am').trim();
   if(morning)featured.push(['Continued '+morning,'↪ Continue morning work',morning]);
  }
  const choices=[...featured,...fieldChoices(field,index).map(text=>[text,text])];
  const seen=new Set(entries.map(text=>text.toLocaleLowerCase()));
  const matches=choices.filter(([text])=>{
   const key=text.toLocaleLowerCase();
   if(seen.has(key)||!key.includes(query))return false;
   seen.add(key);return true;
  });
  if(!matches.length){
   if(query)suggestions.append(node('p','No matches. Tap Add to save your work.','ws-picker-subtitle'));
   return;
  }
  suggestions.append(node('p',query?'Matching work':'Suggested work','ws-picker-subtitle'));
  for(const [value,label,detail] of matches){
   const option=node('button',label,'ws-picker-option');option.type='button';
   if(detail)option.append(node('small',detail.length>110?detail.slice(0,107)+'…':detail,'ws-picker-continue-detail'));
   option.onclick=()=>submit(value);suggestions.append(option);
  }
 }
 input.addEventListener('input',()=>{announce('');paintSuggestions();});
 input.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();if(!send.disabled)send.click();}
 });
 if(micButton)composer.append(attachments,input,micButton,send);
 else composer.append(attachments,input,send);
 dock.append(editStatus,limitNotice,composer,status);
 dialog.replaceChildren(header,body,dock);
 dialog.addEventListener('close',()=>{
  stopRecognition();
  restorePosition();
  if(advanceAfterClose)requestAnimationFrame(()=>openFieldPicker(index,'pmManual','After break'));
 },{once:true});
 paintEntries();paintSuggestions();
}
let sitePickerReturnPosition=null;
function captureSheetScrollPosition(){
 const grid=document.querySelector('#sheetMainBody .ws-grid-scroll');
 return {week:draft.week,x:window.scrollX,y:window.scrollY,left:grid?.scrollLeft||0,top:grid?.scrollTop||0};
}
function restoreSheetScrollPosition(position){
 if(!position||position.week!==draft.week||document.body.dataset.page!=='week')return;
 const grid=document.querySelector('#sheetMainBody .ws-grid-scroll');
 if(grid){grid.scrollLeft=position.left;grid.scrollTop=position.top;}
 window.scrollTo({left:position.x,top:position.y,behavior:'instant'});
}
function applyLinkedLocation(index,record){
 const job=trim(record.job,30),town=trim(record.town,100),site=trim(record.site,100);
 if(!job||!town)return toast('Enter a job number and location.');
 // Remember the position BEFORE the dialog took focus, not after it closed.
 const position=sitePickerReturnPosition||captureSheetScrollPosition();
 sitePickerReturnPosition=null;
 if(index>=5)extendWeekOnWork(index);
 const d=draft.days[index];d.siteAnchor=true;d.siteBase={job,town,site};
 d.site=site;d.siteManual=Boolean(site);
 rememberJobCity(job,town);rememberField('job',job);rememberField('town',town);
 cascadeLocations();save();renderDraft();
 requestAnimationFrame(()=>{restoreSheetScrollPosition(position);requestAnimationFrame(()=>restoreSheetScrollPosition(position));});
}
function openLinkedLocationPicker(index){
 if(guardLockedWeek())return;
 // Use the same Recent job sites dialog as Tools. One editor, one saved list.
 return openRecentSitesDialog(index);
}
function locationMiniPill(parent,index,d){
 const wrap=node('div',undefined,'preview-field ws-location-picker-field'+(!d.job.trim()&&isExpectedWorkDay(index)?' preview-missing':''));
 wrap.append(node('span','Site','preview-field-label'));
 const button=node('button',undefined,'ws-location-mini-pill ws-location-three-line');button.type='button';button.setAttribute('aria-label','Edit job number, store or school, and town for '+DAYS[index]);button.setAttribute('aria-haspopup','dialog');
 if(d.job||d.town){
  button.title=[d.job,d.site,d.town].filter(Boolean).join(' · ');
  button.append(node('span',d.job||'Job number','ws-location-line ws-location-job'));
  button.append(node('span',d.site||'Store / school','ws-location-line ws-location-site'));
  button.append(node('span',d.town||'Location / area','ws-location-line ws-location-town'));
 }else button.append(node('span','Add site','ws-location-placeholder'));
 button.onclick=()=>openLinkedLocationPicker(index);
 wrap.append(button);parent.append(wrap);return button;
}
function makeWeekInput(dayIndex,field,label,type='text'){
  const element=node('label'); element.textContent=label;
  const input=node(field==='amManual'||field==='pmManual'?'textarea':'input');
  if(input.tagName==='INPUT')input.type=type;
  const d=draft.days[dayIndex]; input.value=field==='amManual'||field==='pmManual'?premiumDescription(d,field==='amManual'?'am':'pm'):(d[field]??'');
  input.setAttribute('aria-label',DAYS[dayIndex]+' '+label);
  if(field==='lodge'){input.min='0';input.max='10000';input.step='.01';input.placeholder='0.00'}
  if(field==='break'){input.min='0';input.max='1440';input.step='5'}
  if(field==='amManual'||field==='pmManual'){input.rows=2;input.maxLength=350;input.placeholder='Tap to choose or enter work';}
  input.addEventListener('change',()=>{
    const value=input.value; if(dayIndex>=5&&String(value).trim())extendWeekOnWork(dayIndex);if(LOC_KEYS.includes(field))changeLocation(dayIndex,field,value);else if(['start','finish'].includes(field))updateDayTime(dayIndex,field,value);else d[field]=value;
    if(field==='lodge')d.lodgeAuto=false;
    if(['job','town','amManual','pmManual'].includes(field))rememberField(field,value);
    if(field==='break'){calculateDay(d);autoLodgeNights();}
    save();renderDraft();
  });
  if(['job','town','amManual','pmManual'].includes(field)){
    input.readOnly=true;input.classList.add('ws-choice-field');input.setAttribute('role','button');input.setAttribute('aria-haspopup','dialog');input.addEventListener('click',()=>openFieldPicker(dayIndex,field,label));
    input.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openFieldPicker(dayIndex,field,label)}});
  }
  element.append(input);
  return element;
}
function renderPremiumWeek(){
  const root=$('premiumDays');if(!root)return;
  const expanded=Array.from(root.querySelectorAll('details')).map(e=>e.open);
  root.replaceChildren();let total=0,lodge=0;
  draft.days.forEach((d,i)=>{
    if(isWorked(i)){total+=Number(d.hours)||0;lodge+=Number(d.lodge)||0;}
    const panel=node('details');panel.className='premium-day-card';panel.open=expanded[i]??(i===0);
    const sum=node('summary');const head=node('span',DAYS[i]+' · '+dateLabel(i),'spv-day-name');
    const hours=node('strong',(d.hours!==''?d.hours+' h':'—')+(Number(d.lodge)>0?' · Lodge £'+Number(d.lodge).toFixed(0):''),'spv-day-hours');
    sum.append(head,hours);panel.append(sum);
    const content=node('div',undefined,'premium-day-content');
    // Weekend work is optional: marking it adds the preceding night's lodge without inventing hours.
    if(true){const mark=node('label',undefined,'weekend-work-toggle'),check=node('input');
      check.type='checkbox';check.checked=isWorked(i);check.setAttribute('aria-label',DAYS[i]+' worked');
      check.addEventListener('change',()=>setDayWorked(i,check.checked));
      mark.append(check,node('span','Worked this day'));content.append(mark);
    }
    const fields=node('div',undefined,'premium-time-grid');
    for(const [key,title,type] of [['start','Start','time'],['finish','Finish','time'],['lodge','Lodge (£50/night)','number']])fields.append(makeWeekInput(i,key,title,type));
    const totalEl=node('div','Net hours: '+(d.hours||'—'),'spv-net-hours');fields.append(totalEl);
    content.append(fields);
    const siteFields=node('div',undefined,'premium-site-grid');
    locationMiniPill(siteFields,i,d);
    content.append(siteFields);
    const desc=node('div',undefined,'premium-description-grid');
    desc.append(makeWeekInput(i,'amManual','Work description · Before break'),makeWeekInput(i,'pmManual','Work description · After break'));
    content.append(desc);panel.append(content);root.append(panel)
  });
  $('weekHours').textContent=Number(total.toFixed(2))+' h';
  $('premiumTotal').textContent=Number(total.toFixed(2))+' hours';
  $('premiumLodge').textContent='Lodge £'+lodge.toFixed(2);
}
function applyTemplate(which,ask=true){
  if(ask&&guardLockedWeek())return false;
  const label=which==='standard'?'Standard week (52.5 h, £200 lodge)':which==='six'?'Six-day week (63.5 h, £250 lodge)':which==='long'?'Long week (77 h, £350 lodge)':'Manual hours';
  if(ask&&!confirm('Apply '+label+'? Existing times and lodge values will be replaced. Descriptions and photos will stay.'))return false;
  setTemplateHours(which);
  save();renderEditor();renderDraft();if(ask)toast(label+' applied. Verify your actual hours and lodging.');return true;
}
function setTemplateHours(which){
  draft.weekTemplate=which;
  for(let i=0;i<7;i++){
    const d=draft.days[i];
    const worked=which==='long'||(which==='six'&&i<6)||(which==='standard'&&i<5);
    d.start=worked?'07:00':'';
    d.finish=worked?templateFinish(i,which):'';
    d.break=worked?'60':'';
    calculateDay(d);
    d.lodgeAuto=which!=='blank';
    d.workMarked=worked;
    if(which==='blank')d.lodge='';
  }
  autoLodgeNights();
}
function periodName(period){return {day:'All day',am:'Morning',pm:'Afternoon'}[period]}
function renderDraft(){
 cascadeLocations();
 const box=$('weekDraft');
 const expanded=new Set(Array.from(box.querySelectorAll('details[data-day]')).filter(el=>el.open).map(el=>Number(el.dataset.day)));
 const hadPanels=box.querySelector('details[data-day]')!==null;
 box.replaceChildren();
 let count=0;
 draft.days.forEach((d,i)=>{
  if(!d.tasks.length)return;
  count+=d.tasks.length;
  const section=node('details',undefined,'draft-day draft-day-fold');
  section.dataset.day=String(i);
  section.open=hadPanels?expanded.has(i):(i===draft.days.findIndex(x=>x.tasks.length>0));
  const summary=node('summary',undefined,'draft-day-summary');
  const title=node('span',DAYS[i]+' · '+dateLabel(i),'draft-day-title');
  const number=node('strong',d.tasks.length+' '+(d.tasks.length===1?'job':'jobs'),'draft-day-count');
  summary.append(title,number);section.append(summary);
  const inside=node('div',undefined,'draft-day-inner');
  inside.append(node('p',siteInfo(d)||'Site not entered','site-info'));
  if(d.start||d.finish)inside.append(node('p',(d.start||'—')+'–'+(d.finish||'—')+' · '+(d.hours?d.hours+' net hours':'hours not calculated'),'small'));
  if(d.tasks.length>4){
   const warning=node('p','More than four jobs on '+DAYS[i]+'. Check whether these are separate jobs or descriptions of the same work. You can combine or move one below.','day-overflow-warning');
   inside.append(warning);
  }
  d.tasks.forEach((task,index)=>{
   const row=node('div',undefined,'draft-job');
   const heading=node('div',undefined,'draft-job-heading');
   heading.append(node('strong','Job '+(index+1)),node('span',periodName(task.period)));
   const description=node('textarea');description.value=task.text;description.maxLength=350;description.rows=2;
   description.setAttribute('aria-label',DAYS[i]+' confirmed job '+(index+1));
   description.oninput=()=>{task.text=description.value;d.amManual=null;d.pmManual=null;save()};
   const tools=node('div',undefined,'job-tools');
   const period=node('select');period.setAttribute('aria-label','Work period for job '+(index+1)+' on '+DAYS[i]);
   for(const [value,label] of [['day','All day'],['am','Morning'],['pm','Afternoon']]){
    const opt=node('option',label);opt.value=value;period.append(opt)
   }
   period.value=task.period;
   period.onchange=()=>{task.period=period.value;d.amManual=null;d.pmManual=null;save();renderDraft()};
   const move=node('select');move.setAttribute('aria-label','Move job '+(index+1)+' to another day');
   const placeholder=node('option','Move to day…');placeholder.value='';move.append(placeholder);
   DAYS.forEach((name,dest)=>{if(dest!==i){const opt=node('option',name);opt.value=String(dest);move.append(opt)}});
   move.onchange=()=>{
    if(move.value==='')return;
    const dest=Number(move.value);
    if(!Number.isInteger(dest)||dest===i||dest<0||dest>6)return;
    if(!window.confirm('Move this confirmed description from '+DAYS[i]+' to '+DAYS[dest]+'? Check the destination date, site and hours separately.')){move.value='';return;}
    const [moved]=d.tasks.splice(index,1);
    if(draft.days[dest].tasks.length>=4){d.tasks.splice(index,0,moved);move.value='';return toast('Maximum 4 jobs on '+DAYS[dest]+'.');}
    draft.days[dest].tasks.push(moved);
    d.amManual=null;d.pmManual=null;
    draft.days[dest].amManual=null;draft.days[dest].pmManual=null;
    save();renderDraft();
    const target=box.querySelector('details[data-day="'+dest+'"]');if(target){target.open=true;target.scrollIntoView({behavior:'smooth',block:'nearest'})}
    toast('Moved to '+DAYS[dest]+'. Check the site and hours for that day.');
   };
   const remove=node('button','Remove','danger');remove.type='button';
   remove.onclick=()=>{if(!confirm('Remove this job description from '+DAYS[i]+'?'))return;d.tasks.splice(index,1);d.amManual=null;d.pmManual=null;save();renderDraft()};
   tools.append(period,move,remove);
   row.append(heading,description,tools);inside.append(row)
  });
  section.append(inside);box.append(section)
 });
 if(!count)box.append(node('p','Your confirmed work descriptions will appear here.','empty'));
 renderPremiumWeek();
 renderMainSheet();
 $('confirmedCount').textContent=count+' '+(count===1?'job':'jobs');

}
for(const key of ['job','site','town','notes'])$(key).addEventListener('input',()=>{if(guardLockedWeek()){$(key).value=draft.days[day][key]||'';return;}if(LOC_KEYS.includes(key))changeLocation(day,key,$(key).value);else draft.days[day][key]=$(key).value;invalidate();save();if(key!=='notes')renderDraft()});
$('employee').oninput=()=>{if(guardLockedWeek()){$('employee').value=draft.employee||'';return;}draft.employee=$('employee').value;save()};$('trade').onchange=()=>{if(guardLockedWeek()){$('trade').value=draft.trade;return;}draft.trade=$('trade').value;invalidate();save()};

let weekPickerAnchor='';
function showWeekPickerLabels(expanded){
 for(const option of $('week').options){
  if(!option.value)continue;
  option.textContent=expanded?option.dataset.openLabel:option.dataset.dateLabel;
 }
}
function populateMondayPicker(){
 const select=$('week'),current=draft.week,base=new Date(monday()+'T12:00:00');
 weekPickerAnchor=monday();
 select.replaceChildren();
 const placeholder=node('option','Choose W/C');placeholder.value='';placeholder.disabled=true;select.append(placeholder);
 for(let offset=0;offset<=3;offset++){
  const d=new Date(base);d.setDate(d.getDate()-offset*7);
  const iso=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const date=d.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
  const when=offset===0?'This week · ':offset===1?'Last week · ':'';
  const opt=node('option',when+date);opt.value=iso;opt.dataset.openLabel=when+date;opt.dataset.dateLabel=date;select.append(opt);
 }
 if(weekPicked&&validWeek(current)&&!Array.from(select.options).some(opt=>opt.value===current)){
  const date=new Date(current+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
  const option=node('option',date);
  option.value=current;
  option.dataset.openLabel=date;
  option.dataset.dateLabel=date;
  select.append(option);
 }
 select.value=weekPicked?current:'';
 showWeekPickerLabels(false);
 updateMondayButton();
 refreshCopySites();
}
$('week').addEventListener('focus',()=>{if(weekPickerAnchor!==monday())populateMondayPicker();showWeekPickerLabels(true)});
$('week').addEventListener('pointerdown',()=>showWeekPickerLabels(true));
$('week').addEventListener('blur',()=>showWeekPickerLabels(false));
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&weekPickerAnchor!==monday())populateMondayPicker()});
function shiftWeek(amount){const select=$('week');const pos=select.selectedIndex+amount;if(pos<0||pos>=select.options.length)return;select.selectedIndex=pos;select.dispatchEvent(new Event('change'));}
$('previousMonday').onclick=()=>shiftWeek(-1);
$('nextMonday').onclick=()=>shiftWeek(1);
const WEEK_MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function shortWeekDate(date){return date.getDate()+' '+WEEK_MONTHS[date.getMonth()]+' '+String(date.getFullYear()).slice(-2);}
function updateMondayButton(){
 const d=new Date(draft.week+'T12:00:00');
 const label=document.getElementById('chosenMonday');
 // The first screen has a full-width date field: spell out the month and year.
 // Picker choices, Timesheet cells and other compact dates keep shortWeekDate.
 const fullDate=weekPicked&&validWeek(draft.week)
  ?d.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})
  :'';
 if(label){label.textContent=fullDate||'Choose W/C';}
 $('chooseMonday').setAttribute('aria-label',fullDate?'Week commencing '+fullDate+'. Change week.':'Choose week commencing');
}
const mondayDialog=$('mondayDialog');
function openMondayPicker(){
 if(weekPickerAnchor!==monday())populateMondayPicker();
 const list=$('mondayOptions');list.replaceChildren();
 const options=Array.from($('week').options).filter(opt=>validWeek(opt.value));
 options.forEach((opt,index)=>{
  const d=new Date(opt.value+'T12:00:00');
  const selected=weekPicked&&opt.value===draft.week;
  const item=node('button',undefined,'monday-option'+(selected?' monday-current':''));
  item.type='button';item.dataset.date=opt.value;
  const date=shortWeekDate(d);
  const relative=index===0?'This week':index===1?'Last week':'';
  if(relative)item.append(node('span',relative,'monday-relative'));
  item.append(node('span',date,'monday-short-date'));
  item.setAttribute('aria-label',(relative?relative+', ':'')+date);
  if(selected)item.setAttribute('aria-current','date');
  item.onclick=()=>{
   if(!changeWeek(opt.value))return;
   mondayDialog.close();
   $('chooseMonday').focus({preventScroll:true});
  };
  list.append(item);
 });
 window.wsShowDialog(mondayDialog);
 requestAnimationFrame(()=>{const active=list.querySelector('.monday-current');if(active)list.scrollTop=Math.max(0,active.offsetTop-list.offsetTop-list.clientHeight/2+active.offsetHeight/2)});
}
$('chooseMonday').onclick=openMondayPicker;
$('closeMonday').onclick=()=>mondayDialog.close();
mondayDialog.addEventListener('click',e=>{if(e.target===mondayDialog)mondayDialog.close()});
$('week').onchange=()=>{const wasPicked=weekPicked;if(!changeWeek($('week').value)){weekPicked=wasPicked;$('week').value=weekPicked?draft.week:'';}showWeekPickerLabels(false);};
function changeWeek(value){
 if(!validWeek(value)){toast('Choose the Monday of your working week.');return false;}
 if(value===draft.week){weekPicked=true;save();updateMondayButton();renderMainSheet();return true;}
 if(processing||workPhotoImports||draftToolBusy){
  toast('Please wait for the current action to finish.');
  return false;
 }
 if(photos.some(items=>items.length)&&!confirm('Change week? Unattached photos will be cleared. Saved work photos stay with their original week.'))return false;

 const previous=draft,archived=readWeekArchive()[value];
 if(!archiveCurrentWeek()){
  toast('Could not save this week on this device. The open week was kept.');
  return false;
 }
 const restored=Array.isArray(archived?.days)&&archived.days.length===7;
 draft=normaliseDraft({
  ...previous,defaultSite:'',signature:null,days:Array.from({length:7},blankDay),
  ...(restored?archived:{}),week:value
 });
 draft=removeOldPracticeSamples(draft);
 weekPicked=true;
 if(restored){upgradeLocationAnchors();draft.days.forEach(d=>calculateDay(d,true));autoLodgeNights();}
 else setTemplateHours('standard'); // A new week always starts Monday–Friday; workers can toggle days themselves.
 if(!save()){
  draft=previous;weekPicked=Boolean(previous.weekConfirmed);
  toast('Could not open the selected week. The open week was kept.');
  return false;
 }

 photos=Array.from({length:7},()=>[]);
 day=0;visibleSheetDay=-1;
 
 invalidate();
 populateMondayPicker();
 $('employee').value=draft.employee;
 $('foreman').value=draft.foreman;
 $('trade').value=draft.trade;
 $('hoursTemplate').value=draft.weekTemplate;
 refreshSignatureStatus();
 window.spvRestoreSignature?.();
 renderEditor();
 renderDraft();
 return true;
}
function readFile(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Could not read this photo.'));r.readAsDataURL(file)})}
async function preparePhoto(file){if(!file.type.startsWith('image/'))throw Error('Choose image files only.');if(file.size>20*1024*1024)throw Error('A photo is larger than 20 MB. Choose a smaller copy.');const raw=await readFile(file),img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('This photo format could not be opened. Try a JPEG or PNG copy.'));img.src=raw});if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>60000000)throw Error('This photo is too large to process safely. Choose a smaller copy.');const scale=Math.min(1,1024/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);let quality=.66,data=canvas.toDataURL('image/jpeg',quality);while(data.length>600000&&quality>.35){quality-=.1;data=canvas.toDataURL('image/jpeg',quality)}if(data.length>600000)throw Error('This photo is still too large. Choose a smaller copy.');return {id:[file.name,file.size,file.lastModified].join(':'),data}}
async function importSelectedPhotos(input,photoDay=day){const files=Array.from(input.files||[]);input.value='';if(!files.length)return;photoQueue=photoQueue.then(async()=>{const index=photoDay;if(files.length+photos[index].length>3)return toast('Use up to 3 photos per day. Remove a photo to add another.');processing=true;invalidate();$('photos').disabled=true;$('cameraPhotos').disabled=true;$('analysisStatus').textContent='Preparing photos…';try{const prepared=await Promise.all(files.map(preparePhoto));for(const p of prepared)if(!photos[index].some(x=>x.id===p.id))photos[index].push(p);if(index===day)renderPhotos();renderDays();$('analysisStatus').textContent=photos[index].length+(photos[index].length===1?' photo ready.':' photos ready.');if(photos[index].length)toast('Photo added to '+DAYS[index]+'. Photos stay until you reload this page; they are not saved automatically.')}catch(err){$('analysisStatus').textContent=err.message;toast(err.message)}finally{processing=false;$('photos').disabled=false;$('cameraPhotos').disabled=false;$('analyse').disabled=false}})}
$('photos').onchange=()=>importSelectedPhotos($('photos'));
$('cameraPhotos').onchange=()=>importSelectedPhotos($('cameraPhotos'));
async function importWorkSlotPhotos(input,index,field){
 const files=Array.from(input.files||[]);input.value='';if(!files.length)return;
 const period=field==='amManual'?'am':'pm',week=draft.week;
 workPhotoImports++;
 try{
  const existing=await window.wsWorkPhotos.list(week,index,period);
  if(existing.length+files.length>3)return toast('Up to 3 photos per work period. Remove an old photo first.');
  for(const file of files){const processed=await preparePhoto(file);await window.wsWorkPhotos.add({week,day:index,period,data:processed.data});}
  toast(files.length+' photo'+(files.length===1?'':'s')+' saved on this device for '+DAYS[index]+' '+(period==='am'?'before break.':'after break.'));
 }catch(e){toast(e?.message||'Could not attach photo.');}
 finally{workPhotoImports--;}
}
async function refreshWorkPhotoBadges(){
 const badges=[...document.querySelectorAll('.ws-work-photo-badge')];
 let counts;
 try{
  counts=new Map();
  for(const photo of await window.wsWorkPhotos.list(draft.week)){
   const key=photo.day+'|'+photo.period;counts.set(key,(counts.get(key)||0)+1);
  }
 }catch{counts=null;}
 for(const badge of badges){
  if(!badge.isConnected)continue;
  const count=counts?.get(badge.dataset.day+'|'+badge.dataset.period)||0;
  if(badge.classList.contains('ws-day-photo-button')){
   badge.textContent=count?count+(count===1?' photo':' photos'):'Add photo';
   continue;
  }
  badge.hidden=!count;
  badge.closest('td')?.classList.toggle('has-work-photos',count>0);
  if(count){badge.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5h4l2-2.5h5l2 2.5h4v12h-17z"/><circle cx="12" cy="13.3" r="3.5"/></svg><span>'+count+'</span>';badge.setAttribute('aria-label',count+' photos attached. Tap to view photos.');}
 }
}
window.addEventListener('ws-photos-updated',()=>refreshWorkPhotoBadges());
function appendWorkPhotoBadge(wrap,index,period,showAddButton=false){
 const badge=node('button',undefined,'ws-work-photo-badge');badge.type='button';badge.hidden=true;
 badge.dataset.day=index;badge.dataset.period=period;badge.onclick=()=>openWorkPhotoGallery(index,period);
 if(showAddButton){
  badge.classList.add('ws-day-photo-button');
  badge.hidden=false;
  badge.textContent='Add photo';
 }
 wrap.append(badge);return badge;
}
function openPayAndIncome(initialTab='week'){
 const dialog=node('dialog',undefined,'ws-photo-gallery-dialog ws-tools-dialog ws-pay-income-dialog');
 dialog.setAttribute('aria-label','Pay & monthly income');
 const head=node('div',undefined,'ws-photo-gallery-head');
 const close=node('button','×','ws-photo-gallery-close');
 close.type='button';close.setAttribute('aria-label','Close pay and monthly income');close.onclick=()=>dialog.close();
 head.append(node('h3','Pay & monthly income'),close);

 const tabs=node('div',undefined,'ws-tools-tabs');
 tabs.setAttribute('role','tablist');
 tabs.setAttribute('aria-label','Choose pay view');
 const weekTab=node('button','This week','ws-tools-tab');weekTab.type='button';weekTab.setAttribute('role','tab');
 const monthTab=node('button','Monthly income','ws-tools-tab');monthTab.type='button';monthTab.setAttribute('role','tab');
 tabs.append(weekTab,monthTab);

 let sharedRate='';

 // --- Weekly pay estimate panel ---
 const weekPanel=node('section',undefined,'ws-tools-tabpanel');
 weekPanel.setAttribute('role','tabpanel');
 const weekTotals=draft.days.reduce((sum,entry,index)=>{
  if(isWorked(index)){
   sum.hours+=Number(entry.hours)||0;
   sum.lodge+=Number(entry.lodge)||0;
  }
  return sum;
 },{hours:0,lodge:0});
 const {label:weekRateLabel,rate:weekRate}=payRateInput('e.g. 25');
 const {fields:weekFields,update:updateWeek}=paySummary(weekRate);
 weekRate.oninput=()=>{sharedRate=weekRate.value;monthRate.value=sharedRate;updateWeek(weekTotals);updateMonth(monthTotals);};
 updateWeek(weekTotals);
 const weekDate=new Date(draft.week+'T12:00:00').toLocaleDateString('en-GB');
 weekPanel.append(
  node('p','Week commencing '+weekDate,'ws-tools-week'),
  weekRateLabel,weekFields,
  node('p','Assumes Lodge is paid to you and included in the CIS deduction. CIS is an advance towards your tax bill.','ws-photo-gallery-note')
 );

 // --- Monthly income / invoice panel ---
 const monthPanel=node('section',undefined,'ws-tools-tabpanel');
 monthPanel.setAttribute('role','tabpanel');
 const days=monthlyInvoiceDays();
 const now=new Date();
 const currentMonth=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
 const months=[...new Set([currentMonth,...days.map(day=>day.date.slice(0,7))])].sort().reverse();
 const monthLabel=node('label','Month'),month=node('select');
 const monthFormat=new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
 for(const value of months){
  const option=node('option',monthFormat.format(new Date(value+'-01T12:00:00Z')));
  option.value=value;month.append(option);
 }
 month.value=days.some(day=>day.date.startsWith(currentMonth))?currentMonth:(days.at(-1)?.date.slice(0,7)||currentMonth);
 monthLabel.append(month);
 const workerLabel=node('label','Worker'),worker=node('select');
 workerLabel.append(worker);
 const {label:monthRateLabel,rate:monthRate}=payRateInput('e.g. 22');
 const {fields:monthFields,update:updateMonth}=paySummary(monthRate);
 const summary=node('p',undefined,'ws-tools-week');
 summary.setAttribute('role','status');
 const sites=node('ul',undefined,'ws-monthly-sites');
 const deduction=node('p','Estimate uses the same 20% CIS deduction on work pay and Lodge as weekly Pay estimate.','ws-photo-gallery-note');
 let monthDays=[],monthTotals={hours:0,lodge:0};
 const renderMonth=()=>{
  const selected=monthDays.filter(day=>day.employee===worker.value);
  const periods=[];
  monthTotals={hours:0,lodge:0};
  let missingHours=0;
  for(const day of selected){
   const key=sitePairKey(day.site);
   const last=periods.at(-1);
   if(last?.key===key)last.end=day.date;
   else periods.push({key,start:day.date,end:day.date,site:day.site});
   if(day.hours===''){missingHours++;continue;}
   monthTotals.hours+=Number(day.hours);
   monthTotals.lodge+=day.lodge;
  }
  sites.replaceChildren();
  for(const {start,end,site} of periods){
   const dates=weekCommencingLabel(start)+(start===end?'':' – '+weekCommencingLabel(end));
   const name=[site.site,site.town,site.job&&'Job '+site.job].filter(Boolean).join(' · ');
   sites.append(node('li',dates+' · '+(name||'Site not entered')));
  }
  sites.hidden=!selected.length;
  monthRateLabel.hidden=monthFields.hidden=deduction.hidden=!selected.length||selected.length===missingHours;
  summary.textContent=selected.length
   ?selected.length+' recorded '+(selected.length===1?'day':'days')+
     (missingHours?' · '+missingHours+' without hours, excluded from totals.':'')
   :'No recorded workdays saved for this month.';
  updateMonth(monthTotals);
 };
 const selectMonth=()=>{
  const previous=worker.value;
  monthDays=days.filter(day=>day.date.startsWith(month.value));
  const names=[...new Set(monthDays.map(day=>day.employee))];
  worker.replaceChildren();
  for(const name of names){
   const option=node('option',name||'Unnamed worker');option.value=name;worker.append(option);
  }
  if(names.includes(previous))worker.value=previous;
  workerLabel.hidden=names.length===0;
  renderMonth();
 };
 month.onchange=selectMonth;
 worker.onchange=renderMonth;
 monthRate.oninput=()=>{sharedRate=monthRate.value;weekRate.value=sharedRate;updateMonth(monthTotals);updateWeek(weekTotals);};
 monthPanel.append(
  node('p','Experimental draft from timesheets saved on this device.','ws-tools-week'),
  monthLabel,workerLabel,summary,sites,monthRateLabel,monthFields,deduction
 );
 selectMonth();

 const setActiveTab=tab=>{
  const isWeek=tab==='week';
  weekTab.setAttribute('aria-selected',String(isWeek));
  weekTab.classList.toggle('is-active',isWeek);
  monthTab.setAttribute('aria-selected',String(!isWeek));
  monthTab.classList.toggle('is-active',!isWeek);
  weekPanel.hidden=!isWeek;
  monthPanel.hidden=isWeek;
 };
 weekTab.onclick=()=>setActiveTab('week');
 monthTab.onclick=()=>setActiveTab('month');
 setActiveTab(initialTab);

 dialog.append(head,tabs,weekPanel,monthPanel);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);
 window.wsShowDialog(dialog);
}
function payRateInput(placeholder){
 const label=node('label','Hourly rate (£)');
 const rate=node('input');
 rate.type='number';rate.inputMode='decimal';rate.min='0';rate.step='0.01';rate.placeholder=placeholder;
 label.append(rate);
 return {label,rate};
}
function paySummary(rate){
 const money=new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'});
 const fields=node('dl',undefined,'ws-pay-summary');
 const values={};
 for(const name of ['Worked hours','Work pay','Lodge','Gross total','CIS deduction (20%)','Estimated payment']){
  values[name]=node('dd');
  fields.append(node('dt',name),values[name]);
 }
 const update=(totals)=>{
  values['Worked hours'].textContent=Number(totals.hours.toFixed(2))+' h';
  values.Lodge.textContent=money.format(totals.lodge);
  const pay=totals.hours*rate.valueAsNumber;
  const valid=rate.validity.valid&&Number.isFinite(pay);
  const workPay=Math.round(pay*100)/100;
  values['Work pay'].textContent=valid?money.format(workPay):'—';
  const grossPence=Math.round((workPay+totals.lodge)*100);
  const cisPence=Math.round(grossPence*0.20);
  values['Gross total'].textContent=valid?money.format(grossPence/100):'—';
  values['CIS deduction (20%)'].textContent=valid?money.format(-cisPence/100):'—';
  values['Estimated payment'].textContent=valid?money.format((grossPence-cisPence)/100):'—';
 };
 return {fields,update};
}
function saveToolsWorkPhoto(data,name){
 const link=node('a');
 link.href=data;link.download=name;
 const bytes=Uint8Array.from(atob(data.split(',')[1]),char=>char.charCodeAt(0));
 const files=[new File([bytes],name,{type:'image/jpeg'})];
 const download=()=>{document.body.append(link);link.click();link.remove()};
 if(navigator.share&&navigator.canShare?.({files})){
  navigator.share({files}).catch(error=>{if(error.name!=='AbortError')download()});
 }else download();
}
async function openWorkPhotoGallery(index,period,fromTools=false){
 if(fromTools&&workPhotoImports)return toast('Please wait while your photos are prepared.');
 let dlg=document.getElementById('wsWorkPhotosDialog');if(!dlg){dlg=document.createElement('dialog');dlg.id='wsWorkPhotosDialog';document.body.append(dlg)}
 dlg.className='ws-photo-gallery-dialog';dlg.replaceChildren();
 const title=node('h3',fromTools?'Work photos':DAYS[index]+' · '+(period==='am'?'Before break':'After break'));
 title.id='wsWorkPhotosTitle';dlg.setAttribute('aria-labelledby',title.id);
 const close=node('button','×','ws-photo-gallery-close');close.type='button';close.setAttribute('aria-label','Close photos');close.onclick=()=>dlg.close();
 const head=node('div',undefined,'ws-photo-gallery-head');head.append(title,close);
 const week=draft.week;
 const filters=node('div',undefined,'ws-tools-photo-filters');
 const selects=[];
 if(fromTools){
  filters.append(node('p','Week commencing '+new Date(week+'T12:00:00').toLocaleDateString('en-GB'),'ws-tools-week'));
  for(const [label,options,selected] of [['Day',DAYS.map((name,day)=>[day,name]),index],
   ['Work period',[['am','Before break'],['pm','After break']],period]]){
   const field=node('label',label);
   const select=node('select');
   for(const [value,name] of options){
    const option=node('option',name);
    option.value=value;select.append(option);
   }
   select.value=selected;
   selects.push(select);field.append(select);filters.append(field);
  }
  selects.forEach((select,position)=>select.onchange=()=>{
   openWorkPhotoGallery(Number(selects[0].value),selects[1].value,true);
   dlg.querySelectorAll('select')[position]?.focus({preventScroll:true});
  });
 }
 const list=node('div',undefined,'ws-photo-gallery-list');
 const upload=node('input');upload.type='file';upload.accept='image/*';upload.multiple=true;upload.hidden=true;
 const camera=node('input');camera.type='file';camera.accept='image/*';camera.setAttribute('capture','environment');camera.hidden=true;
 const add=node('button','+ Add photos','ws-photo-gallery-add');add.type='button';add.onclick=()=>upload.click();
 const take=node('button','Take photo','ws-photo-gallery-add');take.type='button';take.onclick=()=>camera.click();
 const actions=node('div',undefined,'ws-photo-gallery-actions');actions.append(take,add);
 const note=node('p','Photos are saved on this device and attached separately when you choose to send them.','ws-photo-gallery-note');
 const draw=async()=>{
  const rows=await window.wsWorkPhotos.list(week,index,period);list.replaceChildren();
  for(const row of rows){const item=node('div',undefined,'ws-photo-gallery-item');const img=node('img');img.src=row.data;img.alt='Attached work photo';
   const remove=node('button','Remove');remove.type='button';remove.onclick=async()=>{if(!confirm('Remove this photograph?'))return;await window.wsWorkPhotos.remove(row.id);await draw()};
   item.append(img);
   if(fromTools){
    const savePhoto=node('button','Save photo','ws-tools-save-photo');savePhoto.type='button';
    savePhoto.onclick=()=>saveToolsWorkPhoto(row.data,'SPV-'+week+'-'+DAYS[index]+'-'+period+'-'+row.id+'.jpg');
    item.append(savePhoto);
   }
   item.append(remove);list.append(item)}
  if(!rows.length)list.append(node('p','No photos attached.','small'));take.disabled=add.disabled=rows.length>=3;
 };
 upload.onchange=camera.onchange=async event=>{
  take.disabled=add.disabled=true;
  selects.forEach(select=>select.disabled=true);
  try{
   await importWorkSlotPhotos(event.target,index,period==='am'?'amManual':'pmManual');
   await draw();
  }catch(e){toast(e.message)}
  finally{selects.forEach(select=>select.disabled=false)}
 };
 dlg.append(head);
 if(fromTools)dlg.append(filters);
 dlg.append(list,actions,note,upload,camera);
 if(!dlg.open)window.wsShowDialog(dlg);
 draw().catch(e=>toast(e.message));
}
function monthlyInvoiceDays(){
 const archive=readWeekArchive();
 // Prefer the persisted draft over its archive copy if the archive write failed.
 try{
  const saved=JSON.parse(localStorage.getItem(KEY)||'null');
  if(validWeek(saved?.week)&&Array.isArray(saved.days)&&saved.days.length===7)archive[saved.week]=saved;
 }catch{}
 const days=[];
 for(const week of Object.keys(archive).sort()){
  const saved=archive[week];
  if(!validWeek(week)||!Array.isArray(saved?.days)||saved.days.length!==7)continue;
  const sheet=removeOldPracticeSamples(normaliseDraft({...saved,week}));
  sheet.days.forEach((entry,index)=>{
   if(!isWorked(index,sheet))return;
   const customTimes=entry.start&&entry.finish&&(
    entry.start!=='07:00'||entry.finish!==templateFinish(index,sheet.weekTemplate)||sheet.weekTemplate==='blank'
   );
   // A copied site and template hours alone are insufficient to bill a day.
   const recorded=entry.hoursManual||customTimes||entry.notes.trim()||
    entry.amManual?.trim()||entry.pmManual?.trim()||entry.tasks.some(task=>task.text.trim());
   if(!recorded&&!(sheet.signature&&entry.job.trim()))return;
   const date=new Date(week+'T12:00:00Z');
   date.setUTCDate(date.getUTCDate()+index);
   days.push({date:date.toISOString().slice(0,10),employee:sheet.employee.trim(),
    site:locationOf(entry),hours:entry.hours,lodge:Number(entry.lodge)||0});
  });
 }
 return days;
}
$('toolsPayAndIncome')?.addEventListener('click',()=>openPayAndIncome('week'));
$('toolsWorkPhotos')?.addEventListener('click',()=>openWorkPhotoGallery(0,'am',true));
function captureFirstPageNotes(){const text=draft.days[0].notes.trim();if(text&&!draft.days[0].tasks.some(t=>sameTask(t.text,text))){draft.days[0].tasks.push({text:text.slice(0,350),period:'day'});draft.days[0].amManual=null;draft.days[0].pmManual=null;save();}}
$('photoContinue').onclick=()=>{
 if(processing)return toast('Please wait while the photo is prepared.');
 setMobileStep('details');
};
let finishingBasicDetails=false;
function finishBasicDetails(){
 if(finishingBasicDetails||processing||workPhotoImports||draftToolBusy)return toast('Please wait until the current action finishes.');
 const choice=$('hoursTemplate').value;
 finishingBasicDetails=true;
 $('detailsContinue').disabled=true;
 let preparationError=null;
 try{
  const hasTime=draft.days.some(d=>d.start||d.finish||d.break||d.hours);
  if(!hasTime&&choice!=='blank')applyTemplate(choice,false);
  else if(choice!==draft.weekTemplate){if(!applyTemplate(choice,true))return;}
  save();
 }catch(e){
  // Recovery: never trap someone on Start because preparing a default week
  // failed. The existing draft remains editable inside Timesheet.
  console.error('Timesheet preparation failed:',e);
  preparationError=e;
 }
 finally{finishingBasicDetails=false;$('detailsContinue').disabled=false;}
 captureFirstPageNotes();visibleSheetDay=0;renderDraft();setMobileStep('week');
 if(preparationError)toast('Timesheet opened. Check your hours: '+(preparationError.message||'Some settings need attention.'));
}
$('detailsContinue').onclick=finishBasicDetails;
$('detailsBack').onclick=()=>setMobileStep('photos');
$('backToPhotos').onclick=()=>setMobileStep('photos');
$('backToDetails').onclick=()=>setMobileStep('details');
$('reviewBack').onclick=()=>{document.body.dataset.mobileReview='false';setMobileStep('photos');};
const aboutDialog=$('aboutDialog');$('aboutOpen').onclick=()=>window.wsShowDialog(aboutDialog);$('aboutClose').onclick=$('aboutDone').onclick=()=>aboutDialog.close();aboutDialog.addEventListener('click',event=>{if(event.target===aboutDialog)aboutDialog.close()});
function renderSuggestions(){const box=$('suggestions');box.replaceChildren();suggestions.forEach((item,index)=>{const section=node('div',undefined,'suggestion'),check=node('input');check.type='checkbox';check.dataset.index=index;const label=node('label',undefined,'check-row');label.append(check,document.createTextNode('I personally did this work'));const text=node('textarea');text.value=item.description;text.maxLength=350;text.rows=2;text.setAttribute('aria-label','Suggested description '+(index+1));text.oninput=()=>item.description=text.value;const period=node('select');period.setAttribute('aria-label','Work period for suggestion '+(index+1));for(const [value,name] of [['day','All day — before and after break'],['am','Morning — I confirm'],['pm','Afternoon — I confirm']]){const option=node('option',name);option.value=value;period.append(option)}period.onchange=()=>item.period=period.value;section.append(label,text,period,node('p','Photo basis: '+item.evidence),node('p','Suggested task — the photo cannot establish who carried it out.'));box.append(section)});$('review').hidden=false;if(isPhone()){document.body.dataset.mobileReview='true';}}
$('analyse').onclick=async()=>{if(processing)return;const snapshot=context(),index=day,selected=photos[index].slice();if(selected.length&&!navigator.onLine)return toast('Photo analysis needs internet. Add photos directly to your timesheet to keep working offline.');if(!selected.length){const entered=draft.days[index].notes.trim();if(entered&&!draft.days[index].tasks.some(t=>sameTask(t.text,entered))){draft.days[index].tasks.push({text:entered.slice(0,350),period:'day'});draft.days[index].amManual=null;draft.days[index].pmManual=null;save();}renderDraft();setMobileStep('details');return;}invalidate();const token=generation;controller=new AbortController();const timer=setTimeout(()=>controller?.abort(),110000);$('analyse').disabled=true;$('analyse').textContent='Looking at your work…';showAnalysisStatus('Looking at your work photos… This may take a moment.');try{const response=await fetch('/api/photo-jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({trade:draft.trade,notes:draft.days[index].notes,images:selected.map(p=>p.data)}),signal:controller.signal});let data;try{data=await response.json()}catch{throw Error('Photo AI is not connected on this address. Deploy the complete app and configure the Gemini secret.')}if(token!==generation||snapshot!==context())return;if(!response.ok)throw Error(data.error||'Photo analysis is unavailable.');suggestions=dedupeTasks(Array.isArray(data.suggestions)?data.suggestions.slice(0,8).filter(s=>typeof s.description==='string'&&typeof s.evidence==='string').map(s=>({description:trim(s.description,350),evidence:trim(s.evidence,300),period:'day'})):[]).filter(s=>!draft.days[index].tasks.some(t=>sameTask(t.text,s.description)));reviewContext=snapshot;if(!suggestions.length){showAnalysisStatus(data.message||'No clear tasks for your trade were identified. Add a clearer photo or explain what you did.');return}renderSuggestions();$('reviewQuestions').textContent=Array.isArray(data.questions)?data.questions.filter(x=>typeof x==='string').slice(0,4).join(' '):'';$('analysisStatus').textContent='Suggestions ready. Confirm only the work you actually did.';$('review')?.scrollIntoView({behavior:'smooth',block:'start'})}catch(err){if(token===generation)showAnalysisStatus(err.name==='AbortError'?'Analysis stopped or timed out. Your photos are still here; try again.':err.message)}finally{clearTimeout(timer);if(token===generation){controller=null;$('analyse').disabled=false;$('analyse').textContent='Analyse photos · optional';$('analyse').hidden=!photos[day].length}}};
$('apply').onclick=()=>{if(reviewContext!==context())return toast('The photos or notes changed. Please analyse them again.');const chosen=Array.from($('suggestions').querySelectorAll('input[type=checkbox]:checked')).map(c=>suggestions[Number(c.dataset.index)]);if(!chosen.length)return toast('Tick a job only if you personally did it.');if(chosen.some(t=>!t.description.trim()))return toast('Each confirmed job needs a description.');if(draft.days[day].tasks.length+chosen.filter(item=>!draft.days[day].tasks.some(t=>sameTask(t.text,item.description))).length>4)return toast('Maximum 4 jobs per day. Remove or move a job before adding more.');let added=0;for(const item of chosen){if(draft.days[day].tasks.length>=4)break;const task={text:item.description.trim().slice(0,350),period:item.period};if(!draft.days[day].tasks.some(t=>sameTask(t.text,task.text))){draft.days[day].tasks.push(task);draft.days[day].amManual=null;draft.days[day].pmManual=null;added++}}save();renderDraft();invalidate();if(added)setMobileStep('details');toast(added?added+(added===1?' confirmed job added to ':' confirmed jobs added to ')+DAYS[day]+'.':'These jobs are already in this day, or the day has reached 4 jobs.')};
for(const key of ['start','finish'])$(key).oninput=()=>{updateDayTime(day,key,$(key).value);const d=draft.days[day];$('hoursResult').textContent=d.hours?d.hours+' net hours':'Complete valid times to calculate hours';save();renderDraft()};
// Signature must be drawn by the actual foreman; never generate one automatically.
const signatureDialog=$('signatureDialog');
function openSignatureDialog(){if(guardLockedWeek())return;if(!signatureDialog.open)window.wsShowDialog(signatureDialog);}
$('openSignature').onclick=openSignatureDialog;
$('closeSignature').onclick=()=>signatureDialog.close();
signatureDialog.addEventListener('click',event=>{if(event.target===signatureDialog)signatureDialog.close()});
function refreshSignatureStatus(){const el=$('signatureStatus');if(el)el.textContent=draft.signature?'✓ Signed':'Tap to sign';refreshWeekTotalCheck();}
const signCanvas=$('foremanSignature');
if(signCanvas){
  const context2d=signCanvas.getContext('2d');context2d.strokeStyle='#162d4b';context2d.lineWidth=3.2;context2d.lineCap='round';context2d.lineJoin='round';
  let activePointer=null,moved=false;
  function point(event){const rect=signCanvas.getBoundingClientRect();return {x:(event.clientX-rect.left)*signCanvas.width/rect.width,y:(event.clientY-rect.top)*signCanvas.height/rect.height}}
  signCanvas.addEventListener('pointerdown',event=>{
    if(activePointer!==null)return;event.preventDefault();activePointer=event.pointerId;
    signCanvas.setPointerCapture(event.pointerId);const p=point(event);context2d.beginPath();context2d.moveTo(p.x,p.y);context2d.lineTo(p.x+.1,p.y+.1);context2d.stroke();moved=true;
  });
  signCanvas.addEventListener('pointermove',event=>{
    if(activePointer!==event.pointerId)return;const p=point(event);context2d.lineTo(p.x,p.y);context2d.stroke();moved=true;
  });
  function endSignature(event){if(activePointer!==event.pointerId)return;activePointer=null;/* Save on Done, not on pointerup: avoids blocking the first iPhone tap. */}
  signCanvas.addEventListener('pointerup',endSignature);signCanvas.addEventListener('pointercancel',endSignature);
  // Complete on the first tap, even if touch pointerup has not fired yet.
  $('doneSignature').addEventListener('click',event=>{
    event.preventDefault();
    if(activePointer!==null){
      try{signCanvas.releasePointerCapture(activePointer)}catch{}
      activePointer=null;
    }
    // Close synchronously first; expensive image encoding and sheet redraw
    // must not block the first touch on iOS Safari.
    signatureDialog.close();
    if(moved){
      draft.signature=signCanvas.toDataURL('image/png');
      save();
      refreshSignatureStatus();
    }
    requestAnimationFrame(()=>{renderMainSheet();if(draft.signature)requestAnimationFrame(()=>window.wsRevealAction?.('previewPDF'));});
  });
  $('clearForemanSignature').onclick=()=>{context2d.clearRect(0,0,signCanvas.width,signCanvas.height);draft.signature=null;moved=false;save();renderMainSheet();refreshSignatureStatus();};
  function restoreSignature(){
    context2d.clearRect(0,0,signCanvas.width,signCanvas.height);
    moved=false;
    if(!draft.signature){refreshSignatureStatus();return;}
    const week=draft.week,signature=draft.signature,img=new Image();
    const stillCurrent=()=>draft.week===week&&draft.signature===signature;
    const discard=()=>{
      if(!stillCurrent())return;
      context2d.clearRect(0,0,signCanvas.width,signCanvas.height);
      draft.signature=null;save();refreshSignatureStatus();
    };
    img.onload=()=>{
      if(!stillCurrent()||moved)return;
      context2d.drawImage(img,0,0,signCanvas.width,signCanvas.height);
      const pixels=context2d.getImageData(0,0,signCanvas.width,signCanvas.height).data;
      let ink=0;
      for(let i=3;i<pixels.length;i+=4){if(pixels[i]>40&&++ink>15)break;}
      if(ink<=15)discard();
      else refreshSignatureStatus();
    };
    img.onerror=discard;
    img.src=signature;
  }
  window.spvRestoreSignature=restoreSignature;restoreSignature();refreshSignatureStatus();
}
$('applyHoursTemplate').onclick=()=>applyTemplate($('hoursTemplate').value);
$('hoursTemplate').onchange=()=>{const next=$('hoursTemplate').value;if(next===draft.weekTemplate)return;if(guardLockedWeek()){$('hoursTemplate').value=draft.weekTemplate;return;}const ok=applyTemplate(next,draft.days.some(d=>d.start||d.finish||d.hours));if(!ok)$('hoursTemplate').value=draft.weekTemplate;};
$('foreman').oninput=()=>{if(guardLockedWeek()){$('foreman').value=draft.foreman||'';return;}draft.foreman=$('foreman').value.trim().slice(0,80);save()};

$('calculate').onclick=()=>{const d=draft.days[day];if(!calculateDay(d))return toast('Enter valid start, finish and unpaid break minutes.');$('hoursResult').textContent=d.hours+' net hours';save();renderDraft()};
// Main sheet editor uses the same draft and field model as PDF preview.
const JOB_LIBRARY = {"Doors, frames & ironmongery":["Fitted door frames.","Fitted doors and ironmongery.","Fitted door handles, locks and hinges.","Adjusted doors and checked operation.","Fitted Enviro doors."],"TAGES wall system & timber bulkheads":["Set out and level TAGES wall uprights.","Install metal pans between TAGES uprights.","Fix TAGES uprights to wall.","Insert and align support bulkhead arms in TAGES uprights.","Check TAGES wall layout and alignment.","Install timber bulkhead framing above refrigeration units.","Fix laminated boards to timber bulkhead frames."],"Shopfronts & bulkheads":["Fixed framing to the shopfront.","Fixed plywood to the shopfront.","Fixed postforms to the shopfront.","Removed existing bulkheads.","Installed new bulkhead framing.","Fixed laminated boards to the bulkhead.","Completed bulkhead finishing works.","Removed pelmets."],"Boards, panels & ceilings":["Fixed plywood panels.","Removed existing plywood panels.","Replaced damaged plywood panels.","Fixed cement boards.","Fixed laminated boards.","Installed ceiling tiles.","Removed damaged ceiling tiles.","Fixed boards to wall framing.","Fixed TAGES wall uprights and metal pans."],"Trims, protection & stainless steel":["Installed skirting boards.","Installed bumper rails.","Fitted plastic angle trims.","Applied silicone sealant to joints.","Installed corner protection.","Fixed stainless steel panels."],"Snagging, cleaning & travel":["Completed snagging and adjustments.","Cleaned and tidied the work area.","Travelled between sites."],"General site works":["Installed partition framing.","Fixed plasterboard to partition framing.","Prepared work areas and materials.","Installed fixtures and fittings.","Carried out shop refit works."],"Kitchen units, cupboards & enclosures":["Fitted kitchen cupboards.","Fitted kitchen worktops.","Fitted kitchen sinks.","Fitted cupboard panels and doors.","Installed the electrical cupboard enclosure.","Fitted plastic splashbacks.","Fitted toilet cupboards."],"Tiling":["Laid tiles."],"Continuing work":["Continued with the morning’s work.","Continued with the previous day’s work."]};
const WORK_LIBRARY_KEY='spv-photo-custom-work-v1';
const WORK_HIDDEN_KEY='spv-photo-hidden-work-v1';
const hiddenWorkPhrases=new Set();
try{const stored=JSON.parse(localStorage.getItem(WORK_HIDDEN_KEY)||'[]');if(Array.isArray(stored))stored.filter(v=>typeof v==='string').slice(-250).forEach(v=>hiddenWorkPhrases.add(v));}catch{}
function setWorkHidden(value,hidden){const key=String(value||'').trim().toLocaleLowerCase();if(!key)return;
 if(hidden)hiddenWorkPhrases.add(key);else hiddenWorkPhrases.delete(key);
 try{localStorage.setItem(WORK_HIDDEN_KEY,JSON.stringify([...hiddenWorkPhrases].slice(-250)))}catch{}
}
let customWorkPhrases=[];
try{const stored=JSON.parse(localStorage.getItem(WORK_LIBRARY_KEY)||'[]');if(Array.isArray(stored))customWorkPhrases=stored.filter(x=>typeof x==='string').map(x=>x.trim().slice(0,350)).filter(Boolean).slice(0,100)}catch{}
function saveCustomWorkList(){try{localStorage.setItem(WORK_LIBRARY_KEY,JSON.stringify(customWorkPhrases));return true}catch{toast('Could not save work list on this device. Check available storage.');return false}}
function ensureWorkInMyList(value){
 const phrase=String(value||'').trim().slice(0,350);
 if(!phrase)return false;
 if(customWorkPhrases.some(item=>item.toLocaleLowerCase()===phrase.toLocaleLowerCase())){setWorkHidden(phrase,false);return true;}
 if(customWorkPhrases.length>=100){toast('My Job List is full (100 jobs). Delete an old one before adding a new job.');return false;}
 customWorkPhrases.unshift(phrase);
 if(!saveCustomWorkList()){customWorkPhrases.shift();return false;}
 setWorkHidden(phrase,false);
 return true;
}
function forgetRecentWork(value){
 const data=recentFields();if(!Array.isArray(data.work))return;
 data.work=data.work.filter(item=>item.toLocaleLowerCase()!==value.toLocaleLowerCase());
 try{localStorage.setItem(RECENT_FIELDS_KEY,JSON.stringify(data))}catch{}
}
const JOB_PHRASES = [
 'Travelling home – Tools down, time to go home, bab! Thank you, bye! 🚗',
 'Travel home – loaded the tools, packed up and headed home. 🚗',
 ...Object.values(JOB_LIBRARY).flat()];
// One-time merge of earlier custom descriptions that were entered using the
// picker before it shared My Job List. Do not import built-in suggestions.
try{const migrationKey='spv-work-list-merged-v54';if(localStorage.getItem(migrationKey)!=='1'){
 const builtIn=new Set([...BUILTIN_WORK,...JOB_PHRASES,...FOLLOW_ON_GROUPS.flatMap(group=>group.items)].map(v=>v.trim().toLocaleLowerCase()));
 const old=recentFields().work;let changed=false,full=false;
 if(Array.isArray(old))for(const raw of old){const phrase=String(raw||'').trim().slice(0,350),key=phrase.toLocaleLowerCase();
   if(!phrase||builtIn.has(key)||key.startsWith('continued ')||customWorkPhrases.some(v=>v.toLocaleLowerCase()===key))continue;
   if(customWorkPhrases.length>=100){full=true;break;}
   customWorkPhrases.push(phrase);changed=true;
 }
 if((!changed||saveCustomWorkList())&&!full)localStorage.setItem(migrationKey,'1');
}}catch{}
function isExpectedWorkDay(i){return isWorked(i);}

function smartJobPicker(wrap,control,onChange){
  const choices=node('div',undefined,'job-pick-list');choices.hidden=true;wrap.append(choices);
  function update(){
    const text=control.value.trim().toLowerCase();
    choices.replaceChildren();
    if(text.length<2){choices.hidden=true;return}
    const matches=[...customWorkPhrases,...JOB_PHRASES].filter((p,i,a)=>a.findIndex(q=>q.toLowerCase()===p.toLowerCase())===i && !hiddenWorkPhrases.has(p.toLocaleLowerCase()) && p.toLowerCase().includes(text)).slice(0,7);
    if(!matches.length){choices.hidden=true;return}
    for(const phrase of matches){const b=node('button',phrase,'job-pick-item');b.type='button';b.setAttribute('aria-label','Use description '+phrase);
      // pointerdown happens before textarea blur/change, so the choice is not lost in a rerender.
      b.addEventListener('pointerdown',e=>{e.preventDefault();control.value=phrase;onChange(phrase);save();renderDraft();});
      b.addEventListener('click',()=>{control.value=phrase;onChange(phrase);save();renderDraft();});
      choices.append(b);
    }
    choices.hidden=false;
  }
  control.addEventListener('input',update);
  control.addEventListener('focus',update);
  control.addEventListener('blur',()=>setTimeout(()=>{choices.hidden=true},120));
}
const HALF_HOUR_TIMES=Array.from({length:48},(_,i)=>String(Math.floor(i/2)).padStart(2,'0')+':'+(i%2?'30':'00'));
const HALF_HOUR_HOURS=Array.from({length:47},(_,i)=>String(i/2));
function openManualHoursDialog(index){
 const d=draft.days[index];
 let dialog=$('wsManualHoursDialog');
 if(!dialog){dialog=node('dialog',undefined,'ws-field-picker ws-manual-hours-dialog');dialog.id='wsManualHoursDialog';document.body.append(dialog);}
 dialog.replaceChildren(node('h3',DAYS[index]+' · Net hours'));
 const explanation=node('p','Enter net working hours after the 60-minute break. Use a decimal point, e.g. 9.25.','ws-picker-subtitle');
 const label=node('label','Hours'),input=node('input');input.type='text';input.inputMode='decimal';input.autocomplete='off';input.value=d.hours;
 input.setAttribute('aria-label',DAYS[index]+' manual net hours');label.append(input);
 const actions=node('div',undefined,'spv-options-dialog-actions');
 const cancel=node('button','Cancel','button secondary');cancel.type='button';cancel.onclick=()=>dialog.close();
 const done=node('button','Save hours','button primary');done.type='button';
 const apply=()=>{
  const value=input.value.trim().replace(',','.');
  if(!validManualHours(value)){toast('Enter hours from 0 to 23, using up to 2 decimal places.');input.focus();return;}
  d.hours=String(Number(value));d.hoursManual=true;
  dialog.close();save();renderDraft();
 };
 done.onclick=apply;input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();apply();}});
 actions.append(cancel,done);dialog.append(explanation,label,actions);window.wsShowDialog(dialog);
}
function oldSchoolHoursChoice(parent,index){
 const d=draft.days[index];
 const values=[...new Set([...HALF_HOUR_HOURS,d.hours])].filter(value=>value!=='').sort((a,b)=>Number(a)-Number(b));
 const trigger=compactChoice(parent,DAYS[index]+' net hours',d.hours,d.hours||'—',choice=>{
  if(guardLockedWeek())return;
  if(choice==='__manual__'){openManualHoursDialog(index);return;}
  if(choice==='__auto__')calculateDay(d);
  else{d.hours=choice;d.hoursManual=true;}
  save();renderDraft();
 },[['__auto__','Recalculate'],...values.map(value=>[value,value]),['__manual__','Manual…']],d.hours||'__auto__');
 trigger.dataset.timeField='hours';
 trigger.classList.toggle('ws-hours-manual',Boolean(d.hoursManual));
}

function timeChoice(parent,label,value,onChange,defaultTime){
 const values=[...HALF_HOUR_TIMES];
 // Keep times from older drafts that fall between half-hour options.
 if(value&&!values.includes(value)){values.push(value);values.sort();}
 return compactChoice(parent,label,value,value||'—',time=>{
  if(guardLockedWeek()||time===value)return;
  onChange(time);
  save();
 },values.map(time=>[time,time]),value||defaultTime,label);
}

function compactChoice(parent,label,value,display,onChange,choices,initial,caption){
 const wrap=node('div',undefined,'preview-field');
 const trigger=node('button',display,'ws-time-trigger');
 trigger.type='button';
 trigger.setAttribute('aria-label',label+', '+display);
 trigger.setAttribute('aria-haspopup','dialog');
 if(caption)wrap.append(node('span',caption,'preview-field-label'));
 wrap.append(trigger);
 parent.append(wrap);
 trigger.onclick=()=>openCompactChoice(trigger,label,value,onChange,choices,initial);
 return trigger;
}

function openCompactChoice(trigger,label,value,onChange,choices,initial){
 if(guardLockedWeek())return;
 const dialog=node('dialog',undefined,'ws-time-wheel');
 dialog.setAttribute('aria-label',label);
 const wheel=node('div',undefined,'ws-time-wheel-scroll');
 wheel.tabIndex=0;
 wheel.setAttribute('autofocus','');
 wheel.setAttribute('role','listbox');
 wheel.setAttribute('aria-label',label);
 const short=choices.length<=5;
 dialog.classList.toggle('ws-choice-short',short);
 dialog.classList.toggle('ws-choice-text',short);
 const options=choices.map(([key,text],index)=>{
  const option=node('div',text,'ws-time-wheel-option');
  option.id='ws-time-option-'+index;
  option.setAttribute('role','option');
  option.setAttribute('aria-selected',String(key===value));
  option.onclick=()=>choose(key);
  return option;
 });
 wheel.append(...options);
 dialog.append(wheel);
 document.body.append(dialog);
 const initialIndex=Math.max(0,choices.findIndex(([key])=>key===initial));
 const step=short?42:34;
 let centeredIndex=-1;
 function highlight(index){
  if(index===centeredIndex)return;
  options[centeredIndex]?.classList.remove('is-centered');
  centeredIndex=index;
  options[index].classList.add('is-centered');
  wheel.setAttribute('aria-activedescendant',options[index].id);
 }
 function choose(key){
  dialog.close();
  onChange(key);
 }
 function scrollHighlight(){
  if(!short)highlight(Math.min(choices.length-1,Math.max(0,Math.round(wheel.scrollTop/step))));
 }
 function moveTo(index){
  if(short){
   const top=index*step;
   wheel.scrollTop=Math.max(top+step-wheel.clientHeight,Math.min(top,wheel.scrollTop));
  }else wheel.scrollTop=index*step;
  highlight(index);
 }
 function position(index){
  const viewport=window.visualViewport;
  const x=viewport?.offsetLeft||0,y=viewport?.offsetTop||0;
  const width=viewport?.width||document.documentElement.clientWidth;
  const height=viewport?.height||window.innerHeight;
  const anchor=trigger.getBoundingClientRect(),gap=7,edge=8;
  const below=y+height-edge-anchor.bottom-gap;
  const above=anchor.top-gap-y-edge;
  const fullHeight=(short?choices.length:5)*step+2;
  const placeBelow=below>=fullHeight||below>=above;
  const space=placeBelow?below:above;
  const rows=short?Math.max(1,Math.min(choices.length,Math.floor((space-2)/step))):space>=174?5:space>=106?3:1;
  dialog.style.setProperty('--wheel-row',step+'px');
  dialog.style.setProperty('--wheel-rows',rows);
  const bounds=dialog.getBoundingClientRect();
  dialog.style.left=Math.max(x+edge,Math.min(anchor.left+(anchor.width-bounds.width)/2,x+width-edge-bounds.width))+'px';
  dialog.style.top=(placeBelow?anchor.bottom+gap:anchor.top-gap-bounds.height)+'px';
  moveTo(index);
 }
 const reposition=()=>position(centeredIndex);
 wheel.addEventListener('scroll',scrollHighlight,{passive:true});
 wheel.addEventListener('keydown',event=>{
  if(event.key==='Enter'||event.key===' '){
   event.preventDefault();
   choose(choices[centeredIndex][0]);
   return;
  }
  const indices={ArrowUp:centeredIndex-1,ArrowDown:centeredIndex+1,Home:0,End:choices.length-1};
  if(!Object.hasOwn(indices,event.key))return;
  event.preventDefault();
  moveTo(Math.min(choices.length-1,Math.max(0,indices[event.key])));
 });
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
 dialog.addEventListener('close',()=>{
  window.removeEventListener('resize',reposition);
  window.visualViewport?.removeEventListener('resize',reposition);
  window.visualViewport?.removeEventListener('scroll',reposition);
  dialog.remove();
 });
 window.wsShowDialog(dialog);
 position(initialIndex);
 window.addEventListener('resize',reposition);
 window.visualViewport?.addEventListener('resize',reposition);
 window.visualViewport?.addEventListener('scroll',reposition);
}
function lodgeChoice(parent,d){
 const current=String(d.lodge||'');
 const options=[['','None'],['50','£50'],['60','£60']];
 const preset=options.some(([key])=>key===current);
 options.push(['__manual__',preset?'Enter manually…':'Edit £'+current]);
 const apply=value=>{
  if(guardLockedWeek())return;
  d.lodge=value;d.lodgeAuto=false;save();renderDraft();
 };
 const trigger=compactChoice(parent,'Lodge amount',preset?current:'__manual__',current?'£'+current:singleDayView?'None':'—',choice=>{
  if(guardLockedWeek())return;
  if(choice==='__manual__')openManualLodgeDialog(current,apply);
  else apply(choice);
 },options,preset?current:'__manual__','Lodge (£)');
 trigger.classList.add('ws-lodge-trigger');
}

function openManualLodgeDialog(current,apply){
 const dialog=node('dialog',undefined,'ws-field-picker ws-manual-hours-dialog');
 dialog.setAttribute('aria-label','Lodge amount');
 const form=node('form');
 const label=node('label','Enter amount (£)'),input=node('input');
 input.type='number';input.min='0';input.max='10000';input.step='.01';input.value=current;
 label.append(input);
 const actions=node('div',undefined,'spv-options-dialog-actions');
 const cancel=node('button','Cancel','button secondary');cancel.type='button';cancel.onclick=()=>dialog.close();
 const done=node('button','Save amount','button primary');done.type='submit';
 form.onsubmit=event=>{event.preventDefault();dialog.close();apply(input.value);};
 actions.append(cancel,done);form.append(label,actions);dialog.append(form);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);window.wsShowDialog(dialog);
}
function previewField(parent,label,value,onChange,options={}){
  const wrap=node('label',undefined,'preview-field'+(!String(value??'').trim()&&options.required?' preview-missing':''));
  const heading=node('span',label,'preview-field-label');wrap.append(heading);
  const control=node(options.multiline?'textarea':'input');
  if(!options.multiline)control.type=options.type||'text';
  control.value=value??'';control.placeholder=options.placeholder||'Tap to fill in';
  control.setAttribute('aria-label',label);
  if(options.multiline){control.rows=3;control.maxLength=350}
  const pickerField=options.pickerField;
  if(pickerField){
    control.readOnly=true;control.classList.add('ws-choice-field');
    control.placeholder=options.multiline?'Tap to choose work':'Tap to choose or enter';
    control.setAttribute('aria-haspopup','dialog');
    const openPicker=()=>openFieldPicker(options.dayIndex,pickerField,label);
    control.addEventListener('click',openPicker);
    control.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openPicker()}});
  }else{
    control.addEventListener('change',()=>{if(options.dayIndex>=5&&control.value.trim())extendWeekOnWork(options.dayIndex);onChange(control.value);save();renderDraft();});
  }
  wrap.append(control);parent.append(wrap);
  if(options.workDescription&&!pickerField)smartJobPicker(wrap,control,onChange);
  return control;
}
function copyYesterdayWork(index){
 if(guardLockedWeek())return;
 if(index<1||index>6)return;
 const previous=draft.days[index-1],current=draft.days[index];
 if(!isWorked(index)||!isWorked(index-1))return;
 const before=premiumDescription(previous,'am'),after=premiumDescription(previous,'pm');
 if(!before.trim()&&!after.trim())return toast('No work descriptions for yesterday.');
 const currentBefore=premiumDescription(current,'am'),currentAfter=premiumDescription(current,'pm');
 if((currentBefore.trim()||currentAfter.trim())&&(currentBefore!==before||currentAfter!==after)&&!confirm('Replace '+DAYS[index]+"’s work descriptions with "+DAYS[index-1]+"’s? Hours and job site stay unchanged."))return;
 current.amManual=previous.amManual;current.pmManual=previous.pmManual;
 current.amManualEntries=storedWorkEntries(previous,'amManual');current.pmManualEntries=storedWorkEntries(previous,'pmManual');
 current.tasks=previous.tasks.map(task=>({...task}));
 save();renderDraft();toast('Work descriptions copied from '+DAYS[index-1]+'. Check they match today’s work.');
}
function copyFullDay(index){
 if(guardLockedWeek())return;
 if(index<1||index>6)return;
 const previous=draft.days[index-1],current=draft.days[index];
 if(!isWorked(index)||!isWorked(index-1))return;
 const hasExisting=Boolean(premiumDescription(current,'am').trim()||premiumDescription(current,'pm').trim()||current.job||current.site);
 if(hasExisting&&!confirm('Copy full day from '+DAYS[index-1]+' to '+DAYS[index]+'? Hours, lodge, job site and work descriptions will be replaced. Photos stay unchanged.'))return;
 current.start=previous.start;current.finish=previous.finish;current.break=previous.break;
 current.hours=previous.hours;current.hoursManual=previous.hoursManual;
 current.lodge=previous.lodge;current.lodgeAuto=false;
 if(previous.job&&previous.town){
  current.siteAnchor=true;
  current.siteBase=locationOf(previous);
  current.site=previous.site||'';
  current.siteManual=Boolean(previous.site);
 }
 current.amManual=previous.amManual;current.pmManual=previous.pmManual;
 current.amManualEntries=storedWorkEntries(previous,'amManual');
 current.pmManualEntries=storedWorkEntries(previous,'pmManual');
 current.tasks=previous.tasks.map(task=>({...task}));
 cascadeLocations();save();renderDraft();
 toast('Full day copied from '+DAYS[index-1]+'. Check times and work match today.');
}
const sheetColumns=['Day','Start','Finish','Hours','Lodge','Site','Before break','After break'];
let singleDayView=!window.matchMedia('(min-width:1024px)').matches, visibleSheetDay=-1, weekGridScroll={left:0,top:0};
function lastSheetWorkday(){for(let i=DAYS.length-1;i>=0;i--)if(isExpectedWorkDay(i))return i;return 6;}
function sheetDayIssues(){return new Set(getMissingDetails().filter(item=>item.kind==='day').map(item=>item.day));}
function changeVisibleSheetDay(index,focus=''){
 if(!Number.isInteger(index)||index<0||index>=DAYS.length)return;
 visibleSheetDay=index;
 window.wsResetViewZoom?.();
 renderMainSheet();
 requestAnimationFrame(()=>{
  const top=document.querySelector('#sheetMainBody .ws-sheet-view-controls');
  if(!top)return;
  const header=document.querySelector('header')?.getBoundingClientRect().bottom||0;
  const destination=Math.max(0,window.scrollY+top.getBoundingClientRect().top-header-10);
  window.scrollTo({top:destination,behavior:'instant'});
  const target=focus?document.querySelector(focus):null;
  target?.focus({preventScroll:true});
 });
}
// Keep the Full week heading and view controls below the fixed header.
function scrollFullWeekToOverviewTop(){
 if(!window.matchMedia('(max-width:1023px)').matches)return;
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  const overview=document.querySelector('body[data-page="week"] #sheetMainBody .ws-pdf-week-view');
  if(!overview)return;
  const headerBottom=document.querySelector('header')?.getBoundingClientRect().bottom||0;
  const top=Math.max(0,window.scrollY+overview.getBoundingClientRect().top-headerBottom-13);
  window.scrollTo({top,behavior:'instant'});
 }));
}
function renderSheetViewControls(){
 const controls=node('div',undefined,'ws-sheet-view-controls');
 const mode=node('div',undefined,'ws-sheet-view-mode');
 for(const [label,value] of [['One day',true],['Full week',false]]){
  const button=node('button',label);
  button.type='button';
  button.setAttribute('aria-pressed',String(value===singleDayView));
  button.onclick=()=>{
   if(singleDayView===value){if(!value)scrollFullWeekToOverviewTop();return;}
   singleDayView=value;
   window.wsResetViewZoom?.();
   renderMainSheet();
   document.querySelector('.ws-sheet-view-mode [aria-pressed="true"]')?.focus({preventScroll:true});
   if(!value)scrollFullWeekToOverviewTop();
  };
  mode.append(button);
 }
 controls.append(mode);
 if(!singleDayView)return controls;
 const issues=sheetDayIssues();
 const strip=node('nav',undefined,'ws-sheet-week-strip');
 strip.setAttribute('aria-label','Select day of this timesheet');
 DAYS.forEach((name,index)=>{
  const off=!isExpectedWorkDay(index),incomplete=issues.has(index);
  const button=node('button',undefined,'ws-test-day-tab '+(off?'ws-test-day-off':incomplete?'ws-test-day-missing':'ws-test-day-complete'));
  button.type='button';button.setAttribute('aria-pressed',String(visibleSheetDay===index));
  button.setAttribute('aria-label',name+' '+dateLabel(index)+': '+(off?'Day off':incomplete?'Needs details':'Complete'));
  // Derive dates from the existing Monday picker, including month boundaries.
  button.append(node('span',name.slice(0,3),'ws-test-day-name'),node('span',dateLabel(index).match(/\d+/)?.[0]||String(index+1),'ws-test-day-date'),node('span','', 'ws-test-day-dot'));
  button.onclick=()=>changeVisibleSheetDay(index,'.ws-test-day-tab[aria-pressed="true"]');
  strip.append(button);
 });
 controls.append(strip);
 const navigator=node('div',undefined,'ws-sheet-day-navigation');
 const select=node('select');
 select.setAttribute('aria-label','Choose timesheet day');
 DAYS.forEach((name,index)=>{
  const status=!isExpectedWorkDay(index)?' · Day off':issues.has(index)?' · Needs details':'';
  const option=node('option',name+' · '+dateLabel(index)+status);
  option.value=index;
  select.append(option);
 });
 select.value=visibleSheetDay;
 select.onchange=()=>changeVisibleSheetDay(Number(select.value),'.ws-sheet-day-picker select');

 const dayPicker=node('div',undefined,'ws-sheet-day-picker');
 const caption=node('span',visibleSheetDay<0?'Choose a day':DAYS[visibleSheetDay]+' · '+dateLabel(visibleSheetDay));
 caption.setAttribute('aria-hidden','true');
 dayPicker.append(caption,select);

 const back=node('button','Back');
 back.type='button';
 back.setAttribute('aria-label','Back to previous day');
 back.disabled=visibleSheetDay<=0;
 back.onclick=()=>changeVisibleSheetDay(visibleSheetDay-1,'.ws-sheet-day-navigation button:first-child');

 const next=node('button','Next');
 next.type='button';
 next.setAttribute('aria-label','Next day');
 next.disabled=visibleSheetDay===DAYS.length-1;
 next.onclick=()=>changeVisibleSheetDay(visibleSheetDay+1,'.ws-sheet-day-navigation button:last-child');

 navigator.append(back,dayPicker,next);
 controls.append(navigator);
 return controls;
}
function makeSheetQuickActions(index){
 if(isWeekLocked(draft.week))return null;
 const actions=node('div',undefined,'ws-test-quick-actions');
 if(index>=0&&isWorked(index)&&readDefaultShift()){
  const defaultsBtn=node('button','Apply defaults','ws-test-quick-button ws-quick-defaults');
  defaultsBtn.type='button';
  defaultsBtn.title='Fill this day with your saved default hours, break and lodge.';
  defaultsBtn.onclick=()=>applyDefaultShiftToDay(index);
  actions.append(defaultsBtn);
 }
 if(index>0&&isWorked(index)){
  const prior=draft.days[index-1];
  if(isWorked(index-1)){
   const fullBtn=node('button','Copy full day','ws-test-quick-button ws-quick-full-day');
   fullBtn.type='button';
   fullBtn.title='Copy hours, lodge, site and work descriptions from '+DAYS[index-1]+'.';
   fullBtn.onclick=()=>copyFullDay(index);
   actions.append(fullBtn);
  }
  if(prior.job&&prior.town){
   const same=['job','site','town'].every(key=>(prior[key]||'')===(draft.days[index][key]||''));
   if(!same){
    const siteButton=node('button','Use yesterday’s site','ws-test-quick-button');siteButton.type='button';
    siteButton.title='Copy the previous site; hours and work descriptions stay unchanged.';
    siteButton.onclick=()=>{
     if(guardLockedWeek())return;
     const current=draft.days[index];
     if((current.job||current.town)&&!confirm('Use '+DAYS[index-1]+'’s job site for '+DAYS[index]+'? This can also update following days that inherit the site.'))return;
     applyLinkedLocation(index,locationOf(prior));
    };actions.append(siteButton);
   }
  }
  if(isWorked(index-1)&&(premiumDescription(prior,'am').trim()||premiumDescription(prior,'pm').trim())){
   const work=node('button','Copy yesterday’s work','ws-test-quick-button');work.type='button';
   work.title='Copy descriptions only. Photos, hours and site stay unchanged.';
   work.onclick=()=>copyYesterdayWork(index);actions.append(work);
  }
 }
 if(!actions.childElementCount)return null;
 actions.prepend(node('strong','Quick fill','ws-test-quick-title'));
 return actions;
}
function standardDailyLodgeAmount(){
 const saved=readDefaultShift()?.lodge;
 return saved&&/^\d{1,5}(\.\d{1,2})?$/.test(saved)&&Number(saved)>0?saved:'50';
}
function standardLodgeDayIndexes(){
 const allSeven=draft.days.every((_,i)=>isWorked(i));
 const nights=draft.days.map((_,i)=>i).filter(i=>{
  if(!isWorked(i))return false;
  return i<6?isWorked(i+1):allSeven;
 });
 return nights.length?nights:draft.days.map((_,i)=>i).filter(i=>isWorked(i));
}
function formatLodgeLabel(amount){
 const n=Number(amount);
 return '£'+(Number.isInteger(n)?String(n):n.toFixed(2));
}
function openQuickLodgeDialog(){
 if(guardLockedWeek())return;
 const existing=document.getElementById('quickLodgeDialog');
 if(existing)existing.remove();
 const defaultAmount=standardDailyLodgeAmount();
 const dialog=node('dialog',undefined,'spv-options-dialog ws-quick-lodge-dialog');
 dialog.id='quickLodgeDialog';
 dialog.setAttribute('aria-label','Apply daily lodge');
 const head=node('div',undefined,'recent-site-header');
 const close=node('button','×');close.type='button';close.setAttribute('aria-label','Close lodge picker');close.onclick=()=>dialog.close();
 head.append(node('h2','Apply daily lodge'),close);
 const amountLabel=node('label','Daily lodge (£)','spv-options-label');
 const amountInput=node('input');
 amountInput.type='number';amountInput.min='0';amountInput.max='10000';amountInput.step='0.01';amountInput.inputMode='decimal';
 amountInput.value=defaultAmount;
 amountLabel.append(amountInput);
 const presets=node('div',undefined,'ws-lodge-presets');
 for(const preset of [...new Set([defaultAmount,'50','60'])]){
  const btn=node('button',formatLodgeLabel(preset),'button secondary ws-lodge-preset-btn');
  btn.type='button';
  btn.onclick=()=>{amountInput.value=preset;syncPresets();};
  btn.dataset.amount=preset;
  presets.append(btn);
 }
 const syncPresets=()=>{
  const val=amountInput.value.trim();
  presets.querySelectorAll('button').forEach(b=>b.classList.toggle('is-active',b.dataset.amount===val));
 };
 amountInput.oninput=syncPresets;
 syncPresets();

 const dayList=node('div',undefined,'ws-lodge-day-list');
 const checkboxes=DAYS.map((dayName,index)=>{
  const worked=isWorked(index);
  const label=node('label',undefined,'ws-lodge-day-item'+(worked?'':' is-off'));
  const cb=node('input');cb.type='checkbox';cb.checked=worked;cb.value=String(index);
  const info=node('span',dayName.slice(0,3)+' · '+dateLabel(index));
  const current=node('small',draft.days[index].lodge?formatLodgeLabel(draft.days[index].lodge):'Off');
  label.append(cb,info,current);
  dayList.append(label);
  return cb;
 });
 const actions=node('div',undefined,'ws-default-shift-actions');
 const applyBtn=node('button','Apply to selected days','button primary full');applyBtn.type='button';
 applyBtn.onclick=()=>{
  const val=amountInput.value.trim();
  if(!val||!/^\d{1,5}(\.\d{1,2})?$/.test(val))return toast('Enter a valid daily lodge amount.');
  const chosen=checkboxes.filter(cb=>cb.checked).map(cb=>Number(cb.value));
  if(!chosen.length)return toast('Tick at least one day first.');
  chosen.forEach(i=>{draft.days[i].lodge=val;draft.days[i].lodgeAuto=false;});
  save();renderEditor();renderDraft();dialog.close();
  toast('Applied '+formatLodgeLabel(val)+' lodge to '+chosen.length+(chosen.length===1?' day.':' days.'));
 };
 const clearBtn=node('button','Clear lodge on selected days','button secondary full');clearBtn.type='button';
 clearBtn.onclick=()=>{
  const chosen=checkboxes.filter(cb=>cb.checked).map(cb=>Number(cb.value));
  if(!chosen.length)return toast('Tick at least one day first.');
  chosen.forEach(i=>{draft.days[i].lodge='';draft.days[i].lodgeAuto=false;});
  save();renderEditor();renderDraft();dialog.close();
  toast('Cleared lodge on '+chosen.length+(chosen.length===1?' day.':' days.'));
 };
 actions.append(applyBtn,clearBtn);
 dialog.append(head,node('p','Select the days to update with your daily lodge amount.','small'),amountLabel,presets,dayList,actions);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);
 window.wsShowDialog(dialog);
}
function createQuickLodgeBar(){
 if(isWeekLocked(draft.week))return null;
 const workedIndexes=draft.days.map((_,i)=>i).filter(i=>isWorked(i));
 if(!workedIndexes.length)return null;
 const amount=standardDailyLodgeAmount();
 const labelAmount=formatLodgeLabel(amount);
 const targetIndexes=standardLodgeDayIndexes();
 const allApplied=targetIndexes.length>0&&targetIndexes.every(i=>Number(draft.days[i].lodge)>0);
 const bar=node('div',undefined,'ws-quick-lodge-bar');
 const toggle=node('button',allApplied?labelAmount+' lodge: On':'Apply '+labelAmount+' lodge','ws-quick-lodge-toggle'+(allApplied?' is-active':''));
 toggle.type='button';
 toggle.setAttribute('aria-pressed',String(allApplied));
 toggle.title=allApplied?'Clear daily lodge from worked days':'Apply '+labelAmount+' daily lodge to standard worked nights';
 toggle.onclick=()=>{
  if(guardLockedWeek())return;
  if(allApplied){
   workedIndexes.forEach(i=>{draft.days[i].lodge='';draft.days[i].lodgeAuto=false;});
   save();renderEditor();renderDraft();
   toast('Lodge cleared for this week.');
  }else{
   targetIndexes.forEach(i=>{draft.days[i].lodge=amount;draft.days[i].lodgeAuto=false;});
   save();renderEditor();renderDraft();
   toast(labelAmount+' lodge applied to '+targetIndexes.length+(targetIndexes.length===1?' day.':' days.'));
  }
 };
 const pickBtn=node('button','Choose days','ws-quick-lodge-days-btn');
 pickBtn.type='button';
 pickBtn.setAttribute('aria-haspopup','dialog');
 pickBtn.onclick=openQuickLodgeDialog;
 bar.append(toggle,pickBtn);
 return bar;
}
function makeSheetWeekSummary(){
 const section=node('section',undefined,'ws-test-week-summary');
 section.setAttribute('aria-label','Weekly timesheet summary');
 section.append(node('h4','Your week at a glance'));
 const items=node('div',undefined,'ws-test-summary-items');
 const worked=draft.days.filter((_,index)=>isWorked(index)).length;
 const hours=draft.days.reduce((n,d,i)=>n+(isWorked(i)?Number(d.hours)||0:0),0);
 const lodge=draft.days.reduce((n,d,i)=>n+(isWorked(i)?Number(d.lodge)||0:0),0);
 for(const [label,value] of [['Worked days',String(worked)],['Total hours',String(Number(hours.toFixed(2)))+' h'],['Lodge','£'+lodge.toFixed(2)]]){
  const item=node('div',undefined,'ws-test-summary-item');item.append(node('span',label),node('strong',value));items.append(item);
 }
 const photo=node('div',undefined,'ws-test-summary-item');photo.append(node('span','Work photos'));
 const photoValue=node('strong','…');photo.append(photoValue);items.append(photo);
 Promise.resolve(window.wsWorkPhotos?.list(draft.week)).then(list=>{
  if(section.isConnected)photoValue.textContent=Array.isArray(list)?String(list.length):'—';
 }).catch(()=>{if(section.isConnected)photoValue.textContent='—';});
 section.append(items);
 const lodgeBar=createQuickLodgeBar();if(lodgeBar)section.append(lodgeBar);
 const check=node('button','✓ Check timesheet','ws-test-summary-check');check.type='button';check.onclick=showMissingDetails;
 section.append(check);return section;
}
let mobileSheetFooter=null;
function syncMobileCheckState(count){
 // Important: this is called during early startup before the footer variable
 // is initialized. Query the DOM instead of accessing that lexical variable.
 const footer=document.getElementById('wsTestMobileFooter');
 const check=footer?.querySelector('.ws-test-footer-check');
 if(!check)return;
 const missing=count>0;
 check.classList.toggle('ws-check-missing',missing);
 check.classList.toggle('ws-check-complete',!missing);
 check.setAttribute('aria-label',missing?'Check timesheet: '+count+' missing '+(count===1?'field':'fields'):'Check timesheet: all done');
 if(footer.classList.contains('ws-full-week-check-footer'))
  check.textContent=missing?'Check · '+count+' missing '+(count===1?'field':'fields'):'Check · All done ✓';
}
function updateSheetMobileFooter(){
 if(!mobileSheetFooter){mobileSheetFooter=node('nav',undefined,'ws-test-mobile-footer');mobileSheetFooter.id='wsTestMobileFooter';mobileSheetFooter.setAttribute('aria-label','Quick timesheet day navigation');document.body.append(mobileSheetFooter);}
 const fullWeekOnPhone=!singleDayView&&window.matchMedia('(max-width:1023px)').matches;
 mobileSheetFooter.hidden=!singleDayView&&!fullWeekOnPhone;
 mobileSheetFooter.classList.toggle('ws-full-week-check-footer',fullWeekOnPhone);
 if(fullWeekOnPhone){
  mobileSheetFooter.setAttribute('aria-label','Always visible timesheet check');
  const check=node('button','Check','ws-test-footer-check');check.type='button';check.onclick=showMissingDetails;
  mobileSheetFooter.replaceChildren(check);
  syncMobileCheckState(getMissingDetails().length);
  return;
 }
 if(!singleDayView)return;
 mobileSheetFooter.setAttribute('aria-label','Quick timesheet day navigation');
 mobileSheetFooter.replaceChildren();
 const previousDay=visibleSheetDay-1;
 const previous=node('button',previousDay<0?'Mon':'‹ '+DAYS[previousDay].slice(0,3),'ws-test-footer-previous');previous.type='button';previous.disabled=visibleSheetDay===0;
 previous.setAttribute('aria-label',visibleSheetDay===0?'Currently Monday':previousDay<0?'Open Monday':'Go to '+DAYS[previousDay]);
 previous.onclick=()=>changeVisibleSheetDay(previousDay<0?0:previousDay);
 const check=node('button','Check','ws-test-footer-check');check.type='button';check.onclick=showMissingDetails;
 const nextDay=Math.max(1,visibleSheetDay+1);
 const next=node('button',nextDay<DAYS.length?DAYS[nextDay].slice(0,3)+' ›':'Sun','ws-test-footer-next');next.type='button';next.disabled=nextDay>=DAYS.length;
 next.setAttribute('aria-label',nextDay<DAYS.length?'Go to '+DAYS[nextDay]:'End of week');
 next.onclick=()=>changeVisibleSheetDay(nextDay);
 mobileSheetFooter.append(previous,check,next);
 syncMobileCheckState(getMissingDetails().length);
}
// A scaled, PDF-shaped weekly overview for phone screens. It is deliberately
// read-only: every cell in a row opens that whole day in the unchanged editor.
function editTimesheetSetup(field){
 if(field==='week'){setMobileStep('details');openMondayPicker();return;}
 if(window.wsFocusStartInput?.(field))return;
 setMobileStep('details');
 const input=$(field);
 input.scrollIntoView({behavior:'instant',block:'center'});
 input.focus({preventScroll:true});
}
function setupFieldButton(button,label,field){
 button.type='button';
 button.classList.add('ws-edit-setup-field');
 button.setAttribute('aria-label','Edit '+label);
 button.onclick=()=>editTimesheetSetup(field);
 return button;
}
function makePdfStyleWeekOverview(){
 const page=node('section',undefined,'ws-pdf-week-overview ws-week-cards-wrap');
 page.setAttribute('aria-label','Seven-day timesheet overview; tap any day to edit');
 const missingDetails=getMissingDetails(),missingByDay=DAYS.map(()=>new Set());
 const basicsMissing=new Set();
 for(const issue of missingDetails){
  if(issue.kind==='day'&&Number.isInteger(issue.day)&&missingByDay[issue.day])missingByDay[issue.day].add(issue.field);
  if(issue.kind==='basics')basicsMissing.add(issue.target);
 }
 const signatureMissing=missingDetails.some(issue=>issue.kind==='signature');
 const details=node('div',undefined,'ws-wc-meta');
 const detail=(label,value,missing=false,field,onClick)=>{
  const line=node('button',undefined,'ws-wc-meta-item'+(missing?' is-missing':''));
  line.type='button';
  line.append(node('span',label,'ws-wc-meta-label'),node('strong',value,'ws-wc-meta-value'));
  if(field)setupFieldButton(line,label,field);
  else if(onClick){line.onclick=onClick;line.setAttribute('aria-label',label+': '+value);}
  else line.disabled=true;
  return line;
 };
 const chosenDate=weekPicked&&validWeek(draft.week)?new Date(draft.week+'T12:00:00').toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}):'—';
 const sigLabel=signatureMissing?'Tap to sign':draft.signature?'Signed ✓':'—';
 details.append(
  detail('Employee',draft.employee||'Tap to enter',basicsMissing.has('employee'),'employee'),
  detail('W/C',chosenDate,basicsMissing.has('week'),'week'),
  detail('Foreman',draft.foreman||'Tap to enter',basicsMissing.has('foreman'),'foreman'),
  detail('Signature',sigLabel,signatureMissing,null,openSignatureDialog)
 );
 page.append(details);

 const list=node('div',undefined,'ws-wc-list');
 const photoBadges=[];
 const shortValue=value=>String(value||'').replace(/\s+/g,' ').trim();
 DAYS.forEach((dayName,index)=>{
  const dayData=draft.days[index],worked=isWorked(index),missingFields=missingByDay[index],missing=worked&&missingFields.size>0;
  const card=node('button',undefined,'ws-wc-day'+(!worked?' is-off':missing?' is-missing':' is-complete'));
  card.type='button';
  card.dataset.day=String(index);
  card.setAttribute('aria-label',dayName+' '+dateLabel(index)+(worked?(missing?', missing details':', complete'):', day off')+'. Tap to edit.');
  card.onclick=()=>{singleDayView=true;changeVisibleSheetDay(index)};

  const head=node('div',undefined,'ws-wc-day-head');
  const title=node('span',undefined,'ws-wc-day-title');
  title.append(node('strong',dayName),node('small',dateLabel(index)));
  const statusText=!worked?(index>=5?'Weekend off':'Day off'):missing?'Needs details':'Complete';
  const badge=node('span',statusText,'ws-wc-status');
  head.append(title,badge);
  card.append(head);

  if(worked){
   const metrics=node('div',undefined,'ws-wc-metrics');
   const timeRange=(dayData.start||'—')+' – '+(dayData.finish||'—');
   const hoursText=dayData.hours?dayData.hours+' h':'— h';
   const lodgeText=dayData.lodge?'£'+Number(dayData.lodge).toFixed(2):'';
   metrics.append(node('span',timeRange,'ws-wc-time'),node('strong',hoursText,'ws-wc-hours'));
   if(lodgeText)metrics.append(node('span','Lodge '+lodgeText,'ws-wc-lodge'));
   card.append(metrics);

   const siteText=[dayData.job,dayData.site,dayData.town].filter(Boolean).join(' · ');
   const siteLine=node('div',siteText||'Site missing — tap to add','ws-wc-site'+(missingFields.has('job')||missingFields.has('site')?' is-field-missing':''));
   card.append(siteLine);

   const amText=shortValue(premiumDescription(dayData,'am'));
   const pmText=shortValue(premiumDescription(dayData,'pm'));
   const work=node('div',undefined,'ws-wc-work');
   const amLine=node('div',undefined,'ws-wc-work-row'+(missingFields.has('amManual')?' is-field-missing':''));
   amLine.append(node('em','AM'),node('span',amText||'Missing description'));
   const pmLine=node('div',undefined,'ws-wc-work-row'+(missingFields.has('pmManual')?' is-field-missing':''));
   pmLine.append(node('em','PM'),node('span',pmText||'Missing description'));
   work.append(amLine,pmLine);
   card.append(work);

   const photoChip=node('span',undefined,'ws-wc-photos');
   photoChip.hidden=true;
   card.append(photoChip);
   photoBadges.push({index,badge:photoChip});
  }
  list.append(card);
 });
 page.append(list);

 const totalHours=draft.days.reduce((sum,d,index)=>sum+(isWorked(index)?Number(d.hours)||0:0),0);
 const totalLodge=draft.days.reduce((sum,d,index)=>sum+(isWorked(index)?Number(d.lodge)||0:0),0);
 const totals=node('div',undefined,'ws-wc-totals');
 totals.append(
  node('span','Week total'),
  node('strong',Number(totalHours.toFixed(2))+' h · Lodge £'+totalLodge.toFixed(2))
 );
 page.append(totals);
 const overviewLodgeBar=createQuickLodgeBar();if(overviewLodgeBar)page.append(overviewLodgeBar);

 const week=draft.week;
 Promise.resolve(window.wsWorkPhotos?.list(week)).then(records=>{
  if(!page.isConnected||draft.week!==week||!Array.isArray(records))return;
  photoBadges.forEach(({index,badge})=>{
   const count=records.filter(record=>record.day===index).length;
   if(count){badge.textContent=count+(count===1?' photo attached':' photos attached');badge.hidden=false;}
  });
 }).catch(()=>{});
 return page;
}
function renderMainSheet(){
 const root=$('sheetMainBody');if(!root)return;
 const pdfStyleWeek=!singleDayView&&window.matchMedia('(max-width:1023px)').matches;
 document.body.dataset.sheetView='old';
 const previousGrid=root.querySelector('.ws-grid-scroll:not(.ws-single-day)');
 if(root.dataset.week!==draft.week)weekGridScroll={left:0,top:0};
 else if(previousGrid)weekGridScroll={left:previousGrid.scrollLeft,top:previousGrid.scrollTop};
 root.dataset.week=draft.week;
 cascadeLocations();root.replaceChildren();
 const sent=isWeekSent(draft.week);
 const locked=isWeekLocked(draft.week);
 const buildTitleRow=()=>{
  const row=node('div',undefined,'ws-sheet-title-row');
  row.append(node('h3','SPV · TIMESHEET'));
  if(sent)row.append(node('span',locked?'Sent · Locked':'Sent','ws-sent-badge'+(locked?' is-locked':'')));
  return row;
 };
 const buildLockedBanner=()=>{
  if(!locked)return null;
  const banner=node('div',undefined,'ws-locked-banner');
  banner.setAttribute('role','status');
  const copy=node('span','This week is sent and locked against accidental edits.');
  const unlock=node('button','Unlock to edit','button secondary ws-unlock-btn');
  unlock.type='button';
  unlock.onclick=()=>{
   if(!confirm('Unlock this sent week so you can make changes? Remember to re-send the updated PDF afterwards.'))return;
   setWeekLocked(draft.week,false);
   renderMainSheet();
   refreshSignatureStatus();
   toast('Week unlocked for editing.');
  };
  banner.append(copy,unlock);
  return banner;
 };
 if(pdfStyleWeek){
  document.body.dataset.sheetView='full-week-overview';
  const paper=node('section',undefined,'ws-grid-paper ws-pdf-week-view'+(locked?' is-week-locked':''));
  const lockedBanner=buildLockedBanner();
  paper.append(buildTitleRow(),...(lockedBanner?[lockedBanner]:[]),renderSheetViewControls(),node('p',locked?'Tap Unlock above to amend this sent week.':'Tap a day to edit it, or tap a name or W/C to edit your details','ws-pdf-week-hint'),makePdfStyleWeekOverview());
  root.append(paper);refreshWeekTotalCheck();updateSheetMobileFooter();return;
 }
 const paper=node('section',undefined,'ws-grid-paper'+(locked?' is-week-locked':''));
 const lockedBanner=buildLockedBanner();
 paper.append(buildTitleRow(),...(lockedBanner?[lockedBanner]:[]));
 const meta=node('div',undefined,'ws-grid-meta ws-grid-meta-layout');
 const metaLine=(label,value,cls,field)=>{
  const line=setupFieldButton(node('button',undefined,cls),label,field);if(label)line.append(node('strong',label+': '));
  line.append(node('span',value));return line;
 };
 const weekDate=weekPicked&&validWeek(draft.week)?new Date(draft.week+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'2-digit'}):'—';
 meta.append(
  metaLine('Employee',draft.employee||'—','ws-grid-meta-employee','employee'),
  metaLine('W/C',weekDate,'ws-grid-meta-date','week'),
  metaLine('Foreman',draft.foreman||'—','ws-grid-meta-foreman','foreman')
 );
 const help=node('p','Tap the cells to edit','ws-grid-help');
 if(!singleDayView)help.append(node('span',' · Swipe sideways','ws-grid-swipe-hint'));
 paper.append(meta,renderSheetViewControls(),help);
 const scroll=node('div',undefined,'ws-grid-scroll');scroll.tabIndex=0;scroll.setAttribute('aria-label','Editable weekly timesheet');
 if(singleDayView){scroll.classList.add('ws-single-day');scroll.setAttribute('aria-label',visibleSheetDay<0?'Choose a timesheet day':DAYS[visibleSheetDay]+' timesheet');scroll.removeAttribute('tabindex')}
 const restWarnings=restGapWarnings();
 const table=node('table',undefined,'ws-edit-table'),thead=node('thead'),hr=node('tr');
 sheetColumns.forEach(v=>{const th=node('th',v);th.scope='col';hr.append(th)});thead.append(hr);table.append(thead);
 const body=node('tbody');
 draft.days.forEach((d,i)=>{
  if(singleDayView&&i!==visibleSheetDay)return;
  const tr=node('tr');tr.dataset.day=i;if(!isExpectedWorkDay(i))tr.classList.add('ws-grid-off');
  const incomplete=isWorked(i);
  const dayCell=node('th');dayCell.scope='row';
  dayCell.append(node('strong',singleDayView?DAYS[i]:DAYS[i].slice(0,3)),node('small',dateLabel(i)));
  dayCell.setAttribute('aria-label',DAYS[i]+' '+dateLabel(i));
  const label=node('label',undefined,'ws-grid-worked'),check=node('input');
  check.type='checkbox';check.checked=incomplete;
  check.setAttribute('aria-label',singleDayView?DAYS[i]+' working day':DAYS[i]+' worked');
  check.onchange=()=>{
   if(guardLockedWeek()){check.checked=incomplete;return;}
   setDayWorked(i,check.checked);
   if(singleDayView)root.querySelector('.ws-single-day .ws-grid-worked input')?.focus({preventScroll:true});
  };
  label.append(check);
  if(singleDayView){
   const status=node('span',incomplete?'Worked':'Day off','ws-worked-status');
   const switchTrack=node('span',undefined,'ws-worked-switch');
   status.setAttribute('aria-hidden','true');
   switchTrack.setAttribute('aria-hidden','true');
   label.append(status,switchTrack);
  }
  dayCell.append(label);tr.append(dayCell);
  const cell=(missing=false)=>{const td=node('td');if(singleDayView)td.append(node('strong',sheetColumns[tr.cells.length],'ws-day-field-name'));if(incomplete&&missing)td.classList.add('ws-os-missing');tr.append(td);return td};
  for(const key of ['start','finish']){const td=cell(!d[key]);const trigger=timeChoice(td,DAYS[i]+' '+key,d[key],value=>{updateDayTime(i,key,value);setTimeout(renderMainSheet,0)},key==='start'?'07:00':'19:00');
    trigger.dataset.timeField=key;
    const warning=restWarnings.find(w=>key==='start'?w.nextIndex===i:w.previousIndex===i);
    if(warning){trigger.classList.add('ws-rest-warning-time');trigger.title=warning.message;tr.classList.add('ws-rest-warning-row');}
  }
  oldSchoolHoursChoice(cell(d.hours===''),i);
  const overnightLodge=i<6?isWorked(i+1):draft.days.every((_,index)=>isWorked(index));
  lodgeChoice(cell(overnightLodge&&!d.lodge),d);
  const site=cell(!d.job.trim()||!d.site.trim());locationMiniPill(site,i,d);
  for(const period of ['am','pm']){
   const value=premiumDescription(d,period),td=cell(!value.trim());
   const label=period==='am'?'Before break':'After break';
   const field=period+'Manual';
   td.classList.add('ws-grid-photo-cell');
   const description=previewField(td,label,value,v=>{d[field]=v},{multiline:true,pickerField:field,dayIndex:i,required:isExpectedWorkDay(i)});
   if(singleDayView){
    const actions=node('div',undefined,'ws-day-work-actions');
    appendWorkPhotoBadge(actions,i,period,true);
    const edit=node('button','Edit work','ws-day-edit-button');
    edit.type='button';
    edit.setAttribute('aria-label','Edit work · '+label);
    edit.setAttribute('aria-haspopup','dialog');
    edit.onclick=()=>description.click();
    actions.append(edit);
    td.append(actions);
   }else appendWorkPhotoBadge(td,i,period);
  }
  body.append(tr);
 });table.append(body);scroll.append(table);
 if(singleDayView&&visibleSheetDay<0){
  const intro=node('div',undefined,'ws-day-start-prompt');intro.append(node('strong','Choose a day to begin'),node('span','Tap Monday above, or press Next below to open Monday.'));
  paper.append(intro);
 }else paper.append(scroll);
 if(singleDayView){const quick=makeSheetQuickActions(visibleSheetDay);if(quick)paper.append(quick);}
 const hours=draft.days.reduce((n,d,i)=>n+(isWorked(i)?Number(d.hours)||0:0),0),lodge=draft.days.reduce((n,d,i)=>n+(isWorked(i)?Number(d.lodge)||0:0),0);
 paper.append(node('div','WEEK TOTAL: '+Number(hours.toFixed(2))+' h · Lodge £'+lodge.toFixed(2),'preview-total'));
 const totalLodgeBar=createQuickLodgeBar();if(totalLodgeBar)paper.append(totalLodgeBar);
 if(singleDayView&&visibleSheetDay===lastSheetWorkday()&&!getMissingDetails().length)paper.append(makeSheetWeekSummary());
 root.append(paper);if(!singleDayView){scroll.scrollLeft=weekGridScroll.left;scroll.scrollTop=weekGridScroll.top}refreshWeekTotalCheck();updateSheetMobileFooter();requestAnimationFrame(refreshWorkPhotoBadges);
}
// Opening Timesheet from another tab should feel like a fresh first step,
// without clearing a single hour, description, photo or saved week choice.
window.wsResetTimesheetViewForNavigation=()=>{
 visibleSheetDay=0;
 const grid=document.querySelector('#sheetMainBody .ws-grid-scroll');
 if(grid){grid.scrollLeft=0;grid.scrollTop=0;}
 weekGridScroll={left:0,top:0};
 renderMainSheet();
};
// Swipe left/right to move between days in mobile One day view.
(()=>{
 const host=$('sheetMainBody');if(!host)return;
 let startX=0,startY=0,tracking=false;
 host.addEventListener('touchstart',event=>{
  tracking=false;
  if(!singleDayView||!window.matchMedia('(max-width:1023px)').matches||event.touches.length!==1)return;
  if(document.querySelector('dialog[open]'))return;
  if(event.target.closest('input,textarea,select,.ws-sheet-week-strip,.ws-time-wheel'))return;
  startX=event.touches[0].clientX;startY=event.touches[0].clientY;tracking=true;
 },{passive:true});
 host.addEventListener('touchend',event=>{
  if(!tracking||!singleDayView||!event.changedTouches.length)return;
  tracking=false;
  const dx=event.changedTouches[0].clientX-startX;
  const dy=event.changedTouches[0].clientY-startY;
  if(Math.abs(dx)<65||Math.abs(dx)<Math.abs(dy)*1.6)return;
  const target=dx<0?visibleSheetDay+1:visibleSheetDay-1;
  if(target>=0&&target<DAYS.length)changeVisibleSheetDay(target);
 },{passive:true});
})();
function validateTimesheet(){
 cascadeLocations();
 if(!getMissingDetails().length)return true;
 if($('sheetPreviewDialog').open)closePdfPreview();
 showMissingDetails();
 return false;
}
$('sendPDF').onclick=async()=>{
 if(!validateTimesheet())return;
 const b=$('sendPDF');b.disabled=true;
 try{
   const blob=previewPdfBlob||await window.createPhotoTimesheetPDF(pdfDraft(),$('trade').selectedOptions[0].textContent);
   const file=new File([blob],pdfFileName(),{type:'application/pdf'});
   let booklet=null;
   if(!$('workPhotoExportOption').hidden&&$('includeWorkPhotos').checked){
    try{booklet=previewPhotoAlbum||await window.wsWorkPhotos.album(draft.week,draft.employee)}
    catch(e){if(!confirm('Could not prepare Attached Work Photos: '+e.message+'\n\nSend only the timesheet PDF?'))return;}
   }
   const title='SPV Time Sheet - '+draft.employee.trim()+' - '+draft.week;
   const text="We've attached the "+title+"."+(booklet?"\nWe've also attached the work photos.":'');
   // Some share targets derive the subject from an attachment filename.
   const photoName=file.name.replace(/\.pdf$/i,'_Attached_Work_Photos.pdf');
   const files=booklet?[file,new File([booklet],photoName,{type:'application/pdf'})]:[file];
   if(navigator.share&&navigator.canShare&&navigator.canShare({files})){
     await navigator.share({files,title,text});
   }else{
     // mailto cannot attach files. Save the one or two named PDFs first.
     downloadBrowserFile(file,file.name);if(booklet)downloadBrowserFile(booklet,photoName);
     toast('PDF files downloaded. Attach them to your email before sending.');
     const subject=encodeURIComponent(title);
     const body=encodeURIComponent(text);
     window.location.href='mailto:?subject='+subject+'&body='+body;
   }
   await markWeekSent(draft.week,pdfDraft(),true);
   renderMainSheet();
   toast('Marked as sent & locked. Tap Unlock on the Timesheet to amend later.');
 }catch(e){if(e?.name!=='AbortError')toast(e?.message||'Could not share PDF.');}
 finally{b.disabled=false;}
};
let previewPdfBlob=null;
let previewPhotoAlbum=null;
let pdfPreviewGeneration=0;
let pdfPreviewTask=null;
// One optional photo choice and one Save or Send action. Unfinished PDFs stay
// in the app draft; no separate Download buttons can export them.
const wsPdfActions=document.querySelector('#sheetPreviewDialog .pdf-preview-actions');
wsPdfActions.classList.add('ws-pdf-action-grid');
const includePhotoLabel=$('workPhotoExportOption').querySelector('label');
const photoCount=$('workPhotoCount');
const photoCountBadge=node('span',undefined,'ws-pdf-photo-count');
const photoCountUnit=document.createTextNode(' photos');
photoCountBadge.append(photoCount,photoCountUnit);
includePhotoLabel.replaceChildren($('includeWorkPhotos'),node('span','Include work photos','ws-pdf-include-text'),photoCountBadge);
const pdfNeedsDetailsNote=node('button',undefined,'ws-pdf-required-note');
pdfNeedsDetailsNote.type='button';
pdfNeedsDetailsNote.hidden=true;
wsPdfActions.before(pdfNeedsDetailsNote);
pdfNeedsDetailsNote.onclick=()=>{
 if(!getMissingDetails().length)return;
 closePdfPreview();
 showMissingDetails();
};
$('editSheetPreview').textContent='← Edit timesheet';
wsPdfActions.append($('sendPDF'),$('editSheetPreview'));
function pdfDraft(){return {...draft,weekConfirmed:weekPicked};}
function pdfFileName(){return window.timesheetPdfFileName(pdfDraft());}
function downloadBrowserFile(blob,name){const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=name;document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function closePdfPreview(){
 $('sheetPreviewDialog').close();
}
function preparePdfPreviewHeader(){
 document.querySelector('.sheet-preview-top .eyebrow').textContent='SPV TIMESHEET · ORIGINAL PDF';
 $('sheetPreviewTitle').textContent='Preview original PDF';
 const count=getMissingDetails().length;
 document.querySelector('#sheetPreviewDialog > p.small').textContent='Original SPV PDF · Review it here. Save or Send unlocks when everything is complete.';
 $('sendPDF').textContent='Save or Send ↗';
 $('sendPDF').disabled=count>0;
 pdfNeedsDetailsNote.hidden=!count;
 pdfNeedsDetailsNote.textContent=count+' missing '+(count===1?'field':'fields')+' · Tap to check →';
 pdfNeedsDetailsNote.setAttribute('aria-label',count+' missing '+(count===1?'field':'fields')+'. Open the full check list.');
}
// The actual SPV PDF stays clean. Only this on-screen preview gets subtle
// yellow overlays, based on the same missing items that block Send.
function pdfPreviewMissingRegions(issues){
 const layout=window.wsOriginalPdfLayout;
 if(!layout?.columns||!Number.isFinite(layout.rowTop)||!Number.isFinite(layout.rowHeight))return [];
 const regions=[];
 const mark=(left,right,top,bottom)=>regions.push({left:left+1,right:right-1,top:top-1,bottom:bottom+1});
 const offset=22; // Matches the original form's content translation in pdf.js.
 const upperY=layout.header?.employee?.[1]||794;
 const lowerY=layout.header?.foreman?.[1]||772;
 for(const item of issues){
  if(item.kind==='basics'){
   if(item.target==='employee')mark(124,318,upperY-offset+10,upperY-offset-10);
   if(item.target==='week')mark(365,548,upperY-offset+10,upperY-offset-10);
   if(item.target==='foreman')mark(123,299,lowerY-offset+10,lowerY-offset-10);
   continue;
  }
  if(item.kind==='signature'){mark(384,551,lowerY-offset+10,lowerY-offset-10);continue;}
  if(item.kind!=='day'||!Number.isInteger(item.day)||item.day<0||item.day>6)continue;
  const top=layout.rowTop-offset-item.day*layout.rowHeight,bottom=top-layout.rowHeight;
  const col=layout.columns;
  if(item.field==='start')mark(col[1],col[2],top,bottom);
  else if(item.field==='finish')mark(col[2],col[3],top,bottom);
  else if(item.field==='hours')mark(col[4],col[5],top,bottom);
  else if(item.field==='job')mark(col[5],col[6],top,top-layout.rowHeight/2);
  else if(item.field==='site')mark(col[5],col[6],top-layout.rowHeight/2,bottom);
  else if(item.field==='amManual')mark(col[6],col[7],top,bottom);
  else if(item.field==='pmManual')mark(col[7],col[8],top,bottom);
 }
 return regions;
}
async function renderOriginalPdfPreview(blob,missingIssues=[]){
 // Render actual pages from the EXACT Blob used by Save or Send.
 // Safari's built-in PDF iframe can be empty, so PDF.js paints those bytes.
 const generation=++pdfPreviewGeneration;
 const target=$('pdfPreviewReadable');target.hidden=false;
 target.replaceChildren(node('p','Loading original PDF…','ws-pdf-render-state'));
 try{
   const [viewer,bytes]=await Promise.all([import('./vendor/pdf-viewer.min.mjs'),blob.arrayBuffer()]);
   if(generation!==pdfPreviewGeneration)return;
   viewer.GlobalWorkerOptions.workerSrc=new URL('vendor/pdf-viewer.worker.min.mjs',location.href).href;
   pdfPreviewTask=viewer.getDocument({data:new Uint8Array(bytes)});
   const documentPDF=await pdfPreviewTask.promise;
   if(generation!==pdfPreviewGeneration)return;
   target.replaceChildren();
   const areaWidth=Math.max(240,target.clientWidth-18);
   const pixelRatio=Math.min(window.devicePixelRatio||1,2);
   for(let n=1;n<=documentPDF.numPages;n++){
     const page=await documentPDF.getPage(n);
     if(generation!==pdfPreviewGeneration)return;
     const original=page.getViewport({scale:1});
     const scale=areaWidth/original.width;
     const viewport=page.getViewport({scale});
     const canvas=document.createElement('canvas');canvas.className='ws-original-pdf-canvas';
     canvas.width=Math.ceil(viewport.width*pixelRatio);
     canvas.height=Math.ceil(viewport.height*pixelRatio);
     canvas.style.width=viewport.width+'px';canvas.style.height=viewport.height+'px';
     // Static PDF preview: neither yellow cells nor white cells open a file.
     // Save or Send is the only way to export a completed PDF.
     const pageBox=node('div',undefined,'ws-original-pdf-page ws-original-pdf-static');
     pageBox.setAttribute('role','img');
     pageBox.setAttribute('aria-label','Original SPV timesheet PDF preview; use Save or Send when complete');
     pageBox.append(canvas);target.append(pageBox);
     await page.render({canvas,canvasContext:canvas.getContext('2d',{alpha:false}),viewport,transform:[pixelRatio,0,0,pixelRatio,0,0]}).promise;
     if(generation!==pdfPreviewGeneration)return;
     if(n===1)for(const region of pdfPreviewMissingRegions(missingIssues)){
      const rect=viewport.convertToViewportRectangle([region.left,region.bottom,region.right,region.top]);
      const mark=node('span',undefined,'ws-pdf-preview-missing');
      mark.style.left=Math.min(rect[0],rect[2])+'px';
      mark.style.top=Math.min(rect[1],rect[3])+'px';
      mark.style.width=Math.abs(rect[2]-rect[0])+'px';
      mark.style.height=Math.abs(rect[3]-rect[1])+'px';
      mark.setAttribute('aria-hidden','true');
      pageBox.append(mark);
     }
   }
 }catch(err){
   if(generation!==pdfPreviewGeneration)return;
   console.error('Original PDF preview failed:',err);
   target.replaceChildren(node('p','PDF preview could not be displayed here. Try Preview again; Save or Send is available when complete.','ws-pdf-render-state'));
 }
}
// Use the phone's native Share sheet for Save to Files, Gmail or other apps.
// The PDF page itself stays read-only, with export blocked until complete.
$('previewPDF').onclick=async()=>{
 // Preview is always available, even for a partly completed sheet. Only
 // Send is blocked by required fields; the displayed page is the real PDF.
 cascadeLocations();
 const missingIssues=getMissingDetails();
 const button=$('previewPDF');
 
 button.disabled=true;button.textContent='Preparing PDF…';
 try{
   const blob=await window.createPhotoTimesheetPDF(pdfDraft(),$('trade').selectedOptions[0].textContent);
   previewPdfBlob=blob;
   previewPhotoAlbum=null;
   $('workPhotoExportOption').hidden=true;
   $('includeWorkPhotos').checked=false;
   preparePdfPreviewHeader();
   $('sendPDF').disabled=true;
   if(pdfNeedsDetailsNote.hidden)$('sendPDF').textContent='Checking photos…';
   window.wsShowDialog($('sheetPreviewDialog'));
   // Show the real PDF immediately. Optional photo-booklet preparation runs
   // separately, so a slow photo store cannot delay or prevent the preview.
   (async()=>{
    let attached=[];
    try{attached=await window.wsWorkPhotos.list(draft.week)}
    catch(err){console.warn('Optional work photos unavailable:',err);}
    let booklet=null;
    if(attached.length){try{booklet=await window.wsWorkPhotos.album(draft.week,draft.employee)}
     catch(e){toast('Could not prepare the optional photo booklet: '+e.message);}}
    if(previewPdfBlob!==blob||!$('sheetPreviewDialog').open)return;
    previewPhotoAlbum=booklet;
    $('workPhotoCount').textContent=String(attached.length);
    photoCountUnit.textContent=' photos';
    $('workPhotoExportOption').hidden=!booklet;
    $('includeWorkPhotos').checked=!!booklet;
   })().catch(err=>console.warn('Optional photo preparation failed:',err)).finally(()=>{
    if(previewPdfBlob===blob&&$('sheetPreviewDialog').open)preparePdfPreviewHeader();
   });
   await renderOriginalPdfPreview(blob,missingIssues);
 }catch(e){
   toast(e?.message||'Could not open PDF preview.');
 }finally{button.disabled=false;button.textContent='Preview';}
};
$('closeSheetPreview').onclick=closePdfPreview;
$('editSheetPreview').onclick=()=>{closePdfPreview();$('sheetMainBody').scrollIntoView({behavior:'smooth',block:'start'});};
$('sheetPreviewDialog').addEventListener('click',e=>{if(e.target===$('sheetPreviewDialog'))closePdfPreview();});
$('sheetPreviewDialog').addEventListener('close',()=>{
 ++pdfPreviewGeneration;
 const task=pdfPreviewTask;
 pdfPreviewTask=null;previewPdfBlob=null;previewPhotoAlbum=null;
 $('pdfPreviewReadable').replaceChildren();
 if(task)task.destroy().catch(err=>console.warn('Could not release the PDF preview:',err));
});
const draftWorkDialog=$('workDraftDialog');
let editingWorkPhrase=-1;
function resetCustomWorkEditor(){editingWorkPhrase=-1;$('draftWorkText').value='';$('saveToWorkList').textContent='Save to my list';$('cancelWorkEdit').hidden=true;}
function renderCustomWorkList(){
 const target=$('workLibraryItems');target.replaceChildren();
 $('workLibraryCount').textContent=customWorkPhrases.length+' saved';
 if(!customWorkPhrases.length){target.append(node('p','No saved descriptions yet. Add one above, then reuse it whenever you need.','small'));return;}
 customWorkPhrases.forEach((phrase,i)=>{
  const item=node('div',undefined,'my-work-library-item');
  const description=node('p',phrase,'my-work-phrase');
  const actions=node('details',undefined,'ws-site-actions-menu my-work-actions-menu');
  const summary=node('summary','⋯','ws-site-actions-toggle');summary.setAttribute('aria-label','Actions for saved work description');
  const choices=node('div',undefined,'ws-site-actions-list');
  const edit=node('button','Edit');edit.type='button';
  edit.onclick=()=>{actions.open=false;editingWorkPhrase=i;$('draftWorkText').value=phrase;$('saveToWorkList').textContent='Save changes';$('cancelWorkEdit').hidden=false;$('draftWorkText').focus();};
  const remove=node('button','Delete','ws-site-delete');remove.type='button';
  remove.onclick=()=>{if(!confirm('Delete this description from My work list? Existing timesheet entries will stay unchanged.'))return;const removed=customWorkPhrases.splice(i,1)[0];if(!saveCustomWorkList()){customWorkPhrases.splice(i,0,removed);return;}forgetRecentWork(phrase);setWorkHidden(phrase,true);resetCustomWorkEditor();renderCustomWorkList();toast('Description removed from your list and suggestions. Existing timesheets are unchanged.');};
  choices.append(edit,remove);actions.append(summary,choices);item.append(description,actions);enableInlineSiteMenu(item,actions);target.append(item);
 });
}

// Reusable tools under More options. These use the same current draft as PDF generation.
const recentSitesDialog=$('recentSitesDialog');
let activeSiteDay=null;
const missingDetailsDialog=$('missingDetailsDialog');
// A personal job-site library, independent of the current timesheet or any day.
const SITE_LIBRARY_KEY='spv-photo-site-library-v1';
const SITE_HIDDEN_KEY='spv-photo-hidden-recent-sites-v1';
let hiddenRecentSiteKeys=[];
try{const v=JSON.parse(localStorage.getItem(SITE_HIDDEN_KEY)||'[]');if(Array.isArray(v))hiddenRecentSiteKeys=v.filter(x=>typeof x==='string').slice(0,1000)}catch{}
let savedSitePairs=[];
try{
 const stored=JSON.parse(localStorage.getItem(SITE_LIBRARY_KEY)||'[]');
 if(Array.isArray(stored))savedSitePairs=stored.filter(x=>x&&typeof x==='object'&&typeof x.job==='string'&&typeof x.town==='string')
   .map(x=>({job:x.job.trim().slice(0,30),town:x.town.trim().slice(0,100),site:trim(x.site,100)})).filter(x=>x.job&&x.town).slice(0,100);
}catch{}
function sitePairKey(pair){return [pair.job||'',pair.town||'',pair.site||''].map(v=>String(v).trim().toLowerCase()).join('|')}
function siteIsSaved(pair){return savedSitePairs.some(r=>sitePairKey(r)===sitePairKey(pair))}
// The same transaction is used by Tools and the Timesheet picker. In particular,
// deleting a site removes its extra suggestion copies, not the worker's past sheets.
function writeSiteCollections(nextSaved,nextHidden,nextLinked,nextCities){
 const changes=[[SITE_LIBRARY_KEY,JSON.stringify(nextSaved)],
  [SITE_HIDDEN_KEY,JSON.stringify(nextHidden)],
  [JOB_LOCATION_RECORDS_KEY,JSON.stringify(nextLinked)],
  [JOB_CITY_KEY,JSON.stringify(nextCities)]];
 let previous=[];
 try{
  previous=changes.map(([key])=>[key,localStorage.getItem(key)]);
  for(const [key,value] of changes)localStorage.setItem(key,value);
 }catch{
  for(const [key,value] of previous)try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value)}catch{}
  toast('Could not update saved sites. Nothing was removed. Check device storage.');return false;
 }
 savedSitePairs=nextSaved;hiddenRecentSiteKeys=nextHidden;return true;
}
function removeSiteSuggestions(pair){
 const data=recentFields();
 const remaining=[...savedSitePairs,...linkedLocationRecords(),...getRecentSitePairs()];
 for(const key of ['job','town'])if(Array.isArray(data[key])){
  const stillUsed=remaining.some(other=>String(other[key]||'').toLowerCase()===String(pair[key]||'').toLowerCase()&&sitePairKey(other)!==sitePairKey(pair));
  if(!stillUsed)data[key]=data[key].filter(value=>value.toLowerCase()!==String(pair[key]||'').toLowerCase());
 }
 try{localStorage.setItem(RECENT_FIELDS_KEY,JSON.stringify(data))}catch{}
}
function upsertSavedSite(pair,original=null){
 const key=sitePairKey(pair),oldKey=original?sitePairKey(original):null;
 if(!pair.job||!pair.town||!pair.site){toast('Enter job number, location and store / business.');return false;}
 if(savedSitePairs.some(r=>sitePairKey(r)===key&&key!==oldKey)){toast('This job site is already saved.');return false;}
 if(savedSitePairs.length>=100&&!siteIsSaved(original||pair)){toast('Your saved job site list is full (100 sites).');return false;}
 const nextSaved=[{...pair},...savedSitePairs.filter(r=>![key,oldKey].includes(sitePairKey(r)))].slice(0,100);
 const nextHidden=hiddenRecentSiteKeys.filter(k=>k!==key&&k!==oldKey);
 if(oldKey&&oldKey!==key)nextHidden.push(oldKey);
 const nextLinked=[{...pair},...linkedLocationRecords().filter(r=>![key,oldKey].includes(sitePairKey(r)))].slice(0,100);
 const nextCities={...jobCityMap()};
 if(original&&oldKey!==key&&nextCities[original.job.toLowerCase()]?.toLowerCase()===original.town.toLowerCase())delete nextCities[original.job.toLowerCase()];
 nextCities[pair.job.toLowerCase()]=pair.town;
 if(!writeSiteCollections(nextSaved,[...new Set(nextHidden)].slice(-1000),nextLinked,nextCities))return false;
 rememberField('job',pair.job);rememberField('town',pair.town);
 return true;
}
function deleteSiteRecord(pair){
 if(!confirm('Remove '+pair.site+' · '+pair.town+' (job '+pair.job+') from saved and recent sites? Existing timesheets will not change.'))return false;
 const key=sitePairKey(pair);
 const nextSaved=savedSitePairs.filter(r=>sitePairKey(r)!==key);
 const nextHidden=[...new Set([...hiddenRecentSiteKeys,key])].slice(-1000);
 const nextLinked=linkedLocationRecords().filter(r=>sitePairKey(r)!==key);
 const nextCities={...jobCityMap()};
 if(nextCities[pair.job.toLowerCase()]?.toLowerCase()===pair.town.toLowerCase()&&!nextSaved.some(r=>r.job.toLowerCase()===pair.job.toLowerCase()&&r.town.toLowerCase()===pair.town.toLowerCase()))delete nextCities[pair.job.toLowerCase()];
 if(!writeSiteCollections(nextSaved,nextHidden,nextLinked,nextCities))return false;
 removeSiteSuggestions(pair);toast('Job site removed from saved and recent lists. Existing timesheets remain unchanged.');return true;
}
function siteActionMenu(pair,{onEdit,onSaved,onDelete}){
 const menu=node('details',undefined,'ws-site-actions-menu');
 const toggle=node('summary','⋯','ws-site-actions-toggle');toggle.setAttribute('aria-label','Actions for job '+pair.job+' in '+pair.town);
 menu.append(toggle);
 const actions=node('div',undefined,'ws-site-actions-list');
 for(const [label,handler] of [['Edit',onEdit],['Save to My sites',onSaved],['Delete',onDelete]]){
  if(!handler)continue;
  const button=node('button',label,label==='Delete'?'ws-site-delete':'');button.type='button';
  button.onclick=()=>{menu.open=false;handler();};actions.append(button);
 }
 menu.append(actions);menu.addEventListener('toggle',()=>{if(menu.open)menu.parentElement?.parentElement?.querySelectorAll('details.ws-site-actions-menu[open]').forEach(other=>{if(other!==menu)other.open=false;});});
 return menu;
}
// Keep actions INSIDE their card's normal flow. A floating dropdown was
// clipped by the scrollable Tools and My work list dialogs on small phones.
function enableInlineSiteMenu(item,menu){
 const panel=menu.querySelector('.ws-site-actions-list');if(!panel)return;
 panel.classList.add('ws-inline-menu-actions');panel.hidden=true;menu.removeChild(panel);item.append(panel);
 menu.addEventListener('toggle',()=>{
  panel.hidden=!menu.open;
  if(!menu.open)return;
  requestAnimationFrame(()=>{
   const dialog=item.closest('dialog');if(!dialog?.open||!panel.isConnected)return;
   const bottom=dialog.getBoundingClientRect().bottom-16;
   const overflow=panel.getBoundingClientRect().bottom-bottom;
   if(overflow>0)dialog.scrollBy({top:overflow+12,behavior:'smooth'});
  });
 });
}
function getRecentSitePairs(){
 const found=new Map();const add=d=>{const job=String(d?.job||'').trim(),town=String(d?.town||'').trim(),site=trim(d?.site,100);if(!job||!town)return;const k=sitePairKey({job,town,site});if(!found.has(k))found.set(k,{job,town,site})};
 draft.days.forEach(add);
 const archive=readWeekArchive();Object.keys(archive).sort().reverse().forEach(w=>(archive[w]?.days||[]).forEach(add));
 return [...found.values()].filter(pair=>!savedSitePairs.some(x=>sitePairKey(x)===sitePairKey(pair))&&!hiddenRecentSiteKeys.includes(sitePairKey(pair))).slice(0,20);
}
let editingSiteOriginal=null;
function resetSiteEditor(){editingSiteOriginal=null;$('savedSiteJob').value='';$('savedSiteTown').value='';$('savedSiteBusiness').value='';$('saveRecentSite').textContent='Save job site';$('cancelRecentSiteEdit').hidden=true;}
function beginSiteEditor(pair){editingSiteOriginal={...pair};$('savedSiteJob').value=pair.job;$('savedSiteTown').value=pair.town;$('savedSiteBusiness').value=pair.site||'';$('saveRecentSite').textContent='Save changes';$('cancelRecentSiteEdit').hidden=false;$('savedSiteJob').focus();}
function makeRecentSiteDetails(pair){
 const isTimesheet=activeSiteDay!==null;
 const details=node(isTimesheet?'button':'div',undefined,'saved-site-details'+(isTimesheet?' saved-site-select':''));
 if(isTimesheet){
  details.type='button';
  details.setAttribute('aria-label','Use job '+pair.job+' at '+pair.site+' in '+pair.town+' for '+DAYS[activeSiteDay]);
  details.onclick=()=>{const index=activeSiteDay;recentSitesDialog.close();applyLinkedLocation(index,pair);};
 }
 details.append(node('strong',pair.job),node('span',[pair.site,pair.town].filter(Boolean).join(' · ')));
 return details;
}
function renderRecentSites(){
 const saved=$('recentSitesList'),suggestions=$('recentSiteSuggestions');saved.replaceChildren();suggestions.replaceChildren();
 if(!savedSitePairs.length)saved.append(node('p','No saved job sites yet. Add a job number and town above.','small'));
 savedSitePairs.forEach((pair,i)=>{
  const item=node('div',undefined,'saved-site-item');
  const details=makeRecentSiteDetails(pair);
  const menu=siteActionMenu(pair,{onEdit:()=>beginSiteEditor(pair),onDelete:()=>{if(deleteSiteRecord(pair)){resetSiteEditor();renderRecentSites();}}});
  item.append(details,menu);enableInlineSiteMenu(item,menu);saved.append(item);
 });
 const recent=getRecentSitePairs().filter(pair=>pair.site.trim());
 if(!recent.length)suggestions.append(node('p','No other recently used job sites.','small'));
 recent.forEach(pair=>{
  const item=node('div',undefined,'saved-site-item');const details=makeRecentSiteDetails(pair);
  const menu=siteActionMenu(pair,{onEdit:()=>beginSiteEditor(pair),onSaved:()=>{if(upsertSavedSite(pair)){renderRecentSites();toast('Saved to My job sites.');}},onDelete:()=>{if(deleteSiteRecord(pair)){resetSiteEditor();renderRecentSites();}}});
  item.append(details,menu);enableInlineSiteMenu(item,menu);suggestions.append(item);
 });
}
$('saveRecentSite').onclick=()=>{
 const pair={job:$('savedSiteJob').value.trim().slice(0,30),town:$('savedSiteTown').value.trim().slice(0,100),site:$('savedSiteBusiness').value.trim().slice(0,100)};
 if(!pair.job||!pair.town||!pair.site)return toast('Enter the job number, town / city and Store / business.');
 if(!upsertSavedSite(pair,editingSiteOriginal))return;
 const selectedDay=activeSiteDay;
 resetSiteEditor();renderRecentSites();
 if(selectedDay!==null){recentSitesDialog.close();applyLinkedLocation(selectedDay,pair);toast('Site saved and added to '+DAYS[selectedDay]+'.');}
 else toast('Job site saved. Existing timesheets are unchanged.');
};
$('cancelRecentSiteEdit').onclick=resetSiteEditor;
function openRecentSitesDialog(index=null){
 activeSiteDay=Number.isInteger(index)&&index>=0&&index<7?index:null;
 sitePickerReturnPosition=activeSiteDay===null?null:captureSheetScrollPosition();
 resetSiteEditor();renderRecentSites();
 $('recentSitesGuide').textContent=activeSiteDay===null
  ?'Save linked job numbers, locations and store names for future use. Use ⋯ beside each site to edit or delete it. Existing timesheets stay unchanged.'
  :'Tap a saved job site below to use it for '+DAYS[activeSiteDay]+', or enter a new one above and press Save. Use ⋯ to edit or delete.';
 window.wsShowDialog(recentSitesDialog);recentSitesDialog.scrollTop=0;$('recentSitesTitle').focus({preventScroll:true});
}
$('recentJobSites').onclick=()=>openRecentSitesDialog();
// Approximate city centres for the sites crews use most often.
const jobMapTownCentres=new Map([
 ['hull','53.745,-0.337'],
 ['kingston upon hull','53.745,-0.337'],
 ['york','53.960,-1.082'],
 ['leeds','53.800,-1.549'],
 ['liverpool','53.408,-2.991'],
 ['southport','53.646,-3.007'],
 ['rufford','53.632,-2.815'],
 ['peterborough','52.573,-0.241'],
 ['honiton','50.799,-3.188'],
 ['sheffield','53.381,-1.470'],
 ['birmingham','52.480,-1.900'],
 ['manchester','53.480,-2.242']
]);

function appleJobMapUrl(site,town){
 const townName=town.trim().replace(/,?\s+(?:United Kingdom|UK|England)$/i,'').trim();
 const townKey=townName.toLowerCase().replace(/[-–]+/g,' ').replace(/\s+/g,' ');
 const centre=jobMapTownCentres.get(townKey);
 const business=site.trim().replace(/^iceland$/i,'Iceland Foods');
 const townQuery=[townName,'United Kingdom'].filter(Boolean).join(', ');
 const query=business?[business,townName].filter(Boolean).join(' in ')+(centre?'':', United Kingdom'):townQuery;
 // Keep the business as the search term and the town as the search area.
 const url=new URL('https://maps.apple.com/search');
 url.searchParams.set('query',query);
 if(centre&&business){
  url.searchParams.set('center',centre);
  url.searchParams.set('span','0.075,0.12');
 }
 return url.href;
}

$('openJobMaps').onclick=()=>{
 const list=$('jobMapsList');
 list.replaceChildren();
 const sites=[...savedSitePairs,...getRecentSitePairs()];
 for(const {job,site,town} of sites){
  const location=[site,town].filter(Boolean).join(', ');
  const card=node('section',undefined,'job-map-card');
  card.append(node('h3',job+' · '+location));
  const links=node('div',undefined,'job-map-links');
  const query=encodeURIComponent(location);
  for(const [label,href] of [
   ['Apple Maps',appleJobMapUrl(site,town)],
   ['Waze','https://waze.com/ul?q='+query],
   ['Google Maps','https://www.google.com/maps/search/?api=1&query='+query]
  ]){
   const link=node('a',label,'button secondary');
   link.href=href;
   link.target='_blank';
   link.rel='noopener noreferrer';
   link.setAttribute('aria-label',label+' · '+job+' · '+location);
   links.append(link);
  }
  card.append(links);
  list.append(card);
 }
 if(!sites.length)list.append(node('p','Add a site in Recent job sites to see it here.','small'));
 window.wsShowDialog($('jobMapsDialog'));
};
$('closeRecentSites').onclick=()=>recentSitesDialog.close();
$('closeRecentSitesTop').onclick=()=>recentSitesDialog.close();
recentSitesDialog.addEventListener('close',()=>{
 activeSiteDay=null;
 const position=sitePickerReturnPosition;sitePickerReturnPosition=null;
 if(position)requestAnimationFrame(()=>restoreSheetScrollPosition(position));
});
function getMissingDetails(){const missing=[];
 if(!draft.employee.trim())missing.push({label:'Employee name',kind:'basics',target:'employee'});
 if(!weekPicked||!validWeek(draft.week))missing.push({label:'Week commencing',kind:'basics',target:'week'});
 if(!draft.foreman.trim())missing.push({label:'Foreman name',kind:'basics',target:'foreman'});
 draft.days.forEach((d,i)=>{if(!isExpectedWorkDay(i))return;
  const add=(field,title)=>missing.push({label:DAYS[i]+': '+title,kind:'day',day:i,field,title});
  if(!d.start)add('start','Start time');
  if(!d.finish)add('finish','Finish time');
  if(d.start&&d.finish&&!d.hours)add('hours','Check working hours');
  if(!d.job.trim())add('job','Job number');
  if(!d.site.trim())add('site','Site');
  if(!premiumDescription(d,'am').trim())add('amManual','Morning work · Before break');
  if(!premiumDescription(d,'pm').trim())add('pmManual','Afternoon work · After break');
 });
 if(!draft.signature)missing.push({label:'Foreman signature',kind:'signature'});
 return missing;
}
function refreshWeekTotalCheck(){
 const label=document.querySelector('.spv-week-total>span:first-child');
 if(label){
  const count=getMissingDetails().length,restWarnings=restGapWarnings();
  const bar=label.parentElement;
  const onPhoneTimesheet=document.body.dataset.page==='week'&&window.matchMedia('(max-width:1023px)').matches;
  let action=bar.querySelector('.ws-week-check-action');
  if(onPhoneTimesheet){
   if(!action){action=node('span',undefined,'ws-week-check-action');bar.append(action)}
   label.textContent=count?count+' missing '+(count===1?'field':'fields'):'ALL DONE ✓';
   action.textContent='CHECK →';action.hidden=!count;
   bar.classList.add('ws-check-status');
   bar.classList.toggle('needs-check',count>0);
   bar.setAttribute('aria-label',count?count+' missing '+(count===1?'field':'fields')+'. Open Check timesheet.':'All done. Check timesheet.');
  }else{
   label.textContent=count||restWarnings.length?'CHECK TIMESHEET':'WEEK TOTAL';
   bar.classList.remove('ws-check-status');
   bar.classList.toggle('needs-check',count>0||restWarnings.length>0);
   bar.setAttribute('aria-label','Check timesheet');
   if(action)action.hidden=true;
  }
  bar.classList.toggle('has-rest-warning',restWarnings.length>0);
 }
 syncMobileCheckState(getMissingDetails().length);
}
function openTimesheetCheckField(index,field){
 if(!singleDayView&&window.matchMedia('(max-width:1023px)').matches){singleDayView=true;visibleSheetDay=index;renderMainSheet()}
 else if(singleDayView&&visibleSheetDay!==index){visibleSheetDay=index;renderMainSheet()}
 // Do not re-navigate to the same Timesheet page: that resets scroll and can
 // hide the exact day/field selected from Check.
 if(document.body.dataset.page!=='week')setMobileStep('week');
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  const row=$('sheetMainBody').querySelector('.ws-edit-table tr[data-day="'+index+'"]');
  if(!row)return;
  const time=row.querySelector('[data-time-field="'+field+'"]');
  const workLabel={amManual:'Before break',pmManual:'After break'}[field];
  const target=time||(workLabel?row.querySelector('[aria-label="'+workLabel+'"]'):row.querySelector('.ws-location-mini-pill'));
  (target||row).scrollIntoView({behavior:'instant',block:'center',inline:'center'});
  target?.focus({preventScroll:true});
  if(time)time.click();
  else if(workLabel)openFieldPicker(index,field,workLabel);
  else openLinkedLocationPicker(index);
 }));
}
function showMissingDetails(){refreshWeekTotalCheck();const box=$('missingDetailsList');box.replaceChildren();const missing=getMissingDetails(),warnings=restGapWarnings();
 $('missingDetailsTitle').textContent=missing.length?'Check timesheet':'ALL DONE ✓';
 const summary=[];
 if(missing.length)summary.push(missing.length+' required item'+(missing.length===1?'':'s')+' to check');
 if(warnings.length)summary.push(warnings.length+' rest-time warning'+(warnings.length===1?'':'s')+' (optional)');
 $('missingDetailsSummary').textContent=summary.length?summary.join(' · ')+'. Tap an item to review it.':'';
 const action=$('closeMissingDetails');
 action.textContent=missing.length?'Close':warnings.length?'Preview anyway ↗':'Preview';
 action.dataset.preview=String(!missing.length);
 action.classList.toggle('primary',!missing.length);
 action.classList.toggle('secondary',Boolean(missing.length));
 if(!missing.length&&!warnings.length){const success=node('div','','missing-success');success.innerHTML='<span class="missing-success-icon" aria-hidden="true">✓</span><strong>ALL DONE ✓</strong><span>Everything is complete. Open Preview, then choose Save or Send.</span>';box.append(success);}
 missing.forEach(item=>{const b=node('button',item.label,'missing-detail-entry');b.type='button';b.onclick=()=>{
  missingDetailsDialog.close();
  if(item.kind==='basics'){
   if(item.target==='week'){setMobileStep('details');requestAnimationFrame(()=>requestAnimationFrame(openMondayPicker));}
   else editTimesheetSetup(item.target||'employee');
   return;
  }
  if(item.kind==='signature'){if(document.body.dataset.page!=='week')setMobileStep('week');openSignatureDialog();return}
  openTimesheetCheckField(item.day,item.field);
 };box.append(b)});
 if(warnings.length){
  box.append(node('h3','Rest-time warnings · optional','ws-rest-dialog-title'));
  box.append(node('p','The next shift starts before the previous one ends, or with less than 4 hours between shifts. This is a warning only: the entered times are kept and you may continue.','ws-rest-dialog-note'));
  warnings.forEach(w=>{
   const b=node('button','⚠ '+w.message,'ws-rest-warning-entry');b.type='button';
   b.setAttribute('aria-label','Review rest time: '+w.message);
   b.onclick=()=>{
    missingDetailsDialog.close();
    openTimesheetCheckField(w.nextIndex,'start');
   };box.append(b);
  });
 }
 window.wsShowDialog(missingDetailsDialog);
}
$('checkMissingDetails').onclick=showMissingDetails;
const weekTotalCheck=document.querySelector('.spv-week-total');
weekTotalCheck.addEventListener('click',showMissingDetails);
weekTotalCheck.addEventListener('keydown',event=>{
 if(event.key==='Enter'||event.key===' '){event.preventDefault();if(!event.repeat)weekTotalCheck.click();}
});
$('closeMissingDetails').onclick=()=>{
 const preview=$('closeMissingDetails').dataset.preview==='true';
 missingDetailsDialog.close();
 if(preview)$('previewPDF').click();
};
$('dismissMissingDetails').onclick=()=>missingDetailsDialog.close();
missingDetailsDialog.addEventListener('click',e=>{if(e.target===missingDetailsDialog)missingDetailsDialog.close()});

$('editWorkDraft').onclick=()=>{resetCustomWorkEditor();renderCustomWorkList();window.wsShowDialog(draftWorkDialog);};
$('closeWorkDraft').onclick=()=>draftWorkDialog.close();
$('cancelWorkEdit').onclick=resetCustomWorkEditor;
$('saveToWorkList').onclick=()=>{
 const phrase=$('draftWorkText').value.trim().slice(0,350);
 if(!phrase)return toast('Type a work description first.');
 const already=customWorkPhrases.findIndex((p,i)=>i!==editingWorkPhrase&&p.toLowerCase()===phrase.toLowerCase());
 if(already>=0)return toast('This description is already saved in your list.');
 if(editingWorkPhrase>=0){
   const previous=customWorkPhrases[editingWorkPhrase];customWorkPhrases[editingWorkPhrase]=phrase;
   if(!saveCustomWorkList()){customWorkPhrases[editingWorkPhrase]=previous;return;}
   if(previous.toLocaleLowerCase()!==phrase.toLocaleLowerCase()){forgetRecentWork(previous);setWorkHidden(previous,true);}
   setWorkHidden(phrase,false);
 }else if(!ensureWorkInMyList(phrase))return;
 resetCustomWorkEditor();renderCustomWorkList();toast('Description saved to My work list.');
};
function weekCommencingLabel(week){
 return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(week+'T12:00:00Z'));
}
const SENT_WEEKS_KEY='spv-old-school-sent-weeks-v1';
const DEFAULT_SHIFT_KEY='spv-old-school-default-shift-v1';

function readDefaultShift(){
 try{
  const raw=JSON.parse(localStorage.getItem(DEFAULT_SHIFT_KEY)||'null');
  if(!raw||typeof raw!=='object')return null;
  const start=/^\d{2}:\d{2}$/.test(raw.start)?raw.start:'';
  const finish=/^\d{2}:\d{2}$/.test(raw.finish)?raw.finish:'';
  const brk=/^\d{1,4}$/.test(String(raw.break??''))&&Number(raw.break)<=1440?String(raw.break):'60';
  const lodge=/^\d{1,5}(\.\d{1,2})?$/.test(String(raw.lodge??''))?String(raw.lodge):'';
  if(!start&&!finish&&!lodge)return null;
  return {start,finish,break:brk,lodge};
 }catch{return null;}
}
function applyDefaultShiftToDay(index,ask=true){
 if(guardLockedWeek())return;
 const def=readDefaultShift();
 if(!def)return toast('Save default hours & lodge in Tools first.');
 const d=draft.days[index];
 if(!isWorked(index))return;
 if(ask&&(d.start||d.finish||d.lodge)&&!confirm('Apply your default hours and lodge to '+DAYS[index]+'?'))return;
 if(def.start)d.start=def.start;
 if(def.finish)d.finish=def.finish;
 d.break=def.break;
 d.hoursManual=false;
 if(def.start&&def.finish)calculateDay(d);
 if(def.lodge!==''){d.lodge=def.lodge;d.lodgeAuto=false;}
 save();renderEditor();renderDraft();
 toast('Default hours & lodge applied to '+DAYS[index]+'.');
}
function applyDefaultShiftToWeek(){
 if(guardLockedWeek())return false;
 const def=readDefaultShift();
 if(!def){toast('Enter and save your default shift first.');return false;}
 const workedIndexes=draft.days.map((_,i)=>i).filter(i=>isWorked(i));
 if(!workedIndexes.length){toast('No worked days selected this week.');return false;}
 if(!confirm('Apply your default hours and lodge to all '+workedIndexes.length+' worked days this week? Work descriptions and sites stay unchanged.'))return false;
 workedIndexes.forEach(i=>{
  const d=draft.days[i];
  if(def.start)d.start=def.start;
  if(def.finish)d.finish=def.finish;
  d.break=def.break;
  d.hoursManual=false;
  if(def.start&&def.finish)calculateDay(d);
  if(def.lodge!==''){d.lodge=def.lodge;d.lodgeAuto=false;}
 });
 save();renderEditor();renderDraft();
 toast('Defaults applied to '+workedIndexes.length+' worked days.');
 return true;
}
function updateDefaultShiftPreview(){
 const preview=$('defaultShiftPreview');if(!preview)return;
 const start=timeMinutes($('defaultShiftStart').value);
 const finish=timeMinutes($('defaultShiftFinish').value);
 const rawBreak=$('defaultShiftBreak').value.trim();
 const brk=/^\d{1,4}$/.test(rawBreak)&&Number(rawBreak)<=1440?Number(rawBreak):60;
 if(start===null||finish===null||start===finish){preview.textContent='Choose valid start and finish times.';return;}
 const mins=(finish-start+1440)%1440;
 if(mins<brk){preview.textContent='Break is longer than the shift.';return;}
 const net=Math.round((mins-brk)/60*100)/100;
 const lodge=$('defaultShiftLodge').value.trim();
 preview.textContent='Net shift: '+net+' h'+(lodge?' · Lodge £'+Number(lodge).toFixed(2):' · No default lodge');
}
const defaultShiftDialog=$('defaultShiftDialog');
if(defaultShiftDialog&&$('toolsDefaultShift')){
 $('toolsDefaultShift').onclick=()=>{
  const def=readDefaultShift();
  $('defaultShiftStart').value=def?.start||'07:00';
  $('defaultShiftFinish').value=def?.finish||'19:00';
  $('defaultShiftBreak').value=def?.break??'60';
  $('defaultShiftLodge').value=def?.lodge??'50';
  $('clearDefaultShift').hidden=!def;
  updateDefaultShiftPreview();
  window.wsShowDialog(defaultShiftDialog);
 };
 $('closeDefaultShift').onclick=()=>defaultShiftDialog.close();
 defaultShiftDialog.addEventListener('click',e=>{if(e.target===defaultShiftDialog)defaultShiftDialog.close();});
 for(const id of ['defaultShiftStart','defaultShiftFinish','defaultShiftBreak','defaultShiftLodge'])$(id).addEventListener('input',updateDefaultShiftPreview);
 $('saveDefaultShift').onclick=()=>{
  const start=$('defaultShiftStart').value.trim();
  const finish=$('defaultShiftFinish').value.trim();
  const brk=$('defaultShiftBreak').value.trim()||'60';
  const lodge=$('defaultShiftLodge').value.trim();
  if(!start||!finish)return toast('Choose both start and finish times.');
  if(!/^\d{1,4}$/.test(brk)||Number(brk)>1440)return toast('Enter unpaid break between 0 and 1440 minutes.');
  if(lodge&&(!/^\d{1,5}(\.\d{1,2})?$/.test(lodge)))return toast('Enter a valid lodge amount.');
  try{
   localStorage.setItem(DEFAULT_SHIFT_KEY,JSON.stringify({start,finish,break:brk,lodge}));
   $('clearDefaultShift').hidden=false;
   renderMainSheet();
   toast('Default hours & lodge saved.');
  }catch{toast('Could not save defaults on this device.');}
 };
 $('applyDefaultShiftWeek').onclick=()=>{
  const start=$('defaultShiftStart').value.trim();
  const finish=$('defaultShiftFinish').value.trim();
  const brk=$('defaultShiftBreak').value.trim()||'60';
  const lodge=$('defaultShiftLodge').value.trim();
  if(start&&finish){
   try{localStorage.setItem(DEFAULT_SHIFT_KEY,JSON.stringify({start,finish,break:brk,lodge}));}catch{}
  }
  if(applyDefaultShiftToWeek())defaultShiftDialog.close();
 };
 $('clearDefaultShift').onclick=()=>{
  if(!confirm('Clear your saved default hours and lodge?'))return;
  try{localStorage.removeItem(DEFAULT_SHIFT_KEY);}catch{}
  $('clearDefaultShift').hidden=true;
  renderMainSheet();
  toast('Saved defaults cleared.');
 };
}

function isWeekSent(week=draft.week){
 return Boolean(storedObject(SENT_WEEKS_KEY)[week]?.hash);
}
function isWeekLocked(week=draft.week){
 const entry=storedObject(SENT_WEEKS_KEY)[week];
 return Boolean(entry?.hash&&entry.locked!==false);
}
function guardLockedWeek(){
 if(!isWeekLocked(draft.week))return false;
 toast('This week is sent & locked. Tap Unlock on the Timesheet to edit it.');
 return true;
}
async function markWeekSent(week,sheet,locked=true){
 const hash=await sheetFingerprint(sheet);
 const latest=storedObject(SENT_WEEKS_KEY);
 latest[week]={hash,locked,sentAt:new Date().toISOString()};
 const archive=readWeekArchive();
 for(const date of Object.keys(latest))if(date!==week&&!Object.hasOwn(archive,date))delete latest[date];
 localStorage.setItem(SENT_WEEKS_KEY,JSON.stringify(latest));
}
function setWeekLocked(week,locked){
 const latest=storedObject(SENT_WEEKS_KEY);
 if(!latest[week])return false;
 latest[week]={...latest[week],locked};
 try{localStorage.setItem(SENT_WEEKS_KEY,JSON.stringify(latest));return true;}catch{return false;}
}

function previousWeekArchive(){
 const previous=new Date(draft.week+'T12:00:00Z');
 previous.setUTCDate(previous.getUTCDate()-7);
 const source=readWeekArchive()[previous.toISOString().slice(0,10)];
 return source?.days?.length===7?source:null;
}
function previousSites(){
 const source=previousWeekArchive();
 if(!source)return [];
 return draft.days.map((entry,index)=>{
  if(!isWorked(index)||entry.siteAnchor||entry.siteManual||LOC_KEYS.some(key=>entry[key]))return null;
  const old=source.days[index];
  return old&&isWorked(index,source)&&LOC_KEYS.some(key=>old[key])?locationOf(old):null;
 });
}
function refreshCopySites(){
 $('copyPreviousSites').hidden=!weekPicked||isWeekLocked(draft.week)||!previousSites().some(Boolean);
 const copyWeekBtn=$('copyPreviousWeek');
 if(copyWeekBtn){
  const source=previousWeekArchive();
  const hasPreviousData=Boolean(source&&source.days.some((d,i)=>isWorked(i,source)&&(d.job||d.town||d.site||d.amManual||d.pmManual||d.start)));
  copyWeekBtn.hidden=!weekPicked||isWeekLocked(draft.week)||!hasPreviousData;
 }
}
$('copyPreviousSites').onclick=()=>{
 if(guardLockedWeek()||draftToolsUnavailable())return;
 const locations=previousSites();
 const count=locations.filter(Boolean).length;
 if(!count)return;
 const original=draft.days;
 draft.days=original.map((entry,index)=>{
  const location=locations[index];
  if(location)return {...entry,siteBase:location,siteAnchor:true,siteManual:false};
  // A copied assignment must stop before an unmatched working day.
  if(isWorked(index)&&!entry.siteAnchor&&!LOC_KEYS.some(key=>entry[key])){
   const prior=locations.slice(0,index).some(Boolean);
   if(prior)return {...entry,siteBase:locationOf(entry),siteAnchor:true};
  }
  return {...entry};
 });
 cascadeLocations();
 if(!save()){draft.days=original;return toast('Could not save the copied job sites.');}
 invalidate();
 renderEditor();
 renderDraft();
 toast('Job sites copied to '+count+(count===1?' day.':' days.'));
};
const copyPreviousWeekBtn=$('copyPreviousWeek');
if(copyPreviousWeekBtn)copyPreviousWeekBtn.onclick=()=>{
 if(guardLockedWeek()||draftToolsUnavailable())return;
 const source=previousWeekArchive();
 if(!source)return toast('No previous week saved on this device.');
 const hasCurrent=draft.days.some(d=>d.job||d.site||d.town||d.amManual||d.pmManual||d.tasks.length)||Boolean(draft.signature);
 if(hasCurrent&&!confirm('Copy last week’s hours, lodge, job sites and work descriptions into this week? Existing entries will be replaced. Signature and photos are never copied.'))return;
 const original=draft.days;
 draft.weekTemplate=source.weekTemplate||draft.weekTemplate;
 draft.days=source.days.map(old=>{
  const clean=normaliseDraft({...draft,days:[old]}).days[0];
  return {...clean,notes:''};
 });
 draft.signature=null;
 cascadeLocations();
 autoLodgeNights();
 if(!save()){draft.days=original;return toast('Could not save the copied week.');}
 invalidate();
 refreshSignatureStatus();
 renderEditor();
 renderDraft();
 toast('Copied last week. Check dates, hours and descriptions before sending.');
};

function storedObject(key){
 try{
  const value=JSON.parse(localStorage.getItem(key));
  return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 }catch{return {};}
}
async function sheetFingerprint(sheet){
 // Normalise both live and archived copies before comparing their PDF fields.
 const clean=normaliseDraft(sheet);
 const fields=[clean.employee,clean.foreman,clean.signature,clean.days.map((entry,index)=>[
  isWorked(index,clean),...LOC_KEYS.map(key=>entry[key]),entry.start,entry.finish,
  entry.break,entry.hours,entry.lodge,premiumDescription(entry,'am'),premiumDescription(entry,'pm')
 ])];
 const bytes=new TextEncoder().encode(JSON.stringify(fields));
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function sentWeekControl(week,sheet){
 const row=node('div',undefined,'ws-sent-week');
 const status=node('small');
 const action=node('button','Mark as sent','button secondary');
 action.type='button';
 const lockToggle=node('button','Unlock','button secondary');
 lockToggle.type='button';
 lockToggle.hidden=true;
 const syncState=entry=>{
  if(!entry?.hash){status.textContent='';action.hidden=false;action.textContent='Mark as sent';lockToggle.hidden=true;return;}
  const locked=entry.locked!==false;
  lockToggle.hidden=false;
  lockToggle.textContent=locked?'Unlock':'Lock';
  sheetFingerprint(sheet).then(hash=>{
   const unchanged=hash===entry.hash;
   status.textContent=unchanged?(locked?'Sent · Locked':'Sent · Unlocked'):'Edited after sending';
   status.className=unchanged?'ws-sent-status-pill':'ws-sent-status-pill is-edited';
   action.hidden=unchanged;
   if(!unchanged)action.textContent='Mark updated as sent';
   action.disabled=false;
  }).catch(()=>{status.textContent=locked?'Sent · Locked':'Sent';action.hidden=true;});
 };
 const sent=storedObject(SENT_WEEKS_KEY);
 if(sent[week]){
  action.disabled=true;
  syncState(sent[week]);
 }
 action.onclick=async()=>{
  action.disabled=true;
  try{
   await markWeekSent(week,sheet,true);
   syncState(storedObject(SENT_WEEKS_KEY)[week]);
   if(week===draft.week){renderMainSheet();refreshSignatureStatus();refreshCopySites();}
   status.tabIndex=-1;
   status.focus({preventScroll:true});
  }catch{action.disabled=false;toast('Could not save the sent status.');}
 };
 lockToggle.onclick=()=>{
  const current=storedObject(SENT_WEEKS_KEY)[week];
  if(!current)return;
  const nextLocked=current.locked===false;
  if(!nextLocked&&!confirm('Unlock this sent week for editing?'))return;
  setWeekLocked(week,nextLocked);
  syncState(storedObject(SENT_WEEKS_KEY)[week]);
  if(week===draft.week){renderMainSheet();refreshSignatureStatus();refreshCopySites();}
 };
 row.append(status,action,lockToggle);
 return row;
}

function backupKeys(){
 return [KEY,WEEK_ARCHIVE_KEY,SENT_WEEKS_KEY,WORK_LIBRARY_KEY,WORK_HIDDEN_KEY,
  SITE_LIBRARY_KEY,SITE_HIDDEN_KEY,JOB_LOCATION_RECORDS_KEY,JOB_CITY_KEY,
  RECENT_FIELDS_KEY,CLEARED_PICKER_KEY,DEFAULT_SHIFT_KEY];
}
function backupDraft(sheet,week){
 if(!sheet||!validWeek(week)||sheet.week!==week||!Array.isArray(sheet.days)||sheet.days.length!==7)throw Error('Invalid week');
 return {...normaliseDraft(sheet),weekConfirmed:sheet.weekConfirmed===true,updatedAt:Number(sheet.updatedAt)||0};
}
function backupRecord(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid backup record');
 return value;
}
function backupStrings(value,limit){
 if(!Array.isArray(value)||value.some(item=>typeof item!=='string'))throw Error('Invalid backup list');
 return value.slice(0,limit);
}
function backupSites(value){
 if(!Array.isArray(value))throw Error('Invalid site list');
 return value.slice(0,100).map(site=>({
  job:trim(site?.job,30),town:trim(site?.town,100),site:trim(site?.site,100)
 })).filter(site=>site.job&&site.town);
}
function validateBackup(data){
 if(data?.format!=='spv-old-school-backup'||data.version!==1)throw Error('Invalid backup format');
 const stored=backupRecord(data.data);
 const active=backupDraft(stored[KEY],stored[KEY]?.week);
 const weeks=Object.entries(backupRecord(stored[WEEK_ARCHIVE_KEY]));
 if(weeks.length>12)throw Error('Invalid archive');
 const archive=Object.fromEntries(weeks.map(([week,sheet])=>[week,backupDraft(sheet,week)]));
 const sent=Object.entries(backupRecord(stored[SENT_WEEKS_KEY]??{})).filter(([week,value])=>
  (week===active.week||Object.hasOwn(archive,week))&&typeof value?.hash==='string'&&/^[a-f0-9]{64}$/.test(value.hash));
 const suggestions=backupRecord(stored[RECENT_FIELDS_KEY]??{});
 const cleared=backupRecord(stored[CLEARED_PICKER_KEY]??{});
 const cities=backupRecord(stored[JOB_CITY_KEY]??{});
 const rawDef=stored[DEFAULT_SHIFT_KEY];
 const cleanDef=rawDef&&typeof rawDef==='object'&&!Array.isArray(rawDef)?{
  start:/^\d{2}:\d{2}$/.test(rawDef.start)?rawDef.start:'',
  finish:/^\d{2}:\d{2}$/.test(rawDef.finish)?rawDef.finish:'',
  break:/^\d{1,4}$/.test(String(rawDef.break??''))?String(rawDef.break):'60',
  lodge:/^\d{1,5}(\.\d{1,2})?$/.test(String(rawDef.lodge??''))?String(rawDef.lodge):''
 }:null;
 return {
  [KEY]:active,
  [WEEK_ARCHIVE_KEY]:archive,
  [SENT_WEEKS_KEY]:Object.fromEntries(sent.map(([w,v])=>[w,{hash:v.hash,...(typeof v.locked==='boolean'?{locked:v.locked}:{}),...(typeof v.sentAt==='string'?{sentAt:v.sentAt}:{}) }])),
  [WORK_LIBRARY_KEY]:backupStrings(stored[WORK_LIBRARY_KEY]??[],100),
  [WORK_HIDDEN_KEY]:backupStrings(stored[WORK_HIDDEN_KEY]??[],250),
  [SITE_LIBRARY_KEY]:backupSites(stored[SITE_LIBRARY_KEY]??[]),
  [SITE_HIDDEN_KEY]:backupStrings(stored[SITE_HIDDEN_KEY]??[],1000),
  [JOB_LOCATION_RECORDS_KEY]:backupSites(stored[JOB_LOCATION_RECORDS_KEY]??[]),
  [JOB_CITY_KEY]:Object.fromEntries(Object.entries(cities).filter(([,town])=>typeof town==='string')),
  [RECENT_FIELDS_KEY]:Object.fromEntries(Object.entries(suggestions).filter(([,items])=>Array.isArray(items))
   .map(([key,items])=>[key,backupStrings(items,12)])),
  [CLEARED_PICKER_KEY]:{job:backupStrings(cleared.job??[],1000),town:backupStrings(cleared.town??[],1000)},
  [DEFAULT_SHIFT_KEY]:cleanDef
 };
}

const backupDialog=$('backupDialog');
$('openBackup').onclick=()=>window.wsShowDialog(backupDialog);
$('closeBackup').onclick=()=>backupDialog.close();
$('downloadBackup').onclick=()=>{
 if(draftToolsUnavailable())return;
 try{
  const data=Object.fromEntries(backupKeys().map(key=>[key,JSON.parse(localStorage.getItem(key))]));
  data[KEY]={...draft,weekConfirmed:weekPicked};
  data[WEEK_ARCHIVE_KEY]=readWeekArchive();
  const blob=new Blob([JSON.stringify({format:'spv-old-school-backup',version:1,data})],{type:'application/json'});
  const link=node('a');
  link.href=URL.createObjectURL(blob);
  link.download='Old-School-Backup-'+draft.week+'.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  toast('Backup downloaded. Keep it somewhere safe.');
 }catch{toast('Could not create the backup.');}
};
$('restoreBackup').onclick=()=>$('backupFile').click();
$('backupFile').onchange=async event=>{
 const input=event.currentTarget;
 const file=input.files[0];
 input.value='';
 if(!file||draftToolsUnavailable())return;
 draftToolBusy=true;
 const status=$('backupStatus');
 status.textContent='';
 try{
  if(file.size>16*1024*1024)throw Error('Backup too large');
  const data=validateBackup(JSON.parse(await file.text()));
  if(!confirm('Replace the draft, recent weeks and saved lists on this device with the contents of this backup? Export your current backup first if you want to keep it.'))return;
  const keys=backupKeys();
  const previous=keys.map(key=>[key,localStorage.getItem(key)]);
  try{
   for(const key of keys)localStorage.removeItem(key);
   for(const key of keys)localStorage.setItem(key,JSON.stringify(data[key]));
  }catch{
   for(const key of keys)try{localStorage.removeItem(key);}catch{}
   let restored=true;
   for(const [key,value] of previous){
    if(value!==null)try{localStorage.setItem(key,value);}catch{restored=false;}
   }
   status.textContent=restored?'Could not restore the backup. Your existing data was kept.':'Restore could not finish. Keep your backup file and check device storage.';
   return;
  }
  window.location.reload();
 }catch{status.textContent='Choose a valid Old School backup file.';}
 finally{draftToolBusy=false;}
};

const recentWeeksDialog=$('recentWeeksDialog');
$('openRecentWeeks').onclick=()=>{
 const archive=readWeekArchive();
 if(weekPicked)archive[draft.week]=draft;
 const weeks=Object.keys(archive).filter(week=>{
  const saved=archive[week];
  return validWeek(week)&&Array.isArray(saved?.days)&&saved.days.length===7&&
   (saved.weekConfirmed||saved.signature||saved.days.some(d=>d?.job||d?.amManual||d?.pmManual||d?.tasks?.length));
 }).sort().reverse();
 const list=$('recentWeeksList');
 list.replaceChildren();
 if(!weeks.length)list.append(node('p','No saved weeks yet. Fill in a timesheet to start your history.','small'));
 for(const week of weeks){
  const label='Week commencing '+weekCommencingLabel(week);
  const entry=node('button');
  entry.type='button';
  const active=week===draft.week;
  entry.append(node('strong',label+(active?' · Open now':'')));
  const employee=String(archive[week].employee||'').trim();
  if(employee)entry.append(node('small',employee));
  entry.onclick=()=>{
   if(!active&&!changeWeek(week))return;
   recentWeeksDialog.close();
   setMobileStep('week');
  };
  const row=node('div',undefined,'ws-recent-week-row');
  row.append(entry,sentWeekControl(week,archive[week]));
  list.append(row);
 }
 window.wsShowDialog(recentWeeksDialog);
 $('recentWeeksTitle').focus({preventScroll:true});
};
$('closeRecentWeeks').onclick=()=>recentWeeksDialog.close();
function draftToolsUnavailable(){
 if(draftToolBusy)return true;
 if(processing||workPhotoImports){toast('Please wait while your photos are prepared.');return true;}
 return false;
}
$('clearDraft').onclick=()=>{
 if(draftToolsUnavailable())return;
 const clearedWeek=draft.week;
 if(!confirm('Clear the test draft for the week commencing '+weekCommencingLabel(clearedWeek)+'? Work descriptions, job sites and signature will be reset. Attached photos for this week will also be removed when available. Your reusable lists stay.'))return;
 // A blocked or unavailable photo database previously made Clear saved draft
 // look dead. Reset the sheet immediately; clean attached photos separately.
 Promise.resolve().then(()=>window.wsWorkPhotos.clearWeek(clearedWeek)).catch(e=>{
  console.warn('Attached photo cleanup failed:',e);
  toast('Draft cleared. Attached photos could not be removed; use the recovery page for a full test reset.');
 });
 invalidate();draft={employee:'',week:clearedWeek,weekConfirmed:false,trade:'joiner',foreman:'',defaultSite:'',signature:null,weekTemplate:'standard',days:Array.from({length:7},blankDay)};
 photos=Array.from({length:7},()=>[]);day=0;visibleSheetDay=-1;weekPicked=false;
 // Clearing a draft must never wipe the reusable work/site lists OR the
 // recently used suggestions. Workers rely on them when starting next week.
 initialise();applyTemplate('standard',false);refreshSignatureStatus();window.spvRestoreSignature?.();setMobileStep('details');
 $('saveState').textContent='Clean week ready · 5-day hours and lodge kept. No jobs, job sites or photos.';
};
function initialise(){draft.days.forEach(d=>{calculateDay(d,true)});cascadeLocations();autoLodgeNights();populateMondayPicker();$('employee').value=draft.employee;$('trade').value=draft.trade;$('foreman').value=draft.foreman||'';$('hoursTemplate').value=draft.weekTemplate||'standard';renderEditor();renderDraft();setMobileStep('details',false);refreshSignatureStatus()}
// Set the actual default working week on first visit, not just the selector.
// Also repair untouched drafts saved by older versions with no time entries.
const untouchedEmptyWeek=draft.weekTemplate==='standard'&&draft.days.every(d=>!d.start&&!d.finish&&!d.break&&!d.hours&&!d.lodge&&d.workMarked===false);
initialise();
if(freshInstall||untouchedEmptyWeek)applyTemplate('standard',false);
// Never auto-refresh for a new release while unsaved, in-memory photos or a
// pending photo operation may still need the worker's attention.
window.wsMayReloadForUpdate=()=>!photos.some(items=>items.length)&&!processing&&!workPhotoImports&&!draftToolBusy;
window.wsWorkPhotos.removeOldPracticePhotos().catch(err=>console.warn('Could not remove obsolete sample photos:',err));
archiveCurrentWeek();if(window.matchMedia('(display-mode: standalone)').matches && window.matchMedia('(max-width: 600px)').matches){$('saveState').innerHTML='<span>Draft details stay on this device.</span><span>Work snaps aren\'t saved automatically.</span>';}else{$('saveState').textContent='Draft details stay on this device. Work snaps aren\'t saved automatically.';}
})();
