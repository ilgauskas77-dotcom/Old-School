'use strict';
(()=>{
 const trigger=document.getElementById('writeReview');
 const dialog=document.getElementById('reviewComingDialog');
 const close=document.getElementById('closeReviewComing');
 trigger.addEventListener('click',()=>{
  if(typeof dialog.showModal==='function'){
   window.wsShowDialog(dialog);
  }else{
   alert([dialog.querySelector('h2'),...dialog.querySelectorAll('p')].map(node=>node.textContent).join('\n\n'));
  }
 });
 close.addEventListener('click',()=>dialog.close());
})();

(()=>{
 const dialog=document.getElementById('questionDialog');
 const form=document.getElementById('questionForm');
 const nameField=document.getElementById('questionName');
 const messageField=document.getElementById('questionMessage');
 const send=document.getElementById('sendQuestion');
 const status=document.getElementById('questionStatus');
 let lastSubmission;

 for(const id of ['startAskQuestion','toolsAskQuestion']){
  document.getElementById(id).addEventListener('click',()=>window.wsShowDialog(dialog));
 }
 document.getElementById('closeQuestion').addEventListener('click',()=>dialog.close());
 form.addEventListener('input',()=>{status.textContent='';});
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(send.disabled)return;
  const name=nameField.value.trim();
  const message=messageField.value.trim();
  if(!message){
   status.textContent='Enter your question.';
   messageField.focus();
   return;
  }
  if(!navigator.onLine||document.getElementById('refreshApp').getAttribute('aria-pressed')==='true'){
   status.textContent='Switch to Online mode in Tools and connect to the internet to send your question.';
   return;
  }

  send.disabled=true;
  nameField.readOnly=true;
  messageField.readOnly=true;
  status.textContent='Sending…';
  try{
   if(lastSubmission?.name!==name||lastSubmission?.message!==message){
    lastSubmission={name,message,requestId:crypto.randomUUID()};
   }
   const response=await fetch('/api/question',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(lastSubmission)
   });
   const result=await response.json();
   if(!response.ok||result.ok!==true){
    status.textContent=result.error||'Your question could not be sent. Please try again.';
    return;
   }
   form.reset();
   lastSubmission=undefined;
   status.textContent='Question sent to Ilgo.';
  }catch{
   status.textContent='Sending could not be confirmed. Please try again.';
  }finally{
   send.disabled=false;
   nameField.readOnly=false;
   messageField.readOnly=false;
  }
 });
})();
