/* MiniBlocos · Limita a referência natural à área onde o pastor procura curral. */
(function(){
  if(!window.MBWorldOrigin||!VILLAGE)return;
  const radius=(VILLAGE.R?VILLAGE.R+4:21)+25;
  window.MBWorldOrigin.restrict(Math.floor(VILLAGE.cx),Math.floor(VILLAGE.cz),radius);
})();
