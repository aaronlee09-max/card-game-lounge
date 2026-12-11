// Perspective projection and depth-sorted, flat-shaded geometry for the simulation arena.
function camera(ctx, sky, ground, targetZ = 260) {
  const {width, height} = ctx.canvas;
  const horizon = ctx.createLinearGradient(0, 0, 0, height);
  horizon.addColorStop(0, sky);
  horizon.addColorStop(1, ground);
  ctx.fillStyle = horizon;
  ctx.fillRect(0, 0, width, height);

  const eyeZ = 1100, eyeY = 860, focal = 900;
  const angle = Math.atan2(eyeY, eyeZ - targetZ);
  const sin = Math.sin(angle), cos = Math.cos(angle);
  const faces = [];
  function project([x, y, z]) {
    const depth = (eyeZ - z) * cos + (eyeY - y) * sin;
    const vertical = (y - eyeY) * cos + (eyeZ - z) * sin;
    return [width / 2 + (x - 450) * focal / depth, height / 2 - vertical * focal / depth, depth];
  }
  function polygon(points, color, layer = null) {
    const screen = points.map(project);
    if (screen.some(([, , depth]) => depth < 30)) return;
    const depth = layer ?? screen.reduce((sum, p) => sum + p[2], 0) / screen.length;
    faces.push({screen, color, depth});
  }
  function quad(x, z, w, length, color, layer) {
    polygon([[x, 0, z], [x+w, 0, z], [x+w, 0, z+length], [x, 0, z+length]], color, layer);
  }
  function box(cx, cy, cz, w, h, d, colors, yaw = 0, roll = 0, pivot = [cx, cy, cz]) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const [px, py, pz] = pivot;
    const model = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
    const points = model.map(([x,y,z]) => {
      const dx = cx - px + x*w/2, dy = cy - py + y*h/2, dz = cz - pz + z*d/2;
      const side = dx*cr - dy*sr;
      return [px + side*c - dz*s, py + dx*sr + dy*cr, pz + side*s + dz*c];
    });
    // Cull back faces before sorting so the inside of a model never covers its roof.
    const surfaces = [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2]];
    for (const [i, face] of surfaces.entries()) {
      const v = face.map(index => points[index]);
      const [a,b,d] = v.slice(0,3).map(project);
      if ((b[0]-a[0])*(d[1]-a[1])-(b[1]-a[1])*(d[0]-a[0]) < 0) polygon(v, colors[i % colors.length]);
    }
  }
  function path(a, b, w, color, layer) {
    const length = Math.hypot(b.x-a.x, b.y-a.y);
    if (!length) return;
    const nx = (b.y-a.y)*w/(2*length), nz = (a.x-b.x)*w/(2*length);
    polygon([[a.x+nx,0,a.y+nz],[b.x+nx,0,b.y+nz],[b.x-nx,0,b.y-nz],[a.x-nx,0,a.y-nz]],color,layer);
  }
  function flush() {
    for (const {screen, color} of faces.sort((a,b)=>b.depth-a.depth)) {
      ctx.beginPath();
      screen.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  function marker(x, y, z, text) {
    const [sx, sy] = project([x,y,z]);
    ctx.textAlign = 'center';
    ctx.font = 'bold 16px system-ui';
    ctx.fillStyle = '#132427';
    ctx.fillRect(sx-18, sy-17, 36, 23);
    ctx.fillStyle = '#ffda8e';
    ctx.fillText(text, sx, sy);
    ctx.textAlign = 'start';
  }
  return {box, quad, path, flush, marker};
}
const dark = ['#14191e','#252c31','#101416','#20272d','#32393d'];
const glass = ['#223e4c','#426677','#21343e','#314f5c','#7496a3'];
const silver = ['#647079','#95a2a7','#48565c','#7c898b','#c6cecb'];
const gold = ['#ab6331','#cb8440','#8d512b','#bc7438','#ffcf72'];

function vehicle(view, car, colors, braking = false) {
  const {x, y:z} = car, yaw = car.heading, pivot = [x,0,z];
  view.quad(x-24,z-17,48,34,'#242d2d',5950);
  for (const dx of [-15,15]) for (const dz of [-11,11]) {
    view.box(x+dx, 5, z+dz, 10, 10, 5, dark, yaw, 0, pivot);
  }
  view.box(x, 11, z, 43, 12, 21, colors, yaw, 0, pivot);
  view.box(x-4, 20, z, 20, 8, 17, glass, yaw, 0, pivot);
  view.box(x+17, 17, z, 7, 1, 14, colors, yaw, 0, pivot);
  for (const dz of [-7,7]) {
    view.box(x+22,12,z+dz,1,3,4,['#fff2ce'],yaw,0,pivot);
    view.box(x-22,12,z+dz,1,3,4,[braking ? '#ff7569' : '#9e372c'],yaw,0,pivot);
  }
}
function segmentDistance(x, z, a, b) {
  const dx = b.x-a.x, dz = b.y-a.y;
  const t = Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.y)*dz)/(dx*dx+dz*dz)));
  return Math.hypot(x-a.x-dx*t,z-a.y-dz*t);
}

export function driveScene(ctx, id, car, points, obstacles, bay, next, braking) {
  const parking = id === 'parking', ice = id === 'ice';
  const view = camera(ctx, ice ? '#8cabb8' : '#33494d', '#182426');
  const {quad, path, box} = view;
  quad(-110,-75,1120,690,ice ? '#a1b5b7' : parking ? '#41484a' : '#415843',10000);
  if (parking) {
    for (const x of [200,340,480,600,720]) for (const z of [100,280]) {
      quad(x-42,z-59,84,3,'#d5dcdb',6100);
      quad(x-42,z-59,3,118,'#d5dcdb',6100);
      quad(x+39,z-59,3,118,'#d5dcdb',6100);
    }
    quad(bay.x-38,bay.y-55,76,110,'#51815d',6200);
    for (const {x,y} of obstacles) vehicle(view,{x,y,heading:Math.PI/2},silver);
    for (const x of [95,805]) for (const z of [70,220,370]) {
      box(x,24,z,24,48,24,['#666967','#8c918b','#535b58']);
      box(x,9,z,25,7,25,gold);
    }
  } else {
    for (let i = 1; i < points.length; i++) {
      const a=points[i-1], b=points[i], length=Math.hypot(b.x-a.x,b.y-a.y);
      path(a,b,112,ice ? '#d2deee' : '#aa9271',7400);
      path(a,b,96,ice ? '#738a9b' : '#856f59',7300);
      for (let offset=8;offset<length-8;offset+=32) {
        const at = t => ({x:a.x+(b.x-a.x)*t/length,y:a.y+(b.y-a.y)*t/length});
        path(at(offset),at(Math.min(offset+13,length)),2,'#f6e5be',7100);
      }
    }
    for (let i=0;i<56;i++) {
      const x=(i*137+31)%970-35, z=(i*91+17)%580-30;
      if (points.slice(1).some((p,j)=>segmentDistance(x,z,points[j],p)<77)) continue;
      const h=25+(i*13)%37;
      quad(x-11,z-10,27,26,ice ? '#889fa3' : '#344739',6900);
      box(x,9,z,5,18,5,['#4b463b']);
      box(x,h/2+8,z,h*.49,h,h*.48,ice ? ['#5b786f','#779188','#536b64','#6e8881','#abbcb4'] : ['#274a38','#3b654d','#234a38','#335941','#507a58']);
    }
    if (points[next]) {
      const {x,y:z}=points[next];
      for (const offset of [-23,23]) box(x+offset,13,z,4,26,5,gold);
    }
  }
  vehicle(view,car,gold,braking);
  view.flush();
  if (!parking && points[next]) view.marker(points[next].x,32,points[next].y,String(next));
}

export function craftScene(ctx, craft, pad, landing, thrust) {
  const view = camera(ctx,landing ? '#171d33' : '#254b66',landing ? '#363340' : '#164355',landing ? 390 : 260);
  const {quad,box} = view;
  if (landing) {
    quad(-150,-60,1200,680,'#68646b',10000);
    for (let i=0;i<24;i++) {
      const x=(i*173)%956, z=(i*117)%585;
      if (Math.abs(x-pad.x)<95 && Math.abs(z-410)<65) continue;
      const size=8+(i*9)%31;
      box(x,size/5,z,size,size*.4,size*.7,['#514e58','#77717b','#5d5965']);
    }
    quad(pad.x-74,376,148,68,'#353839',7000);
    for (const x of [pad.x-70,pad.x+66]) box(x,3,410,4,6,68,gold);
    const {x,angle}=craft, alt=Math.max(13,pad.y-craft.y), z=410;
    const pivot=[x,alt,z];
    quad(x-14,z-9,28,18,'#4e4c51',6800);
    box(x,alt,z,22,25,18,silver,0,-angle,pivot);
    box(x,alt+11,z,13,12,13,glass,0,-angle,pivot);
    for (const dx of [-13,13]) {
      box(x+dx,alt-12,z,4,16,4,gold,0,-angle,pivot);
      box(x+dx,alt-19,z,12,3,9,silver,0,-angle,pivot);
    }
    if (thrust) box(x,alt-24,z,6,15,6,['#e88a43','#ffca67'],0,-angle,pivot);
  } else {
    quad(-130,-65,1160,680,'#2a6175',10000);
    for (let i=0;i<85;i++) quad((i*101)%910,(i*73)%540,10+i%19,1,'#387b8c',9000);
    for (const [z,d] of [[50,101],[258,28]]) {
      box(798,8,z,205,16,d,['#6d6353','#948777','#625747','#887a65','#b4a58c']);
      for (const x of [705,760,815,870]) box(x,25,z+d/2-6,5,21,5,dark);
    }
    quad(pad.x-56,pad.y-28,112,56,'#3f9b80',7800);
    const {x,y:z,angle}=craft, pivot=[x,0,z];
    box(x,5,z,39,10,20,['#254650','#dce7dc','#203943','#8ac0c5','#e5e9d7'],angle,0,pivot);
    box(x+17,4,z,10,7,12,silver,angle,0,pivot);
    box(x+3,13,z,13,10,15,glass,angle,0,pivot);
    if (thrust) box(x-(thrust>0?26:-26),2,z,16,1,7,['#8fb8ba'],angle,0,pivot);
  }
  view.flush();
  view.marker(pad.x,10,landing ? 426 : pad.y,landing ? 'PAD' : 'DOCK');
}
