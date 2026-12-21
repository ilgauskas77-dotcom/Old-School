'use strict';
// Lazy-load heavy PDF libraries only when Preview or Save/Send is requested.
let wsPdfLibsPromise=null;
window.wsEnsurePdfLibraries=function(){
  if(window.PDFLib&&window.fontkit)return Promise.resolve();
  if(wsPdfLibsPromise)return wsPdfLibsPromise;
  const loadScript=src=>new Promise((resolve,reject)=>{
    const existing=document.querySelector(`script[src="${src}"]`);
    if(existing){existing.addEventListener('load',resolve,{once:true});existing.addEventListener('error',()=>reject(Error('Could not load '+src)),{once:true});return;}
    const script=document.createElement('script');
    script.src=src;script.async=true;
    script.onload=resolve;
    script.onerror=()=>reject(Error('Could not load '+src));
    document.head.append(script);
  });
  wsPdfLibsPromise=Promise.all([
    window.PDFLib?Promise.resolve():loadScript('vendor/pdf-lib.min.js'),
    window.fontkit?Promise.resolve():loadScript('vendor/fontkit.min.js')
  ]).catch(err=>{wsPdfLibsPromise=null;throw err});
  return wsPdfLibsPromise;
};
// Use the original SPV Timesheet Online A4 PDF template and layout.
window.createPhotoTimesheetPDF=async function(draft,trade){
  await window.wsEnsurePdfLibraries();
  if(!window.PDFLib||!window.fontkit)throw Error('PDF library unavailable. Refresh the page.');
  const paths=['assets/SPV-Blank-Timesheet.pdf','assets/font-regular.otf','assets/font-bold.otf','assets/layout.json'];
  const buffers=await Promise.all(paths.map(async p=>{const r=await fetch(p);if(!r.ok)throw Error('Could not load the original SPV Timesheet template.');return new Uint8Array(await r.arrayBuffer())}));
  const pdf=await PDFLib.PDFDocument.load(buffers[0]);pdf.registerFontkit(fontkit);
  const regular=await pdf.embedFont(buffers[1],{subset:false}),bold=await pdf.embedFont(buffers[2],{subset:false});
  const layout=JSON.parse(new TextDecoder().decode(buffers[3]));
  window.wsOriginalPdfLayout=layout; // Reuse the actual template coordinates for preview-only highlights.
  const page=pdf.getPage(0);
  const ink=PDFLib.rgb(.06,.08,.10);
  const clean=text=>String(text??'').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g,' ').replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/[\u2013\u2014]/g,'-');
  const wrap=(value,font,size,width)=>{
    const lines=[];
    for(const paragraph of clean(value).split('\n')){
      let line='';
      for(let word of paragraph.trim().split(/\s+/)){
        if(!word)continue;
        while(font.widthOfTextAtSize(word,size)>width){
          let cut=word.length-1;while(cut>1&&font.widthOfTextAtSize(word.slice(0,cut),size)>width)cut--;
          if(line){lines.push(line);line='';}lines.push(word.slice(0,cut));word=word.slice(cut);
        }
        const merged=line?line+' '+word:word;
        if(font.widthOfTextAtSize(merged,size)>width&&line){lines.push(line);line=word;}else line=merged;
      }
      lines.push(line);
    }
    return lines;
  };
  function put(value,x,y,width,height,preferred=9,font=regular,field='field'){
    const text=clean(value);if(!text.trim())return;
    let size=preferred,lines=[];
    while(size>=5.5){lines=wrap(text,font,size,width);if(lines.length*size*1.2<=height)break;size-=.5}
    if(size<5.5)throw Error(field+' has too much text for the official SPV sheet. Shorten the entry and open Preview again.');
    for(const [i,line] of lines.entries())page.drawText(line,{x,y:y-i*size*1.2,size,font,color:ink});
  }
  const weekDate=(date)=>{
    if(!/^\d{4}-\d\d-\d\d$/.test(date||''))return '';
    return new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
  };
  // Match the on-screen premiumDescription logic. Do not invent afternoon work.
  function description(d,period){
    const manual=d[period+'Manual'];
    if(manual!==null&&manual!==undefined)return String(manual).replace(/[☕🚗]/gu,'').trim();
    const tasks=Array.isArray(d.tasks)?d.tasks.filter(t=>t&&typeof t.text==='string'&&t.text.trim()):[];
    const explicit=tasks.filter(t=>t.period===period).map(t=>t.text.trim());
    const allDay=tasks.filter(t=>t.period==='day').map(t=>t.text.trim());
    if(explicit.length)return explicit.join('; ').replace(/[☕🚗]/gu,'').trim();
    if(allDay.length)return (period==='am'?allDay.join('; '):'Continued '+allDay.join('; ')).replace(/[☕🚗]/gu,'').trim();
    return '';
  }
  // The paper template has an existing offset used by the original premium app.
  page.pushOperators(PDFLib.pushGraphicsState(),PDFLib.concatTransformationMatrix(1,0,0,1,0,-22));
  put(draft.employee,124,795,194,14,10,regular,'Employee');
  put(draft.weekConfirmed===false?'':weekDate(draft.week),365,795,181,14,10,regular,'Week commencing');
  put(draft.foreman||'',123,773,176,14,10,regular,'Foreman');
  // Never generate a signature; embed only an actual signature drawn by the foreman.
  if(typeof draft.signature==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(draft.signature)){
    // Crop transparent margins before scaling: the full-width drawing pad used
    // to shrink the actual ink to a tiny, faint 14pt signature.
    let png=draft.signature;
    try{
      const img=new Image();img.src=draft.signature;await img.decode();
      const scan=document.createElement('canvas');scan.width=img.naturalWidth;scan.height=img.naturalHeight;
      const cx=scan.getContext('2d',{willReadFrequently:true});cx.drawImage(img,0,0);
      const pixels=cx.getImageData(0,0,scan.width,scan.height).data;
      let l=scan.width,r=0,t=scan.height,b=0;
      for(let y=0;y<scan.height;y++)for(let x=0;x<scan.width;x++){
        if(pixels[(y*scan.width+x)*4+3]>45){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}
      }
      if(r>=l&&b>=t){const margin=8;l=Math.max(0,l-margin);t=Math.max(0,t-margin);r=Math.min(scan.width-1,r+margin);b=Math.min(scan.height-1,b+margin);
        const out=document.createElement('canvas');out.width=r-l+1;out.height=b-t+1;
        out.getContext('2d').drawImage(scan,l,t,out.width,out.height,0,0,out.width,out.height);
        png=out.toDataURL('image/png');}
    }catch{}
    const sign=await pdf.embedPng(png);
    const ratio=Math.min(150/sign.width,23/sign.height);
    page.drawImage(sign,{x:396,y:765,width:sign.width*ratio,height:sign.height*ratio});
  }
  let totalHours=0,totalLodge=0;
  const keys=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const photoCounts=new Map();
  try{
    for(const photo of await window.wsWorkPhotos.list(draft.week)){
      const key=photo.day+'|'+photo.period;
      photoCounts.set(key,(photoCounts.get(key)||0)+1);
    }
  }catch{} // An unavailable photo store must never block the official timesheet.
  for(const [i,d] of draft.days.entries()){
    const worked=typeof d.workMarked==='boolean'?d.workMarked:(draft.weekTemplate==='long'||(draft.weekTemplate==='six'&&i<6)||(draft.weekTemplate==='standard'&&i<5));
    if(worked){totalHours+=Number(d.hours)||0;totalLodge+=Number(d.lodge)||0;}
    const top=layout.rowTop-i*layout.rowHeight;
    const site=[d.job,d.site,d.town].filter(Boolean).join('\n')||'';
    const values=worked?[d.start,d.finish,d.lodge?String(Number(d.lodge)):'',d.hours,site,description(d,'am'),description(d,'pm')]:['','','','','','',''];
    if(!worked){
      const weekendOff=i>=5&&[5,6].every(k=>{const day=draft.days[k];return !(typeof day.workMarked==='boolean'?day.workMarked:(draft.weekTemplate==='long'||(draft.weekTemplate==='six'&&k<6)||(draft.weekTemplate==='standard'&&k<5)));});
      // Position the pale labels around the Site / Description column divider (x=292).
      // Keep DAY in place; give OFF a little breathing room beyond the line.
      const watermarkStyle={y:top-layout.rowHeight/2,size:20,font:bold,color:PDFLib.rgb(.70,.75,.81),opacity:.33};
      if(weekendOff){
        // WEEK sits in the Site cell, with END OFF continuing into Description.
        page.drawText('WEEKEND OFF',{...watermarkStyle,x:230});
      }else{
        page.drawText('DAY',{...watermarkStyle,x:245});
        page.drawText('OFF',{...watermarkStyle,x:295});
      }
    }
    for(let j=0;j<values.length;j++){
      const x=layout.columns[j+1]+4,width=layout.columns[j+2]-x-4;
      const count=worked&&j>=5?photoCounts.get(i+'|'+(j===5?'am':'pm'))||0:0;
      put(values[j]||'',x,top-14,width-(count?22:0),layout.rowHeight-19,j>=4?8.5:8,regular,keys[i]+' '+(['start','finish','lodge','hours','site','before break','after break'][j]));
      if(count){
        // Small vector camera and count; never rely on emoji fonts in the PDF.
        // Anchor the photo counter to the BOTTOM-RIGHT of the actual PDF cell.
        const left=layout.columns[j+2]-26,bottom=top-layout.rowHeight+6;
        page.drawRectangle({x:left,y:bottom,width:22,height:15,borderRadius:3,borderWidth:.6,borderColor:PDFLib.rgb(.58,.74,.89),color:PDFLib.rgb(.90,.96,1)});
        page.drawRectangle({x:left+2.5,y:bottom+4.5,width:9,height:6.5,borderWidth:.7,borderColor:PDFLib.rgb(.16,.36,.59)});
        page.drawCircle({x:left+7,y:bottom+7.7,size:1.8,borderWidth:.6,borderColor:PDFLib.rgb(.16,.36,.59)});
        page.drawText(String(count),{x:left+14,y:bottom+4.3,size:7.7,font:bold,color:PDFLib.rgb(.16,.36,.59)});
      }
    }
  }
  if(totalLodge)put('£'+totalLodge.toFixed(2),158,layout.totalsY,32,12,8,bold,'Total lodge');
  if(totalHours)put(Number(totalHours.toFixed(2)).toString(),194,layout.totalsY,32,12,8,bold,'Total hours');
  page.pushOperators(PDFLib.popGraphicsState());
  pdf.setTitle('SPV Timesheet - '+clean(draft.employee)+' - '+draft.week);
  pdf.setAuthor('SPV Old School');
  pdf.setSubject('Worker-reviewed weekly timesheet. Foreman signature only if drawn by the foreman.');
  const bytes=await pdf.save();
  return new Blob([bytes],{type:'application/pdf'});
};
window.timesheetPdfFileName=draft=>{
  const employee=(draft.employee||'Worker').trim().replace(/[^a-z0-9_-]+/gi,'_').replace(/^_+|_+$/g,'')||'Worker';
  return 'SPV_Timesheet_'+employee+'_'+draft.week+'.pdf';
};
