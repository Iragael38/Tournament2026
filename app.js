// Tournoi de badminton à la mêlée — toute la logique de l'appli.
//
// Organisation :
//  1. Données : un seul objet S (joueurs, matchs, réglages), enregistré dans le navigateur (localStorage).
//  2. Calculs : stats(), queue(), ranking() recalculent tout à partir des matchs ; rien d'autre n'est stocké.
//  3. Tirage : plan() choisit les joueurs de tous les terrains à remplir et forme les paires en limitant les répétitions.
//  Chaque match passe par trois états : 'prop' (proposé, équipes modifiables), 'live' (équipes validées, en jeu), 'done' (score validé).
//  4. Affichage : render() redessine l'onglet courant à partir de S (vCourts, vPlayers, vRank, vStats, vMatches, vSettings).
//  5. Actions : un seul écouteur de clics lit l'attribut data-act du bouton, modifie S puis appelle commit().
{
const KEY='badmelee-v1';
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fresh=()=>({name:'Tournoi de décembre',courts:6,target:21,auto:true,players:[],matches:[],seq:1});
// Identifiants : joueurs et matchs partagent le compteur S.seq. Après un chargement (local, en ligne,
// restauration), on recalcule le compteur et on répare d'éventuels doublons laissés par une ancienne version
// (la version en ligne ne contenait pas le compteur, d'où des joueurs ajoutés avec l'identifiant d'un autre).
function fixIds(o){
  if(!o||!Array.isArray(o.players)||!Array.isArray(o.matches))return o;
  let max=0;o.players.forEach(p=>max=Math.max(max,+p.id||0));o.matches.forEach(m=>max=Math.max(max,+m.id||0));
  let next=Math.max(+o.seq||0,max+1),fixed=0;
  const seenP=new Set();o.players.forEach(p=>{if(seenP.has(p.id)){p.id=next++;p.j0=p.j0||0;fixed++}seenP.add(p.id)});
  const seenM=new Set();o.matches.forEach(m=>{if(seenM.has(m.id)){m.id=next++;fixed++}seenM.add(m.id)});
  o.seq=next;if(fixed)o.repaired=(o.repaired||0)+fixed;
  return o;
}
const load=()=>{try{const t=localStorage.getItem(KEY);return t?fixIds(JSON.parse(t)):null}catch(e){return null}};
// Mode spectateur : lien ?voir=<identifiant>. Lecture seule, rien n'est enregistré sur l'appareil.
const VIEW_ID=(new URLSearchParams(location.search).get('voir')||'').replace(/[^A-Za-z0-9_-]/g,'').slice(0,40);
const RO=!!VIEW_ID;
const saveLocal=()=>{if(RO)return;try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}};
const save=()=>{saveLocal();cloudQueue()};
let S=RO?Object.assign(fresh(),{name:'Chargement…'}):(load()||fresh()), tab='courts', editing=null, notes={}, bulk='';
const repairMsg=n=>`Réparation automatique : ${n} identifiant${n>1?'s':''} en double corrigé${n>1?'s':''} (joueurs ajoutés après un chargement depuis la version en ligne). Vérifiez ces joueurs dans l'onglet Joueurs.`;
if(S.repaired){bulk=repairMsg(S.repaired);delete S.repaired;saveLocal()}

// ——— Résultats en ligne (Firebase) ———
// Le module cloud.js n'est chargé qu'à la demande.
// S.cloud = {id, on, ver} : identifiant du tournoi en ligne, publication active, dernière version connue.
let takeOpen=false,cloudMod=null,cloudUser=null,cloudReady=false,cs={st:'',at:0,err:''},pubTimer=null,roState='load',roAt=0,roErr='',roData=null,roVer=0;
// Liste des tournois en ligne (organisateurs), conflit éventuel avec un autre appareil
let onlineList=null,listErr='',conflict=null,forceNext=false,cloudNote='';
// Organisateurs (config/organisateurs) : null = pas encore chargés
let orgs=null,orgErr='',orgMsg='';
function cloudLib(){
  if(cloudMod)return Promise.resolve(cloudMod);
  return import('./cloud.js?v=11').then(m=>{cloudMod=m;m.onUser(u=>{const was=cloudUser;cloudUser=u;cloudReady=true;
    if(u&&!RO){refreshList(!was);loadOrgs();if(S.cloud&&S.cloud.on)cloudQueue()}else{onlineList=null;orgs=null}render()});return m});
}
async function loadOrgs(){
  if(!cloudMod||!cloudUser)return;
  orgErr='';
  try{orgs=await cloudMod.getOrganizers()}
  catch(e){orgs={emails:[],admins:[]};orgErr=(e.code||'').includes('permission')?'Votre adresse Google n\'est pas dans la liste des organisateurs : demandez à un administrateur de vous ajouter.':errMsg(e)}
  render();
}
// Enregistre la liste modifiée, puis la relit pour afficher l'état réel.
async function saveOrgs(next,msg){
  orgMsg='';
  try{await cloudMod.saveOrganizers(next);orgMsg=msg}
  catch(e){orgMsg=(e.code||'').includes('permission')?'Modification refusée : seuls les administrateurs peuvent changer la liste (et chacun doit rester administrateur lui-même).':errMsg(e)}
  await loadOrgs();
}
// Vrai si la personne connectée est administrateur (liste des organisateurs chargée).
const isAdmin=()=>!!(cloudUser&&orgs&&!orgErr&&orgs.admins.includes((cloudUser.email||'').toLowerCase()));
const okEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const localEmpty=()=>!S.players.length&&!S.matches.length;
// Récupère la liste des tournois en ligne ; au premier affichage, charge le plus récent si l'appareil est vide.
async function refreshList(auto){
  if(!cloudMod||!cloudUser)return;
  listErr='';
  try{
    onlineList=await cloudMod.list();
    if(auto&&localEmpty()&&onlineList.length)loadOnline(onlineList[0],true);
  }catch(e){onlineList=[];listErr=(e.code||'').includes('permission')?'Liste des tournois refusée : vérifiez que les nouvelles règles Firestore sont publiées et que votre adresse est dans config/organisateurs.':errMsg(e)}
  render();
}
// Remplace le tournoi de l'appareil par une version en ligne. Les niveaux (non publiés) sont gardés si c'est le même tournoi.
function loadOnline(sum,auto){
  if(!sum||!sum.data)return;
  const lv={};if(S.cloud&&S.cloud.id===sum.id)S.players.forEach(p=>{if(p.lv)lv[p.id]=p.lv});
  S=fixIds(Object.assign(fresh(),JSON.parse(JSON.stringify(sum.data)),{cloud:{id:sum.id,on:true,ver:sum.version}}));
  S.players.forEach(p=>{if(lv[p.id])p.lv=lv[p.id]});
  const rep=S.repaired;delete S.repaired;
  S.cloud.h=rep?'':pubHash(); // version réparée : elle sera renvoyée en ligne
  conflict=null;clearTimeout(pubTimer);saveLocal();cs={st:'ok',at:Date.now(),err:''};
  cloudNote=`${auto?'Cet appareil était vide : ':''}tournoi « ${sum.nom} » chargé depuis la version en ligne (${sum.joueurs} joueurs, ${sum.matchs} matchs terminés).`+(rep?' '+repairMsg(rep):'');
  if(rep)cloudQueue();
  render();
}
const errMsg=e=>{const c=(e&&e.code)||'';
  if(c.includes('permission-denied'))return 'Publication refusée : cette adresse Google n\'est pas dans la liste des organisateurs.';
  if(c.includes('unauthorized-domain'))return 'Ce site n\'est pas autorisé dans Firebase (Authentication › Domaines autorisés).';
  if(c.includes('popup-closed')||c.includes('cancelled-popup'))return 'Connexion annulée.';
  if(c.includes('unavailable')||c.includes('network'))return 'Réseau indisponible : nouvel essai automatique.';
  return 'Erreur : '+((e&&e.message)||e);};
// Version publique du tournoi : pas de niveau des joueurs, pas de sauvegarde interne.
const pubData=()=>({name:S.name,courts:S.courts,target:S.target,cmode:S.cmode||{},seq:S.seq,players:S.players.map(p=>({id:p.id,name:p.name,g:p.g||'',on:p.on,t:p.t})),matches:S.matches});
// Empreinte de la version publique : on n'envoie que si le tournoi a changé depuis le dernier envoi ou chargement.
const pubHash=()=>{const t=JSON.stringify(pubData());let h=5381;for(let i=0;i<t.length;i++)h=(h*33^t.charCodeAt(i))>>>0;return h.toString(36)+t.length};
const viewUrl=()=>location.origin+location.pathname+'?voir='+(S.cloud&&S.cloud.id);
function setCS(st,e){cs={st,at:Date.now(),err:e?errMsg(e):''};const el=document.getElementById('cloudst');if(el)el.innerHTML=csHtml();const k=document.getElementById('kcloud');if(k)k.outerHTML=kCloud()}
const csHtml=()=>({wait:'Modifications en attente d\'envoi…',sending:'Envoi en cours…',offline:'Pas de réseau : les résultats partiront au retour de la connexion.',ok:`Résultats en ligne à jour (${new Date(cs.at).toLocaleTimeString('fr-FR')}).`,error:cs.err,login:'Connectez-vous pour reprendre l\'envoi des résultats.',conflict:'Envoi arrêté : ce tournoi a été modifié depuis un autre appareil.'}[cs.st]||'');
const kCloud=()=>S.cloud&&S.cloud.on&&!RO?`<span id="kcloud" class="kc ${cs.st==='error'||cs.st==='login'||cs.st==='conflict'?'bad':cs.st==='ok'?'okk':''}" title="${esc(csHtml())}">● en ligne</span>`:'';
function cloudQueue(){
  if(RO||!S.cloud||!S.cloud.on)return;
  if(conflict){setCS('conflict');return}
  clearTimeout(pubTimer);setCS('wait');pubTimer=setTimeout(cloudPush,1200);
}
const fmtWhen=t=>t?new Date(t).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'?';
// Encadré affiché quand un autre appareil a modifié le tournoi en ligne
function vConflict(){
  if(!conflict||RO)return '';
  return `<div class="conflict" role="alert"><b>Ce tournoi a été modifié depuis un autre appareil</b>
    <p>Version en ligne du ${fmtWhen(conflict.majLe)} : ${conflict.joueurs} joueurs, ${conflict.matchs} matchs terminés. Sur cet appareil : ${S.players.length} joueurs, ${S.matches.filter(m=>m.st==='done').length} matchs terminés. Pour ne pas écraser le travail de l'autre appareil, l'envoi est arrêté.</p>
    <div class="bar"><button class="pri" data-act="cloudpull">Charger la version en ligne</button><button data-act="cloudforce">Envoyer ma version à la place</button></div>
    <p class="mut">Conseil : une seule personne saisit à la fois. L'autre appareil peut suivre en lecture seule avec le QR code.</p></div>`;
}
async function cloudPush(){
  if(!S.cloud||!S.cloud.on)return;
  try{
    const m=await cloudLib();
    if(!cloudReady)return; // la connexion se rétablit : onUser relancera l'envoi
    if(!cloudUser){setCS('login');return}
    const f=forceNext,h=pubHash();forceNext=false;
    if(!f&&h===S.cloud.h){setCS('ok');return} // rien de nouveau à envoyer
    setCS(navigator.onLine===false?'offline':'sending');
    const v=await m.publish(S.cloud.id,pubData(),S.cloud.ver||0,f);
    if(S.cloud){S.cloud.ver=v;S.cloud.h=h;saveLocal()}
    setCS('ok');
  }catch(e){
    if(e&&e.code==='conflict'){conflict=e.remote;setCS('conflict');render();return}
    setCS('error',e);
  }
}
const newId=()=>{const a=new Uint8Array(12);crypto.getRandomValues(a);return Array.from(a,x=>'abcdefghijkmnpqrstuvwyz23456789'[x%31]).join('')};
// Réglages des graphiques de l'onglet Classement
let podM='pct', barM='pct', barG='all', barAsc=true;
// Onglet Matchs : match mis en évidence (depuis les statistiques) et filtre éventuel ('serres')
let matchFocus=null, mFilter='';
// Ajout rapide d'un joueur (formulaire ouvert ou non, genre choisi) et dernier bilan d'ajout
let quick={open:false,g:''}, addMsg='';
// Dernière validation de scores, pour « Annuler » : [{id: match validé, nid: match proposé ensuite sur ce terrain}]
let undo=null, prefill={};
// Encadré d'aide de la page Terrains (fermé = préférence de l'appareil)
let helpForce=false;
const helpClosed=()=>{try{return localStorage.getItem('badmelee-aide')==='ferme'}catch(e){return false}};
const mNo=m=>S.matches.indexOf(m)+1;
const mDur=m=>m.start&&m.end>m.start?m.end-m.start:0;
const mDesc=m=>`${m.a.map(nm).join(' & ')} contre ${m.b.map(nm).join(' & ')}, ${m.sa}–${m.sb}`;
const P=id=>S.players.find(p=>p.id===id);
const nm=id=>esc(P(id)?.name||'?');
const live=()=>S.matches.filter(m=>m.st==='live');
const props=()=>S.matches.filter(m=>m.st==='prop');
const active=()=>S.matches.filter(m=>m.st==='prop'||m.st==='live');
const busySet=()=>{const s=new Set();active().forEach(m=>[...m.a,...m.b].forEach(i=>s.add(i)));return s};

function stats(){
  const st={};
  S.players.forEach(p=>st[p.id]={j:0,v:0,pf:0,pa:0,last:p.t||0,part:{},opp:{},dur:0,nd:0,cur:0,best:0});
  const add=(x,y,k)=>{if(st[x])st[x][k][y]=(st[x][k][y]||0)+1};
  S.matches.forEach(m=>{
    [[m.a,m.b],[m.b,m.a]].forEach(([t,o])=>{add(t[0],t[1],'part');add(t[1],t[0],'part');t.forEach(x=>o.forEach(y=>add(x,y,'opp')))});
    if(m.st!=='done')return;
    const d=m.start&&m.end>m.start?m.end-m.start:0;
    [[m.a,m.sa,m.sb],[m.b,m.sb,m.sa]].forEach(([t,f,a])=>t.forEach(i=>{const s=st[i];if(!s)return;s.j++;s.pf+=f;s.pa+=a;if(f>a){s.v++;s.cur++;s.best=Math.max(s.best,s.cur)}else s.cur=0;s.last=Math.max(s.last,m.end||0);if(d){s.dur+=d;s.nd++}}));
  });
  // jq : matchs comptés pour l'ordre de passage. Un retardataire reçoit un crédit (j0) égal au nombre de matchs
  // des joueurs présents qui ont le moins joué : il entre dans la file à leur niveau, sans enchaîner les matchs.
  S.players.forEach(p=>st[p.id].jq=st[p.id].j+(p.j0||0));
  return st;
}
// Crédit de matchs à donner à un joueur qui arrive (ou revient) en cours de tournoi.
function catchUp(p,st){
  st=st||stats();
  const others=S.players.filter(x=>x.on&&x!==p&&st[x.id]);
  if(!others.length)return;
  const minQ=Math.min(...others.map(x=>st[x.id].jq));
  p.j0=Math.max(p.j0||0,minQ-st[p.id].j);
}
// Ordre d'attente : moins de matchs joués d'abord, puis celui qui attend depuis le plus longtemps
function queue(st){
  const busy=busySet();
  return S.players.filter(p=>p.on&&!busy.has(p.id)).sort((x,y)=>(st[x.id].jq-st[y.id].jq)||(st[x.id].last-st[y.id].last)||(x.id-y.id));
}
const SPLITS=[[[0,1],[2,3]],[[0,2],[1,3]],[[0,3],[1,2]]];
// Type de match d'un terrain : 'libre' (mélange sans critère) ou 'mixte' (chaque équipe = une femme + un homme).
const modeOf=c=>(S.cmode&&S.cmode[c])||'libre';
const isMixed=m=>[m.a,m.b].every(t=>t.map(i=>P(i)?.g).sort().join('')==='FH');
// ——— Tirage des équipes ———
// 1) Qui joue : ceux qui ont le moins joué (file d'attente). Les joueurs à égalité de priorité sont
//    interchangeables : on garde ceux qui brassent le mieux, au lieu de prendre les suivants dans l'ordre
//    (sinon les 4 joueurs d'un même match, revenus ensemble dans la file, se retrouvent ensemble).
// 2) Quelles équipes : tous les terrains à remplir sont répartis ENSEMBLE, en échangeant des joueurs entre
//    terrains, pour minimiser un coût : partenaire déjà vu, adversaire déjà vu, personne déjà croisée,
//    écart de niveau entre les deux équipes.
const W={partner:12,opp:4,meet:3,level:4,rank:1};
let avoid=null; // pendant un nouveau tirage : paires et groupes de l'ancienne proposition
const pkey=(x,y)=>x<y?x+'-'+y:y+'-'+x;
// Coût d'un match [a0,a1,b0,b1] (équipe 1 = a0,a1 ; équipe 2 = b0,b1)
function matchCost(ids,st,lvOf){
  const [a0,a1,b0,b1]=ids;
  let c=W.partner*((st[a0].part[a1]||0)+(st[b0].part[b1]||0));
  for(const x of [a0,a1])for(const y of [b0,b1])c+=W.opp*(st[x].opp[y]||0);
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){const x=ids[i],y=ids[j];c+=W.meet*((st[x].part[y]||0)+(st[x].opp[y]||0))}
  c+=W.level*Math.abs(lvOf(a0)+lvOf(a1)-lvOf(b0)-lvOf(b1));
  if(avoid){
    if(avoid.pairs.has(pkey(a0,a1)))c+=10;
    if(avoid.pairs.has(pkey(b0,b1)))c+=10;
    if(avoid.groups.has([...ids].sort((x,y)=>x-y).join('-')))c+=20;
  }
  return c;
}
// Prépare les matchs de plusieurs terrains d'un coup. Renvoie [{c,a,b,mode}] et note les terrains mixtes impossibles.
function plan(courts){
  const st=stats(),q=queue(st);
  if(q.length<4||!courts.length)return [];
  const rank=new Map(q.map((p,i)=>[p.id,i])),G=new Map(S.players.map(p=>[p.id,p.g||''])),LV=new Map(S.players.map(p=>[p.id,p.lv||2]));
  const lvOf=i=>LV.get(i)||2,jq=i=>st[i].jq;
  let mix=courts.filter(c=>modeOf(c)==='mixte'),lib=courts.filter(c=>modeOf(c)!=='mixte');
  const F=q.filter(p=>p.g==='F'),H=q.filter(p=>p.g==='H');
  const nMix=Math.min(mix.length,Math.floor(F.length/2),Math.floor(H.length/2));
  mix.slice(nMix).forEach(c=>{cnotes[c]='Pas assez de femmes et d\'hommes en attente pour un match mixte (genre à renseigner dans Joueurs).'});
  mix=mix.slice(0,nMix);
  // Sélection équitable : d'abord les femmes et les hommes des terrains mixtes, puis les suivants de la file
  const sel=[...F.slice(0,2*nMix).map(p=>p.id),...H.slice(0,2*nMix).map(p=>p.id)];
  const rest=q.filter(p=>!sel.includes(p.id));
  const nLib=Math.min(lib.length,Math.floor(rest.length/4));lib=lib.slice(0,nLib);
  sel.push(...rest.slice(0,4*nLib).map(p=>p.id));
  const cs=[...mix,...lib];if(!cs.length)return [];
  // Remplaçants possibles : joueurs non retenus qui n'ont pas plus joué que le dernier retenu
  const bound=Math.max(...sel.map(jq));
  let reserve=q.map(p=>p.id).filter(i=>!sel.includes(i)&&jq(i)<=bound);
  // Placement initial : terrains mixtes F,H,F,H ; terrains libres dans l'ordre
  const pos=[],isMix=cs.map(c=>modeOf(c)==='mixte');
  const fs=sel.filter(i=>G.get(i)==='F'),hs=sel.filter(i=>G.get(i)==='H');
  mix.forEach(()=>pos.push(fs.shift(),hs.shift(),fs.shift(),hs.shift()));
  const others=sel.filter(i=>!pos.includes(i));for(let i=others.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[others[i],others[j]]=[others[j],others[i]]}
  pos.push(...others);
  const okCourt=k=>{if(!isMix[k])return true;const g=i=>G.get(pos[4*k+i]);return g(0)!==g(1)&&g(2)!==g(3)&&g(0)&&g(1)&&g(2)&&g(3)};
  const cc=k=>matchCost(pos.slice(4*k,4*k+4),st,lvOf)+W.rank*pos.slice(4*k,4*k+4).reduce((s,i)=>s+rank.get(i),0);
  const costs=cs.map((c,k)=>cc(k));let total=costs.reduce((a,b)=>a+b,0);
  let best={total,pos:pos.slice()},T=8;
  const iters=2500+900*cs.length;
  for(let it=0;it<iters;it++,T*=0.9985){
    if(reserve.length&&Math.random()<0.25){
      // échange avec un remplaçant (jamais quelqu'un qui a plus joué que le joueur remplacé)
      const p=Math.floor(Math.random()*pos.length),r=Math.floor(Math.random()*reserve.length),x=pos[p],y=reserve[r],k=p>>2;
      if(jq(y)>jq(x))continue;
      pos[p]=y;if(!okCourt(k)){pos[p]=x;continue}
      const nc=cc(k),d=nc-costs[k];
      if(d<=0||Math.random()<Math.exp(-d/Math.max(T,0.05))){costs[k]=nc;total+=d;reserve[r]=x}else pos[p]=x;
    }else{
      const p1=Math.floor(Math.random()*pos.length),p2=Math.floor(Math.random()*pos.length);
      if(p1===p2)continue;
      const k1=p1>>2,k2=p2>>2;
      [pos[p1],pos[p2]]=[pos[p2],pos[p1]];
      if(!okCourt(k1)||!okCourt(k2)){[pos[p1],pos[p2]]=[pos[p2],pos[p1]];continue}
      const n1=cc(k1),n2=k2===k1?n1:cc(k2),d=(n1-costs[k1])+(k2===k1?0:n2-costs[k2]);
      if(d<=0||Math.random()<Math.exp(-d/Math.max(T,0.05))){costs[k1]=n1;if(k2!==k1)costs[k2]=n2;total+=d}else [pos[p1],pos[p2]]=[pos[p2],pos[p1]];
    }
    if(total<best.total-1e-9)best={total,pos:pos.slice()};
  }
  return cs.map((c,k)=>({c,a:best.pos.slice(4*k,4*k+2),b:best.pos.slice(4*k+2,4*k+4),mode:modeOf(c)}));
}
function freeCourts(){const used=new Set(active().map(m=>m.c));const f=[];for(let c=1;c<=S.courts;c++)if(!used.has(c))f.push(c);return f}
// Propose des matchs (équipes modifiables jusqu'à leur validation) sur les terrains donnés ; renvoie le nombre proposé.
let cnotes={}; // messages par terrain libre (ex. pas assez de joueuses pour un match mixte)
function fillCourts(courts){
  courts.forEach(c=>delete cnotes[c]);
  const r=plan(courts);
  r.forEach(m=>S.matches.push({id:S.seq++,c:m.c,a:m.a,b:m.b,st:'prop',mode:m.mode}));
  return r.length;
}
function launch(c){return fillCourts([c])>0}
// Change le type d'un terrain ; un match encore proposé sur ce terrain est retiré puis reproposé.
function setMode(c,mode){
  S.cmode=Object.assign({},S.cmode,{[c]:mode});delete cnotes[c];
  const m=props().find(x=>x.c===c);
  if(m){S.matches=S.matches.filter(x=>x!==m);return true}
  return false;
}
// Place le joueur id à la position slot (0-1 : équipe 1, 2-3 : équipe 2) du match m.
// S'il était déjà sur ce terrain ou sur un autre terrain proposé, les deux joueurs échangent leur place.
function setSlot(m,slot,id){
  const get=(x,k)=>k<2?x.a[k]:x.b[k-2], put=(x,k,v)=>{if(k<2)x.a[k]=v;else x.b[k-2]=v};
  const old=get(m,slot);if(old===id)return;
  m.edited=true;
  for(const o of props()){for(let k=0;k<4;k++){if(get(o,k)===id){put(o,k,old);o.edited=true;put(m,slot,id);return}}}
  put(m,slot,id);
}
// Nouveau tirage : retire les équipes proposées (pas encore validées) et remplit à nouveau tous les terrains libres,
// en évitant de reformer les mêmes paires. Les matchs déjà lancés ne bougent pas.
function redraw(){
  const old=props(),pk=(x,y)=>x<y?x+'-'+y:y+'-'+x;
  avoid={pairs:new Set(old.flatMap(m=>[pk(m.a[0],m.a[1]),pk(m.b[0],m.b[1])])),groups:new Set(old.map(m=>[...m.a,...m.b].sort((x,y)=>x-y).join('-')))};
  S.matches=S.matches.filter(m=>m.st!=='prop');old.forEach(m=>delete notes[m.id]);
  try{return {n:fill(),re:old.length}}finally{avoid=null}
}
function startMatch(m){m.st='live';m.start=Date.now()}
// Vérifie un score saisi. Renvoie un message d'erreur, ou '' si le score est valable.
// Plafond selon le nombre de points : 21 → 30 (règle officielle), 15 → 21, 11 → 15 (convention).
const CAP={21:30,15:21,11:15};
const capOf=t=>CAP[t]||t+9;
// Vérifie un score. Renvoie '' si le score est valable, sinon un message.
// Mode « règles du badminton » : 2 points d'écart et plafond. Un score refusé par ces règles peut être forcé
// (abandon, blessure) : force = vrai. Mode « score libre » (matchs au temps) : tout score est accepté, égalités comprises.
function checkScore(sa,sb,force){
  if(isNaN(sa)||isNaN(sb))return 'Saisissez les deux scores.';
  if(sa<0||sb<0)return 'Les scores doivent être positifs.';
  if(S.scoring==='libre')return '';
  if(sa===sb)return 'Il faut un gagnant : les scores sont égaux.';
  if(force)return '';
  const w=Math.max(sa,sb),l=Math.min(sa,sb),T=S.target,cap=capOf(T),sc=`${w}–${l}`;
  if(w<T)return `${sc} : aucune équipe n'atteint ${T}.`;
  if(w===T&&l<=T-2)return '';
  if(w>T&&w<cap&&l===w-2)return '';
  if(w===cap&&l>=cap-2)return '';
  if(w>cap)return `${sc} n'est pas possible : le match s'arrête à ${cap} points.`;
  if(w===T)return `${sc} n'est pas possible : à ${T-1} partout, il faut 2 points d'écart (${T+1}–${T-1}, ${T+2}–${T}…).`;
  if(w===cap)return `${sc} n'est pas possible : à ${cap} points, l'adversaire a forcément ${cap-2} ou ${cap-1}.`;
  if(l===w-1)return `${sc} n'est pas possible : il faut 2 points d'écart pour gagner.`;
  return `${sc} n'est pas possible : au-delà de ${T}, le match s'arrête dès qu'une équipe a 2 points d'avance (${w}–${w-2}).`;
}
// Un score refusé par les règles peut être forcé ; pas un score manquant, négatif ou à égalité.
const forcible=err=>!!err&&!/^(Saisissez|Les scores|Il faut)/.test(err);
function finish(m,sa,sb){Object.assign(m,{sa,sb,st:'done',end:Date.now()});delete notes[m.id]}
function fill(){return fillCourts(freeCourts())}
function commit(){save();render()}

const fmt=ms=>{const s=Math.max(0,Math.floor(ms/1000));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')};
// Durées lisibles : « 42 min », « 1 h 05 »
const fmtDur=ms=>{const mn=Math.round(ms/60000);return mn<60?`${mn} min`:`${Math.floor(mn/60)} h ${String(mn%60).padStart(2,'0')}`};
const sign=x=>(x>0?'+':x<0?'−':'')+Math.abs(x);
const team=(ids,st)=>ids.map(i=>nm(i)).join('<br>');
// Menu déroulant pour remplacer un joueur d'un terrain proposé par un joueur existant.
// Tri alphabétique des noms (accents et majuscules ignorés)
const byName=(x,y)=>x.localeCompare(y,'fr',{sensitivity:'base'});
const anyMixte=()=>{for(let c=1;c<=S.courts;c++)if(modeOf(c)==='mixte')return true;return false};
// Rencontres passées (matchs validés ou terminés) entre deux joueurs : {p: fois partenaires, o: fois adversaires}
function history(){
  const h=new Map(),bump=(x,y,k)=>{const key=pkey(x,y);const v=h.get(key)||{p:0,o:0};v[k]++;h.set(key,v)};
  S.matches.forEach(m=>{if(m.st==='prop')return;bump(m.a[0],m.a[1],'p');bump(m.b[0],m.b[1],'p');m.a.forEach(x=>m.b.forEach(y=>bump(x,y,'o')))});
  return h;
}
function picker(m,slot,q,st,hist){
  const cur=slot<2?m.a[slot]:m.b[slot-2],mates=[...m.a,...m.b].filter(i=>i!==cur);
  const others=props().filter(o=>o.id!==m.id);
  const opt=(id,label)=>`<option value="${id}">${label}</option>`;
  // Indication pour choisir un remplaçant : déjà partenaire du coéquipier ? combien de rencontres avec les 3 autres ?
  const mate=slot<2?m.a[1-slot]:m.b[3-slot];
  const hint=id=>{
    if(!hist)return '';
    const g=y=>hist.get(pkey(id,y))||{p:0,o:0},pp=g(mate).p,n=mates.reduce((s,y)=>s+g(y).p+g(y).o,0);
    return (pp?` · déjà partenaires ${pp}×`:'')+(n?` · ${n} rencontre${n>1?'s':''}`:'');
  };
  return `<select class="psel" data-mid="${m.id}" data-slot="${slot}" aria-label="Joueur ${slot%2+1} de l'équipe ${slot<2?1:2}, terrain ${m.c}">
    <option value="${cur}" selected>${nm(cur)}</option>
    <optgroup label="Échanger sur ce terrain">${mates.map(i=>({i,n:P(i)?.name||''})).sort((x,y)=>byName(x.n,y.n)).map(x=>opt(x.i,esc(x.n))).join('')}</optgroup>
    ${q.length?`<optgroup label="En attente (matchs joués)">${[...q].sort((x,y)=>byName(x.name,y.name)).map(p=>opt(p.id,`${esc(p.name)} (${st[p.id].j})${p.g?'':' · genre ?'}${hint(p.id)}`)).join('')}</optgroup>`:''}
    ${others.length?`<optgroup label="Autres terrains à valider">${others.flatMap(o=>[...o.a,...o.b].map(i=>({i,c:o.c,n:P(i)?.name||''}))).sort((x,y)=>byName(x.n,y.n)).map(x=>opt(x.i,`${esc(x.n)} · T${x.c}${hint(x.i)}`)).join('')}</optgroup>`:''}
  </select>`;
}

// Dernier match terminé de chaque terrain, pour la ligne « Match précédent · corriger »
function prevLine(c,tv){
  if(tv)return '';
  const pm=S.matches.filter(m=>m.st==='done'&&m.c===c).pop();
  return pm?`<p class="prev">Match précédent (n°${mNo(pm)}) : ${pm.sa}–${pm.sb} <button class="linkb" data-act="gomatch" data-id="${pm.id}" data-edit="1">corriger</button></p>`:'';
}
function grid(st,tv){
  const am=active(),q=queue(st),max=Math.max(S.courts,...am.map(m=>m.c),0),hist=tv?null:history();
  let h='';
  for(let c=1;c<=max;c++){
    const m=am.find(x=>x.c===c),note=m&&notes[m.id]?esc(notes[m.id]):'',md=modeOf(c);
    const mbtn=tv?`<span class="mode">${md==='mixte'?'Mixte':'Libre'}</span>`:`<button class="mode${md==='mixte'?' mx':''}" data-act="cmode" data-c="${c}" title="Changer le type de match de ce terrain">${md==='mixte'?'Mixte':'Libre'}</button>`;
    if(!m){h+=`<div class="court free"><div class="ch"><b>Terrain ${c}</b>${c<=S.courts?mbtn:''}</div><span>Libre</span>${c<=S.courts&&!tv?`<button class="pri" data-act="launch" data-c="${c}" ${q.length<4?'disabled':''}>Proposer un match</button>`:''}${cnotes[c]&&!tv?`<p class="msg">${esc(cnotes[c])}</p>`:''}${prevLine(c,tv)}</div>`;continue}
    if(m.st==='prop'){
      const side=k=>tv?team(k<2?m.a:m.b):picker(m,k,q,st,hist)+picker(m,k+1,q,st,hist);
      const warn=md==='mixte'&&!isMixed(m)?'Attention : les équipes ne sont plus mixtes.':'';
      h+=`<div class="court prop" id="court-${c}"><div class="ch"><b>Terrain ${c}</b><span class="hr">${mbtn}<span class="tag">À valider</span></span></div>
        <div class="half solo"><div class="names">${side(0)}</div></div>
        <div class="net"></div>
        <div class="half solo"><div class="names">${side(2)}</div></div>
        ${tv?'':`<div class="cf"><button class="pri" data-act="teams" data-id="${m.id}">Valider les équipes</button><button class="ghost" data-act="cancel" data-id="${m.id}">Retirer</button></div>
        <p class="msg">${[note,warn].filter(Boolean).join(' ')}</p>${prevLine(c)}`}</div>`;
      continue;
    }
    h+=`<div class="court" id="court-${c}"><div class="ch"><b>Terrain ${c}</b><span class="hr">${m.mode==='mixte'?'<span class="mode">Mixte</span>':''}<span class="el" data-start="${m.start}">${fmt(Date.now()-m.start)}</span></span></div>
      <div class="half${tv?' solo':''}"><div class="names">${team(m.a)}</div>${tv?'':`<input class="sc" id="sa-${m.id}" inputmode="numeric" pattern="[0-9]*" aria-label="Score équipe 1, terrain ${c}">`}</div>
      <div class="net"></div>
      <div class="half${tv?' solo':''}"><div class="names">${team(m.b)}</div>${tv?'':`<input class="sc" id="sb-${m.id}" inputmode="numeric" pattern="[0-9]*" aria-label="Score équipe 2, terrain ${c}">`}</div>
      ${tv?'':`<div class="cf"><button class="pri" data-act="ok" data-id="${m.id}">Valider le score</button><button class="ghost" data-act="unlock" data-id="${m.id}">Équipes</button></div>
      <p class="msg" id="msg-${m.id}">${note}</p>${prevLine(c)}`}</div>`;
  }
  return `<div class="courts">${h}</div>`;
}
// « Annuler » reste possible tant que le match suivant proposé sur ce terrain n'a pas été validé.
function undoable(it){
  const x=S.matches.find(y=>y.id===it.id);if(!x||x.st!=='done')return false;
  return active().filter(y=>y.c===x.c).every(y=>y.id===it.nid&&y.st==='prop');
}
const canUndo=()=>!!(undo&&!RO&&Date.now()-undo.at<15*60000&&undo.items.length&&undo.items.every(undoable));
// Encadré « Comment ça marche » : affiché tant qu'aucun match n'est terminé (sauf s'il a été fermé), ou à la demande.
function vHelp(){
  const noDone=!S.matches.some(m=>m.st==='done');
  if(!(helpForce||(noDone&&!helpClosed())))return '';
  return `<div class="card help"><div class="bar" style="margin:0 0 6px"><h2 style="margin:0">Comment ça marche</h2><span class="sp"></span><button class="ghost" data-act="helpclose">Fermer</button></div>
    <ol>
      <li><b>Remplir</b> : le bouton <b>1</b> propose des équipes sur les terrains libres (ou « Proposer un match » sur un terrain). Pas satisfait ? Touchez à nouveau <b>1 Nouveau tirage</b>, ou changez un joueur avec le menu de son nom.</li>
      <li><b>Valider les équipes</b> : bouton <b>2</b> pour tous les terrains, ou « Valider les équipes » sur un terrain. Le chrono démarre.</li>
      <li><b>Saisir les scores</b> à la fin de chaque match, puis bouton <b>3</b> « Valider les scores saisis » (ou « Valider le score » sur le terrain). Le terrain accueille aussitôt le match suivant.</li>
    </ol>
    <p><b>Une erreur de score ?</b> Touchez « Annuler » juste après la validation, ou « corriger » sous le terrain (match précédent), ou onglet <b>Matchs</b> › Modifier.</p>
    <p><b>Un retardataire ?</b> Bouton « + Joueur ». <b>Mixte ou libre ?</b> Boutons au-dessus des terrains.</p>
    <p class="mut">Rouvrir cette aide : bouton « ? » en haut de la page.</p></div>`;
}
function vQueue(st,q){
  const qh=q.length?q.map((p,i)=>`<span class="chip${i<4?' next':''}">${esc(p.name)}<i>${st[p.id].j}</i></span>`).join(''):'<span class="mut">Personne en attente.</span>';
  return `<section class="queue"><h2>En attente (${q.length})</h2><p class="mut" style="margin-top:-6px">Dans l'ordre de passage ; le chiffre indique le nombre de matchs joués. Les 4 premiers sont encadrés.</p><div class="chips">${qh}</div></section>`;
}
function vCourts(st){
  const q=queue(st),nf=freeCourts().length,np=props().length,nl=live().length;
  if(RO)return roBar()+vTakeover()+(roState==='ok'?grid(st,true)+vQueue(st,q):'');
  if(!S.players.length)return `<div class="empty"><h2>Aucun joueur pour l'instant</h2><p class="mut">Ajoutez les inscrits dans l'onglet Joueurs, ou testez avec des joueurs fictifs.</p><button class="pri" data-act="demo">Charger 36 joueurs fictifs</button></div>`;
  const bar=`<div class="bar"><label class="sw"><input type="checkbox" id="auto" ${S.auto?'checked':''}> Proposer le match suivant dès qu'un terrain se libère</label><span class="sp"></span><button class="ghost helpb" data-act="help" aria-label="Comment ça marche" title="Comment ça marche">?</button><button class="pri" data-act="qopen" aria-expanded="${quick.open}">+ Joueur</button><button data-act="tv">Mode écran</button><button data-act="qr">${S.cloud&&S.cloud.on?'QR spectateurs':'QR code'}</button><button class="ghost" data-act="rand" ${live().length?'':'disabled'} title="Pour tester l'appli : remplit les scores vides des matchs en cours, sans les valider">Scores aléatoires (test)</button></div>`;
  const ms=[];for(let c=1;c<=S.courts;c++)ms.push(modeOf(c));
  const all=ms.every(x=>x==='mixte')?'mixte':ms.every(x=>x==='libre')?'libre':'';
  const modebar=`<div class="bar modebar"><span>Type de match pour tous les terrains :</span><div class="chips seg" role="group">
    <button class="chip${all==='libre'?' on':''}" data-act="modeall" data-v="libre" aria-pressed="${all==='libre'}">Mélange libre</button>
    <button class="chip${all==='mixte'?' on':''}" data-act="modeall" data-v="mixte" aria-pressed="${all==='mixte'}">Mixte</button></div>
    <span class="mut">${all?'':'Types différents selon les terrains. '}Le bouton en haut de chaque terrain le change pour ce terrain seulement.</span></div>`;
  const actions=`<div class="actions">
    <button data-act="fill" ${(q.length<4||!nf)&&!np?'disabled':''}><b>1</b> ${np?'Nouveau tirage':'Remplir les terrains'}${nf+np?` (${nf+np})`:''}</button>
    <button data-act="teamsall" ${np?'':'disabled'}><b>2</b> Valider les équipes${np?` (${np})`:''}</button>
    <button class="pri" data-act="okall" ${nl?'':'disabled'}><b>3</b> Valider les scores saisis</button>
    ${bulk||canUndo()?`<p class="bulk" role="status">${esc([undo&&canUndo()?undo.label:'',bulk].filter(Boolean).join(' '))}${canUndo()?` <button class="ghost undo" data-act="undo">Annuler</button>`:''}</p>`:''}</div>`;
  return (conflict?`<div class="conflict" role="alert"><b>Envoi en ligne arrêté</b> : ce tournoi a été modifié depuis un autre appareil. <button data-act="gosettings">Choisir quelle version garder</button></div>`:'')+bar+vHelp()+vQuick('courts')+modebar+grid(st)+actions+vQueue(st,q);
}
// Bandeau du mode spectateur
function roBar(){
  if(roState==='load')return '<div class="robar">Chargement des résultats…</div>';
  if(roState==='gone')return '<div class="empty"><h2>Ce tournoi n\'est plus en ligne</h2><p class="mut">L\'organisateur a arrêté la publication ou supprimé les résultats.</p></div>';
  if(roState==='error')return `<div class="empty"><h2>Résultats indisponibles pour le moment</h2><p class="mut">${esc(roErr)}</p><p class="mut">La page se mettra à jour toute seule dès que la connexion reviendra.</p></div>`;
  return `<div class="robar"><b>Résultats en direct</b> · mis à jour à ${new Date(roAt).toLocaleTimeString('fr-FR')} · lecture seule</div>`;
}
// Organisateur sur un autre appareil : reprendre la saisie à partir des résultats en ligne
function vTakeover(){
  if(roState!=='ok')return '';
  const who=cloudUser?`<p>Connecté : <b>${esc(cloudUser.email||'')}</b> <button class="ghost" data-act="cloudlogout">Se déconnecter</button></p>
    <p class="mut">Le tournoi éventuellement enregistré sur cet appareil sera remplacé. Les niveaux des joueurs ne sont pas publiés : à ressaisir si besoin. Arrêtez la saisie sur l'autre appareil pour éviter les conflits.</p>
    <button class="pri" data-act="takeover">Reprendre la saisie sur cet appareil</button>`
    :`<p class="mut">Réservé aux organisateurs déclarés.</p><button data-act="cloudlogin">Se connecter avec Google</button>`;
  return `<details class="takeover card"${takeOpen?' open':''}><summary>Organisateur ? Se connecter pour saisir les scores</summary>${who}<p class="mut" id="cloudmsg"></p></details>`;
}
function ranking(st){
  return S.players.map(p=>({p,s:st[p.id]})).sort((x,y)=>{
    const a=x.s,b=y.s;if(!a.j!==!b.j)return a.j?-1:1;
    return (b.v/(b.j||1)-a.v/(a.j||1))||((b.pf-b.pa)/(b.j||1)-(a.pf-a.pa)/(a.j||1))||(b.v-a.v)||x.p.name.localeCompare(y.p.name);
  });
}
// Tri du tableau de classement : colonne choisie et sens. Par défaut, le classement officiel.
let rkSort={k:'rk',dir:1};
const RK_COLS=[
  {k:'rk',l:'#',v:(x)=>x.rank},
  {k:'name',l:'Joueur',v:(x)=>x.p.name,txt:true},
  {k:'j',l:'J',v:(x)=>x.s.j,t:'Matchs joués'},
  {k:'v',l:'V',v:(x)=>x.s.v,t:'Victoires'},
  {k:'pct',l:'% V',v:(x)=>x.s.j?x.s.v/x.s.j:-1,t:'Pourcentage de victoires'},
  {k:'ecart',l:'Écart',v:(x)=>x.s.pf-x.s.pa,t:'Écart de points cumulé'},
  {k:'epm',l:'Écart/m',v:(x)=>x.s.j?(x.s.pf-x.s.pa)/x.s.j:-1e9,t:'Écart de points moyen par match',full:true},
  {k:'temps',l:'Temps joué',v:(x)=>x.s.dur,full:true},
  {k:'duree',l:'Durée moy.',v:(x)=>x.s.nd?x.s.dur/x.s.nd:-1,full:true}
];
function vRank(st,limit,compact){
  const base=ranking(st);
  if(!base.length)return '<p class="mut">Pas encore de joueurs.</p>';
  let r=base.map((x,i)=>Object.assign({},x,{rank:x.s.j?i+1:9999}));
  const col=RK_COLS.find(c=>c.k===rkSort.k)||RK_COLS[0];
  if(!compact&&col.k!=='rk'){
    // Les nombres se trient du plus grand au plus petit au premier clic, les noms de A à Z.
    const sgn=(col.txt?1:-1)*rkSort.dir;
    r.sort((a,b)=>{const va=col.v(a),vb=col.v(b);const c=col.txt?byName(va,vb):va-vb;return c*sgn||a.rank-b.rank});
  }else if(!compact&&rkSort.dir<0)r.reverse();
  r=r.slice(0,limit||999);
  const cols=RK_COLS.filter(c=>!compact||!c.full);
  const th=cols.map(c=>{const on=!compact&&rkSort.k===c.k,ar=on?(rkSort.dir>0?(c.txt||c.k==='rk'?'▲':'▼'):(c.txt||c.k==='rk'?'▼':'▲')):'';
    return compact?`<th>${c.l}</th>`:`<th aria-sort="${on?(((c.txt||c.k==='rk')?rkSort.dir>0:rkSort.dir<0)?'ascending':'descending'):'none'}"><button class="thb${on?' on':''}" data-act="rksort" data-v="${c.k}"${c.t?` title="${c.t}"`:''}>${c.l}<span aria-hidden="true">${ar}</span></button></th>`}).join('');
  const rows=r.map(({p,s,rank})=>{const d=s.pf-s.pa;return `<tr class="${rank<=3?'top':''}"><td class="rk">${s.j?rank:'–'}</td><td>${esc(p.name)}${p.on?'':' <span class="mut">(parti)</span>'}</td><td>${s.j}</td><td>${s.v}</td><td>${s.j?Math.round(100*s.v/s.j)+'%':'–'}</td><td>${sign(d)}</td>${compact?'':`<td>${s.j?(d/s.j>0?'+':'')+(d/s.j).toFixed(1):'–'}</td><td>${s.nd?fmtDur(s.dur):'–'}</td><td>${s.nd?fmtDur(s.dur/s.nd):'–'}</td>`}</tr>`}).join('');
  return `<div class="scroll"><table class="rank"><thead><tr>${th}</tr></thead><tbody>${rows}</tbody></table></div>
  ${compact?'':`<p class="mut" style="font-size:14px">Touchez un intitulé de colonne pour trier ; touchez-le à nouveau pour inverser. La colonne # garde le rang officiel : pourcentage de victoires (juste même si tout le monde n'a pas joué autant), puis écart de points moyen par match. La durée d'un match court de la validation des équipes à la validation du score.</p>`}`;
}
// ——— Statistiques et graphiques de l'onglet Statistiques ———
const median=a=>{if(!a.length)return 0;const b=[...a].sort((x,y)=>x-y),k=b.length>>1;return b.length%2?b[k]:(b[k-1]+b[k])/2};
// Indicateurs : val() donne la valeur d'un joueur, min indique s'il faut un nombre minimum de matchs.
const METRICS={
  pct:{label:'% de victoires',val:s=>s.j?100*s.v/s.j:null,fmt:v=>Math.round(v)+' %',min:true},
  ecart:{label:'Écart cumulé',val:s=>s.j?s.pf-s.pa:null,fmt:v=>sign(Math.round(v))+' pts',div:true},
  pts:{label:'Points marqués',val:s=>s.j?s.pf:null,fmt:v=>Math.round(v)+' pts'},
  ppm:{label:'Points par match',val:s=>s.j?s.pf/s.j:null,fmt:v=>v.toFixed(1)+' pts',min:true},
  serie:{label:'Série de victoires',val:s=>s.j?s.best:null,fmt:v=>v+' de suite'},
  j:{label:'Matchs joués',val:s=>s.j,fmt:v=>v+' match'+(v>1?'s':'')},
  temps:{label:'Temps de jeu',val:s=>s.nd?s.dur:null,fmt:fmtDur},
  duree:{label:'Durée moyenne',val:s=>s.nd?s.dur/s.nd:null,fmt:fmtDur,min:true}
};
const PODIUM_KEYS=['pct','ecart','serie','ppm','temps'],BAR_KEYS=['pct','ecart','pts','ppm','j','temps','duree'];
const chips=(act,keys,cur,labels)=>`<div class="chips seg" role="group">${keys.map(k=>`<button class="chip${k===cur?' on':''}" data-act="${act}" data-v="${k}" aria-pressed="${k===cur}">${labels?labels[k]:METRICS[k].label}</button>`).join('')}</div>`;
function vStats(st){
  const done=S.matches.filter(m=>m.st==='done');
  if(!done.length)return '';
  const played=S.players.filter(p=>st[p.id].j),minJ=Math.max(1,Math.floor(median(played.map(p=>st[p.id].j))));
  const timed=done.filter(m=>m.start&&m.end>m.start),durs=timed.map(m=>m.end-m.start);
  const longest=timed.length?timed.reduce((a,b)=>(b.end-b.start)>(a.end-a.start)?b:a):null;
  const widest=done.reduce((a,b)=>Math.abs(b.sa-b.sb)>Math.abs(a.sa-a.sb)?b:a);
  const tight=done.filter(m=>Math.abs(m.sa-m.sb)<=2).length;
  const shortest=timed.length?timed.reduce((a,b)=>mDur(b)<mDur(a)?b:a):null;
  // Une case liée à un match l'indique (n°, terrain, joueurs, score) et y mène d'un appui.
  const about=m=>`n°${mNo(m)} · terrain ${m.c}<br>${mDesc(m)}`;
  const tiles=[
    {l:'Matchs joués',v:done.length,n:`${played.length} joueurs ont joué`},
    {l:'Durée moyenne d\'un match',v:durs.length?fmtDur(durs.reduce((a,b)=>a+b,0)/durs.length):'–',n:'de la validation des équipes à celle du score'},
    {l:'Temps de jeu cumulé',v:durs.length?fmtDur(durs.reduce((a,b)=>a+b,0)):'–',n:'sur tous les terrains'},
    longest&&{l:'Match le plus long',v:fmtDur(mDur(longest)),n:about(longest),act:`data-act="gomatch" data-id="${longest.id}"`},
    shortest&&shortest!==longest&&{l:'Match le plus court',v:fmtDur(mDur(shortest)),n:about(shortest),act:`data-act="gomatch" data-id="${shortest.id}"`},
    {l:'Plus gros écart',v:`${Math.max(widest.sa,widest.sb)}–${Math.min(widest.sa,widest.sb)}`,n:about(widest),act:`data-act="gomatch" data-id="${widest.id}"`},
    {l:'Matchs serrés',v:tight,n:'2 points d\'écart ou moins',act:tight?'data-act="gotight"':''}
  ].filter(Boolean).map(t=>t.act
    ?`<button class="tile link" ${t.act}><span>${t.l}</span><b>${t.v}</b><small>${t.n}</small><em>${t.act.includes('gotight')?'Voir ces matchs':'Voir le match'} ›</em></button>`
    :`<div class="tile"><span>${t.l}</span><b>${t.v}</b><small>${esc(t.n)}</small></div>`).join('');
  // Podiums : général, femmes, hommes
  const M=METRICS[podM];
  const podium=(title,list)=>{
    const ok=list.filter(p=>M.val(st[p.id])!=null&&(!M.min||st[p.id].j>=minJ));
    const top=ok.sort((x,y)=>(M.val(st[y.id])-M.val(st[x.id]))||((st[y.id].pf-st[y.id].pa)/st[y.id].j-(st[x.id].pf-st[x.id].pa)/st[x.id].j)).slice(0,3);
    if(!top.length)return `<div class="podium"><h3>${title}</h3><p class="mut">Pas encore assez de matchs.</p></div>`;
    const order=[1,0,2].filter(i=>top[i]);
    return `<div class="podium"><h3>${title}</h3><div class="steps">${order.map(i=>`<div class="step s${i+1}"><span class="who">${esc(top[i].name)}</span><span class="val">${M.fmt(M.val(st[top[i].id]))}</span><div class="block"><b>${i+1}</b></div></div>`).join('')}</div></div>`;
  };
  const anyG=S.players.some(p=>p.g);
  const pods=podium('Général',[...S.players])+(anyG?podium('Femmes',S.players.filter(p=>p.g==='F'))+podium('Hommes',S.players.filter(p=>p.g==='H')):'');
  // Barres : tout le monde, du plus petit au plus grand
  const B=METRICS[barM],pool=S.players.filter(p=>barG==='all'||p.g===barG).map(p=>({p,v:B.val(st[p.id]),low:B.min&&st[p.id].j<minJ})).filter(x=>x.v!=null&&(barM==='j'||st[x.p.id].j));
  pool.sort((x,y)=>barAsc?x.v-y.v:y.v-x.v);
  const mx=Math.max(...pool.map(x=>Math.abs(x.v)),1),dv=!!B.div;
  const bars=pool.map(x=>{const w=Math.abs(x.v)/mx*(dv?50:100),neg=x.v<0;
    return `<div class="brow${x.low?' low':''}" title="${esc(x.p.name)} : ${esc(B.fmt(x.v))} · ${st[x.p.id].j} match${st[x.p.id].j>1?'s':''}"><span class="bn">${esc(x.p.name)}</span><span class="bt${dv?' dv':''}"><i class="${neg?'neg':x.v===0?'zero':''}" style="width:${w.toFixed(1)}%;${dv?(neg?`right:50%`:`left:50%`):''}"></i></span><span class="bv">${esc(B.fmt(x.v))}</span></div>`}).join('');
  const gl={all:'Tous',F:'Femmes',H:'Hommes'};
  return `<section class="stats">
    <h2>Le tournoi en chiffres</h2><div class="tiles">${tiles}</div>
    <h2>Podiums</h2>${chips('podm',PODIUM_KEYS,podM)}
    <div class="pods">${pods}</div>
    <p class="mut note">${M.min?`Seuls les joueurs ayant joué au moins ${minJ} match${minJ>1?'s':''} (le nombre médian) sont classés. `:''}${anyG?'':'Renseignez le genre des joueurs dans l\'onglet Joueurs pour voir les podiums femmes et hommes.'}</p>
    <h2>Tous les joueurs</h2>${chips('barm',BAR_KEYS,barM)}
    <div class="bar">${anyG?chips('barg',['all','F','H'],barG,gl):''}<span class="sp"></span><button class="ghost" data-act="barord">${barAsc?'Du plus petit au plus grand':'Du plus grand au plus petit'}</button></div>
    <div class="bars">${bars||'<p class="mut">Aucun joueur pour cet indicateur.</p>'}</div>
    ${B.min?`<p class="mut note">En pâle : moins de ${minJ} matchs joués, valeur peu fiable.</p>`:''}${dv?'<p class="mut note">Bleu : plus de points marqués que concédés. Orange : l\'inverse.</p>':''}
  </section>`;
}
// Formulaire d'ajout rapide d'un joueur (page Terrains et onglet Joueurs)
function vQuick(where){
  if(where==='courts'&&!quick.open)return '';
  const started=S.matches.some(m=>m.st==='done');
  return `<div class="card quick"><div class="bar" style="margin:0 0 8px"><h2 style="margin:0">Ajouter un joueur</h2><span class="sp"></span>${where==='courts'?'<button class="ghost" data-act="qopen">Fermer</button>':''}</div>
    <div class="qrow"><input id="q-name" placeholder="Prénom (et initiale si besoin)" autocomplete="off" autocapitalize="words" enterkeyhint="done" aria-label="Nom du joueur à ajouter">
      <div class="chips seg" role="group" aria-label="Genre">${['F','H'].map(v=>`<button class="chip${quick.g===v?' on':''}" data-act="qg" data-v="${v}" aria-pressed="${quick.g===v}">${v==='F'?'Femme':'Homme'}</button>`).join('')}</div>
      <select id="q-lv" aria-label="Niveau (facultatif)"><option value="0">Niveau ?</option><option value="1">1 · débutant</option><option value="2">2 · moyen</option><option value="3">3 · confirmé</option></select>
      <button class="pri" data-act="add1">Ajouter</button></div>
    ${addMsg?`<p class="${/^(Choisissez|Saisissez)/.test(addMsg)?'conflict':'note ok'}" role="status">${esc(addMsg)}</p>`:''}
    ${anyMixte()?'<p class="mut note">Des terrains sont en mixte : indiquez Femme ou Homme.</p>':''}
    ${started?'<p class="mut note">Un joueur ajouté en cours de tournoi entre dans la file au niveau de ceux qui ont le moins joué : il ne rattrape pas tous les matchs d\'un coup. Son classement au pourcentage de victoires reste juste.</p>':''}</div>`;
}
function vPlayers(st){
  const busy=busySet(),on=S.players.filter(p=>p.on).length;
  const mx=anyMixte(),noG=S.players.filter(p=>p.on&&!p.g).length;
  const rows=[...S.players].sort((x,y)=>byName(x.name,y.name)).map(p=>`<div class="prow${p.on?'':' off'}"><div class="n"><input class="pname" data-id="${p.id}" value="${esc(p.name)}" aria-label="Nom du joueur"><small>${st[p.id].j} match${st[p.id].j>1?'s':''}${busy.has(p.id)?' · sur le terrain':''}${mx&&!p.g&&p.on?' · <span class="gmiss">genre manquant : exclu des terrains mixtes</span>':''}</small></div>
    <select data-act="g" data-id="${p.id}" aria-label="Genre de ${esc(p.name)}"><option value="" ${p.g?'':'selected'}>Genre ?</option><option value="F" ${p.g==='F'?'selected':''}>Femme</option><option value="H" ${p.g==='H'?'selected':''}>Homme</option></select>
    <select data-act="lv" data-id="${p.id}" aria-label="Niveau de ${esc(p.name)}">${['Niveau ?','1 · débutant','2 · moyen','3 · confirmé'].map((t,i)=>`<option value="${i}" ${(p.lv||0)===i?'selected':''}>${t}</option>`).join('')}</select>
    <button data-act="tog" data-id="${p.id}">${p.on?'Présent':'Absent'}</button>
    ${st[p.id].j||busy.has(p.id)?'':`<button class="ghost warn" data-act="del" data-id="${p.id}" aria-label="Supprimer">✕</button>`}</div>`).join('');
  return `<div class="grid2"><div>${vQuick('players')}<div class="card"><h2>Inscrire une liste</h2>
    <p class="mut" style="margin-top:-6px">Collez la liste des inscrits, <b>un joueur par ligne</b>. Après le nom, vous pouvez ajouter le genre (F ou H) et le niveau (1, 2, 3), séparés par une virgule ou un point-virgule. Vous pouvez aussi copier directement les colonnes d'un tableur (Nom, Genre, Niveau). Les noms déjà inscrits sont ignorés.</p>
    <textarea id="newp" placeholder="Camille, F&#10;Léo ; H ; 3&#10;Sarah (F)&#10;Hugo"></textarea>
    <div class="bar" style="margin:10px 0 0"><button class="pri" data-act="add">Ajouter la liste</button>${S.players.length?'':'<button data-act="demo">36 joueurs fictifs</button>'}</div></div></div>
    <div><h2>${S.players.length} joueurs · ${on} présents</h2>${mx&&noG?`<p class="conflict" role="alert">${noG} joueur${noG>1?'s':''} sans genre : ${noG>1?'ils ne sont':'il n\'est'} jamais tiré${noG>1?'s':''} au sort sur les terrains mixtes. Choisissez Femme ou Homme ci-dessous.</p>`:''}<p class="mut" style="margin-top:-6px">Touchez un nom pour le corriger. « Absent » retire un joueur des prochains tirages sans effacer ses résultats (blessure, départ). Le niveau est facultatif : s'il est renseigné, les paires sont équilibrées. Le genre sert aux podiums femmes et hommes.</p><div class="plist">${rows||'<p class="mut">Aucun joueur.</p>'}</div></div></div>`;
}
function vMatches(){
  let ms=[...S.matches].reverse();
  if(!ms.length)return '<p class="mut">Aucun match pour l\'instant.</p>';
  let head=RO?'':`<p class="mut">Touchez « Modifier » pour corriger un score saisi par erreur.</p>`;
  if(mFilter==='serres'){ms=ms.filter(m=>m.st==='done'&&Math.abs(m.sa-m.sb)<=2);head=`<div class="robar"><b>Matchs serrés</b> (2 points d'écart ou moins) : ${ms.length} · <button class="ghost" data-act="mfilter">Tout afficher</button></div>`}
  return head+ms.map(m=>{
    const no=`<span class="t">T${m.c}<small>n°${mNo(m)}</small></span>`,fc=matchFocus===m.id?' focus':'',rid=`id="match-${m.id}"`;
    if(m.st==='prop')return `<div class="mrow" ${rid}>${no}<span class="tm">${m.a.map(nm).join(' & ')} <span class="mut">contre</span> ${m.b.map(nm).join(' & ')}</span><span class="mut">proposé</span></div>`;
    if(m.st==='live')return `<div class="mrow" ${rid}>${no}<span class="tm">${m.a.map(nm).join(' & ')} <span class="mut">contre</span> ${m.b.map(nm).join(' & ')}</span><span class="mut">en cours</span></div>`;
    if(editing===m.id)return `<div class="mrow edit${fc}" ${rid}>${no}<span class="tm">${m.a.map(nm).join(' & ')} <span class="mut">contre</span> ${m.b.map(nm).join(' & ')}</span>
      <div class="ed"><input id="ea" inputmode="numeric" value="${m.sa}" aria-label="Score de ${esc(m.a.map(i=>P(i)?.name||'').join(' & '))}"><span class="mut">–</span><input id="eb" inputmode="numeric" value="${m.sb}" aria-label="Score de ${esc(m.b.map(i=>P(i)?.name||'').join(' & '))}"><button class="ghost" data-act="eswap" title="Échanger les deux scores">⇄ Inverser</button><button class="pri" data-act="esave" data-id="${m.id}">Enregistrer</button><button class="ghost" data-act="ecancel">Fermer</button><button class="ghost warn" data-act="edel" data-id="${m.id}">Supprimer</button></div>
      <p class="msg emsg" id="emsg" role="status"></p></div>`;
    const wa=m.sa>m.sb,tie=m.sa===m.sb;
    return `<div class="mrow${fc}" ${rid}>${no}<span class="tm"><span class="${wa?'w':''}">${m.a.map(nm).join(' & ')}</span> <span class="mut">contre</span> <span class="${wa||tie?'':'w'}">${m.b.map(nm).join(' & ')}</span></span><span class="s">${m.sa}–${m.sb}${mDur(m)?`<small>${fmtDur(mDur(m))}</small>`:''}</span>${RO?'':`<button class="ghost" data-act="edit" data-id="${m.id}">Modifier</button>`}</div>`;
  }).join('');
}
function vSettings(){
  let dump='';try{dump=JSON.stringify(S)}catch(e){}
  return `<div class="grid2">${vCloud()}<div class="card"><h2>Tournoi</h2>
    <label class="field"><span>Nom</span><input id="tname" value="${esc(S.name)}"></label>
    <label class="field"><span>Nombre de terrains</span><input id="tcourts" type="number" min="1" max="20" value="${S.courts}"></label>
    <label class="field"><span>Points pour gagner un match</span><select id="ttarget">${[11,15,21].map(v=>`<option ${S.target===v?'selected':''}>${v}</option>`).join('')}</select></label>
    <label class="field"><span>Contrôle des scores</span><select id="tscoring"><option value="regles" ${S.scoring!=='libre'?'selected':''}>Règles du badminton (matchs aux points)</option><option value="libre" ${S.scoring==='libre'?'selected':''}>Score libre (matchs au temps)</option></select></label>
    <p class="mut note" style="margin-top:-6px">${S.scoring==='libre'?'Tous les scores sont acceptés, égalités comprises : pratique pour des matchs joués en un temps donné.':`Le vainqueur doit atteindre ${S.target} avec 2 points d'écart ; au-delà, le match s'arrête dès 2 points d'avance, et au plus tard à ${capOf(S.target)} (ex. ${S.target}–${S.target-2}, ${S.target+3}–${S.target+1}, ${capOf(S.target)}–${capOf(S.target)-1}). Un score hors règles peut être gardé en le validant deux fois (abandon, blessure).`}</p>
    <p class="mut" style="font-size:14px">Le mode « au temps » viendra en version 2.</p></div>
    <div class="card"><h2>Sauvegarde</h2><p class="mut" style="margin-top:-6px">Tout est enregistré automatiquement dans ce navigateur. Par sécurité, copiez la sauvegarde de temps en temps (dans une note ou un message), ou pour reprendre le tournoi sur un autre appareil.</p>
    <textarea id="dump" readonly>${esc(dump)}</textarea><div class="bar" style="margin-top:10px"><button data-act="copy">Copier la sauvegarde</button><span id="copied" class="mut"></span></div>
    <label class="field"><span>Restaurer une sauvegarde</span><textarea id="imp" placeholder="Collez ici une sauvegarde"></textarea></label><button data-act="import">Restaurer</button> <span id="impmsg" class="mut"></span></div>
    <div class="card"><h2>Installer et partager</h2><p class="mut" style="margin-top:-6px">Dans Chrome sur Android : menu ⋮ puis « Ajouter à l'écran d'accueil ». L'appli marche ensuite sans réseau.</p><button data-act="qr">Afficher le QR code de l'appli</button></div>
    <div class="card"><h2>Test et remise à zéro</h2><p class="mut" style="margin-top:-6px">Pour faire un tournoi blanc : remplit des scores au hasard sur tous les matchs en cours.</p>
    <div class="bar"><button data-act="sim">Simuler les scores en cours</button><button class="warn" data-act="reset">Tout effacer</button></div></div></div>`;
}
// Carte « Résultats en ligne » des réglages
function vCloud(){
  const on=S.cloud&&S.cloud.on;
  let body;
  if(!cloudMod&&!on)body=`<p class="mut" style="margin-top:-6px">Publiez le tournoi pour que chacun suive les terrains, la file d'attente et le classement en direct en scannant un QR code, sans pouvoir rien modifier. Réservé aux organisateurs déclarés, avec leur compte Google.</p><button data-act="cloudlogin">Se connecter avec Google</button>`;
  else if(!cloudReady)body='<p class="mut">Connexion à Firebase…</p>';
  else if(!cloudUser)body=`<p class="mut" style="margin-top:-6px">${on?'La publication est active mais vous n\'êtes plus connecté : les nouveaux résultats ne partent pas.':'Réservé aux organisateurs déclarés, avec leur compte Google.'}</p><button class="pri" data-act="cloudlogin">Se connecter avec Google</button>`;
  else body=`<p>Connecté : <b>${esc(cloudUser.email||'')}</b> <button class="ghost" data-act="cloudlogout">Se déconnecter</button></p>`+(on
    ?`<p class="cloudst" id="cloudst" role="status">${csHtml()}</p>
      <div class="bar"><button class="pri" data-act="qr">QR code spectateurs</button><button data-act="cloudcopy">Copier le lien</button></div>
      <p class="mut" style="font-size:14px;overflow-wrap:anywhere">${esc(viewUrl())}</p>
      <div class="bar"><button data-act="cloudoff">Suspendre la publication</button>${isAdmin()?'<button class="warn" data-act="clouddel">Supprimer les résultats en ligne</button>':''}</div>
      <p class="mut" style="font-size:14px">Les prénoms, genres et scores sont visibles par toute personne qui a le lien. Supprimez les résultats en ligne après le tournoi.</p>`
    :`<p class="mut">${S.cloud&&S.cloud.id?'Publication suspendue : les spectateurs voient les derniers résultats envoyés.':'Le tournoi n\'est pas encore publié.'}</p><button class="pri" data-act="cloudon">${S.cloud&&S.cloud.id?'Reprendre la publication':'Publier ce tournoi en ligne'}</button>${S.cloud&&S.cloud.id&&isAdmin()?' <button class="warn" data-act="clouddel">Supprimer les résultats en ligne</button>':''}`);
  return `<div class="card"><h2>Résultats en ligne</h2>${vConflict()}${cloudNote?`<p class="note ok" role="status">${esc(cloudNote)}</p>`:''}${body}<p class="mut" id="cloudmsg"></p></div>${vOnline()}${vOrgs()}`;
}
// Carte « Organisateurs » : liste, et gestion par les administrateurs
function vOrgs(){
  if(RO||!cloudUser)return '';
  if(orgs===null)return '<div class="card"><h2>Organisateurs</h2><p class="mut">Chargement…</p></div>';
  if(orgErr)return `<div class="card"><h2>Organisateurs</h2><p class="cloudst bad">${esc(orgErr)}</p></div>`;
  const me=(cloudUser.email||'').toLowerCase(),admin=orgs.admins.includes(me);
  const all=[...new Set([...orgs.admins,...orgs.emails])].sort((a,b)=>(orgs.admins.includes(b)-orgs.admins.includes(a))||a.localeCompare(b));
  const rows=all.map(e=>{const isA=orgs.admins.includes(e),self=e===me;
    return `<div class="orow"><div><b>${esc(e)}</b>${isA?' <span class="tagc">admin</span>':''}${self?' <span class="mut">(vous)</span>':''}<small>${isA?'Saisit les scores et gère cette liste':'Saisit les scores'}</small></div>
      ${admin&&!self?`<div class="bar" style="margin:0"><button class="ghost" data-act="orgrole" data-v="${esc(e)}">${isA?'Retirer admin':'Nommer admin'}</button><button class="ghost warn" data-act="orgdel" data-v="${esc(e)}">Retirer</button></div>`:''}</div>`}).join('');
  const form=admin?`<div class="qrow orgadd"><input id="org-email" type="email" inputmode="email" autocomplete="off" placeholder="adresse Gmail de la personne" aria-label="Adresse Google à ajouter">
      <select id="org-role" aria-label="Rôle"><option value="org">Organisateur</option><option value="admin">Administrateur</option></select>
      <button class="pri" data-act="orgadd">Ajouter</button></div>
      <p class="mut note">La personne se connecte ensuite dans l'appli avec ce compte Google : elle peut aussitôt saisir et publier. Un administrateur peut en plus gérer cette liste. Vous ne pouvez pas vous retirer vous-même.</p>`
    :'<p class="mut note">Seuls les administrateurs peuvent modifier cette liste.</p>';
  return `<div class="card"><h2>Organisateurs</h2>${orgMsg?`<p class="note ok" role="status">${esc(orgMsg)}</p>`:''}<div class="olist">${rows||'<p class="mut">Liste vide.</p>'}</div>${form}</div>`;
}
// Liste des tournois en ligne, pour reprendre un tournoi sur cet appareil
function vOnline(){
  if(RO||!cloudUser)return '';
  let body;
  if(onlineList===null)body='<p class="mut">Chargement de la liste…</p>';
  else if(listErr)body=`<p class="cloudst bad">${esc(listErr)}</p>`;
  else if(!onlineList.length)body='<p class="mut">Aucun tournoi en ligne pour l\'instant.</p>';
  else body='<div class="olist">'+onlineList.map(t=>{const here=S.cloud&&S.cloud.id===t.id;
    return `<div class="orow${here?' here':''}"><div><b>${esc(t.nom)}</b>${here?' <span class="tagc">sur cet appareil</span>':''}<small>Mis à jour le ${fmtWhen(t.majLe)} · ${t.joueurs} joueurs · ${t.matchs} matchs terminés${t.autre?' · envoyé par un autre appareil':''}</small></div>
      <div class="bar" style="margin:0">${here?'':`<button data-act="cloudload" data-v="${esc(t.id)}">Charger sur cet appareil</button>`}${isAdmin()?`<button class="ghost warn" data-act="clouddrop" data-v="${esc(t.id)}">Supprimer</button>`:''}</div></div>`}).join('')+'</div>'+
    (isAdmin()?'<p class="mut note">« Supprimer » efface la version en ligne : son QR code spectateur ne fonctionne plus. Les tournois enregistrés sur les téléphones ne sont pas touchés.</p>':'<p class="mut note">Seuls les administrateurs peuvent supprimer un tournoi en ligne.</p>')+
    (localEmpty()?'':'<p class="mut note">Charger un tournoi remplace celui de cet appareil'+(S.cloud&&S.cloud.on&&!conflict?' (déjà sauvegardé en ligne)':' : publiez-le d\'abord si vous voulez le garder')+'.</p>');
  return `<div class="card"><div class="bar" style="margin:0 0 8px"><h2 style="margin:0">Tournois en ligne</h2><span class="sp"></span><button class="ghost" data-act="cloudlist">Actualiser</button></div>${body}</div>`;
}
// Redessine l'écran. Si un champ perd le focus pendant un redessin (ex. nom du tournoi modifié puis bouton touché),
// son événement « change » peut demander un nouveau redessin : on le fait juste après, jamais en même temps.
let rendering=false,renderAgain=false;
function render(){
  if(rendering){renderAgain=true;return}
  rendering=true;
  try{renderNow()}finally{rendering=false}
  if(renderAgain){renderAgain=false;render()}
}
function renderNow(){
  const keep={};document.querySelectorAll('input.sc').forEach(i=>{if(i.value)keep[i.id]=i.value});
  const st=stats(),done=S.matches.filter(m=>m.st==='done').length,lm=live().length,np=props().length,q=queue(st).length;
  $('#title').textContent=S.name;
  $('#kpi').innerHTML=`<b>${done}</b> joués · <b>${lm}</b> en cours${np?` · <b>${np}</b> à valider`:''} · <b>${q}</b> en attente ${kCloud()}`;
  if(RO&&(tab==='players'||tab==='settings'))tab='courts';
  document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
  const M=$('#main');
  if(document.body.classList.contains('tv'))M.innerHTML=`${grid(st,true)}<div><div class="tvhead"><img src="logo.svg" alt="Logo Badadonf"><b>BADADONF - Saint Marcellin<br>${esc(S.name)}</b></div><h2>Classement</h2>${vRank(st,15,true)}</div>`;
  else if(RO&&tab!=='courts'&&roState!=='ok')M.innerHTML=roBar();
  else M.innerHTML=tab==='courts'?vCourts(st):tab==='players'?vPlayers(st):tab==='rank'?`<h2>Classement individuel</h2>${vRank(st)}`:tab==='stats'?(vStats(st)||'<div class="empty"><h2>Pas encore de statistiques</h2><p class="mut">Elles apparaîtront dès le premier score validé.</p></div>'):tab==='matches'?vMatches():vSettings();
  for(const id in keep){const i=document.getElementById(id);if(i)i.value=keep[id]}
  for(const mid in prefill){const a=document.getElementById('sa-'+mid),b=document.getElementById('sb-'+mid);if(a&&b){a.value=prefill[mid].sa;b.value=prefill[mid].sb;delete prefill[mid]}}
}
const armed=new Map();
function twoStep(btn,label,fn){
  const k=btn.dataset.act+(btn.dataset.id||'');
  if(armed.get(k)){armed.delete(k);fn();return}
  const old=btn.innerHTML;btn.textContent=label;armed.set(k,1);
  setTimeout(()=>{if(armed.get(k)){armed.delete(k);btn.innerHTML=old}},3500);
}
const DEMO_F=new Set('Camille Sarah Inès Manon Chloé Léa Emma Lina Jade Zoé Alice Clara Eva Julie Anna Lou Rose Margaux'.split(' '));
const DEMO='Camille Léo Sarah Hugo Inès Lucas Manon Nathan Chloé Théo Léa Louis Emma Jules Lina Adam Jade Tom Zoé Noah Alice Paul Clara Arthur Eva Maël Julie Victor Anna Sacha Lou Gabriel Rose Ethan Margaux Raphaël'.split(' ');
// Lit une ligne d'inscription : « Camille », « Camille, F », « Camille (F) », « Camille ; Femme ; 2 »,
// ou une ligne copiée d'un tableur (colonnes séparées par des tabulations). Genre : F/H, Femme/Homme (M = homme).
// Niveau : 1, 2, 3 ou débutant / moyen / confirmé.
const G_WORDS={f:'F',femme:'F',fille:'F',dame:'F',h:'H',homme:'H',m:'H',garcon:'H',garçon:'H',masculin:'H',feminin:'F',féminin:'F'};
const LV_WORDS={'1':1,'2':2,'3':3,debutant:1,débutant:1,moyen:2,intermediaire:2,intermédiaire:2,confirme:3,confirmé:3,expert:3};
function parseLine(line){
  let name=line.trim(),g='',lv=0;
  const par=name.match(/^(.*?)\s*\(\s*([^)]*)\)\s*$/);
  let rest=[];
  if(par){name=par[1];rest=par[2].split(/[,;\s]+/)}
  else{const parts=name.split(/\t|;|,/);name=parts.shift();rest=parts}
  for(const tok of rest.map(x=>x.trim().toLowerCase()).filter(Boolean)){
    if(!g&&G_WORDS[tok])g=G_WORDS[tok];else if(!lv&&LV_WORDS[tok])lv=LV_WORDS[tok];
  }
  return {name:name.trim().replace(/\s+/g,' '),g,lv};
}
// Ajoute des joueurs. Renvoie un bilan : ajoutés (avec genres) et doublons ignorés.
function addNames(list,one){
  const have=new Set(S.players.map(p=>p.name.toLowerCase())),st=S.matches.length?stats():null;
  const res={n:0,F:0,H:0,X:0,dup:[]};
  list.forEach((line,i)=>{
    if(!line.trim())return;
    const r=one||parseLine(line);
    if(!one&&i===0&&/^(nom|prénom|prenom|joueur|name)\b/i.test(r.name)&&list.length>1)return; // ligne d'en-tête d'un tableur
    if(!r.name)return;
    if(have.has(r.name.toLowerCase())){res.dup.push(r.name);return}
    have.add(r.name.toLowerCase());
    const p={id:S.seq++,name:r.name,lv:r.lv||0,g:r.g||'',on:true,t:Date.now()};
    S.players.push(p);
    if(st){st[p.id]={j:0,jq:0,last:p.t,part:{},opp:{}};catchUp(p,st);st[p.id].jq=p.j0||0}
    res.n++;res[p.g||'X']++;
  });
  return res;
}
const addSummary=r=>{
  if(!r.n&&!r.dup.length)return 'Aucun nom à ajouter.';
  const g=[r.F&&`${r.F} F`,r.H&&`${r.H} H`,r.X&&`${r.X} sans genre`].filter(Boolean).join(', ');
  return (r.n?`${r.n} joueur${r.n>1?'s':''} ajouté${r.n>1?'s':''}${g?` (${g})`:''}.`:'Aucun nouveau joueur.')+(r.dup.length?` Déjà inscrit${r.dup.length>1?'s':''}, ignoré${r.dup.length>1?'s':''} : ${r.dup.slice(0,6).join(', ')}${r.dup.length>6?'…':''}.`:'');
};
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-tab]');if(t){tab=t.dataset.tab;editing=null;matchFocus=null;mFilter='';addMsg='';render();return}
  const b=e.target.closest('button[data-act]');if(!b)return;
  const id=+b.dataset.id,m=S.matches.find(x=>x.id===id);
  switch(b.dataset.act){
    case 'launch':bulk='';launch(+b.dataset.c);commit();break;
    case 'cmode':{const c=+b.dataset.c,nx=modeOf(c)==='mixte'?'libre':'mixte';bulk='';if(setMode(c,nx))launch(c);commit();break;}
    case 'modeall':{const v=b.dataset.v,re=[];for(let c=1;c<=S.courts;c++)if(setMode(c,v))re.push(c);re.forEach(launch);bulk=`Tous les terrains passent en ${v==='mixte'?'mixte':'mélange libre'}${re.length?` ; ${re.length} terrain${re.length>1?'s':''} reproposé${re.length>1?'s':''}`:''}.`;commit();break;}
    case 'fill':{
      const go=()=>{const r=redraw();
        bulk=r.re?`Nouveau tirage sur ${r.n} terrain${r.n>1?'s':''} : vérifiez les équipes puis validez-les.`:r.n?`${r.n} terrain${r.n>1?'s':''} rempli${r.n>1?'s':''} : vérifiez les équipes puis validez-les.`:'';commit()};
      // Des remplacements faits à la main seraient perdus : on demande confirmation.
      if(props().some(m=>m.edited))twoStep(b,'Vos modifications seront perdues : confirmer ?',go);else go();
      break;}
    case 'teams':startMatch(m);delete notes[id];bulk='';commit();break;
    case 'teamsall':{const ps=props();ps.forEach(startMatch);bulk=`${ps.length} terrain${ps.length>1?'s':''} lancé${ps.length>1?'s':''}.`;commit();break;}
    case 'unlock':{const has=$('#sa-'+id)?.value||$('#sb-'+id)?.value;if(has){notes[id]='Effacez le score avant de modifier les équipes.';render();return}m.st='prop';delete m.start;commit();break;}
    case 'ok':{
      const sa=parseInt($('#sa-'+id).value,10),sb=parseInt($('#sb-'+id).value,10);
      const err=checkScore(sa,sb,!!b.dataset.force);
      if(err){const msg=$('#msg-'+id);msg.textContent=err+(forcible(err)?' Si c\'est bien le score (abandon, blessure…), touchez à nouveau « Valider le score ».':'');if(forcible(err))b.dataset.force=1;notes[id]=msg.textContent;return}
      finish(m,sa,sb);bulk='';
      const c=m.c;if(S.auto)launch(c);
      undo={at:Date.now(),items:[{id:m.id,nid:(props().find(x=>x.c===c)||{}).id}],label:`Terrain ${c} validé : ${sa}–${sb}.`};
      commit();
      document.getElementById('court-'+c)?.classList.add('flash');
      break;}
    case 'okall':{
      let n=0,skip=0,bad=0;const freed=[];
      live().forEach(x=>{
        const ia=$('#sa-'+x.id),ib=$('#sb-'+x.id);if(!ia||!ib)return;
        if(!ia.value.trim()&&!ib.value.trim()){skip++;return}
        const sa=parseInt(ia.value,10),sb=parseInt(ib.value,10),err=checkScore(sa,sb,false);
        if(err){bad++;notes[x.id]=err+(forcible(err)?' Corrigez-le, ou validez ce terrain avec son propre bouton pour le garder quand même.':'');return}
        finish(x,sa,sb);freed.push(x.c);n++;
      });
      if(S.auto)freed.forEach(c=>launch(c));
      undo=freed.length?{at:Date.now(),items:freed.map(c=>({id:S.matches.filter(x=>x.st==='done'&&x.c===c).pop().id,nid:(props().find(x=>x.c===c)||{}).id})),label:''}:undo;
      bulk=[n?`${n} score${n>1?'s':''} validé${n>1?'s':''}`:'Aucun score validé',skip?`${skip} terrain${skip>1?'s':''} sans score (match en cours)`:'',bad?`${bad} à vérifier`:''].filter(Boolean).join(' · ')+'.';
      commit();freed.forEach(c=>document.getElementById('court-'+c)?.classList.add('flash'));
      break;}
    case 'help':helpForce=!helpForce;render();break;
    case 'helpclose':helpForce=false;try{localStorage.setItem('badmelee-aide','ferme')}catch(err){}render();break;
    case 'undo':{
      if(!canUndo())break;let n=0;
      undo.items.forEach(it=>{const x=S.matches.find(y=>y.id===it.id);if(!x||!undoable(it))return;
        S.matches=S.matches.filter(y=>!(y.id===it.nid&&y.st==='prop'));
        prefill[x.id]={sa:x.sa,sb:x.sb};x.st='live';delete x.end;delete x.sa;delete x.sb;n++});
      undo=null;bulk=`Validation annulée${n>1?` sur ${n} terrains`:''} : corrigez le score puis validez à nouveau.`;commit();break;}
    case 'cancel':twoStep(b,'Confirmer ?',()=>{S.matches=S.matches.filter(x=>x.id!==id);commit()});break;
    case 'tv':document.body.classList.add('tv');try{document.documentElement.requestFullscreen?.().catch(()=>{})}catch(err){}render();break;
    case 'demo':addNames(DEMO.map(n=>n+(DEMO_F.has(n)?', F':', H')));tab='courts';if(S.auto)fill();commit();break;
    case 'add':{const r=addNames($('#newp').value.split('\n'));addMsg=addSummary(r);if(S.auto&&r.n)fill();commit();break;}
    case 'add1':{
      const nm1=($('#q-name')||{}).value||'',r=parseLine(nm1);
      if(!r.name.trim()){addMsg='Saisissez un nom.';render();$('#q-name')?.focus();break}
      r.g=quick.g||r.g;r.lv=+(($('#q-lv')||{}).value||0)||r.lv;
      if(!r.g&&anyMixte()){addMsg='Choisissez Femme ou Homme : des terrains sont en mixte, et un joueur sans genre ne peut pas y être tiré au sort.';render();const i=$('#q-name');if(i){i.value=nm1;i.focus()}break}
      const res=addNames([nm1],r);addMsg=addSummary(res);
      if(res.n){quick={open:quick.open,g:''};if(S.auto)fill()}
      commit();setTimeout(()=>$('#q-name')?.focus(),0);break;}
    case 'qopen':quick.open=!quick.open;addMsg='';render();if(quick.open)setTimeout(()=>$('#q-name')?.focus(),0);break;
    case 'qg':quick.g=quick.g===b.dataset.v?'':b.dataset.v;{const v=$('#q-name')?.value||'',l=$('#q-lv')?.value||'0';render();if($('#q-name')){$('#q-name').value=v;$('#q-lv').value=l;$('#q-name').focus()}}break;
    case 'tog':{const p=P(id);p.on=!p.on;if(p.on)catchUp(p);if(p.on&&S.auto)fill();commit();break;}
    case 'del':S.players=S.players.filter(p=>p.id!==id);commit();break;
    case 'edit':editing=id;render();break;
    case 'ecancel':editing=null;render();break;
    case 'esave':{const sa=parseInt($('#ea').value,10),sb=parseInt($('#eb').value,10),err=checkScore(sa,sb,!!b.dataset.force);
      if(err){$('#emsg').textContent=err+(forcible(err)?' Si c\'est bien le score, touchez à nouveau « Enregistrer ».':'');if(forcible(err))b.dataset.force=1;return}
      Object.assign(m,{sa,sb});editing=null;undo=null;commit();break;}
    case 'eswap':{const a=$('#ea'),c=$('#eb'),t=a.value;a.value=c.value;c.value=t;delete ($('[data-act=esave]')||{dataset:{}}).dataset.force;$('#emsg').textContent='Scores inversés : touchez « Enregistrer » pour garder la correction.';break;}
    case 'edel':twoStep(b,'Confirmer ?',()=>{S.matches=S.matches.filter(x=>x.id!==id);editing=null;commit()});break;
    case 'copy':{const v=$('#dump').value;navigator.clipboard?.writeText(v).then(()=>$('#copied').textContent='Copiée.',()=>{$('#dump').select();$('#copied').textContent='Sélectionnée : copiez-la à la main.'});break;}
    case 'import':{try{const o=JSON.parse($('#imp').value);if(!Array.isArray(o.players)||!Array.isArray(o.matches))throw 0;S=fixIds(Object.assign(fresh(),o));commit();$('#impmsg').textContent='Sauvegarde restaurée.'}catch(err){$('#impmsg').textContent='Sauvegarde illisible.'}break;}
    case 'sim':props().forEach(startMatch);live().forEach(x=>{x.start=Math.min(x.start,Date.now()-(8+Math.random()*12)*60000);const w=S.target,l=Math.floor(Math.random()*(w-3));if(Math.random()<.5)Object.assign(x,{sa:w,sb:l});else Object.assign(x,{sa:l,sb:w});Object.assign(x,{st:'done',end:Date.now()})});if(S.auto)fill();commit();break;
    case 'qr':{
      const pub=S.cloud&&S.cloud.on&&!RO,url=RO?location.href.split('#')[0]:pub?viewUrl():location.origin+location.pathname,box=$('#qrbox');
      try{const q=qrcode(0,'M');q.addData(url);q.make();$('#qr').innerHTML=q.createSvgTag({cellSize:6,margin:2,scalable:true})}catch(err){$('#qr').textContent='QR code indisponible.'}
      $('#qrtitle').textContent=pub||RO?'Suivre les résultats en direct':'Ouvrir l\'appli sur un autre téléphone';
      $('#qrnote').textContent=pub||RO?'Le QR code ouvre les terrains, la file d\'attente et le classement en direct, en lecture seule.':'Le QR code ouvre l\'appli vide sur l\'autre téléphone : les scores ne sont pas partagés. Publiez le tournoi (Réglages › Résultats en ligne) pour un suivi en direct.';
      $('#qrurl').textContent=url;box.hidden=false;break;}
    case 'cloudlogin':{const msg=()=>document.getElementById('cloudmsg');b.disabled=true;
      cloudLib().then(()=>{render();return cloudMod.login()}).then(()=>{render()}).catch(err=>{render();const el=msg();if(el)el.textContent=errMsg(err)});break;}
    case 'cloudlogout':cloudMod&&cloudMod.logout().then(render);break;
    case 'orgadd':{
      const v=(($('#org-email')||{}).value||'').trim().toLowerCase(),role=($('#org-role')||{}).value;
      if(!okEmail(v)){orgMsg='Adresse invalide.';render();break}
      const n={emails:orgs.emails.filter(x=>x!==v),admins:orgs.admins.filter(x=>x!==v)};
      (role==='admin'?n.admins:n.emails).push(v);
      b.disabled=true;saveOrgs(n,`${v} ajouté comme ${role==='admin'?'administrateur':'organisateur'}.`);break;}
    case 'orgrole':{const v=b.dataset.v,isA=orgs.admins.includes(v);
      const n={emails:orgs.emails.filter(x=>x!==v),admins:orgs.admins.filter(x=>x!==v)};
      (isA?n.emails:n.admins).push(v);
      saveOrgs(n,isA?`${v} reste organisateur mais n'est plus administrateur.`:`${v} est maintenant administrateur.`);break;}
    case 'orgdel':{const v=b.dataset.v;twoStep(b,'Confirmer ?',()=>saveOrgs({emails:orgs.emails.filter(x=>x!==v),admins:orgs.admins.filter(x=>x!==v)},`${v} n'est plus organisateur.`));break;}
    case 'clouddrop':{const t=(onlineList||[]).find(x=>x.id===b.dataset.v);if(!t)break;
      twoStep(b,`Supprimer « ${t.nom} » ?`,()=>{const here=S.cloud&&S.cloud.id===t.id;if(here)clearTimeout(pubTimer);
        cloudLib().then(m=>m.remove(t.id)).then(()=>{
          if(here){S.cloud=null;conflict=null;cs={st:'',at:0,err:''};save()}
          cloudNote=`Tournoi en ligne « ${t.nom} » supprimé${here?' (le tournoi reste sur cet appareil)':''}.`;refreshList(false);render()})
        .catch(err=>{cloudNote='';render();const el=document.getElementById('cloudmsg');if(el)el.textContent=(err.code||'').includes('permission')?'Suppression refusée : réservée aux administrateurs.':errMsg(err)})});break;}
    case 'cloudlist':onlineList=null;render();refreshList(false);break;
    case 'cloudload':{const t=(onlineList||[]).find(x=>x.id===b.dataset.v);if(!t)break;
      if(localEmpty())loadOnline(t);else twoStep(b,'Confirmer : remplacer ce tournoi ?',()=>loadOnline(t));break;}
    case 'cloudpull':cloudLib().then(m=>m.fetchOne(S.cloud.id)).then(t=>{if(t)loadOnline(t);else{conflict=null;render()}}).catch(err=>{const el=document.getElementById('cloudmsg');if(el)el.textContent=errMsg(err)});break;
    case 'cloudforce':twoStep(b,'Confirmer : écraser la version en ligne ?',()=>{conflict=null;forceNext=true;cloudQueue();render()});break;
    case 'gosettings':tab='settings';render();window.scrollTo(0,0);break;
    case 'cloudon':S.cloud={id:(S.cloud&&S.cloud.id)||newId(),on:true,ver:(S.cloud&&S.cloud.ver)||0};cloudNote='';save();render();setTimeout(()=>refreshList(false),2500);break;
    case 'cloudoff':S.cloud.on=false;clearTimeout(pubTimer);cs={st:'',at:0,err:''};save();render();break;
    case 'cloudcopy':navigator.clipboard?.writeText(viewUrl()).then(()=>{const el=document.getElementById('cloudmsg');if(el)el.textContent='Lien copié.'},()=>{});break;
    case 'clouddel':twoStep(b,'Confirmer la suppression ?',()=>{const id=S.cloud&&S.cloud.id;clearTimeout(pubTimer);
      cloudLib().then(m=>m.remove(id)).then(()=>{S.cloud=null;conflict=null;cs={st:'',at:0,err:''};cloudNote='Résultats en ligne supprimés. Le tournoi reste sur cet appareil.';save();refreshList(false);render()}).catch(err=>{const el=document.getElementById('cloudmsg');if(el)el.textContent=(err.code||'').includes('permission')?'Suppression refusée : réservée aux administrateurs.':errMsg(err)})});break;
    case 'takeover':twoStep(b,'Confirmer : remplacer le tournoi de cet appareil ?',()=>{
      if(!roData)return;const o=fixIds(Object.assign(fresh(),JSON.parse(JSON.stringify(roData)),{cloud:{id:VIEW_ID,on:true,ver:roVer}}));
      {const keep=S;S=o;o.cloud.h=pubHash();S=keep}
      try{localStorage.setItem(KEY,JSON.stringify(o))}catch(err){}
      location.replace(location.pathname)});break;
    case 'gomatch':{tab='matches';mFilter='';matchFocus=id;editing=b.dataset.edit&&!RO?id:null;render();
      const el=document.getElementById('match-'+id);if(el){const still=matchMedia('(prefers-reduced-motion: reduce)').matches;el.scrollIntoView({block:'center',behavior:still?'auto':'smooth'})}break;}
    case 'gotight':tab='matches';mFilter='serres';matchFocus=null;editing=null;render();window.scrollTo(0,0);break;
    case 'mfilter':mFilter='';render();break;
    case 'rksort':{const k=b.dataset.v;rkSort=rkSort.k===k?{k,dir:-rkSort.dir}:{k,dir:1};render();break;}
    case 'podm':podM=b.dataset.v;render();break;
    case 'barm':barM=b.dataset.v;render();break;
    case 'barg':barG=b.dataset.v;render();break;
    case 'barord':barAsc=!barAsc;render();break;
    // Test : remplit au hasard les scores vides des matchs en cours ; on les valide ensuite avec le bouton 3.
    case 'rand':{let n=0;live().forEach(x=>{const ia=$('#sa-'+x.id),ib=$('#sb-'+x.id);if(!ia||!ib||ia.value||ib.value)return;
      const w=S.target,l=Math.floor(Math.random()*(w-1)),win=Math.random()<.5;ia.value=win?w:l;ib.value=win?l:w;n++});
      bulk=n?`${n} score${n>1?'s':''} rempli${n>1?'s':''} au hasard : touchez « Valider les scores saisis ».`:'Aucun score vide à remplir.';
      render();break;}
    case 'qrclose':$('#qrbox').hidden=true;break;
    case 'reset':twoStep(b,'Vraiment tout effacer ?',()=>{S=fresh();tab='courts';commit()});break;
  }
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.id==='auto'){S.auto=t.checked;if(S.auto)fill();commit()}
  else if(t.dataset.act==='lv'){P(+t.dataset.id).lv=+t.value;save()}
  else if(t.dataset.act==='g'){P(+t.dataset.id).g=t.value;save()}
  else if(t.classList.contains('psel')){const m=S.matches.find(x=>x.id===+t.dataset.mid);if(m&&m.st==='prop'){setSlot(m,+t.dataset.slot,+t.value);commit()}}
  else if(t.classList.contains('pname')){const p=P(+t.dataset.id),v=t.value.trim();if(p&&v){p.name=v;commit()}else render()}
  else if(t.id==='tname'){S.name=t.value.trim()||'Tournoi';commit()}
  else if(t.id==='tcourts'){S.courts=Math.max(1,Math.min(20,+t.value||6));if(S.auto)fill();commit()}
  else if(t.id==='ttarget'){S.target=+t.value;commit()}
  else if(t.id==='tscoring'){S.scoring=t.value;commit()}
});
$('#tvx').addEventListener('click',()=>{document.body.classList.remove('tv');try{document.fullscreenElement&&document.exitFullscreen().catch(()=>{})}catch(err){}render()});
const tick=setInterval(()=>document.querySelectorAll('.el[data-start]').forEach(el=>el.textContent=fmt(Date.now()-+el.dataset.start)),1000);
// Entrée dans le champ d'ajout rapide = Ajouter
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='q-name'){e.preventDefault();$('[data-act=add1]')?.click()}});
// Garde ouvert le panneau « Organisateur ? » après un nouvel affichage
document.addEventListener('toggle',e=>{if(e.target.classList&&e.target.classList.contains('takeover'))takeOpen=e.target.open},true);
// Démarrage des résultats en ligne
if(RO){
  document.body.classList.add('ro');
  cloudLib().then(m=>m.watch(VIEW_ID,(data,at,ver)=>{
    if(!data){roState='gone';roData=null}else{roData=data;roVer=ver||0;S=fixIds(Object.assign(fresh(),data,{auto:false}));roState='ok';roAt=at}
    render();
  },e=>{roState='error';roErr=errMsg(e);render()})).catch(e=>{roState='error';roErr=errMsg(e);render()});
}else if(S.cloud&&S.cloud.on){cloudLib().catch(e=>setCS('error',e))}
// Accès pour les tests automatiques
window.__T={get S(){return S},set S(v){S=v},plan,fill,fillCourts,stats,queue,launch,setSlot,isMixed,W};
// Le logo prend toute la hauteur de la bande bleue, quelle que soit la largeur de l'écran.
{const hb=$('.hbody'),lg=$('.logo');if(hb&&lg&&window.ResizeObserver){const fit=new ResizeObserver(()=>{const h=Math.round(hb.offsetHeight)-8;if(h>40){lg.style.width=lg.style.height=h+'px'}});fit.observe(hb)}}
render();
// Hors ligne : enregistre le service worker (seulement en https, par exemple sur GitHub Pages).
if('serviceWorker' in navigator&&location.protocol==='https:'){navigator.serviceWorker.register('sw.js').catch(()=>{})}
}
