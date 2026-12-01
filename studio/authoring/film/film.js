async function makeFilm(assets){
  const c=document.createElement('canvas');c.width=1920;c.height=1080;document.body.append(c);
  const ctx=c.getContext('2d',{alpha:false}), w=1600,h=900, pi=Math.PI;
  const images={};for (const [key,src] of Object.entries(assets)){
    const im=new Image();im.src=src;await im.decode();images[key]=im;
  }
  const sans='"Noto Sans CJK KR",sans-serif',serif='"Noto Serif CJK KR",serif',roman='"Liberation Serif",serif';
  const ivory='#f1eadf',dark='#0c0e11',dim='#8c979b',red='#f46453',gold='#ffce91';
  function clamp(x){return Math.max(0,Math.min(1,x))}
  function step(a,b,x){let u=clamp((x-a)/(b-a));return u*u*(3-2*u)}
  function span(a,b,x){return clamp((x-a)/(b-a))}
  function mix(a,b,u){return a+(b-a)*u}
  function state(f){ctx.save();f();ctx.restore()}
  function op(a,f){if(a<=.002)return;state(()=>{ctx.globalAlpha*=clamp(a);f()})}
  function stroke(col,width,pts,closed=false){ctx.beginPath();ctx.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);if(closed)ctx.closePath();ctx.strokeStyle=col;ctx.lineWidth=width;ctx.stroke()}
  function fill(col,pts){ctx.beginPath();ctx.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);ctx.closePath();ctx.fillStyle=col;ctx.fill()}
  function circ(x,y,r,col,sw=0){if(r<=0)return;ctx.beginPath();ctx.arc(x,y,r,0,2*pi);if(sw){ctx.strokeStyle=col;ctx.lineWidth=sw;ctx.stroke()}else{ctx.fillStyle=col;ctx.fill()}}
  function grad(x,y,r,stops){const g=ctx.createRadialGradient(x,y,0,x,y,r);for(const [s,col] of stops)g.addColorStop(s,col);ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)}
  function text(s,x,y,size,col=ivory,fam=sans,weight=400,base='middle'){ctx.textAlign='center';ctx.textBaseline=base;ctx.fillStyle=col;ctx.font=weight+' '+size+'px '+fam;ctx.fillText(s,x,y)}
  function ticks(x,y,r,count,col,a0=0){for(let i=0;i<count;i++){
    const a=a0+i*2*pi/count;const k=i%6===0?8:i%3===0?4.5:2.4;
    stroke(col,i%6===0?1.35:.75,[[x+r*Math.cos(a),y+r*Math.sin(a)],[x+(r+k)*Math.cos(a),y+(r+k)*Math.sin(a)]]);
  }}
  function dash(x1,y1,x2,y2,col,pat=[3,9]){state(()=>{ctx.setLineDash(pat);stroke(col,1,[[x1,y1],[x2,y2]])})}
  const bg=document.createElement('canvas');bg.width=w;bg.height=h;const b=bg.getContext('2d');b.fillStyle=dark;b.fillRect(0,0,w,h);
  let s=911;function rnd(){s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
  const bgG=b.createRadialGradient(800,396,10,800,396,850);bgG.addColorStop(0,'#191a1d');bgG.addColorStop(.55,'#141519');bgG.addColorStop(1,'#090b0e');b.fillStyle=bgG;b.fillRect(0,0,w,h);
  for(let i=0;i<240;i++){const x=rnd()*w,y=rnd()*h;const r=.25+rnd()*.8;
    b.fillStyle='rgba(229,220,203,'+(.09+rnd()*.40)+')';b.beginPath();b.arc(x,y,r,0,2*pi);b.fill();}
  const res=document.createElement('canvas');res.width=151;res.height=151;const rc=res.getContext('2d'),id=rc.createImageData(151,151);
  for(let i=0;i<id.data.length;i+=4){const v=rnd()<.5?255:0;id.data[i]=id.data[i+1]=id.data[i+2]=v;id.data[i+3]=Math.floor(2+rnd()*6)}
  rc.putImageData(id,0,0);b.fillStyle=b.createPattern(res,'repeat');b.fillRect(0,0,w,h);
  function bgdraw(){ctx.drawImage(bg,0,0)}
  function cornerFrame(){
    for (const [x,y,dx,dy] of [[65,63,1,1],[1535,63,-1,1],[65,837,1,-1],[1535,837,-1,-1]]){
      stroke('#4c494a',1,[[x+dx*19,y],[x,y],[x,y+dy*19]]);
    }
  }
  function subtitle(s,a=1){op(a,()=>{text(s,800,782,40,'#f4f0e9',sans,500);});}
  function styledQuestion(arr,y){
    for(let j=0;j<arr.length;j++){text(arr[j],800,y+80*j,58,'#f6ede0',serif,600)}
  }
  function question(n,t,d){
    bgdraw();cornerFrame();
    const pulse=(Math.sin(t*2.6)+1)/2;const x=800,cy=268;
    grad(x,cy,170,[[0,'rgba(195,45,37,.21)'],[.5,'rgba(161,46,39,.08)'],[1,'rgba(90,20,20,0)']]);
    op(.84,()=>{circ(x,cy,55,'#e15146',1.5);circ(x,cy,61,'#8c302d',1.1);circ(x,cy,71+3*pulse,'#592d2c',.8);});
    circ(x,cy,45,'#eee4d8');circ(x,cy,41,'#f7efdf');circ(x,cy,51,'#f17c68',.8);
    stroke('#78615b',1,[[x-129,cy],[x-95,cy]]);stroke('#78615b',1,[[x+95,cy],[x+129,cy]]);
    op(step(0,.16,t),()=>{text('대현자,',800,n===1?437:410,30,'#c9ab9b',sans,500);
      styledQuestion(n===1?['일식은 왜 일어나?']:['1킬로그램과 1000그램 중','어느 쪽이 더 무거워?'],n===1?531:506)});
    const lineY=n===1?634:685;stroke('#50413f',1,[[754,lineY],[846,lineY]]);circ(800,lineY,2,red);
    if(t>d-.12){op(step(d-.12,d,t)*.88,()=>{ctx.fillStyle=dark;ctx.fillRect(0,0,w,h)})}
  }
  function marker(t){
    ctx.fillStyle='#822b29';ctx.fillRect(0,0,w,h);
    const g=ctx.createRadialGradient(800,420,0,800,420,950);g.addColorStop(0,'#c45340');g.addColorStop(.75,'#96392e');g.addColorStop(1,'#6c2426');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
    ctx.fillStyle=ctx.createPattern(res,'repeat');ctx.fillRect(0,0,w,h);
    ctx.strokeStyle='rgba(255,217,172,.30)';ctx.lineWidth=1;ctx.strokeRect(62,55,1476,790);ctx.strokeRect(68,61,1464,778);
    op(.72,()=>{circ(800,445,246,'#f2b598',1);circ(800,445,253,'#e29d87',.8);ticks(800,445,261,96,'#dda28a')});
    for(const [x,y,dx,dy] of [[62,55,1,1],[1538,55,-1,1],[62,845,1,-1],[1538,845,-1,-1]]){stroke('#ebc3a3',2,[[x+dx*23,y],[x,y],[x,y+dy*23]])}
    state(()=>{ctx.translate(800,452);const zz=1+.043*(1-step(.02,.27,t));ctx.scale(zz,zz);text('解',0,-14,322,'#fff2d9',serif,700)});
  }
  function planet(key,x,y,r){
    const im=images[key];const size=2*r*300/278;ctx.drawImage(im,x-size/2,y-size/2,size,size);
  }
  function label(s,x,y){text(s,x,y,23,'#d7cfc3',sans,500)}
  function rayplate(t){
    const sun={x:318,y:400,r:103},earth={x:1251,y:400,r:78},moon={x:864,y:mix(265,400,step(.90,2.98,t)),r:30};const a=step(1.63,2.99,t);
    for(let j=0;j<5;j++){const yy=sun.y+(j-2)*40;stroke('rgba(244,185,125,.10)',1,[[sun.x+108,yy],[earth.x-75,yy]]);}
    dash(100,400,1480,400,'rgba(198,180,154,.22)',[2,9]);
    op(a,()=>{
      const um=404;const cone=ctx.createLinearGradient(moon.x,0,earth.x,0);cone.addColorStop(0,'rgba(76,28,28,.85)');cone.addColorStop(.72,'rgba(120,48,37,.68)');cone.addColorStop(1,'rgba(173,80,55,.36)');
      fill('rgba(174,103,65,.12)',[[moon.x,moon.y-30],[earth.x-69,moon.y-99],[earth.x-69,moon.y+99],[moon.x,moon.y+30]]);
      fill(cone,[[moon.x,moon.y-30],[earth.x-69,400-7],[earth.x-69,400+7],[moon.x,moon.y+30]]);
      stroke('rgba(244,188,123,.72)',1.15,[[sun.x,sun.y-103],[moon.x,moon.y-30],[earth.x-69,400-7]]);
      stroke('rgba(244,188,123,.72)',1.15,[[sun.x,sun.y+103],[moon.x,moon.y+30],[earth.x-69,400+7]]);
    });
    grad(sun.x,sun.y,208,[[0,'rgba(228,130,73,.33)'],[.52,'rgba(222,128,69,.21)'],[1,'rgba(122,66,48,0)']]);
    planet('sun',sun.x,sun.y,sun.r);ticks(sun.x,sun.y,sun.r+17,96,'#9a7658',.02);circ(sun.x,sun.y,sun.r+11,'#967054',.75);
    planet('earth',earth.x,earth.y,earth.r);circ(earth.x,earth.y,earth.r+5,'#698185',1);
    op(a*.85,()=>{ctx.beginPath();ctx.ellipse(earth.x-earth.r+3,earth.y,4,11,0,0,2*pi);ctx.fillStyle='#3a2928';ctx.fill();circ(earth.x-earth.r+4,earth.y,4,'#c77453',1.1)});
    planet('moon',moon.x,moon.y,moon.r);circ(moon.x,moon.y,moon.r+2,'#8d7c6f',.75);
    for(const o of [sun,moon,earth]){const l=o.y+o.r+16;stroke('#606465',.75,[[o.x,l],[o.x,l+12]])}
    label('태양',sun.x,sun.y+sun.r+54);label('달',moon.x,moon.y+moon.r+46);label('지구',earth.x,earth.y+earth.r+50);
  }
  const radials=[];for(let i=0;i<210;i++){const aa=2*pi*i/210;radials.push([aa,.12+rnd()*.18,14+rnd()*32+12*Math.sin(aa*5)])}
  function coronaScene(t){
    const x=800,y=393,r=143;
    grad(x,y,330,[[0,'rgba(255,229,171,.55)'],[.42,'rgba(244,177,109,.60)'],[.49,'rgba(224,142,87,.27)'],[.66,'rgba(168,85,51,.075)'],[1,'rgba(95,38,36,0)']]);
    for(const [b,a,k] of radials){const ang=b+.01*Math.sin(t*.2+b);stroke('rgba(252,190,131,'+a+')',.8,[[x+(r+2)*Math.cos(ang),y+(r+2)*Math.sin(ang)],[x+(r+3+k)*Math.cos(ang),y+(r+3+k)*Math.sin(ang)]])}
    planet('sun',x,y,r);circ(x,y,r+1,'#ffe3b4',2);
    const m=step(3.42,5.02,t);const mx=x+mix(-156,.8,m),my=y+mix(-21,0,m);
    ctx.save();ctx.beginPath();ctx.arc(mx,my,r-1,0,2*pi);ctx.clip();
    const g=ctx.createRadialGradient(mx+4,my+3,4,mx,my,r);
    g.addColorStop(0,'#121419');g.addColorStop(.97,'#101217');g.addColorStop(1,'#262224');
    ctx.fillStyle=g;ctx.fillRect(mx-r,my-r,2*r,2*r);ctx.restore();
    op(step(4.9,5.26,t)*.87,()=>{grad(x+132,y-44,49,[[0,'rgba(255,234,189,.70)'],[.23,'rgba(253,174,104,.22)'],[1,'rgba(208,111,84,0)']])});
    for(const [s,e] of [[-1,1],[1,-1]]) {stroke('#5e5a59',1,[[x+s*282,y],[x+s*253,y]]);}
  }
  function eclipse(t){
    bgdraw();cornerFrame();
    op(1-step(3.34,3.65,t),()=>rayplate(t));
    op(step(3.30,3.62,t),()=>coronaScene(t));
    if(t>=.948&&t<3.389)subtitle('달이 태양과 지구 사이로 들어와',step(.948,1.06,t));
    if(t>=3.389)subtitle('태양 빛을 가리기 때문입니다.',step(3.389,3.50,t));
  }
  function mass(x,top,st){
    const metal=ctx.createLinearGradient(x-40,top,x+45,top+110);metal.addColorStop(0,'#e9d4ac');metal.addColorStop(.55,'#cbb48d');metal.addColorStop(1,'#9e866d');
    fill(metal,[[x-22,top+24],[x+22,top+24],[x+42,top+85],[x-42,top+85]]);
    stroke('#f1dfb2',1,[[x-42,top+85],[x+42,top+85],[x+22,top+24],[x-22,top+24],[x-42,top+85]]);
    state(()=>{ctx.beginPath();ctx.moveTo(x-22,top+24);ctx.lineTo(x+22,top+24);ctx.lineTo(x+42,top+85);ctx.lineTo(x-42,top+85);ctx.closePath();ctx.clip();
      for(let i=-87;i<97;i+=5)stroke('rgba(78,66,55,.22)',1,[[x+i,top+12],[x+i-57,top+100]])});
    ctx.beginPath();ctx.ellipse(x,top+15,13,13,0,0,2*pi);ctx.strokeStyle='#dac59f';ctx.lineWidth=5;ctx.stroke();
    stroke('#f1ddaf',2,[[x-42,top+86],[x+42,top+86]]);
  }
  function balance(t){
    bgdraw();cornerFrame();
    const appear=step(.57,1.09,t);const beamY=388;const cy=397;const centers=[453,1147];const panY=563;
    op(appear,()=>{
      const halo=ctx.createRadialGradient(800,406,12,800,406,415);
      halo.addColorStop(0,'rgba(134,77,59,.15)');halo.addColorStop(.8,'rgba(134,77,59,0)');ctx.fillStyle=halo;ctx.fillRect(280,100,1040,600);
      dash(305,panY+1,1295,panY+1,'rgba(173,143,114,.23)',[8,10]);
      for(let i=0;i<=60;i++){
        const aa=(215+i*1.84)*pi/180;
        const rr=74,len=i%10===0?13:i%5===0?8:4;
        stroke(i%10===0?'#b38e75':'#61584f',i%10===0?1.2:.7,[[800+rr*Math.cos(aa),cy+rr*Math.sin(aa)],[800+(rr+len)*Math.cos(aa),cy+(rr+len)*Math.sin(aa)]]);
      }
      fill('#5f5b54',[[795,cy],[805,cy],[810,617],[790,617]]);
      stroke('#c9b592',1.2,[[798,cy+12],[798,615]]);
      fill('#5d554c',[[768,615],[832,615],[875,628],[725,628]]);stroke('#baab93',1,[[725,628],[875,628]]);
      fill('#c3a17c',[[centerX(0),beamY-1],[750,beamY-5],[790,beamY-12],[810,beamY-12],[850,beamY-5],[centerX(1),beamY-1],[centerX(1),beamY+2],[840,beamY+5],[800,beamY+12],[760,beamY+5],[centerX(0),beamY+2]]);
      for(const x of centers){
        circ(x,beamY,4,'#ddcba6');
        stroke('#b4b0a7',1.55,[[x,beamY+4],[x-96,panY],[x+96,panY],[x,beamY+4]]);
        const g=ctx.createLinearGradient(0,panY,0,panY+22);g.addColorStop(0,'#d7c7aa');g.addColorStop(.26,'#8c7d6e');g.addColorStop(1,'#5d5753');ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(x-99,panY);ctx.lineTo(x+99,panY);ctx.quadraticCurveTo(x+62,panY+25,x,panY+24);ctx.quadraticCurveTo(x-62,panY+25,x-99,panY);ctx.fill();
        const drop=1-step(.91,1.53,t);
        op(step(.75,1.28,t),()=>mass(x,panY-87-drop*58));
      }
      circ(800,cy-4,12,'#26272a');circ(800,cy-4,10,'#c6ae8a',1.8);circ(800,cy-4,3,red);
      const u=step(1.19,1.74,t);
      op(u,()=>{text('1 kg',centers[0],252,83,'#f4e9d6',roman,400);text('1,000 g',centers[1],252,83,'#f4e9d6',roman,400)});
      op(step(1.50,1.92,t),()=>{stroke('#e9836b',4,[[768,243],[832,243]]);stroke('#e9836b',4,[[768,259],[832,259]])});
      for(const [i,ta,tb] of [[1,2.757,3.648],[0,3.648,4.638]]){
        const a=step(ta,ta+.12,t)*(1-step(tb-.03,tb+.15,t));const x=centers[i];op(.75*a,()=>stroke('#e38a70',1.5,[[x-42,311],[x+42,311]]))
      }
    });
    if(t>=.948&&t<2.757)subtitle('둘 다 무게가 같습니다.',step(.948,1.058,t));
    if(t>=2.757)subtitle('1,000그램은 1킬로그램에 해당합니다.',step(2.757,2.867,t));
  }
  function centerX(i){return i?1147:453}
  function show(t,meta){
    ctx.setTransform(1.2,0,0,1.2,0,0);ctx.globalAlpha=1;
    let {answer1,q2,answer2,end}=meta;
    if(t<answer1){question(1,t,answer1)}
    else if(t<q2){
      let l=t-answer1;eclipse(l);
      if(l<.94)op(1-step(.48,.90,l),()=>marker(l));
      if(t>q2-.22)op(step(q2-.22,q2,t)*.88,()=>{ctx.fillStyle=dark;ctx.fillRect(0,0,w,h)});
    }else if(t<answer2){question(2,t-q2,answer2-q2)}
    else{let l=t-answer2;balance(l);if(l<.94)op(1-step(.48,.90,l),()=>marker(l));if(t>end-.25)op(step(end-.25,end,t)*.85,()=>{ctx.fillStyle=dark;ctx.fillRect(0,0,w,h)})}
    return c.toDataURL('image/jpeg',.94).split(',')[1];
  }
  return show;
}
