/* Keep the same navigation controls; move them only on desktop. */
(()=>{'use strict';
const media=matchMedia('(min-width:1024px)');
const nav=document.querySelector('.bottom-nav'),header=document.querySelector('body>header');
if(!nav||!header)return;
const marker=document.createComment('Original mobile navigation position');nav.before(marker);
function arrange(){if(media.matches){header.insertBefore(nav,header.querySelector('.header-actions'))}else{marker.after(nav)}}
arrange();media.addEventListener('change',arrange);
const reveal=window.wsRevealAction;
window.wsRevealAction=function(id){
 if(!media.matches)return reveal?.(id);
 const target=document.getElementById(id);if(!target||document.body.dataset.page!=='week')return;
 const rect=target.getBoundingClientRect(),upper=header.getBoundingClientRect().bottom+16,lower=innerHeight-24;
 let distance=0;if(rect.bottom>lower)distance=rect.bottom-lower;else if(rect.top<upper)distance=rect.top-upper;
 if(distance)scrollBy({top:distance,left:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
};
})();
