import {craftScene, driveScene} from './scenes.js';

const canvas = document.querySelector('#field');
const ctx = canvas.getContext('2d');
const {width, height} = canvas;
const hud = document.querySelector('#hud');
const result = document.querySelector('#result');
const stage = canvas.closest('section');
const fullscreen = document.querySelector('#fullscreen');
function setExpanded(expanded) {
  stage.classList.toggle('expanded', expanded);
  document.body.classList.toggle('arcade-expanded', expanded);
  fullscreen.textContent = expanded || document.fullscreenElement === stage ? 'Exit full screen' : 'Full screen';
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
    canvas.focus();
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
  result.textContent = message + ' Press Restart to play again.';
}
const rules = {
  rally: {
    title: 'Forest Rally',
    instructions: 'Follow the dashed road through the numbered checkpoints. Use the handbrake in tight corners. Leaving the course costs grip and speed. Finish before time runs out.',
    track: [[115, 400], [295, 405], [450, 285], [650, 325], [790, 175], [815, 76]],
    grip: 7, seconds: 35,
  },
  ice: {
    title: 'Ice Circuit',
    instructions: 'Brake early and steer gently on the ice. Complete the checkpoint loop before time runs out.',
    track: [[185, 380], [380, 397], [660, 365], [755, 205], [590, 105], [315, 115], [185, 225], [185, 380]],
    grip: 1.45, seconds: 40,
  },
  parking: {
    title: 'Parking Garage',
    instructions: 'Drive around the parked cars. Stop fully inside the green bay with your car pointing up or down.',
  },
  harbor: {
    title: 'Harbor Pilot',
    instructions: 'Dock the launch in the green berth with low speed and your bow pointing right. Apply reverse thrust to slow down and account for the current.',
  },
  landing: {
    title: 'Lunar Landing',
    instructions: 'Counter gravity with the main engine. Touch down upright and gently on the green pad before you run out of fuel.',
  },
  basketball: {
    title: 'Wind Court',
    instructions: 'Adjust the launch angle, then hold and release Shoot to set power. Account for wind and score as many baskets as you can in ten shots.',
  },
  skeeball: {
    title: 'Ramp Roll',
    instructions: 'Angle your ball left or right. Hold and release Roll to set power. Land in the scoring rings for your best total over nine balls.',
  },
  billiards: {
    title: 'Precision Pool',
    instructions: 'Choose an angle, then hold and release Strike. Sink all three gold balls with the white cue ball in eight shots. Scratches return the cue ball to the table.',
  },
};

function driving(id) {
  const rule = rules[id];
  const parking = id === 'parking';
  const points = (rule.track ?? [[120, 402]]).map(([x, y]) => ({x, y}));
  const car = {...points[0], heading: 0, vx: 0, vy: 0};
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
    controls: [['ArrowLeft', 'Steer left'], ['ArrowUp', 'Accelerate'], ['ArrowDown', parking ? 'Reverse / brake' : 'Brake'], ['ArrowRight', 'Steer right'],
      ...(parking ? [] : [['Space', 'Handbrake']])],
    tick(dt) {
      const throttle = Number(held.has('ArrowUp'));
      const brake = Number(held.has('ArrowDown'));
      const handbrake = !parking && held.has('Space');
      const steer = Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft'));
      if (!ended && (started || throttle || brake)) {
        started = true;
        const forward = Math.cos(car.heading) * car.vx + Math.sin(car.heading) * car.vy;
        car.heading += steer * clamp(forward / 64, -1, 1) * dt * 2.4;
        const ax = Math.cos(car.heading), ay = Math.sin(car.heading);
        const side = -ay * car.vx + ax * car.vy;
        const road = !parking && onRoad();
        const grip = (parking ? 9 : road ? rule.grip : 3) * (handbrake ? .26 : 1);
        const drag = (parking ? 1.7 : road ? .9 : 2.5) + (handbrake ? 2.2 : 0);
        const reverse = brake * (parking ? (forward > 12 ? 440 : 140) : Math.max(0, forward) * 5);
        const force = throttle * (parking ? 185 : 305) - reverse;
        const damping = Math.exp(-drag * dt);
        const sideCorrection = side * (1 - Math.exp(-grip * dt));
        car.vx = (car.vx + (ax * force * dt + ay * sideCorrection)) * damping;
        car.vy = (car.vy + (ay * force * dt - ax * sideCorrection)) * damping;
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
          if (ended) finish('Parked with ' + collisions + ' bumps.');
        } else {
          remaining -= dt;
          if (distance(car, points[next]) < 41) next++;
          ended = next === points.length || remaining <= 0;
          if (ended) finish(next === points.length ? 'Finished in ' + (rule.seconds - remaining).toFixed(1) + ' s.' : 'Time ran out.');
        }
      }
      driveScene(ctx, id, car, points, obstacles, bay, next, brake > 0 || handbrake);
      const speed = Math.round(Math.hypot(car.vx, car.vy) * .55);
      hud.textContent = speed + ' km/h · ' + (parking ? collisions + ' bumps' :
        Math.max(0, remaining).toFixed(1) + ' s · ' + (next - 1) + '/' + (points.length - 1) + ' checkpoints');
    },
  };
}

function navigation(id) {
  const landing = id === 'landing';
  const craft = landing ? {x: 248, y: 90, vx: 32, vy: 0, angle: 0} : {x: 135, y: 360, vx: 0, vy: 0, angle: 0};
  const pad = landing ? {x: 590, y: 471} : {x: 760, y: 175};
  let fuel = 100, ended = false, started = false;
  return {
    controls: [['ArrowLeft', 'Rotate left'], ['ArrowUp', 'Thrust'], ['ArrowRight', 'Rotate right'], ...(landing ? [] : [['ArrowDown', 'Reverse thrust']])],
    tick(dt) {
      const steer = Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft'));
      const thrust = Number(held.has('ArrowUp')) - Number(!landing && held.has('ArrowDown'));
      const firing = thrust && fuel > 0;
      if (started || steer || thrust) started = true;
      if (started && !ended) {
        craft.angle += steer * dt * 1.8;
        const angle = craft.angle - (landing ? Math.PI / 2 : 0);
        const power = firing ? thrust * (landing ? 142 : 100) : 0;
        const drag = Math.exp((landing ? -.02 : -.65) * dt);
        craft.vx = (craft.vx + (Math.cos(angle) * power + (landing ? 0 : 18)) * dt) * drag;
        craft.vy = (craft.vy + (Math.sin(angle) * power + (landing ? 48 : 8)) * dt) * drag;
        craft.x += craft.vx * dt;
        craft.y += craft.vy * dt;
        if (firing) fuel = Math.max(0, fuel - dt * 4);
        const slow = landing ? Math.abs(craft.vx) < 30 && Math.abs(craft.vy) < 45 : Math.hypot(craft.vx, craft.vy) < 32;
        if (landing && craft.y >= pad.y - 18) {
          ended = true;
          finish(Math.abs(craft.x - pad.x) < 58 && slow && Math.cos(craft.angle) > .94 ? 'Successful touchdown.' : 'Hard landing.');
        } else if (!landing && Math.abs(craft.x - pad.x) < 42 && Math.abs(craft.y - pad.y) < 16 && slow && Math.cos(craft.angle) > .94) {
          ended = true;
          finish('Docked successfully.');
        } else if (craft.x < 20 || craft.x > width - 20 || craft.y < 15 || craft.y > height - 20 ||
          (!landing && (craft.x > 674 && craft.y < 117 || craft.x > 674 && craft.y > 226 && craft.y < 275))) {
          ended = true;
          finish('The craft hit an obstacle or left the course.');
        }
      }
      craftScene(ctx, craft, pad, landing, firing && !ended ? thrust : 0);
      hud.textContent = 'Fuel ' + Math.ceil(fuel) + '% · Speed ' + Math.round(Math.hypot(craft.vx, craft.vy)) +
        (landing ? ' · Altitude ' + Math.max(0, Math.round(pad.y - 18 - craft.y)) : '');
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
    if (ended && pool) finish(score === targets.length ? 'Table cleared in ' + shot + ' shots.' : score + ' of 3 balls pocketed.');
    if (ended && !pool) finish('Final score ' + score + '.');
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
    controls: [['ArrowLeft', 'Aim left'], ['Space', pool ? 'Strike' : hoops ? 'Shoot' : 'Roll'], ['ArrowRight', 'Aim right']],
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
      const breeze = windReading >= 0 ? 'right ' : 'left ';
      hud.textContent = 'Shots ' + shot + '/' + limit + ' · Score ' + score +
        (hoops ? ' · Wind ' + breeze + Math.round(Math.abs(windReading)) : '');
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
  game = ['rally', 'ice', 'parking'].includes(id) ? driving(id) :
    ['harbor', 'landing'].includes(id) ? navigation(id) : shooting(id);
  document.querySelector('#controls').replaceChildren(...game.controls.map(([code, name]) => {
    const button = document.createElement('button');
    button.type = 'button';
    const shortcut = code.replace('Arrow', '');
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
  canvas.focus({preventScroll: true});
}
addEventListener('hashchange', selectAndFocus);
document.querySelector('#reset').addEventListener('click', selectAndFocus);
addEventListener('keydown', event => {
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
