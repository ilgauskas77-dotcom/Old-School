'use strict';
(()=>{
const $=id=>document.getElementById(id);
const icons={details:'<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 8h6M9 12h6M9 16h4"/>',photos:'<path d="M4 6h4l2-3h4l2 3h4v14H4z"/><circle cx="12" cy="13" r="4"/>',week:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-13 4h2m4 0h2"/>',tools:'<path d="m14 6 4 4-8 8-4-4zM5 15l-2 6 6-2M14 6l3-3 4 4-3 3"/>'};
// The playful Old School identity is separate from the official SPV PDF header.
document.querySelector('.oldschool-hero-spv').textContent='S.P.V.';
const brandTitle=document.querySelector('.snap-brand-title');
const mainTitle=document.createElement('span');mainTitle.className='snap-brand-main';mainTitle.textContent='Old School';
const punTitle=document.createElement('span');punTitle.className='snap-brand-the';punTitle.textContent='Time… sheet';
brandTitle.replaceChildren(mainTitle,punTitle);
// Use the same release label as Tools and the online update check.
const releaseLabel=$('appRelease').textContent;
const versionMarker=document.createElement('button');versionMarker.type='button';versionMarker.className='ws-visible-version';versionMarker.textContent=releaseLabel;
 versionMarker.setAttribute('aria-haspopup','dialog');versionMarker.setAttribute('aria-label','Old School '+releaseLabel);
document.querySelector('main').append(versionMarker);
const versionDialog=document.createElement('dialog');versionDialog.className='ws-version-dialog';versionDialog.setAttribute('aria-labelledby','wsVersionDialogTitle');
versionDialog.innerHTML='<div class="ws-version-dialog-inner"><span class="ws-version-dialog-kicker">OLD SCHOOL · </span><h2 id="wsVersionDialogTitle">Sound, la!</h2><p>Save a job site postcode in Tools, then get driving directions with Apple Maps.</p><button type="button" class="ws-version-dialog-close">Nice one, la! ✓</button></div>';
versionDialog.querySelector('.ws-version-dialog-kicker').textContent='OLD SCHOOL · '+releaseLabel;
document.body.append(versionDialog);
versionMarker.addEventListener('click',()=>{if(typeof versionDialog.showModal==='function')window.wsShowDialog(versionDialog);else alert(versionDialog.querySelector('p').textContent)});
versionDialog.querySelector('.ws-version-dialog-close').addEventListener('click',()=>versionDialog.close());
versionDialog.addEventListener('click',event=>{if(event.target===versionDialog)versionDialog.close()});
// Keep the second line optically the same width as "Old School" at every size.
function alignBrandLines(){
 punTitle.style.removeProperty('font-size');
 const mainWidth=mainTitle.getBoundingClientRect().width;
 const secondWidth=punTitle.getBoundingClientRect().width;
 if(mainWidth&&secondWidth){
  const normal=parseFloat(getComputedStyle(punTitle).fontSize);
  const size=Math.min(25.5,Math.max(normal,normal*mainWidth/secondWidth));
  punTitle.style.setProperty('font-size',size.toFixed(2)+'px','important');
 }
}
requestAnimationFrame(alignBrandLines);
document.fonts?.ready.then(alignBrandLines);
window.addEventListener('resize',()=>requestAnimationFrame(alignBrandLines));
document.querySelector('header .brand').setAttribute('aria-label','Old School Time… sheet home');
document.title='Old School Time… sheet';
const labels={details:['Start','Enter your details and choose your working week.'],week:['Timesheet','Choose One day or Full week to get started.'],tools:['Tools','Useful shortcuts. All in one place.']};
const helpLabel=document.createElement('span');helpLabel.className='ws-how-to-use-label';helpLabel.textContent='How to use';$('stepHelpOpen').append(helpLabel);
// A compact two-line week list is consistent on iPhone and Android; the
// original select stays in the DOM as the saved-data source of truth.
$('week').hidden=true;$('chooseMonday').hidden=false;
const startWeekLabel=$('week').closest('label');
if(startWeekLabel?.firstChild)startWeekLabel.firstChild.textContent='Week commencing';
$('week').setAttribute('aria-label','Choose week commencing: this week or up to three weeks ago');
const startGrid=document.querySelector('.basics .grid.three');
const startWeekRow=startGrid.querySelector('.week-choice-row');
const startEmployee=$('employee').closest('label');
const startForeman=$('foreman').closest('.foreman-row');
const startNamesRow=document.createElement('div');startNamesRow.className='ws-start-names-row';
startNamesRow.append(startEmployee,startForeman);
startGrid.replaceChildren(startWeekRow,startNamesRow);
$('foreman').placeholder='Enter name';
// Avoid Safari's automatic extra scroll when tapping across an open keyboard.
startNamesRow.addEventListener('pointerdown',event=>{
 if(!matchMedia('(max-width:600px)').matches||event.pointerType!=='touch')return;
 const next=event.target.closest('input');
 const active=document.activeElement;
 if(!next||!next.matches('#employee,#foreman')||!active?.matches?.('#employee,#foreman')||next===active)return;
 event.preventDefault();
 next.focus({preventScroll:true});
 next.setSelectionRange(next.value.length,next.value.length);
});
// Smooth keyboard flow: Employee -> Foreman -> Open timesheet.
$('employee').addEventListener('keydown',event=>{
 if(event.key==='Enter'){event.preventDefault();$('foreman').focus({preventScroll:true});}
});
$('foreman').addEventListener('keydown',event=>{
 if(event.key==='Enter'){event.preventDefault();$('foreman').blur();$('detailsContinue').click();}
});
const workDaySelect=$('hoursTemplate');
const workDayLabel=workDaySelect.closest('label');
workDayLabel.firstChild.textContent='Working days';
workDayLabel.classList.add('ws-working-days-hidden');
function updateWorkingDayLabels(){
 for(const [value,full] of [['standard','Monday to Friday'],['six','Monday to Saturday'],['long','Monday to Sunday']]){
  const option=Array.from(workDaySelect.options).find(item=>item.value===value);
  if(option)option.textContent=full;
 }
}
updateWorkingDayLabels();
if('scrollRestoration' in history)history.scrollRestoration='manual';
const toolsPage=document.querySelector('.tools-page');
function resetPagePosition(next){
 window.scrollTo({top:0,left:0,behavior:'instant'});
 document.documentElement.scrollTop=0;
 document.body.scrollTop=0;
 if(next==='week'){
  const grid=document.querySelector('#sheetMainBody .ws-grid-scroll');
  if(grid){grid.scrollTop=0;grid.scrollLeft=0;}
 }
}
window.wsNavigate=(next)=>{
 if(next==='photos')next='week';
 if(!labels[next])return;
 const changing=document.body.dataset.page!==next;
 if(changing)window.wsResetViewZoom();
 const focused=document.activeElement;
 if(focused&&focused.matches('input,textarea,select'))focused.blur();
 document.body.dataset.page=next;
 toolsPage.hidden=next!=='tools';
 $('stepHelpOpen').setAttribute('aria-label','How to use');
 document.body.dataset.mobileStep=next;
 document.body.dataset.desktopStep=next;
 document.body.dataset.mobileReview='false';
 document.documentElement.classList.remove('ws-header-hidden');
 $('pageTitle').textContent=labels[next][0];
 $('pageSubtitle').textContent=labels[next][1];
 document.querySelectorAll('[data-destination]').forEach(b=>{const on=b.dataset.destination===next;b.setAttribute('aria-current',on?'page':'false')});
 if(changing&&next==='week')window.wsResetTimesheetViewForNavigation?.();
 resetPagePosition(next);
 requestAnimationFrame(()=>{
  resetPagePosition(next);
  requestAnimationFrame(()=>resetPagePosition(next));
 });
 window.wsOnPageChangeForUpdate?.();
};
for(const key of Object.keys(labels)){const b=document.createElement('button');b.type='button';b.dataset.destination=key;const number={details:1,week:2}[key];b.innerHTML=(number?`<span class="nav-step-number" aria-hidden="true">${number}</span>`:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="14" rx="3"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 11v3h4v-3"/></svg>`)+`<span>${labels[key][0]}</span>`;b.onclick=()=>window.wsNavigate(key);document.querySelector('.bottom-nav').append(b)}
$('toolsGuide').onclick=()=>$('aboutOpen').click();
const privacyDialog=$('privacyDialog');
$('privacyOpen').onclick=()=>window.wsShowDialog(privacyDialog);
$('privacyClose').onclick=()=>privacyDialog.close();
$('checkMissingDetails').textContent='Timesheet check';
$('detailsContinue').textContent='Open timesheet →';$('detailsContinue').className='button primary';$('detailsBack').hidden=true;
const startHelp=document.createElement('button');
startHelp.id='wsStartHelp';startHelp.type='button';startHelp.className='button secondary ws-start-help';
startHelp.textContent='How to use?';
startHelp.setAttribute('aria-label','How to use this timesheet');
startHelp.onclick=()=>$('stepHelpOpen').click();
$('detailsContinue').after(startHelp,$('startAskQuestion'));
// The hero tells the story on its own; keep its lower half free of small print.
$('photoContinue').onclick=()=>$('detailsContinue').click();
const theme=$('themeToggle');function applyTheme(dark){document.documentElement.dataset.theme=dark?'dark':'light';theme.textContent=dark?'Light':'Dark';theme.setAttribute('aria-pressed',String(dark));document.querySelector('meta[name="color-scheme"]').content=dark?'dark':'light';document.querySelector('meta[name="theme-color"]').content=dark?'#171b21':'#f5f6f8';}let saved;try{saved=localStorage.getItem('ws-navigation-theme')}catch{}applyTheme(saved==='dark');theme.onclick=()=>{const dark=document.documentElement.dataset.theme!=='dark';applyTheme(dark);try{localStorage.setItem('ws-navigation-theme',dark?'dark':'light')}catch{}};
document.querySelector('.brand').onclick=e=>{e.preventDefault();window.wsNavigate('details')};
// Reveal the next action after a modal closes, clear of both fixed bars.
window.wsRevealAction=(id)=>{
 const target=$(id);if(!target||document.body.dataset.page!=='week')return;
 const bounds=target.getBoundingClientRect();
 const header=document.querySelector('header').getBoundingClientRect();
 const footer=document.querySelector('.bottom-nav').getBoundingClientRect();
 const viewport=window.visualViewport;
 const top=Math.max(header.bottom,viewport?.offsetTop||0)+12;
 const bottom=Math.min(footer.top,viewport?(viewport.offsetTop+viewport.height):window.innerHeight)-16;
 let distance=0;if(bounds.bottom>bottom)distance=bounds.bottom-bottom;
 else if(bounds.top<top)distance=bounds.top-top;
 if(distance)window.scrollBy({top:distance,left:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
};
// Use the visible viewport when the mobile keyboard opens or closes.
const viewport=window.visualViewport;
let viewportMaximum=viewport?.height||window.innerHeight,keyboardWasOpen=false,viewportFrame=0;
function revealWithinViewport(target,keyboard){
 if(!target)return;const rect=target.getBoundingClientRect();
 const viewTop=viewport?.offsetTop||0;
 const upper=Math.max(viewTop,document.querySelector('header').getBoundingClientRect().bottom)+12;
 const viewBottom=viewTop+(viewport?.height||window.innerHeight);
 const lower=(keyboard?viewBottom:Math.min(viewBottom,document.querySelector('.bottom-nav').getBoundingClientRect().top))-16;
 const distance=rect.height>lower-upper?rect.top-upper:rect.bottom>lower?rect.bottom-lower:rect.top<upper?rect.top-upper:0;
 if(distance)window.scrollBy({top:distance,behavior:'instant'});
}
// A tap on an empty Employee / Foreman field in Full week must keep the iOS
// keyboard activation inside that tap. Reveal the input AFTER the navigation's
// two scroll resets and again when Safari reports its smaller keyboard viewport.
let routedStartInput=null;
window.wsFocusStartInput=(field)=>{
 const input=$(field);
 if(!input||!input.matches('#employee,#foreman'))return false;
 window.wsNavigate('details');
 routedStartInput=input;
 input.focus({preventScroll:true});
 const reveal=()=>{
  if(document.body.dataset.page!=='details'||document.activeElement!==input)return;
  if(document.querySelector('dialog[open]'))return;
  revealWithinViewport(input,true);
 };
 requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(reveal)));
 setTimeout(reveal,180);
 setTimeout(reveal,440);
 input.addEventListener('blur',()=>{if(routedStartInput===input)routedStartInput=null},{once:true});
 return true;
};
function updateViewport(){
 if(!viewport||!window.matchMedia('(max-width:600px)').matches)return;
 if(viewport.scale>1.01)return;
 const focused=document.activeElement,editing=focused?.matches('input:not([type=checkbox]):not([type=file]),textarea,select');
 if(!editing)viewportMaximum=Math.max(viewportMaximum,viewport.height);
 const keyboard=Boolean(editing&&viewportMaximum-viewport.height>140);
 document.documentElement.classList.toggle('ws-keyboard',keyboard);
 document.documentElement.style.setProperty('--ws-keyboard-inset',Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop)+'px');
 // Direct taps on Start already scroll correctly in Safari. Only a field
 // opened from Timesheet needs correction when the keyboard finishes opening.
 if(document.body.dataset.page==='details'){
  if(keyboard&&routedStartInput===focused&&!document.querySelector('dialog[open]'))
   revealWithinViewport(focused,true);
  keyboardWasOpen=keyboard;return;
 }
 // A modal picker positions its own input above the keyboard. Scrolling the
 // page underneath it used to push the picker off-screen on iPhone Safari.
 if(keyboard&&!document.querySelector('dialog[open]'))revealWithinViewport(focused,true);
 else if(keyboardWasOpen){
  const page=document.body.dataset.page;
  const action=$(page==='details'?'detailsContinue':'previewPDF');
  if(!document.querySelector('dialog[open]'))revealWithinViewport(action,false);
 }
 keyboardWasOpen=keyboard;
}
function scheduleViewport(){cancelAnimationFrame(viewportFrame);viewportFrame=requestAnimationFrame(updateViewport);}
viewport?.addEventListener('resize',scheduleViewport);
window.addEventListener('orientationchange',()=>{viewportMaximum=viewport?.height||window.innerHeight;scheduleViewport()});
document.addEventListener('focusin',()=>setTimeout(scheduleViewport,250));
document.addEventListener('focusout',()=>setTimeout(scheduleViewport,250));
// Auto-hide the fixed top header while scrolling down on phones to free reading space.
{
 let lastScrollY=window.scrollY||0,scrollTicking=false;
 const updateHeaderVisibility=()=>{
  scrollTicking=false;
  const root=document.documentElement;
  if(!matchMedia('(max-width:1023px)').matches||root.classList.contains('ws-keyboard')||document.querySelector('dialog[open]')){
   root.classList.remove('ws-header-hidden');lastScrollY=window.scrollY||0;return;
  }
  const y=Math.max(0,window.scrollY||0),delta=y-lastScrollY;
  if(y<64||delta<-12)root.classList.remove('ws-header-hidden');
  else if(delta>18&&y>110)root.classList.add('ws-header-hidden');
  lastScrollY=y;
 };
 window.addEventListener('scroll',()=>{if(!scrollTicking){scrollTicking=true;requestAnimationFrame(updateHeaderVisibility);}},{passive:true});
 window.addEventListener('resize',updateHeaderVisibility,{passive:true});
}
// Each page keeps its own natural action position.
window.wsNavigate('details');
})();

// Short, page-specific instructions, shared by all navigation steps.
(()=>{
 const dialog=document.getElementById('stepHelpDialog');
 const helpButton=document.getElementById('stepHelpOpen');
 const guideHtml=`<span class="ws-guide-step"><span class="ws-guide-number">1</span><span><strong>Start</strong><span class="ws-guide-copy">Choose the week commencing and enter the employee and foreman names. Tap <b>Open timesheet</b>.</span></span></span>
 <span class="ws-guide-step"><span class="ws-guide-number">2</span><span><strong>Fill in the days</strong><span class="ws-guide-copy">Choose a day. Mark it as worked or off, then add the site, hours and work before and after break. Photos are optional.</span></span></span>
 <span class="ws-guide-step"><span class="ws-guide-number">3</span><span><strong>Check and share</strong><span class="ws-guide-copy">Tap <b>Check</b> to find gaps and get the foreman to sign. Open <b>Preview</b>, then tap <b>Save or Send</b> when complete.</span></span></span>`;
 const lessMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 let closing=false,helpAnimation=null;
 const setHelpOrigin=()=>{
  const source=document.body.dataset.page==='details'&&document.getElementById('wsStartHelp')?document.getElementById('wsStartHelp'):helpButton;
  const trigger=source.getBoundingClientRect(),panel=dialog.getBoundingClientRect();
  dialog.style.transformOrigin=`${trigger.left+trigger.width/2-panel.left}px ${trigger.top+trigger.height/2-panel.top}px`;
 };
 const closeHelp=after=>{
  if(!dialog.open){after?.();return;}
  if(closing)return;
  closing=true;
  helpAnimation?.cancel();
  if(lessMotion()||!dialog.animate){dialog.close();closing=false;after?.();return;}
  const exit=dialog.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.07)'}],{duration:220,easing:'cubic-bezier(.42,0,.85,.35)'});
  exit.onfinish=()=>{dialog.close();closing=false;after?.();};
 };
 document.getElementById('stepHelpOpen').onclick=()=>{
 document.getElementById('stepHelpTitle').textContent='How to use';
 const helpBody=document.getElementById('stepHelpText');
 helpBody.classList.add('ws-guide-steps');
 helpBody.innerHTML=guideHtml;
 window.wsShowDialog(dialog);
 dialog.scrollTop=0;
 setHelpOrigin();
 if(!lessMotion()&&dialog.animate){helpAnimation=dialog.animate([{opacity:0,transform:'scale(.07)'},{opacity:1,transform:'scale(1)'}],{duration:380,easing:'cubic-bezier(.16,.85,.22,1)'});}
 };
 for(const id of ['stepHelpClose','stepHelpDone'])document.getElementById(id).onclick=()=>closeHelp();
 dialog.addEventListener('cancel',event=>{event.preventDefault();closeHelp();});
 dialog.addEventListener('close',()=>{closing=false;helpAnimation=null;});
 dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeHelp();}});
})();

