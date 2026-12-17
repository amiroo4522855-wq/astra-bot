/* Pure chess rules and bounded AI. Also loaded by a dedicated worker. */
'use strict';
function chessShuffle(items){const out=items.slice();for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}return out}
function chessParseSquare(s){if(!s||s==='-')return -1;const f='abcdefgh'.indexOf(s[0]);const r=8-Number(s[1]);return f<0||r<0||r>7?-1:r*8+f}
function chessSquareName(i){return 'abcdefgh'[i%8]+String(8-Math.floor(i/8))}
function chessParseFen(fen){
 const parts=String(fen).split(/\s+/),rows=(parts[0]||'').split('/');if(rows.length!==8)throw Error('bad FEN');
 const b=[];for(const row of rows){let count=0;for(const c of row){if(/[1-8]/.test(c)){const n=Number(c);count+=n;for(let i=0;i<n;i++)b.push(null)}else if(/[prnbqkPRNBQK]/.test(c)){count++;b.push(c)}else throw Error('bad piece')}if(count!==8)throw Error('bad rank')}
 if(b.length!==64)throw Error('bad board');
 return {b,turn:parts[1]==='b'?'b':'w',castling:parts[2]&&parts[2]!=='-'?parts[2]:'',ep:chessParseSquare(parts[3]),half:Number(parts[4])||0,full:Number(parts[5])||1}}
function chessInitial(){return chessParseFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')}
function chessColor(p){return !p?null:(p===p.toUpperCase()?'w':'b')}
function chessInside(r,c){return r>=0&&r<8&&c>=0&&c<8}
function chessIsAttacked(pos,sq,by){
 const b=pos.b,r=Math.floor(sq/8),c=sq%8;
 const pawnRow=r+(by==='w'?1:-1);for(const dc of [-1,1])if(chessInside(pawnRow,c+dc)){const p=b[pawnRow*8+c+dc];if(p===(by==='w'?'P':'p'))return true}
 for(const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]])if(chessInside(r+dr,c+dc)){const p=b[(r+dr)*8+c+dc];if(p===(by==='w'?'N':'n'))return true}
 for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)if(dr||dc){if(chessInside(r+dr,c+dc)){const p=b[(r+dr)*8+c+dc];if(p===(by==='w'?'K':'k'))return true}}
 const rays=[[-1,-1,'b'],[-1,1,'b'],[1,-1,'b'],[1,1,'b'],[-1,0,'r'],[1,0,'r'],[0,-1,'r'],[0,1,'r']];
 for(const [dr,dc,type] of rays){let rr=r+dr,cc=c+dc,d=1;while(chessInside(rr,cc)){const p=b[rr*8+cc];if(p){if(chessColor(p)===by){const t=p.toLowerCase();if(t==='q'||t===type||(d===1&&t==='k'))return true}break}rr+=dr;cc+=dc;d++}}
 return false}
function chessInCheck(pos,color){const king=color==='w'?'K':'k',sq=pos.b.indexOf(king);return sq<0||chessIsAttacked(pos,sq,color==='w'?'b':'w')}
function chessPushPawn(out,from,to,color,extra){const last=color==='w'?0:7;if(Math.floor(to/8)===last){for(const promo of ['q','r','b','n'])out.push({from,to,promo,...(extra||{})})}else out.push({from,to,...(extra||{})})}
function chessPseudo(pos,color){
 const b=pos.b,out=[],dirsB=[[-1,-1],[-1,1],[1,-1],[1,1]],dirsR=[[-1,0],[1,0],[0,-1],[0,1]],dirsN=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
 for(let from=0;from<64;from++){const p=b[from];if(!p||chessColor(p)!==color)continue;const type=p.toLowerCase(),r=from>>3,c=from&7;
  if(type==='p'){const d=color==='w'?-1:1,one=(r+d)*8+c,start=color==='w'?6:1;if(chessInside(r+d,c)&&!b[one]){chessPushPawn(out,from,one,color);const two=(r+2*d)*8+c;if(r===start&&!b[two])out.push({from,to:two})}
   for(const dc of [-1,1])if(chessInside(r+d,c+dc)){const to=(r+d)*8+c+dc,target=b[to];if(target&&chessColor(target)!==color&&target.toLowerCase()!=='k')chessPushPawn(out,from,to,color);else if(!target&&to===pos.ep&&r===(color==='w'?3:4)&&b[to+(color==='w'?8:-8)]===(color==='w'?'p':'P'))out.push({from,to,ep:true})}}
  else if(type==='n'){for(const [dr,dc] of dirsN)if(chessInside(r+dr,c+dc)){const to=(r+dr)*8+c+dc;if(!b[to]||chessColor(b[to])!==color&&b[to].toLowerCase()!=='k')out.push({from,to})}}
  else if(type==='k'){for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)if(dr||dc){if(chessInside(r+dr,c+dc)){const to=(r+dr)*8+c+dc;if(!b[to]||chessColor(b[to])!==color&&b[to].toLowerCase()!=='k')out.push({from,to})}}
   const base=color==='w'?60:4,enemy=color==='w'?'b':'w';if(from===base&&!chessInCheck(pos,color)){
    const kRight=color==='w'?'K':'k',qRight=color==='w'?'Q':'q',rookK=color==='w'?'R':'r',rookQ=rookK,kingPath=color==='w'?[61,62]:[5,6],queenPath=color==='w'?[59,58,57]:[3,2,1];
    if(pos.castling.includes(kRight)&&b[color==='w'?63:7]===rookK&&kingPath.every(i=>!b[i])&&!chessIsAttacked(pos,kingPath[0],enemy)&&!chessIsAttacked(pos,kingPath[1],enemy))out.push({from,to:base+2,castle:'K'});
    if(pos.castling.includes(qRight)&&b[color==='w'?56:0]===rookQ&&queenPath.every(i=>!b[i])&&!chessIsAttacked(pos,queenPath[0],enemy)&&!chessIsAttacked(pos,queenPath[1],enemy))out.push({from,to:base-2,castle:'Q'})}}
  else{const dirs=type==='b'?dirsB:(type==='r'?dirsR:dirsB.concat(dirsR));for(const [dr,dc] of dirs){let rr=r+dr,cc=c+dc;while(chessInside(rr,cc)){const to=rr*8+cc;if(!b[to])out.push({from,to});else{if(chessColor(b[to])!==color&&b[to].toLowerCase()!=='k')out.push({from,to});break}rr+=dr;cc+=dc}}}
 }
 return out}
function chessApply(pos,m){
 const b=pos.b.slice(),p=b[m.from],color=chessColor(p),captured=m.ep?b[m.to+(color==='w'?8:-8)]:b[m.to];b[m.from]=null;
 if(m.ep)b[m.to+(color==='w'?8:-8)]=null;
 let moved=p;if(m.promo)moved=color==='w'?m.promo.toUpperCase():m.promo;b[m.to]=moved;
 if(m.castle){if(m.castle==='K'){const rookFrom=color==='w'?63:7,rookTo=m.to-1;b[rookTo]=b[rookFrom];b[rookFrom]=null}else{const rookFrom=color==='w'?56:0,rookTo=m.to+1;b[rookTo]=b[rookFrom];b[rookFrom]=null}}
 let rights=pos.castling;
 const clear=x=>{rights=rights.replace(x,'')};
 if(p==='K'){clear('K');clear('Q')}if(p==='k'){clear('k');clear('q')}
 if(m.from===63&&p==='R'||m.to===63&&captured==='R')clear('K');if(m.from===56&&p==='R'||m.to===56&&captured==='R')clear('Q');
 if(m.from===7&&p==='r'||m.to===7&&captured==='r')clear('k');if(m.from===0&&p==='r'||m.to===0&&captured==='r')clear('q');
 const ep=(p.toLowerCase()==='p'&&Math.abs(m.to-m.from)===16)?(m.to+m.from)/2:-1;
 return {b,turn:color==='w'?'b':'w',castling:rights,ep,half:(p.toLowerCase()==='p'||captured)?0:pos.half+1,full:pos.full+(color==='b'?1:0)}}
function chessLegal(pos,color=pos.turn){return chessPseudo(pos,color).filter(m=>!chessInCheck(chessApply(pos,m),color))}
function chessHash(pos){const ep=pos.ep>=0&&chessLegal(pos).some(m=>m.ep)?pos.ep:-1;return pos.b.map(x=>x||'-').join('')+' '+pos.turn+' '+(pos.castling||'-')+' '+ep}
function chessInsufficient(pos){const x=[];pos.b.forEach((p,i)=>{if(p&&p.toLowerCase()!=='k')x.push([p.toLowerCase(),(i>>3)+(i&7)])});if(!x.length)return true;if(x.length===1&&['b','n'].includes(x[0][0]))return true;if(x.every(a=>a[0]==='b')&&new Set(x.map(a=>a[1]%2)).size===1)return true;return false}
function chessOutcome(pos,reps){const moves=chessLegal(pos);if(!moves.length)return chessInCheck(pos,pos.turn)?(pos.turn==='w'?'loss':'win'):'draw';if(pos.half>=100||(reps&&reps[chessHash(pos)]>=3)||chessInsufficient(pos))return 'draw';return null}
function chessValue(p){return ({p:100,n:320,b:330,r:500,q:900,k:20000})[p.toLowerCase()]||0}
function chessEval(pos,side){let score=0;for(let i=0;i<64;i++){const p=pos.b[i];if(!p)continue;const color=chessColor(p),t=p.toLowerCase(),r=i>>3,c=i&7,center=3.5-Math.abs(c-3.5),row=color==='w'?6-r:r-1;let v=chessValue(p);if(t==='p')v+=row*8+center*3;if(t==='n'||t==='b')v+=center*8+(3.5-Math.abs(r-3.5))*4;if(t==='r')v+=row*2;if(t==='k')v-=(3.5-Math.abs(c-3.5))*2;score+=color==='w'?v:-v}return side==='w'?score:-score}
let CHESS_SEARCH_NODES=0,CHESS_SEARCH_LIMIT=1400;
const CHESS_ABORT={};
function chessOrder(pos,moves){return moves.slice().sort((a,b)=>{const rank=m=>{const target=pos.b[m.to],p=pos.b[m.from];return (m.promo?chessValue(m.promo)*2:0)+(target?chessValue(target)-chessValue(p)/10:0)+(m.ep?100:0)+(m.castle?40:0)+(3.5-Math.abs((m.to&7)-3.5))*2};return rank(b)-rank(a)})}
function chessSearch(pos,depth,alpha,beta){
 if(++CHESS_SEARCH_NODES>CHESS_SEARCH_LIMIT)throw CHESS_ABORT;
 if(pos.half>=100||chessInsufficient(pos))return 0;
 const moves=chessLegal(pos);if(!moves.length)return chessInCheck(pos,pos.turn)?-30000-depth:0;
 if(depth<=0)return chessEval(pos,pos.turn);
 let best=-32000;for(const m of chessOrder(pos,moves)){const v=-chessSearch(chessApply(pos,m),depth-1,-beta,-alpha);if(v>best)best=v;if(v>alpha)alpha=v;if(alpha>=beta)break}return best}
function chessAiPick(pos,level){
 const moves=chessLegal(pos);if(!moves.length)return null;if(level==='easy')return moves[Math.random()*moves.length|0];
 let chosen=chessOrder(pos,moves)[0],best=-Infinity;const max=level==='hard'?3:2;
 for(let depth=1;depth<=max;depth++){
  CHESS_SEARCH_NODES=0;let local=-Infinity,options=[];try{for(const m of chessOrder(pos,chessShuffle(moves))){const score=-chessSearch(chessApply(pos,m),depth-1,-32000,32000);if(score>local){local=score;options=[m]}else if(score===local)options.push(m)}if(local>best||options.length){best=local;chosen=options[Math.random()*options.length|0]}}catch(e){if(e!==CHESS_ABORT)throw e;break}
 }
 return chosen}
function chessQuickPick(pos,level){const moves=chessLegal(pos);if(!moves.length)return null;if(level==='easy')return moves[Math.random()*moves.length|0];let best=null,score=-Infinity;for(const m of chessOrder(pos,moves).slice(0,10)){const next=chessApply(pos,m),value=chessEval(next,pos.turn)+(m.promo?chessValue(m.promo):0)+(chessInCheck(next,next.turn)?45:0);if(value>score){score=value;best=m}}return best||moves[0]}

if(typeof module==='object'&&module.exports)module.exports={chessParseSquare,chessSquareName,chessParseFen,chessInitial,chessColor,chessInside,chessIsAttacked,chessInCheck,chessPushPawn,chessPseudo,chessApply,chessLegal,chessHash,chessInsufficient,chessOutcome,chessValue,chessEval,chessOrder,chessSearch,chessAiPick,chessQuickPick};
if(typeof document==='undefined'&&typeof self!=='undefined')self.onmessage=event=>{const data=event.data||{};try{const move=chessAiPick(data.pos,data.level);self.postMessage({id:data.id,move})}catch(error){self.postMessage({id:data.id,error:String(error)})}};
