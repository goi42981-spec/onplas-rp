/* Онплэс: аккуратные значки вместо символов шрифта. Текст страницы не меняется:
   символ остаётся на месте (прозрачным), поверх рисуется значок. */
(function(){
  var MAP={'\u2302':'house','\u2726':'star','\u2727':'star_o','\u263E':'moon','\u2609':'sun','\u2301':'bond','\u2694':'swords','\u269C':'lily'};
  function tag(root){
    var els=(root||document).querySelectorAll('span:not([data-dz-ic])');
    for(var i=0;i<els.length;i++){
      var e=els[i]; if(e.children.length) continue;
      var t=(e.textContent||'').trim(); var n=MAP[t]; if(!n) continue;
      var c=(typeof e.className==='string')?e.className:'';
      if(/text-\[10rem\]/.test(c)) continue; /* большой бледный знак на фоне карточки остаётся как есть */
      e.setAttribute('data-dz-ic',n);
      e.setAttribute('data-dz-kind',/\brounded-full\b/.test(c)?'badge':'inline');
    }
  }
  var q=false;
  function run(){q=false;tag(document);}
  function sched(){if(!q){q=true;requestAnimationFrame(run);}}
  function start(){run();new MutationObserver(sched).observe(document.body,{childList:true,subtree:true,characterData:true});}
  if(document.body) start(); else document.addEventListener('DOMContentLoaded',start);
})();
