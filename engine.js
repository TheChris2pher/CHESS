/* Chess engine for Fun Games With Friends (chess.chris2pr.com).
 * Original code by Fun Games With Friends. Runs in the browser, in a Web Worker and in Node.
 * Board: array of 64 squares, index 0 = a8, 63 = h1. White pieces upper case, black lower case.
 */
(function (root) {
'use strict';
const F = 'abcdefgh';
const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const PST = {
p:[0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,25,25,10,5,5,0,0,0,20,20,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0],
n:[-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
b:[-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
r:[0,0,0,0,0,0,0,0,5,10,10,10,10,10,10,5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,0,0,0,5,5,0,0,0],
q:[-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20],
k:[-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10,20,20,0,0,0,0,20,20,20,30,10,0,0,10,30,20],
e:[-50,-40,-30,-20,-20,-30,-40,-50,-30,-20,-10,0,0,-10,-20,-30,-30,-10,20,30,30,20,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,20,30,30,20,-10,-30,-30,-30,0,0,0,0,-30,-30,-50,-30,-30,-30,-30,-30,-30,-50]};
const KN=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]], KG=[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const DI=[[-1,-1],[-1,1],[1,-1],[1,1]], OR=[[-1,0],[1,0],[0,-1],[0,1]], ALL=DI.concat(OR);
const on=(r,f)=>r>=0&&r<8&&f>=0&&f<8;
const col=p=>!p?null:p===p.toUpperCase()?'w':'b';
const sqn=i=>F[i&7]+(8-(i>>3));
const opp=c=>c==='w'?'b':'w';
const START='rnbqkbnrpppppppp'+'.'.repeat(32)+'PPPPPPPPRNBQKBNR';
const init=()=>({b:[...START].map(c=>c==='.'?'':c),turn:'w',c:{K:1,Q:1,k:1,q:1},ep:-1,h:0,n:1});

function attacked(b,sq,by){
  const r=sq>>3,f=sq&7,w=by==='w';
  const pr=w?r+1:r-1,P=w?'P':'p';
  if(on(pr,f-1)&&b[pr*8+f-1]===P)return true;
  if(on(pr,f+1)&&b[pr*8+f+1]===P)return true;
  const n=w?'N':'n',k=w?'K':'k',B=w?'B':'b',R=w?'R':'r',Q=w?'Q':'q';
  for(const[dr,df]of KN)if(on(r+dr,f+df)&&b[(r+dr)*8+f+df]===n)return true;
  for(const[dr,df]of KG)if(on(r+dr,f+df)&&b[(r+dr)*8+f+df]===k)return true;
  for(const[dr,df]of DI){let rr=r+dr,ff=f+df;while(on(rr,ff)){const p=b[rr*8+ff];if(p){if(p===B||p===Q)return true;break}rr+=dr;ff+=df}}
  for(const[dr,df]of OR){let rr=r+dr,ff=f+df;while(on(rr,ff)){const p=b[rr*8+ff];if(p){if(p===R||p===Q)return true;break}rr+=dr;ff+=df}}
  return false;
}
function gen(s){
  const b=s.b,me=s.turn,ms=[];
  const add=(fr,to,x)=>{const m={fr,to,p:b[fr],c:b[to]};if(x)Object.assign(m,x);ms.push(m)};
  for(let i=0;i<64;i++){
    const p=b[i];if(!p||col(p)!==me)continue;
    const t=p.toLowerCase(),r=i>>3,f=i&7;
    if(t==='p'){
      const d=me==='w'?-1:1,st=me==='w'?6:1,last=me==='w'?0:7,r1=r+d;
      const push=(to,x)=>{if((to>>3)===last)for(const q of'qrbn')add(i,to,Object.assign({pr:q},x));else add(i,to,x)};
      if(on(r1,f)&&!b[r1*8+f]){push(r1*8+f);if(r===st&&!b[(r+2*d)*8+f])add(i,(r+2*d)*8+f,{dbl:1})}
      for(const df of[-1,1]){
        if(!on(r1,f+df))continue;const to=r1*8+f+df;
        if(b[to]&&col(b[to])!==me)push(to);
        else if(to===s.ep)add(i,to,{ep:1,c:me==='w'?'p':'P'});
      }
    }else if(t==='n'||t==='k'){
      for(const[dr,df]of t==='n'?KN:KG){
        if(!on(r+dr,f+df))continue;const to=(r+dr)*8+f+df;
        if(!b[to]||col(b[to])!==me)add(i,to);
      }
      if(t==='k'){
        const w=me==='w',o=opp(me),home=w?60:4;
        if(i===home&&(s.c[w?'K':'k']||s.c[w?'Q':'q'])&&!attacked(b,home,o)){
          const K=w?'K':'k',Q=w?'Q':'q',R=w?'R':'r';
          if(s.c[K]&&b[home+3]===R&&!b[home+1]&&!b[home+2]&&!attacked(b,home+1,o)&&!attacked(b,home+2,o))add(i,home+2,{cs:K});
          if(s.c[Q]&&b[home-4]===R&&!b[home-1]&&!b[home-2]&&!b[home-3]&&!attacked(b,home-1,o)&&!attacked(b,home-2,o))add(i,home-2,{cs:Q});
        }
      }
    }else{
      const dirs=t==='b'?DI:t==='r'?OR:ALL;
      for(const[dr,df]of dirs){
        let rr=r+dr,ff=f+df;
        while(on(rr,ff)){const to=rr*8+ff;if(b[to]){if(col(b[to])!==me)add(i,to);break}add(i,to);rr+=dr;ff+=df}
      }
    }
  }
  return ms;
}
const ROOK={K:[63,61],Q:[56,59],k:[7,5],q:[0,3]};
function make(s,m){
  const b=s.b.slice(),me=s.turn;
  b[m.to]=m.pr?(me==='w'?m.pr.toUpperCase():m.pr):b[m.fr];b[m.fr]='';
  if(m.ep)b[m.to+(me==='w'?8:-8)]='';
  if(m.cs){const[a,z]=ROOK[m.cs];b[z]=b[a];b[a]=''}
  const c={K:s.c.K,Q:s.c.Q,k:s.c.k,q:s.c.q};
  if(m.p==='K')c.K=c.Q=0;else if(m.p==='k')c.k=c.q=0;
  if(m.fr===63||m.to===63)c.K=0;if(m.fr===56||m.to===56)c.Q=0;
  if(m.fr===7||m.to===7)c.k=0;if(m.fr===0||m.to===0)c.q=0;
  return{b,turn:opp(me),c,ep:m.dbl?(m.fr+m.to)/2:-1,h:(m.p==='p'||m.p==='P'||m.c)?0:s.h+1,n:s.n+(me==='b'?1:0)};
}
function legal(s,caps){
  const me=s.turn,o=opp(me),K=me==='w'?'K':'k',out=[];
  for(const m of gen(s)){
    if(caps&&!m.c&&!m.pr)continue;
    const n=make(s,m);
    if(!attacked(n.b,n.b.indexOf(K),o))out.push(m);
  }
  return out;
}
const inCheck=s=>attacked(s.b,s.b.indexOf(s.turn==='w'?'K':'k'),opp(s.turn));
const key=s=>s.b.map(p=>p||'.').join('')+s.turn+(s.c.K?'K':'')+(s.c.Q?'Q':'')+(s.c.k?'k':'')+(s.c.q?'q':'')+s.ep;
const uci=m=>sqn(m.fr)+sqn(m.to)+(m.pr||'');
function san(s,m,L){
  let t;
  if(m.cs)t=m.cs.toLowerCase()==='k'?'O-O':'O-O-O';
  else{
    const pt=m.p.toLowerCase(),dest=sqn(m.to);
    if(pt==='p')t=(m.c?F[m.fr&7]+'x':'')+dest+(m.pr?'='+m.pr.toUpperCase():'');
    else{
      const o=L.filter(x=>x.p===m.p&&x.to===m.to&&x.fr!==m.fr);let dis='';
      if(o.length){
        if(!o.some(x=>(x.fr&7)===(m.fr&7)))dis=F[m.fr&7];
        else if(!o.some(x=>(x.fr>>3)===(m.fr>>3)))dis=String(8-(m.fr>>3));
        else dis=sqn(m.fr);
      }
      t=pt.toUpperCase()+dis+(m.c?'x':'')+dest;
    }
  }
  const n=make(s,m);
  if(inCheck(n))t+=legal(n).length?'+':'#';
  return t;
}
function insufficient(b){
  const rest=[];b.forEach((p,i)=>{if(p&&p!=='k'&&p!=='K')rest.push([p.toLowerCase(),i])});
  if(!rest.length)return true;
  if(rest.length===1&&(rest[0][0]==='n'||rest[0][0]==='b'))return true;
  if(rest.every(x=>x[0]==='b'))return new Set(rest.map(([,i])=>((i>>3)+(i&7))%2)).size===1;
  return false;
}
// Can colour c still deliver mate at all? (used for "lost on time" vs draw)
function canMate(b,c){
  const mine=b.filter(p=>p&&col(p)===c&&p.toLowerCase()!=='k').map(p=>p.toLowerCase());
  if(!mine.length)return false;
  if(mine.length===1&&(mine[0]==='n'||mine[0]==='b'))return false;
  return true;
}

/* A game record: positions, moves with SAN, repetition keys and the result. */
function Game(){this.reset()}
Game.prototype.reset=function(){const s=init();this.states=[s];this.moves=[];this.keys=[key(s)];this.legal=legal(s);this.end=null;return this};
Game.prototype.cur=function(){return this.states[this.states.length-1]};
Game.prototype.judge=function(){
  const s=this.cur(),L=this.legal;
  if(!L.length)return inCheck(s)?{winner:opp(s.turn),reason:'Checkmate'}:{winner:null,reason:'Stalemate'};
  if(s.h>=100)return{winner:null,reason:'Fifty-move rule'};
  const k=this.keys[this.keys.length-1];let n=0;for(const x of this.keys)if(x===k)n++;
  if(n>=3)return{winner:null,reason:'Threefold repetition'};
  if(insufficient(s.b))return{winner:null,reason:'Insufficient material'};
  return null;
};
Game.prototype.play=function(m){
  const s=this.cur();m.san=san(s,m,this.legal);
  const n=make(s,m);
  this.states.push(n);this.moves.push(m);this.keys.push(key(n));this.legal=legal(n);this.end=this.judge();
  return m;
};
Game.prototype.find=function(u){u=String(u||'').toLowerCase();return this.legal.find(m=>uci(m)===u)||null};
Game.prototype.playUci=function(u){const m=this.find(u);return m?this.play(m):null};
Game.prototype.undo=function(){if(!this.moves.length)return;this.states.pop();this.moves.pop();this.keys.pop();this.legal=legal(this.cur());this.end=this.judge()};
Game.prototype.uciList=function(){return this.moves.map(uci)};
Game.fromUci=function(list){const g=new Game();for(const u of list||[]){if(g.end||!g.playUci(u))break}return g};

/* ---------- computer player ---------- */
function evaluate(s){
  let sc=0,end=true;
  for(let i=0;i<64;i++)if(s.b[i]==='q'||s.b[i]==='Q'){end=false;break}
  for(let i=0;i<64;i++){
    const p=s.b[i];if(!p)continue;
    const t=p.toLowerCase(),w=p!==t,ix=w?i:i^56;
    const v=VAL[t]+(t==='k'?PST[end?'e':'k'][ix]:PST[t][ix]);
    sc+=w?v:-v;
  }
  return s.turn==='w'?sc:-sc;
}
const mscore=m=>(m.c?10*VAL[m.c.toLowerCase()]-VAL[m.p.toLowerCase()]+1000:0)+(m.pr==='q'?900:0);
const order=ms=>ms.sort((a,b)=>mscore(b)-mscore(a));
const MATE=100000;
function search(s,maxDepth,deadline,noise,rnd){
  let nodes=0,stop=false;
  const timeUp=()=>{if((++nodes&1023)===0&&Date.now()>deadline)stop=true;return stop};
  function qs(s,a,bt,d){
    if(timeUp())return 0;
    const st=evaluate(s);if(st>=bt)return bt;if(st>a)a=st;if(!d)return a;
    for(const m of order(legal(s,true))){const v=-qs(make(s,m),-bt,-a,d-1);if(stop)return 0;if(v>=bt)return bt;if(v>a)a=v}
    return a;
  }
  function ab(s,d,a,bt,ply){
    if(timeUp())return 0;
    const ms=legal(s);
    if(!ms.length)return inCheck(s)?-MATE+ply:0;
    if(s.h>=100)return 0;
    if(!d)return qs(s,a,bt,6);
    for(const m of order(ms)){const v=-ab(make(s,m),d-1,-bt,-a,ply+1);if(stop)return 0;if(v>=bt)return v;if(v>a)a=v}
    return a;
  }
  let ms=order(legal(s)),best=ms[0],bestScore=0;
  for(let d=1;d<=maxDepth;d++){
    let bm=null,bv=-1e9;
    const scored=[];
    for(const m of ms){
      const v=-ab(make(s,m),d-1,-1e9,noise?1e9:-bv,1)+(noise?rnd()*noise:0);
      if(stop)break;
      scored.push([v,m]);
      if(v>bv){bv=v;bm=m}
    }
    if(stop&&d>1)break;          // keep the last fully searched depth
    if(bm){best=bm;bestScore=bv}
    // search the best move first next time
    scored.sort((a,b)=>b[0]-a[0]);
    ms=scored.map(x=>x[1]).concat(ms.filter(m=>!scored.some(x=>x[1]===m)));
    if(stop||Math.abs(bv)>MATE-100)break;
  }
  return{move:best,score:bestScore,nodes};
}

/* Bot strength from 100 to 3000 (approximate Elo; strength comes from search depth,
 * thinking time, random noise and occasional blunders). */
function botSettings(elo){
  elo=Math.max(100,Math.min(3000,+elo||1200));
  return{
    blunder:Math.max(0,(1000-elo)/1200),            // chance of a random move
    noise:Math.max(0,(1900-elo)*0.33)+(elo>=1900?12:0), // centipawns of random judgement
    depth:elo<700?1:elo<1300?2:elo<1700?3:elo<2100?4:elo<2500?6:elo<2800?7:9,
    ms:elo<1700?3000:elo<2100?1200:elo<2500?1800:elo<2800?2600:3600
  };
}
function botMove(s,elo,rnd){
  rnd=rnd||Math.random;
  const L=legal(s);if(!L.length)return null;
  const o=botSettings(elo);
  if(rnd()<o.blunder){
    // weak players still grab free pieces sometimes
    const caps=L.filter(m=>m.c);
    const pool=caps.length&&rnd()<0.45?caps:L;
    return pool[Math.floor(rnd()*pool.length)];
  }
  if(L.length===1)return L[0];
  return search(s,o.depth,Date.now()+o.ms,o.noise,rnd).move;
}

const API={F,VAL,init,gen,legal,make,attacked,inCheck,key,uci,san,sqn,col,opp,insufficient,canMate,Game,evaluate,search,botMove,botSettings};

if(typeof module!=='undefined'&&module.exports)module.exports=API;
else root.Chess=API;

// Web Worker mode: postMessage({id, moves:[uci...], elo}) -> {id, move: uci}
if(typeof importScripts==='function'&&typeof document==='undefined'){
  root.onmessage=function(e){
    const d=e.data||{};const g=Game.fromUci(d.moves);
    const m=g.end?null:botMove(g.cur(),d.elo);
    root.postMessage({id:d.id,move:m?uci(m):null});
  };
}
})(typeof self!=='undefined'?self:globalThis);
