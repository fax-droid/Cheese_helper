// Build Lila's actual round view and its pinned Chessground from source.
// All upstream code stays in the CI workspace, separate from the add-on.
import {build} from 'esbuild';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
const pkg=JSON.parse(readFileSync('cg/package.json','utf8'));
if(pkg.version!=='10.5.0')throw new Error('Unexpected Chessground version');
const upstream={
  'lib/game/chess':'ui/lib/src/game/chess.ts',
  'lib/game/status':'ui/lib/src/game/status.ts',
  'lib/prefs':'ui/lib/src/prefs.ts'
};
// Stubs for site infrastructure outside the live board. Fail on any unplanned use.
const shims={
  'lib':'export const elemAt=(a,i)=>a[i]',
  'lib/game/endgame':'export function endgameShapes(){throw Error("unexpected finished game")}',
  'lib/chessgroundResize':'export default function resizeHandle(){}',
  'lib/device':'export const isSafari=()=>false',
  'lib/storage':'export const storage={boolean:()=>({getOrDefault:v=>v})}',
  'lib/view':'export const onInsert=f=>({insert:v=>f(v.elm)})',
  '@/algo':'export function shuffle(){throw Error("unexpected shuffle")}'
};
await build({
  stdin:{contents:`export {render,sync,reload} from './ui/round/src/ground';
    export {MoveEvent} from './ui/lib/src/prefs';
    export {init} from 'snabbdom';`,resolveDir:process.cwd(),loader:'ts'},
  bundle:true,format:'esm',outfile:'round.js',logLevel:'info',
  plugins:[{name:'round-test',setup(b){
    b.onResolve({filter:/^@lichess-org\/chessground(\/|$)/},a=>{
      const name=a.path.split('/')[2]||'chessground';
      return {path:resolve('cg/src',name+'.ts')};
    });
    b.onResolve({filter:/^(lib($|\/)|@\/)/},a=>{
      if(upstream[a.path])return {path:resolve(upstream[a.path])};
      if(Object.hasOwn(shims,a.path))return {path:a.path,namespace:'site'};
      throw new Error('Unknown import '+a.path);
    });
    b.onLoad({filter:/.*/,namespace:'site'},a=>({contents:shims[a.path],loader:'ts'}));
  }}]
});
console.log('Compiled ui/round/src/{ground,util,premove}.ts with Chessground',pkg.version);
