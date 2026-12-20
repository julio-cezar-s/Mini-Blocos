/* MiniBlocos · Limita a referência natural à área onde o pastor procura curral. */
(function(){
  if(!window.MBWorldOrigin||!VILLAGE)return;
  // A busca do curral chega a VILLAGE.R+64; +14 cobre a área e as margens verificadas por siteOK. Saves antigos mantêm a referência restaurada, sem expansão insegura.\n  const radius=(VILLAGE.R||17)+64+14;
  window.MBWorldOrigin.restrict(Math.floor(VILLAGE.cx),Math.floor(VILLAGE.cz),radius);
})();
