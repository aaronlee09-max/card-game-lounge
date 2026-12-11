export const puzzleRules = {
  mines: {title:'지뢰 찾기', instructions:'칸을 열어 주변 지뢰 수를 확인하세요. 깃발 모드 또는 마우스 오른쪽 버튼으로 지뢰를 표시할 수 있습니다.'},
  sums: {title:'합계 스도쿠', instructions:'각 행과 열에 1~4를 한 번씩 넣으세요. 같은 표시가 붙은 칸들의 합은 아래 단서와 같아야 합니다.'},
  inequalities: {title:'부등호 숫자판', instructions:'각 행과 열에 1~4를 한 번씩 넣으세요. 아래 부등호 단서가 모두 맞아야 합니다.'},
  towersight: {title:'빌딩 높이 추리', instructions:'각 행과 열에 높이 1~4를 한 번씩 넣으세요. 아래 단서는 해당 방향에서 보이는 건물 수입니다. 낮은 건물은 앞에 더 높은 건물이 있으면 가려집니다.'},
  sudoku: {title:'스도쿠', instructions:'가로줄, 세로줄, 3×3 구역에 1~9가 한 번씩 들어가도록 채우세요. 칸을 고른 뒤 숫자 버튼이나 키보드를 사용하세요.'},
  tiles: {title:'15 슬라이드 퍼즐', instructions:'빈칸에 붙은 타일을 움직여 왼쪽 위부터 1~15 순서대로 정렬하세요.'},
  lights: {title:'불 끄기 퍼즐', instructions:'칸을 누르면 그 칸과 상하좌우의 불이 바뀝니다. 모든 불을 끄세요.'},
  pegs: {title:'페그 솔리테어', instructions:'말 하나가 바로 옆의 말을 뛰어넘어 빈칸으로 이동하면 가운데 말이 사라집니다. 말을 하나만 남기세요.'},
  towers: {title:'하노이의 탑', instructions:'원판 5개를 오른쪽 기둥으로 옮기세요. 한 번에 맨 위 원판 하나만 옮길 수 있으며 작은 원판 위에는 큰 원판을 놓을 수 없습니다.'},
  four: {title:'사목 · 2인', instructions:'두 사람이 번갈아 열을 선택해 말을 떨어뜨립니다. 가로, 세로 또는 대각선으로 먼저 네 개를 이으면 승리합니다.'},
  reversi: {title:'리버시 · 2인', instructions:'상대 말을 가로, 세로 또는 대각선으로 둘러싸 뒤집으세요. 둘 곳이 없으면 차례를 넘기고, 마지막에 말이 많은 쪽이 이깁니다.'},
};

const range = length => Array.from({length}, (_, i) => i);
const axes = [[-1,0],[1,0],[0,-1],[0,1]];
const rays = [...axes,[-1,-1],[-1,1],[1,-1],[1,1]];
function adjacent(index, width, height, directions = axes) {
  const row = Math.floor(index / width), column = index % width;
  return directions.map(([dy,dx]) => [row+dy,column+dx])
    .filter(([y,x]) => y >= 0 && y < height && x >= 0 && x < width)
    .map(([y,x]) => y*width + x);
}
function shuffle(values) {
  for(let i=values.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [values[i],values[j]]=[values[j],values[i]];
  }
  return values;
}
const cell = (text, style = '', disabled = false) => ({text, style, disabled});

function mines() {
  const width = 9, height = 9, count = 10;
  const opened = new Set(), flags = new Set();
  let bombs, flagMode = false, ended = false, message = '';
  const neighbors = i => adjacent(i,width,height,rays);
  const number = i => neighbors(i).filter(j => bombs?.has(j)).length;
  function activate(i, flag = flagMode) {
    if (ended || opened.has(i)) return;
    if (flag) {
      if (flags.has(i)) flags.delete(i);
      else if (flags.size < count) flags.add(i);
      return;
    }
    if (flags.has(i)) return;
    if (!bombs) {
      const safe = new Set([i,...neighbors(i)]);
      bombs = new Set(shuffle(range(width*height).filter(j => !safe.has(j))).slice(0,count));
    }
    if (bombs.has(i)) {
      ended = true;
      message = '지뢰를 밟았습니다.';
      return;
    }
    const queue = [i];
    while(queue.length) {
      const j = queue.pop();
      if (opened.has(j) || flags.has(j) || bombs.has(j)) continue;
      opened.add(j);
      if (!number(j)) queue.push(...neighbors(j));
    }
    if (opened.size === width*height-count) {
      ended = true;
      message = '안전한 칸을 모두 열었습니다!';
    }
  }
  return {width, activate, alt:i=>activate(i,true),
    extras:()=>[[flagMode?'깃발 모드 켜짐':'깃발 모드 꺼짐',()=>{flagMode=!flagMode;}]],
    cells:()=>range(width*height).map(i=>ended&&bombs?.has(i)?cell('✹','danger',true):
      opened.has(i)?cell(number(i)||'·','open',true):cell(flags.has(i)?'⚑':'','',ended)),
    status:()=>message || '남은 깃발 '+(count-flags.size)+'개',
  };
}
function sudoku() {
  const width=9;
  const symbols=shuffle(range(9).map(i=>i+1));
  const missing=new Set(shuffle(range(81)).slice(0,38));
  const board=range(81).map(i=>{
    const row=Math.floor(i/9), col=i%9;
    return missing.has(i)?0:symbols[(row*3+Math.floor(row/3)+col)%9];
  });
  let selected=-1, won=false;
  function clashes(i){
    const v=board[i], row=Math.floor(i/9), col=i%9;
    return v && board.some((n,j)=>j!==i&&n===v&&(Math.floor(j/9)===row||j%9===col||
      Math.floor(j/27)===Math.floor(row/3)&&Math.floor((j%9)/3)===Math.floor(col/3)));
  }
  function digit(n){
    if(won||!missing.has(selected))return;
    board[selected]=n;
    won=board.every((value,i)=>value&&!clashes(i));
  }
  return {width, activate:i=>{if(missing.has(i))selected=i;}, key:k=>{if(/^[1-9]$/.test(k))digit(Number(k));else if(k==='Backspace'||k==='Delete')digit(0);else return false;return true;},
    extras:()=>[...range(9).map(i=>[String(i+1),()=>digit(i+1)]),['지우기',()=>digit(0)]],
    cells:()=>board.map((n,i)=>cell(n||'', [missing.has(i)?'':'fixed',i===selected?'selected':'',clashes(i)?'danger':'',i%9%3===2?'block-right':'',Math.floor(i/9)%3===2?'block-bottom':''].join(' '),won||!missing.has(i))),
    status:()=>won?'스도쿠를 완성했습니다!':selected===-1?'빈칸을 선택하세요.':'선택한 칸에 숫자를 넣으세요.',
  };
}
const mathWidth = 4;
const mathSolution = [2,1,4,3,4,3,2,1,1,4,3,2,3,2,1,4];
const sumGroups = [[0,1],[2,3,7],[4,8],[5,6,10],[9],[13],[11,15],[12],[14]];
const inequalities = [[6,10],[7,11],[10,9],[14,13],[14,15]];
const views = [[7,6,5,4],[14,10,6,2],[15,11,7,3]];
const mathRows = ['가','나','다','라'];
const coordinate = i => mathRows[Math.floor(i/4)] + (i%4+1);
function visible(values) {
  let highest = 0, count = 0;
  for (const value of values) if (value > highest) {
    highest = value;
    count++;
  }
  return count;
}
function direction(indices) {
  const [first, second] = indices;
  if (Math.abs(first-second) === 1) {
    return mathRows[Math.floor(first/4)] + '행 ' + (first > second ? '오른쪽' : '왼쪽');
  }
  return (first%4+1) + '열 ' + (first > second ? '아래쪽' : '위쪽');
}
export function mathClues(mode, reflect = false) {
  const map = i => reflect ? i^3 : i;
  if (mode === 'sums') return sumGroups.map((group, index) => {
    const cells = group.map(map);
    const total = group.reduce((sum,i) => sum + mathSolution[i], 0);
    const letter = ['ㄱ','ㄴ','ㄷ','ㄹ','ㅁ','ㅂ','ㅅ','ㅇ','ㅈ'][index];
    return {cells, letter, text:letter + ' 합계 ' + total, accepts(values) {
      return cells.reduce((sum,i) => sum + values[i], 0) === total;
    }};
  });
  if (mode === 'inequalities') return inequalities.map(pair => {
    const [low, high] = pair.map(map);
    return {cells:[low,high], text:coordinate(low) + ' < ' + coordinate(high), accepts: values => values[low] < values[high]};
  });
  return views.map(view => {
    const cells = view.map(map);
    const count = visible(view.map(i => mathSolution[i]));
    return {cells, text:direction(cells) + '에서 ' + count + '개', accepts: values => visible(cells.map(i => values[i])) === count};
  });
}
function mathPuzzle(mode) {
  const board = Array(16).fill(0);
  const clues = mathClues(mode, Math.random() < .5);
  let selected = -1, won = false, checked = false;
  function conflicts(i) {
    const value = board[i];
    return value && board.some((other,j) => i!==j && value===other &&
      (Math.floor(i/4)===Math.floor(j/4) || i%4===j%4));
  }
  function digit(n) {
    if (won || selected < 0) return;
    board[selected] = n;
    checked = false;
  }
  function check() {
    if (!board.every(Boolean)) return;
    checked = true;
    won = !board.some((_,i) => conflicts(i)) && clues.every(clue => clue.accepts(board));
  }
  const digits = range(4).map(i => [String(i+1),()=>digit(i+1)]);
  return {
    width:mathWidth,
    clues:clues.map(clue => clue.text),
    activate(i) { if (!won) selected = i; },
    key(key) {
      if (/^[1-4]$/.test(key)) digit(Number(key));
      else if (key==='Backspace' || key==='Delete') digit(0);
      else return false;
      return true;
    },
    extras:()=>[...digits,['지우기',()=>digit(0)],['정답 확인',check]],
    cells:()=>board.map((n,i)=>{
      const group = mode==='sums' ? clues.find(clue => clue.cells.includes(i))?.letter : '';
      const note = group ? coordinate(i)+' · '+group : coordinate(i);
      const broken = checked && clues.some(clue => clue.cells.includes(i) && !clue.accepts(board));
      return {...cell(n || '·', (selected===i?'selected ':'')+(conflicts(i)||broken?'danger':''), won), note};
    }),
    status:()=>won?'모든 수학 단서를 만족했습니다!':checked?'빨간 숫자가 있는 칸의 규칙을 확인하세요.':
      '입력한 칸 '+board.filter(Boolean).length+'/16 · 숫자를 채운 뒤 정답을 확인하세요.',
  };
}
function tiles() {
  const width=4, board=range(16).map(i=>(i+1)%16);
  let blank=15, last=-1, moves=0, won=false;
  function swap(i){[board[i],board[blank]]=[board[blank],board[i]];blank=i;}
  for(let step=0;step<85;step++){
    const options=adjacent(blank,width,width).filter(i=>i!==last);
    const next=options[Math.floor(Math.random()*options.length)];
    last=blank;swap(next);
  }
  return {width, activate(i){
    if(won||!adjacent(blank,width,width).includes(i))return;
    swap(i);moves++;won=board.every((n,j)=>n===(j+1)%16);
  },cells:()=>board.map(n=>cell(n||'',n?'tile':'empty',won||!n)),
  status:()=>won?moves+'번 만에 정렬했습니다!':'이동 '+moves+'회'};
}
function lights() {
  const width=5, board=Array(25).fill(false);
  let moves=0, won=false;
  function flip(i){for(const j of [i,...adjacent(i,width,width)])board[j]=!board[j];}
  for(const i of shuffle(range(25)).slice(0,9))flip(i);
  return {width,activate(i){if(won)return;flip(i);moves++;won=!board.some(Boolean);},
    cells:()=>board.map(on=>cell(on?'켜짐':'꺼짐',on?'lit':'open',won)),
    status:()=>won?'모든 불을 껐습니다!':'남은 불 '+board.filter(Boolean).length+'개 · 이동 '+moves+'회'};
}
function pegs() {
  const width=7, board=range(49).map(i=>{
    const row=Math.floor(i/7),col=i%7;
    return (row<2||row>4)&&(col<2||col>4)?null:i===24?0:1;
  });
  let selected=-1, moves=0;
  function jump(from,to){
    const row=Math.floor(from/7)-Math.floor(to/7), col=from%7-to%7;
    return board[from]===1&&board[to]===0&&Math.abs(row)+Math.abs(col)===2&&(!row||!col)&&board[(from+to)/2]===1;
  }
  const remaining=()=>board.filter(n=>n===1).length;
  const canMove=()=>board.some((n,i)=>n===1&&adjacent(i,7,7,[[-2,0],[2,0],[0,-2],[0,2]]).some(j=>jump(i,j)));
  return {width,activate(i){
    if(board[i]===1) selected=i===selected?-1:i;
    else if(selected>=0&&jump(selected,i)){
      board[(selected+i)/2]=board[selected]=0;board[i]=1;selected=-1;moves++;
    }
  },cells:()=>board.map((n,i)=>cell(n===1?'●':n===0?'·':'',n===null?'empty':i===selected?'selected':n===1?'tile':'open',n===null)),
  status:()=>remaining()===1?'말 하나를 남겼습니다!':canMove()?'남은 말 '+remaining()+'개 · 이동 '+moves+'회':'더 이동할 수 없습니다. 남은 말 '+remaining()+'개'};
}
function towers() {
  const stacks=[[5,4,3,2,1],[],[]];
  let chosen=-1,moves=0,notice='';
  return {width:3,activate(i){
    if(stacks[2].length===5)return;
    notice='';
    if(chosen===i){chosen=-1;return;}
    if(chosen<0){if(stacks[i].length)chosen=i;return;}
    const source=stacks[chosen],target=stacks[i];
    if(target.length&&target.at(-1)<source.at(-1)){notice='큰 원판을 작은 원판 위에 놓을 수 없습니다.';return;}
    target.push(source.pop());chosen=-1;moves++;
  },cells:()=>stacks.map((stack,i)=>cell(['왼쪽','가운데','오른쪽'][i]+'\n'+(stack.length?stack.join(' · '):'빈 기둥'),chosen===i?'selected':'tile')),
  status:()=>stacks[2].length===5?moves+'번 만에 원판을 모두 옮겼습니다!':notice||'이동 '+moves+'회 · 최소 31회'};
}
function four() {
  const width=7, height=6, board=Array(width*height).fill(0);
  let player=1, turns=0, ended=false, result='';
  return {width,activate(i){
    if(ended)return;
    const x=i%width;
    let y=height-1;
    while(y>=0&&board[y*width+x])y--;
    if(y<0)return;
    board[y*width+x]=player;turns++;
    for(const [dy,dx] of [[0,1],[1,0],[1,1],[1,-1]]){
      let length=1;
      for(const side of [-1,1]){
        for(let step=1;step<4;step++){
          const a=y+side*step*dy,b=x+side*step*dx;
          if(a<0||a>=height||b<0||b>=width||board[a*width+b]!==player)break;
          length++;
        }
      }
      if(length>=4){ended=true;result=(player===1?'파랑':'노랑')+' 승리!';return;}
    }
    if(turns===board.length){ended=true;result='무승부';return;}
    player=3-player;
  },cells:()=>board.map(n=>cell(n?'●':'·',n===1?'blue':n===2?'yellow':'open',ended)),
  status:()=>result||(player===1?'파랑':'노랑')+' 차례'};
}
function reversi() {
  const width=8, board=Array(64).fill(0);
  board[27]=board[36]=2;board[28]=board[35]=1;
  let player=1,ended=false,passed=false;
  function flips(i,side){
    if(board[i])return [];
    const row=Math.floor(i/8),col=i%8;
    return rays.flatMap(([dy,dx])=>{
      const captured=[];
      let y=row+dy,x=col+dx;
      while(y>=0&&y<8&&x>=0&&x<8){
        const index=y*8+x;
        if(board[index]===side)return captured;
        if(!board[index])break;
        captured.push(index);y+=dy;x+=dx;
      }
      return [];
    });
  }
  const canPlay=side=>board.some((_,i)=>flips(i,side).length);
  return {width,activate(i){
    if(ended)return;
    const captured=flips(i,player);
    if(!captured.length)return;
    for(const j of [i,...captured])board[j]=player;
    passed=!canPlay(3-player);
    if(!passed)player=3-player;
    else if(!canPlay(player))ended=true;
  },cells:()=>board.map((n,i)=>cell(n===1?'●':n===2?'○':flips(i,player).length?'·':'',n===1?'blue':n===2?'yellow':'open',ended||Boolean(n))),
  status(){
    const a=board.filter(n=>n===1).length,b=board.filter(n=>n===2).length;
    const outcome=a===b?'무승부':a>b?'파랑 승리!':'노랑 승리!';
    return (ended?outcome:(passed?'상대 차례 건너뜀 · ':'')+(player===1?'파랑':'노랑')+' 차례')+' · 파랑 '+a+' / 노랑 '+b;
  }};
}
const factories={
  mines,sudoku,tiles,lights,pegs,towers,four,reversi,
  sums:()=>mathPuzzle('sums'),
  inequalities:()=>mathPuzzle('inequalities'),
  towersight:()=>mathPuzzle('towersight'),
};
export function mountPuzzle(id, root, hud) {
  const puzzle=factories[id]();
  const board=document.createElement('div'), extras=document.createElement('div');
  board.className='puzzle-board';
  board.style.setProperty('--columns',puzzle.width);
  extras.className='puzzle-actions';
  const buttons=puzzle.cells().map((_,i)=>{
    const button=document.createElement('button');
    button.type='button';
    button.addEventListener('click',()=>{puzzle.activate(i);render();});
    if(puzzle.alt)button.addEventListener('contextmenu',event=>{event.preventDefault();puzzle.alt(i);render();});
    board.append(button);
    return button;
  });
  const actions=(puzzle.extras?.()??[]).map(([,action])=>{
    const button=document.createElement('button');
    button.type='button';
    button.addEventListener('click',()=>{action();render();});
    extras.append(button);
    return button;
  });
  function render(){
    puzzle.cells().forEach(({text,style,disabled,note},i)=>{
      const button=buttons[i];
      button.textContent=note ? text + '\n' + note : text;
      button.className=style;
      button.disabled=disabled;
      button.setAttribute('aria-label',Math.floor(i/puzzle.width)+1+'행 '+(i%puzzle.width+1)+'열 '+(text||'빈칸')+(note?' · '+note:''));
    });
    (puzzle.extras?.()??[]).forEach(([text],i)=>{actions[i].textContent=text;});
    hud.textContent=puzzle.status();
  }
  const clueList = document.createElement('ul');
  clueList.className = 'math-clues';
  for (const clue of puzzle.clues ?? []) {
    const item=document.createElement('li');
    item.textContent=clue;
    clueList.append(item);
  }
  root.replaceChildren(board,extras,clueList);
  render();
  return {controls:[],tick(){},key(key){if(puzzle.key?.(key)){render();return true;}return false;}};
}
