import {mountPuzzle, puzzleRules} from './puzzles.js';
import {craftScene, driveScene} from './scenes.js';
import {cargo, craftStep, driveStep, railway} from './simulation.js';

const canvas = document.querySelector('#field');
const ctx = canvas.getContext('2d');
const {width, height} = canvas;
const hud = document.querySelector('#hud');
const result = document.querySelector('#result');
const stage = canvas.closest('section');
const fullscreen = document.querySelector('#fullscreen');
const puzzleField = document.querySelector('#puzzle-field');
function setExpanded(expanded) {
  stage.classList.toggle('expanded', expanded);
  document.body.classList.toggle('arcade-expanded', expanded);
  fullscreen.textContent = expanded || document.fullscreenElement === stage ? '전체 화면 닫기' : '전체 화면';
}
fullscreen.hidden = false;
fullscreen.addEventListener('click', async () => {
  if (stage.classList.contains('expanded')) {
    setExpanded(false);
    fullscreen.focus();
  } else if (document.fullscreenElement === stage) {
    await document.exitFullscreen();
  } else {
    try {
      if (document.fullscreenEnabled && stage.requestFullscreen) await stage.requestFullscreen();
      else setExpanded(true);
    } catch {
      setExpanded(true);
    }
    (canvas.hidden ? puzzleField : canvas).focus();
  }
});
document.addEventListener('fullscreenchange', () => {
  setExpanded(false);
  if (document.fullscreenElement !== stage) fullscreen.focus();
});
addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !stage.classList.contains('expanded')) return;
  setExpanded(false);
  fullscreen.focus();
});
const held = new Set();
const pressed = new Set();
function press(code) {
  if (!held.has(code)) pressed.add(code);
  held.add(code);
}
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rect = (color, x, y, w, h) => {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
};
function circle(color, x, y, radius) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}
function label(text, x, y) {
  ctx.font = 'bold 22px system-ui';
  ctx.fillStyle = '#fff';
  ctx.fillText(text, x, y);
}
function finish(message) {
  result.textContent = message + ' 다시 하려면 재시작을 누르세요.';
}
const rules = {
  ...puzzleRules,
  rail: {
    title: '지역 열차 운전',
    instructions: '구간별 제한속도를 지키며 각 승강장 표지 17m 이내에 정차하세요. 승객이 탈 수 있도록 2초간 멈추세요.',
  },
  cargo: {
    title: '화물 균형',
    instructions: '좌우 방향키로 적재 칸을 고르고, 스페이스바로 화물을 싣거나 교환하세요. 위쪽 방향키로 검사하세요. 냉장·파손주의 화물은 지정 칸에 두고 하중을 맞추세요.',
  },
  rally: {
    title: '숲길 랠리',
    instructions: '표시된 길을 따라 체크포인트를 순서대로 통과하세요. 급커브에서는 핸드브레이크를 사용하세요. 코스를 벗어나면 접지력과 속도가 떨어집니다.',
    track: [[115, 400], [295, 405], [450, 285], [650, 325], [790, 175], [815, 76]],
    grip: 7, seconds: 35,
  },
  ice: {
    title: '빙판 서킷',
    instructions: '빙판에서는 일찍 제동하고 부드럽게 조향하세요. 제한 시간 안에 체크포인트를 모두 통과하세요.',
    track: [[185, 380], [380, 397], [660, 365], [755, 205], [590, 105], [315, 115], [185, 225], [185, 380]],
    grip: 1.45, seconds: 40,
  },
  parking: {
    title: '주차 연습',
    instructions: '주차된 차를 피해서 초록색 주차 구역에 들어가세요. 차를 위나 아래 방향으로 똑바로 세우고 완전히 멈추세요.',
  },
  harbor: {
    title: '항구 접안',
    instructions: '조류를 고려해 초록색 선석에 천천히 접안하세요. 역추력으로 감속하고 뱃머리를 오른쪽으로 향하게 하세요.',
  },
  landing: {
    title: '달 착륙',
    instructions: '엔진 추력으로 중력을 이겨내세요. 연료가 떨어지기 전에 착륙대에 똑바로, 천천히 내려앉으세요.',
  },
  basketball: {
    title: '바람 농구',
    instructions: '슛 각도를 맞추고 버튼을 눌렀다 떼어 힘을 조절하세요. 바람을 고려해 열 번의 기회 동안 최대한 많이 득점하세요.',
  },
  skeeball: {
    title: '경사로 볼 굴리기',
    instructions: '공의 방향을 맞추고 굴리기 버튼을 눌렀다 떼어 힘을 조절하세요. 공 아홉 개를 점수 구역에 넣으세요.',
  },
  billiards: {
    title: '정밀 당구',
    instructions: '각도를 맞추고 치기 버튼을 눌렀다 떼세요. 여덟 번 안에 흰 공으로 금색 공 세 개를 모두 넣으세요. 흰 공이 빠지면 처음 위치로 돌아옵니다.',
  },
};

function driving(id) {
  const rule = rules[id];
  const parking = id === 'parking';
  const points = (rule.track ?? [[120, 402]]).map(([x, y]) => ({x, y}));
  const car = {...points[0], heading: 0, vx: 0, vy: 0, steering: 0, gear: 1, slip: 0};
  const obstacles = [200, 340, 480, 720].flatMap(x => [{x, y: 100}, {x, y: 280}]);
  const bay = {x: 600, y: 100};
  let next = 1, remaining = rule.seconds, collisions = 0, ended = false, started = false, touching = false;
  function onRoad() {
    return points.slice(1).some((point, i) => {
      const start = points[i];
      const dx = point.x - start.x, dy = point.y - start.y;
      const t = clamp(((car.x - start.x) * dx + (car.y - start.y) * dy) / (dx * dx + dy * dy), 0, 1);
      return Math.hypot(car.x - start.x - t * dx, car.y - start.y - t * dy) < 52;
    });
  }
  return {
    controls: [['ArrowLeft', '왼쪽 조향'], ['ArrowUp', '가속'], ['ArrowDown', parking ? '후진·제동' : '제동'], ['ArrowRight', '오른쪽 조향'],
      ...(parking ? [] : [['Space', '핸드브레이크']])],
    tick(dt) {
      const throttle = Number(held.has('ArrowUp'));
      const brake = Number(held.has('ArrowDown'));
      const handbrake = !parking && held.has('Space');
      const steer = Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft'));
      if (!ended && (started || throttle || brake)) {
        started = true;
        const road = !parking && onRoad();
        driveStep(car, {throttle, brake, steer, handbrake}, {parking, road, grip: rule.grip}, dt);
        const candidate = {x: car.x + car.vx * dt, y: car.y + car.vy * dt};
        if (candidate.x < 23 || candidate.x > width - 23 || candidate.y < 23 || candidate.y > height - 23 ||
            (parking && obstacles.some(o => Math.abs(o.x - candidate.x) < 39 && Math.abs(o.y - candidate.y) < 54))) {
          if (!touching) collisions++;
          touching = true;
          car.vx = 0;
          car.vy = 0;
        } else {
          touching = false;
          Object.assign(car, candidate);
        }
        if (parking) {
          ended = Math.abs(car.x - bay.x) < 17 && Math.abs(car.y - bay.y) < 36 &&
            Math.abs(Math.sin(car.heading)) > .94 && Math.hypot(car.vx, car.vy) < 8;
          if (ended) finish('주차 완료 · 충돌 ' + collisions + '회');
        } else {
          remaining -= dt;
          if (distance(car, points[next]) < 41) next++;
          ended = next === points.length || remaining <= 0;
          if (ended) finish(next === points.length ? '완주 · ' + (rule.seconds - remaining).toFixed(1) + '초' : '제한 시간이 지났습니다.');
        }
      }
      driveScene(ctx, id, car, points, obstacles, bay, next, brake > 0 || handbrake);
      const speed = Math.round(Math.hypot(car.vx, car.vy) * .55);
      hud.textContent = speed + ' km/h · ' + (parking ? collisions + '회 충돌' :
        Math.max(0, remaining).toFixed(1) + '초 · ' + (next - 1) + '/' + (points.length - 1) + ' 체크포인트 · 기어 ' + car.gear + ' · 미끄러짐 ' + car.slip + '%');
    },
  };
}

function navigation(id) {
  const landing = id === 'landing';
  const craft = landing ? {x: 248, y: 90, vx: 32, vy: 0, angle: 0} : {x: 135, y: 360, vx: 0, vy: 0, angle: 0};
  const pad = landing ? {x: 590, y: 471} : {x: 760, y: 175};
  Object.assign(craft, {fuel: 100, spin: 0, power: 0});
  let ended = false, started = false;
  return {
    controls: [['ArrowLeft', '왼쪽 회전'], ['ArrowUp', '추력'], ['ArrowRight', '오른쪽 회전'], ...(landing ? [] : [['ArrowDown', '역추력']])],
    tick(dt) {
      const steer = Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft'));
      const thrust = Number(held.has('ArrowUp')) - Number(!landing && held.has('ArrowDown'));
      if (started || steer || thrust) started = true;
      if (started && !ended) {
        craftStep(craft, steer, thrust, landing, dt);
        const slow = landing ? Math.abs(craft.vx) < 30 && Math.abs(craft.vy) < 45 : Math.hypot(craft.vx, craft.vy) < 32;
        if (landing && craft.y >= pad.y - 18) {
          ended = true;
          finish(Math.abs(craft.x - pad.x) < 58 && slow && Math.cos(craft.angle) > .94 ? '착륙 성공!' : '착륙 충격이 너무 크거나 착륙대를 벗어났습니다.');
        } else if (!landing && Math.abs(craft.x - pad.x) < 42 && Math.abs(craft.y - pad.y) < 16 && slow && Math.cos(craft.angle) > .94) {
          ended = true;
          finish('접안 성공!');
        } else if (craft.x < 20 || craft.x > width - 20 || craft.y < 15 || craft.y > height - 20 ||
          (!landing && (craft.x > 674 && craft.y < 117 || craft.x > 674 && craft.y > 226 && craft.y < 275))) {
          ended = true;
          finish('장애물에 부딪혔거나 코스를 벗어났습니다.');
        }
      }
      craftScene(ctx, craft, pad, landing, !ended && Math.abs(craft.power) > .08 ? craft.power : 0);
      hud.textContent = '연료 ' + Math.ceil(craft.fuel) + '% · Speed ' + Math.round(Math.hypot(craft.vx, craft.vy)) +
        (landing ? ' · 고도 ' + Math.max(0, Math.round(pad.y - 18 - craft.y)) : '');
    },
  };
}

function shooting(id) {
  const pool = id === 'billiards', hoops = id === 'basketball';
  const origin = pool ? {x: 185, y: 260} : hoops ? {x: 120, y: 402} : {x: 450, y: 454};
  const pockets = [52, 450, 848].flatMap(x => [{x, y: 51}, {x, y: 469}]);
  const rings = [{x: 450, y: 119, score: 50}, {x: 330, y: 195, score: 30}, {x: 570, y: 195, score: 30}, {x: 450, y: 247, score: 20}];
  const ball = {...origin, vx: 0, vy: 0, out: false};
  const targets = [{x: 620, y: 260}, {x: 650, y: 245}, {x: 650, y: 275}].map(p => ({...p, vx: 0, vy: 0, out: false}));
  const balls = pool ? [ball, ...targets] : [ball];
  const limit = pool ? 8 : hoops ? 10 : 9;
  const rim = {x: 735, y: 263};
  let aims = pool ? 0 : hoops ? -.99 : -Math.PI / 2;
  let shot = 0, score = 0, charge = 0, charging = false, rolling = false, ended = false, scored = false;
  let flightTime = 0, shotWind = 0;
  const wind = () => 38 * Math.sin(shot * 1.8 + .7);
  function settle() {
    rolling = false;
    ended = shot === limit || pool && score === targets.length;
    if (!pool || ball.out) Object.assign(ball, origin, {vx: 0, vy: 0, out: false});
    if (ended && pool) finish(score === targets.length ? '테이블 정리 완료 · ' + shot + '타' : score + ' / 3개 넣음');
    if (ended && !pool) finish('최종 점수 ' + score + '.');
  }
  function updatePool(dt) {
    for (const p of balls.filter(p => !p.out)) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (pockets.some(pocket => distance(p, pocket) < 22)) {
        p.out = true;
        if (p !== ball) score++;
        continue;
      }
      if (p.x < 55 || p.x > 845) p.vx *= -.83;
      if (p.y < 54 || p.y > 466) p.vy *= -.83;
      p.x = clamp(p.x, 55, 845);
      p.y = clamp(p.y, 54, 466);
      p.vx *= Math.exp(-.82 * dt);
      p.vy *= Math.exp(-.82 * dt);
    }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j], gap = distance(a, b);
      if (a.out || b.out || gap <= 0 || gap >= 24) continue;
      const x = (b.x - a.x) / gap, y = (b.y - a.y) / gap;
      const approach = (a.vx - b.vx) * x + (a.vy - b.vy) * y;
      if (approach > 0) {
        const impulse = approach * .96;
        a.vx -= impulse * x;
        a.vy -= impulse * y;
        b.vx += impulse * x;
        b.vy += impulse * y;
      }
      const overlap = (24 - gap) / 2;
      a.x -= x * overlap;
      a.y -= y * overlap;
      b.x += x * overlap;
      b.y += y * overlap;
    }
    if (!balls.some(p => !p.out && Math.hypot(p.vx, p.vy) > 7)) {
      for (const p of balls) p.vx = p.vy = 0;
      settle();
    }
  }
  function updateShot(dt) {
    flightTime += dt;
    const before = ball.y;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (hoops) {
      ball.vx += shotWind * dt;
      ball.vy += 355 * dt;
      if (!scored && before < rim.y && ball.y >= rim.y && Math.abs(ball.x - rim.x) < 24) {
        score += 2;
        scored = true;
      }
      if (ball.y > 495 || ball.x < 0 || ball.x > width + 20) settle();
    } else {
      const damping = Math.exp(-.75 * dt);
      ball.vx *= damping;
      ball.vy *= damping;
      if (flightTime > .55 && Math.hypot(ball.vx, ball.vy) < 88) {
        score += rings.find(ring => distance(ball, ring) < 34)?.score ?? 0;
        settle();
      } else if (ball.x < 60 || ball.x > 840 || ball.y < 45) settle();
    }
  }
  return {
    controls: [['ArrowLeft', '왼쪽 조준'], ['Space', pool ? '치기' : hoops ? '슛' : '굴리기'], ['ArrowRight', '오른쪽 조준']],
    tick(dt) {
      if (!rolling && !ended) {
        aims += (Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft'))) * dt * 1.35;
        if (!pool) aims = hoops ? clamp(aims, -1.46, -.35) : clamp(aims, -2.22, -.92);
        if (held.has('Space') || pressed.has('Space')) {
          charging = true;
          charge = clamp(charge + dt * .72, 0, 1);
        } else if (charging) {
          const speed = pool ? 230 + charge * 775 : hoops ? 410 + charge * 430 : 210 + charge * 265;
          ball.vx = Math.cos(aims) * speed;
          ball.vy = Math.sin(aims) * speed;
          shotWind = wind();
          shot++;
          flightTime = 0;
          scored = charging = false;
          rolling = true;
          charge = 0;
        }
      }
      if (rolling && pool) {
        for (let step = 0; step < 4 && rolling; step++) updatePool(dt / 4);
      }
      if (rolling && !pool) updateShot(dt);
      rect(pool ? '#4b3027' : hoops ? '#93694d' : '#322a46', 0, 0, width, height);
      if (pool) {
        rect('#216052', 43, 40, 814, 440);
        for (const p of pockets) circle('#131b1b', p.x, p.y, 22);
      } else if (hoops) {
        for (let y = 22; y < height; y += 28) rect('#7e5b45', 0, y, width, 2);
        rect('#dbe9eb', rim.x + 37, rim.y - 70, 7, 80);
        rect('#e98551', rim.x - 34, rim.y, 68, 5);
        ctx.strokeStyle = '#f0e3cc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rim.x - 30, rim.y + 5);
        ctx.lineTo(rim.x - 19, rim.y + 36);
        ctx.lineTo(rim.x + 19, rim.y + 36);
        ctx.lineTo(rim.x + 30, rim.y + 5);
        ctx.stroke();
      } else {
        rect('#4e4467', 62, 43, 776, 443);
        for (const ring of rings) {
          circle('#c69bde', ring.x, ring.y, 36);
          circle('#2b2540', ring.x, ring.y, 32);
          label(String(ring.score), ring.x - 14, ring.y + 8);
        }
      }
      if (!rolling && !ended) {
        ctx.strokeStyle = '#fff2c5';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.moveTo(ball.x, ball.y);
        ctx.lineTo(ball.x + Math.cos(aims) * 104, ball.y + Math.sin(aims) * 104);
        ctx.stroke();
        ctx.setLineDash([]);
        if (charging) {
          rect('#192428', ball.x - 43, ball.y + 24, 86, 8);
          rect('#8febd3', ball.x - 43, ball.y + 24, 86 * charge, 8);
        }
      }
      for (const p of balls.filter(p => !p.out)) {
        circle(p === ball ? hoops ? '#ed9653' : '#edeadd' : '#efbd51', p.x, p.y, 12);
        circle('#fff7d8', p.x - 3, p.y - 4, 3);
      }
      const windReading = rolling ? shotWind : wind();
      const breeze = windReading >= 0 ? '오른쪽 ' : '왼쪽 ';
      hud.textContent = '시도 ' + shot + '/' + limit + ' · 점수 ' + score +
        (hoops ? ' · 바람 ' + breeze + Math.round(Math.abs(windReading)) : '');
    },
  };
}

let game;
function select() {
  const id = Object.hasOwn(rules, location.hash.slice(1)) ? location.hash.slice(1) : 'rally';
  held.clear();
  pressed.clear();
  result.textContent = '';
  document.querySelector('#game-title').textContent = rules[id].title;
  document.querySelector('#instructions').textContent = rules[id].instructions;
  for (const link of document.querySelectorAll('#games a')) {
    if (link.hash === '#' + id) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
  const isPuzzle = Object.hasOwn(puzzleRules, id);
  canvas.hidden = isPuzzle;
  puzzleField.hidden = !isPuzzle;
  if (!isPuzzle) puzzleField.replaceChildren();
  game = isPuzzle ? mountPuzzle(id, puzzleField, hud) : id === 'rail' ? railway(ctx, held, hud, finish) : id === 'cargo' ? cargo(ctx, pressed, hud, finish) :
    ['rally', 'ice', 'parking'].includes(id) ? driving(id) :
    ['harbor', 'landing'].includes(id) ? navigation(id) : shooting(id);
  document.querySelector('#controls').replaceChildren(...game.controls.map(([code, name]) => {
    const button = document.createElement('button');
    button.type = 'button';
    const shortcut = {ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Space:'스페이스바'}[code];
    button.textContent = name + ' (' + shortcut + ')';
    button.addEventListener('keydown', event => {
      if (!['Enter', 'Space'].includes(event.code)) return;
      event.preventDefault();
      press(code);
    });
    button.addEventListener('keyup', event => {
      if (['Enter', 'Space'].includes(event.code)) held.delete(code);
    });
    button.addEventListener('blur', () => held.delete(code));
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      press(code);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(event, () => held.delete(code));
    }
    return button;
  }));
}
for (const [id, rule] of Object.entries(rules)) {
  const link = document.createElement('a');
  link.href = '#' + id;
  link.textContent = rule.title;
  document.querySelector('#games').append(link);
}
function selectAndFocus() {
  select();
  (canvas.hidden ? puzzleField : canvas).focus({preventScroll: true});
}
addEventListener('hashchange', selectAndFocus);
document.querySelector('#reset').addEventListener('click', selectAndFocus);
addEventListener('keydown', event => {
  if (game.key?.(event.key)) { event.preventDefault(); return; }
  if (!game.controls.some(([code]) => code === event.code) ||
      (event.code === 'Space' && event.target.closest('button, a'))) return;
  event.preventDefault();
  press(event.code);
});
addEventListener('keyup', event => held.delete(event.code));
addEventListener('blur', () => { held.clear(); pressed.clear(); });
select();
let previous;
function frame(time) {
  game.tick(previous === undefined ? 0 : Math.min(.032, (time - previous) / 1000));
  pressed.clear();
  previous = time;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
