'use strict';
// Optional work photographs belong to one week, weekday and work period.
// Stored on this device in IndexedDB, never inside the single-page timesheet PDF.
// An optional, separate photo booklet is made only on request.
(()=>{
 const DB='spv-worksnap-attached-photos-v1',STORE='photos';
 let connection;
 function open(){
  if(!('indexedDB' in window))return Promise.reject(Error('Photo storage is unavailable on this device.'));
  if(!connection)connection=new Promise((resolve,reject)=>{
   const req=indexedDB.open(DB,1);
   req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'id'});};
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>reject(req.error||Error('Photo storage could not be opened.'));
  }).catch(err=>{connection=null;throw err});
  return connection;
 }
 async function all(){const db=await open();return new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readonly'),req=tx.objectStore(STORE).getAll();
  req.onsuccess=()=>resolve(Array.isArray(req.result)?req.result:[]);
  req.onerror=()=>reject(req.error||Error('Cannot read saved photographs.'));
 });}
 async function list(week,day=null,period=null){
  return (await all()).filter(p=>p.demo!==true&&p.week===week&&(day===null||p.day===day)&&(period===null||p.period===period)).sort((a,b)=>a.createdAt-b.createdAt);
 }
 async function add({week,day,period,data}){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(week)||!Number.isInteger(day)||day<0||day>6||!['am','pm'].includes(period)||!/^data:image\/jpeg;base64,/.test(data))throw Error('Invalid work photo.');
  if((await list(week,day,period)).length>=3)throw Error('Maximum 3 photographs per morning or afternoon.');
  const db=await open(),record={id:crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random(),week,day,period,data,createdAt:Date.now()};
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(record);
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error('Not enough device storage for this photo.'));tx.onabort=()=>reject(tx.error||Error('Photo was not saved.'));
  });
  window.dispatchEvent(new CustomEvent('ws-photos-updated'));return record;
 }
 async function remove(id){const db=await open();await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(id);
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error('Cannot remove photo.'));
 });window.dispatchEvent(new CustomEvent('ws-photos-updated'));}
 async function clearWeek(week){
  const rows=(await all()).filter(row=>row.week===week);if(!rows.length)return;
  const db=await open();await new Promise((resolve,reject)=>{
   const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
   for(const row of rows)store.delete(row.id);
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error('Could not clear attached photographs.'));
  });window.dispatchEvent(new CustomEvent('ws-photos-updated'));
 }
 // Once-only upgrade: remove pictures auto-inserted by older practice builds.
 // Photos uploaded by the worker are never included in this deletion.
 async function removeOldPracticePhotos(){
  const old=(await all()).filter(p=>p.demo===true);
  if(!old.length)return;
  const db=await open();
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
   for(const photo of old)store.delete(photo.id);
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error('Could not remove old example photos.'));
  });
  window.dispatchEvent(new CustomEvent('ws-photos-updated'));
 }
 async function files(week){
  const DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const rows=await list(week),counts=new Map();return rows.map(row=>{
   const key=row.day+'|'+row.period,sequence=(counts.get(key)||0)+1;counts.set(key,sequence);
   const date=new Date(week+'T12:00:00');date.setDate(date.getDate()+row.day);
   const iso=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
   const filename=iso+'_'+DAYS[row.day]+'_'+(row.period==='am'?'Before_Break':'After_Break')+'_'+String(sequence).padStart(2,'0')+'.jpg';
   const raw=atob(row.data.split(',')[1]),bytes=new Uint8Array(raw.length);
   for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
   return new File([bytes],filename,{type:'image/jpeg'});
  });
 }
 // One optional, clearly named photo booklet travels alongside the timesheet.
 // It is never embedded in the single-page official timesheet or uploaded to a server.
 async function album(week,employee){
  const rows=(await list(week)).sort((first,second)=>first.day-second.day);
  if(!rows.length)return null;
  await window.wsEnsurePdfLibraries?.();
  if(!window.PDFLib)throw Error('PDF library unavailable. Refresh the page.');
  const pdf=await PDFLib.PDFDocument.create();
  const regular=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const safe=s=>String(s||'').replace(/[^\x20-\x7e]/g,' ').trim();
  const filenamePart=s=>String(s||'Worker').trim().replace(/[^a-z0-9_-]+/gi,'_').replace(/^_+|_+$/g,'')||'Worker';
  const width=595.28,height=841.89,navy=PDFLib.rgb(.15,.23,.32),muted=PDFLib.rgb(.37,.44,.52);
  const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const counts=new Map();let page;
  for(let i=0;i<rows.length;i++){
   const photo=rows[i],position=i%2;
   if(position===0){
    page=pdf.addPage([width,height]);
    page.drawRectangle({x:0,y:height-91,width,height:91,color:navy});
    page.drawText('ATTACHED WORK PHOTOS',{x:37,y:height-43,size:19,font:bold,color:PDFLib.rgb(1,1,1)});
    const info=safe(employee||'Worker')+'  |  Week commencing '+week;
    page.drawText(info.slice(0,94),{x:38,y:height-69,size:10,font:regular,color:PDFLib.rgb(.86,.91,.96)});
    page.drawText('SPV Old School  -  Photos supplied by the worker',{x:39,y:18,size:8,font:regular,color:muted});
   }
   const key=photo.day+'-'+photo.period,sequence=(counts.get(key)||0)+1;counts.set(key,sequence);
   const date=new Date(week+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+photo.day);
   const dateLabel=date.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});
   const label=days[photo.day]+' '+dateLabel+'  |  '+(photo.period==='am'?'Before break':'After break')+'  |  Photo '+sequence;
   const top=position===0?724:367,baseline=top-30;
   page.drawText(label,{x:39,y:top,size:12,font:bold,color:navy});
   page.drawRectangle({x:35,y:baseline-285,width:width-70,height:288,borderColor:PDFLib.rgb(.80,.85,.90),borderWidth:1,color:PDFLib.rgb(.97,.98,.99)});
   const embedded=await pdf.embedJpg(photo.data);
   const scale=Math.min((width-84)/embedded.width,275/embedded.height);
   const imageWidth=embedded.width*scale,imageHeight=embedded.height*scale;
   page.drawImage(embedded,{x:(width-imageWidth)/2,y:baseline-279+(279-imageHeight)/2,width:imageWidth,height:imageHeight});
  }
  pdf.setTitle('Attached Work Photos - '+safe(employee||'Worker')+' - '+week);
  pdf.setAuthor('SPV Old School');
  pdf.setSubject('Optional photographs attached separately from the weekly timesheet.');
  const bytes=await pdf.save();
  return new File([bytes],'Attached_Work_Photos_'+filenamePart(employee)+'_'+week+'.pdf',{type:'application/pdf'});
 }
 window.wsWorkPhotos={list,add,remove,clearWeek,files,album,removeOldPracticePhotos};
})();
