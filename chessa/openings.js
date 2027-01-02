// Build only local opening paths, validated on demand against the bundled chess.js.
(()=>{
 const repertoire=[
 ['italian','Italian Game','e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6'],
 ['spanish','Ruy López','e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6'],
 ['scotch','Scotch Game','e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6'],
 ['vienna','Vienna Game','e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4'],
 ['gambit','King’s Gambit','e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5'],
 ['petrov','Petrov Defense','e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5'],
 ['four','Four Knights Game','e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O'],
 ['evans','Evans Gambit','e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O'],
 ['french','French Defense','e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7'],
 ['winawer','French · Winawer','e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3'],
 ['caro','Caro-Kann','e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6'],
 ['alien','Caro-Kann · Alien Gambit','e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 Kxf7 Nf3','e4 c6 d4 d5 Nd2 dxe4 Nxe4 Nf6 Ng5 h6 Nxf7 Kxf7 Nf3'],
 ['najdorf','Sicilian · Najdorf','e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5'],
 ['dragon','Sicilian · Dragon','e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7'],
 ['sv','Sicilian · Sveshnikov','e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6'],
 ['smith','Smith-Morra Gambit','e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6'],
 ['pirc','Pirc Defense','e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2 O-O'],
 ['scandi','Scandinavian','e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6'],
 ['alekhine','Alekhine Defense','e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4'],
 ['london','London System','d4 d5 Nf3 Nf6 Bf4 e6 e3 c5 c3 Nc6 Nbd2'],
 ['queens','Queen’s Gambit Declined','d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O'],
 ['slav','Slav Defense','d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5'],
 ['catalan','Catalan Opening','d4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O'],
 ['nimzo','Nimzo-Indian','d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5'],
 ['kingsindian','King’s Indian Defense','d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O'],
 ['grunfeld','Grünfeld Defense','d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3'],
 ['dutch','Dutch Defense','d4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O'],
 ['benoni','Modern Benoni','d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6'],
 ['english','English Opening','c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5'],
 ['reti','Réti Opening','Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7 O-O O-O'],
 ['bird','Bird’s Opening','f4 d5 Nf3 Nf6 g3 g6 Bg2 Bg7 O-O O-O'],
 ['larsen','Nimzo-Larsen Attack','b3 e5 Bb2 Nc6 e3 d5 Bb5 Bd6'],
 ['polish','Polish Opening','b4 e5 Bb2 Bxb4 Bxe5 Nf6']
 ];
 const list=repertoire.map(([id,name])=>({id,name})),cache=new Map();
 function key(fen){return fen.split(' ').slice(0,4).join(' ')}
 function compile(id){
  const [,name,...lines]=repertoire.find(r=>r[0]===id),moves=new Map();
  for(const line of lines){
   const b=new ChessAPosition();
   for(const san of line.split(' ')){
    const fen=key(b.fen()),m=b.move(san,{strict:true});
    // A transposition can join the same repertoire without changing the primary route.
    if(!moves.has(fen)){
     const entry={name,move:m.from+m.to+(m.promotion||'')};
     moves.set(fen,entry);
     // A visible board can lack castling history. Match ordinary moves only,
     // leaving both the engine position and its legal castling rights intact.
     if(!san.startsWith('O-O'))moves.set('?'+fen.replace(/ [KQkq]+ /,' - '),entry);
    }
   }
  }
  cache.set(id,moves);return moves;
 }
 function pick(fen,ids,frc,rng=Math.random,unknownRights=false){
  if(frc||!ids?.length||+fen.split(' ')[5]>12||rng()>=.8)return null;
  const pos=key(new ChessAPosition(fen).fen()),matches=[];
  for(const {id} of list){
   if(!ids.includes(id))continue;
   const moves=cache.get(id)||compile(id);
   const item=moves.get(pos)||(unknownRights&&moves.get('?'+pos));
   if(item)matches.push(item);
  }
  return matches.length?matches[Math.floor(rng()*matches.length)]:null;
 }
 globalThis.ChessAOpenings={list,pick};
})();