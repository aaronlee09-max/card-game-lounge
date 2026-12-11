const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function driveStep(car, input, terrain, dt) {
  const {throttle, brake, steer, handbrake} = input;
  const {parking, road, grip} = terrain;
  const {heading} = car;
  const forward = car.vx * Math.cos(heading) + car.vy * Math.sin(heading);
  car.steering += (steer - car.steering) * (1 - Math.exp(-(parking ? 7 : 5) * dt));
  const speedSteering = 1 / (1 + Math.abs(forward) / 330);
  car.heading += car.steering * clamp(forward / 64, -1.1, 1.1) * speedSteering * dt * 3.2;
  const ax = Math.cos(car.heading), ay = Math.sin(car.heading);
  const lateral = -ay * car.vx + ax * car.vy;
  const speed = Math.abs(forward) * .55;
  if (car.gear < 4 && speed > car.gear * 32 + 4) car.gear++;
  if (car.gear > 1 && speed < (car.gear - 1) * 32 - 6) car.gear--;
  const motor = parking ? 185 : [345,300,258,218][car.gear - 1];
  const reverse = parking && brake && forward <= 12 ? 140 : 0;
  const deceleration = reverse ? 0 : Math.min(Math.abs(forward) / dt, brake * 430 + Number(handbrake) * 130);
  const force = throttle * motor - reverse - Math.sign(forward) * deceleration;
  const traction = (parking ? 9 : road ? grip : 3) * (handbrake ? .24 : throttle && !parking ? .84 : 1);
  const sideCorrection = lateral * (1 - Math.exp(-traction * dt));
  const drag = (parking ? 1.7 : road ? .66 : 2.5) + Math.abs(forward) / 1000;
  const damping = Math.exp(-drag * dt);
  car.vx = (car.vx + ax * force * dt + ay * sideCorrection) * damping;
  car.vy = (car.vy + ay * force * dt - ax * sideCorrection) * damping;
  car.slip = Math.min(100, Math.round(Math.abs(lateral) / Math.max(30, Math.abs(forward)) * 100));
}

export function craftStep(craft, steer, thrust, landing, dt) {
  const fuel = craft.fuel;
  const turnDamping = Math.exp(-(landing ? 2.6 : 3.7) * dt);
  craft.spin = (craft.spin + steer * (landing ? 4.9 : 5.7) * dt) * turnDamping;
  craft.angle += craft.spin * dt;
  const requested = fuel > 0 ? thrust : 0;
  craft.power += (requested - craft.power) * (1 - Math.exp(-(landing ? 7 : 3) * dt));
  const angle = craft.angle - (landing ? Math.PI / 2 : 0);
  const mass = landing ? .74 + .26 * fuel / 100 : 1;
  const power = craft.power * (landing ? 158 : 115) / mass;
  const drag = Math.exp((landing ? -.02 : -.65) * dt);
  craft.vx = (craft.vx + (Math.cos(angle) * power + (landing ? 0 : 18)) * dt) * drag;
  craft.vy = (craft.vy + (Math.sin(angle) * power + (landing ? 51 : 8)) * dt) * drag;
  craft.x += craft.vx * dt;
  craft.y += craft.vy * dt;
  craft.fuel = Math.max(0, fuel - dt * 4 * Math.abs(craft.power));
}

export function railway(ctx, held, hud, finish) {
  const stations = [620, 1490, 2320];
  let position = 0, speed = 0, power = 0, station = 0, dwell = 0, violations = 0, wasOver = false, ended = false;
  function rect(color, x, y, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect(x,y,w,h);
  }
  return {
    controls: [['ArrowUp','Power'],['ArrowDown','Brake']],
    tick(dt) {
      const limit = position < 390 ? 22 : position < 810 ? 13 : position < 1260 ? 27 : position < 1600 ? 15 : 21;
      const braking = held.has('ArrowDown');
      const throttle = held.has('ArrowUp') && !braking;
      const target = stations[station];
      if (!ended) {
        const grade = Math.sin(position / 215) * .12;
        power += (Number(throttle) - power) * (1 - Math.exp(-1.5 * dt));
        speed = clamp(speed + (power * 1.36 - Number(braking) * 2.2 - (speed ? .10 + speed * .009 + grade : 0)) * dt, 0, 34);
        position += speed * dt;
        const over = speed > limit + .8;
        if (over && !wasOver) violations++;
        wasOver = over;
        dwell = Math.abs(position - target) <= 17 && speed < .45 ? dwell + dt : 0;
        if (dwell >= 2) {
          station++;
          dwell = 0;
          if (station === stations.length) {
            ended = true;
            finish('All three stops completed with ' + violations + ' overspeed events.');
          }
        } else if (position > target + 18) {
          ended = true;
          finish('Station overshot. Brake sooner.');
        }
      }
      rect('#1a2b33',0,0,900,520);
      rect('#2b4441',0,195,900,170);
      for (let x = -(position * 2 % 28); x < 900; x += 28) rect('#776451',x,233,9,80);
      rect('#a8bcbf',0,248,900,5);
      rect('#a8bcbf',0,292,900,5);
      stations.forEach((stop,i) => {
        const x = 248 + (stop - position) * 2;
        rect(i === station ? '#63caaa' : '#768686',x-34,155,68,72);
        ctx.font = 'bold 18px system-ui';
        ctx.fillStyle = '#132523';
        ctx.fillText(String(i+1),x-5,185);
      });
      rect('#2c6474',122,245,140,56);
      rect('#c1dbdc',213,253,40,22);
      rect('#f0bf68',252,275,9,10);
      for (const x of [144,224]) rect('#16222a',x,298,18,10);
      ctx.fillStyle = '#ecf3ef';
      ctx.font = 'bold 28px system-ui';
      ctx.fillText(Math.round(speed*3.6) + ' km/h',50,99);
      ctx.fillStyle = wasOver ? '#ff8e7d' : '#a7e8d4';
      ctx.fillText('Limit ' + Math.round(limit*3.6),230,99);
      hud.textContent = (ended && station === 3 ? 'Route complete' : 'Stop ' + (station + 1) + '/3 · ' +
        Math.max(0, Math.round(target-position)) + ' m · Required braking distance ' + Math.round(speed*speed/4) + ' m') +
        ' · Boarding ' + Math.min(2,dwell).toFixed(1) + '/2 s · Overspeeds ' + violations;
    },
  };
}

const manifests = [
  [{mass:8,kind:'cold'},{mass:6,kind:'general'},{mass:4,kind:'general'},{mass:8,kind:'general'},{mass:6,kind:'cold'},{mass:4,kind:'general'}],
  [{mass:11,kind:'cold'},{mass:8,kind:'general'},{mass:5,kind:'fragile'},{mass:10,kind:'general'},{mass:7,kind:'cold'},{mass:6,kind:'fragile'}],
  [{mass:13,kind:'general'},{mass:11,kind:'cold'},{mass:6,kind:'fragile'},{mass:9,kind:'cold'},{mass:5,kind:'fragile'},{mass:10,kind:'general'}],
];
const arms = [-4,-2,-1,1,2,4];
const berths = ['fragile','cold','general','general','cold','fragile'];
export function cargo(ctx, pressed, hud, finish) {
  let slots = Array(6).fill(null), round = 0, cursor = 0, moved = null, message = '', ended = false;
  return {
    controls: [['ArrowLeft','Select left'],['Space','Load / swap'],['ArrowRight','Select right'],['ArrowUp','Inspect load']],
    tick() {
      const items = manifests[round];
      if (!ended) {
        if (pressed.has('ArrowLeft')) cursor = (cursor + 5) % 6;
        if (pressed.has('ArrowRight')) cursor = (cursor + 1) % 6;
        if (pressed.has('Space')) {
          message = '';
          const waiting = items.findIndex((_, index) => !slots.includes(index));
          if (slots[cursor] !== null && moved === null) moved = cursor;
          else if (moved !== null) {
            [slots[cursor],slots[moved]] = [slots[moved],slots[cursor]];
            moved = null;
          } else if (waiting >= 0) slots[cursor] = waiting;
        }
        if (pressed.has('ArrowUp')) {
          const torque = slots.reduce((sum,index,i)=>sum+(items[index]?.mass ?? 0)*arms[i],0);
          const invalid = slots.some((index,i)=>items[index]?.kind !== 'general' && items[index]?.kind !== berths[i]);
          if (slots.includes(null)) message = 'Load all six containers.';
          else if (invalid) message = 'Cold and fragile cargo need their designated bays.';
          else if (Math.abs(torque) > 3) message = 'Balance the load to within ±3 tonne-metres.';
          else if (round === manifests.length - 1) {
            ended = true;
            finish('All three manifests cleared.');
          } else {
            round++;
            slots = Array(6).fill(null);
            cursor = 0;
            moved = null;
            message = 'Load approved. Next manifest ready.';
          }
        }
      }
      const active = manifests[round];
      ctx.fillStyle = '#162934';
      ctx.fillRect(0,0,900,520);
      ctx.fillStyle = '#2c4855';
      ctx.fillRect(44,140,812,235);
      ctx.font = 'bold 24px system-ui';
      ctx.fillStyle = '#eef5ed';
      ctx.fillText('Manifest ' + (round+1) + ' / ' + manifests.length,50,65);
      const waiting = active.findIndex((_,i)=>!slots.includes(i));
      const next = active[waiting];
      ctx.fillText(next ? 'Next cargo: ' + next.mass + ' t · ' + next.kind : 'All cargo on board',50,108);
      for (let i=0;i<6;i++) {
        const x = 53 + i*134;
        ctx.fillStyle = i === moved ? '#8b693b' : i === cursor ? '#497c71' : '#344e59';
        ctx.fillRect(x,153,126,209);
        ctx.fillStyle = '#edf5f0';
        ctx.font = 'bold 19px system-ui';
        ctx.fillText(berths[i],x+10,184);
        ctx.fillText(arms[i] + ' m',x+10,343);
        if (slots[i] !== null) {
          const item = active[slots[i]];
          ctx.fillStyle = item.kind === 'cold' ? '#75d0e1' : item.kind === 'fragile' ? '#eeaa76' : '#a5caae';
          ctx.fillRect(x+10,205,106,102);
          ctx.fillStyle = '#172b31';
          ctx.fillText(item.mass+' t',x+19,245);
          ctx.fillText(item.kind,x+19,275);
        }
      }
      const torque = slots.reduce((sum,index,i)=>sum+(active[index]?.mass ?? 0)*arms[i],0);
      ctx.fillStyle = '#eef5ed';
      ctx.font = 'bold 25px system-ui';
      ctx.fillText('Load moment: ' + torque + ' t·m · Target ±3 t·m',50,424);
      ctx.font = '20px system-ui';
      ctx.fillText(message,50,465);
      hud.textContent = 'Manifest ' + (round+1) + '/3 · Bay ' + (cursor+1) + ' · Load moment ' + torque + ' t·m' +
        (message ? ' · ' + message : '');
    },
  };
}
