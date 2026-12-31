// Use the same geometry during drawing and replay, independent of the current zoom.
function hasWideGaps(points) {
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0],
      dy = points[i][1] - points[i - 1][1];
    if (dx * dx + dy * dy > 16) return true;
  }
  return false;
}

// 長い直線では広い範囲の点から進行方向を推定し、曲がりでは範囲を狭める。
// 始点・終点は固定。点の並びを変えずに、進行方向と直角の成分だけを補正する。
const spans = [10, 5];
function steadyNode(points, i, nodes, k, width) {
  for (const span of spans) {
    if (i < span || i + span >= points.length) continue;
    const a = points[i - span], b = points[i + span];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    if (!len2) continue;
    let peak = 0, sum = 0, last = 0;
    for (let j = i - span + 1; j < i + span; j++) {
      const x = points[j][0] - a[0], y = points[j][1] - a[1];
      const along = x * dx + y * dy;
      if (along <= last || along >= len2) {
        peak = Infinity;
        break;
      }
      last = along;
      const cross = x * dy - y * dx;
      peak = Math.max(peak, Math.abs(cross));
      sum += cross;
    }
    // 曲率が大きい区間や太さに比べて変形が大きくなる区間を避ける。
    const limit = Math.min(len2 * 0.055, width * Math.sqrt(len2));
    if (peak >= limit) continue;
    const offset = (nodes[k] - a[0]) * dy - (nodes[k+1] - a[1]) * dx;
    const gain = (offset - sum / (2 * span + 1)) / len2 *
      Math.min(1, 2 * (1 - peak / limit));
    nodes[k] -= gain * dy;
    nodes[k+1] += gain * dx;
    return true;
  }
  return false;
}

// 丸めで上下に揺れる直線を局所回帰する。端に近い点も片側を長く取れる。
// 弦方向への逆行、片向きの曲がり、大きな残差のある区間は元の補正へ。
const fitSpan = 16;
function fitLine(points, i, span, shortArc=false) {
  const lo = Math.max(0, i - span), hi = Math.min(points.length - 1, i + span);
  if (hi - lo < 3) return false;
  const a = points[lo], b = points[hi];
  const dx = b[0]-a[0], dy = b[1]-a[1], len2 = dx*dx+dy*dy;
  if (len2 < (hi-lo < 5 ? 8*8 : 14*14)) return false;
  let run = 0;
  let prev = -1, pos = 0, neg = 0, x = 0, y = 0, xx = 0, xy = 0;
  for (let j=lo; j<=hi; j++) {
    const p = points[j], u = p[0]-a[0], v = p[1]-a[1];
    const t = u*dx+v*dy, h = u*dy-v*dx;
    if (t <= prev || h*h > 16*len2) return false;
    prev = t;
    x += t; y += h; xx += t*t; xy += t*h;
    if (j>lo && j<hi) {
      const bend = turn(points[j-1],p,points[j+1]);
      // 同方向に連続する曲がりを含む緩いS字を直線にしない。
      const sign = Math.abs(bend)<1e-8 ? 0 : Math.sign(bend);
      run = run*sign>0 ? run+sign : sign;
      if (Math.abs(run)>=3) return false;
      if (sign>0) pos++;
      if (sign<0) neg++;
    }
  }
  if (!pos || !neg) return false;
  const n = hi-lo+1, slope = (n*xy-x*y)/(n*xx-x*x);
  const intercept = (y-slope*x)/n;
  // 弦方向の位置を 0〜1 に正規化。二次項から定数・一次成分を除く。
  let z = 0, tz = 0, zz = 0, rz = 0;
  for (let j=lo; j<=hi; j++) {
    const u = points[j][0]-a[0], v = points[j][1]-a[1];
    const residual = u*dy-v*dx - slope*(u*dx+v*dy) - intercept;
    // 両軸の丸めが重なると、片軸だけの時より垂直方向の誤差が大きい。
    if (residual*residual > 4.84*len2) return false;
    const t = (u*dx+v*dy)/len2, curve = t*(1-t);
    z += curve; tz += t*curve; zz += curve*curve; rz += residual*curve;
  }
  // 中央の残差が片側に偏るなら、曲がり始めまで直線を延ばさない。
  let correction = null;
  if (n>=11 || (shortArc && n>=6)) {
    const mean = x/len2/n;
    const tilt = (tz-mean*z)/(xx/len2/len2-n*mean*mean);
    const base = z/n-tilt*mean;
    const variance = zz-base*z-tilt*tz;
    if (!(variance > 1e-6)) return false;
    const bow = rz/variance;
    const bend = Math.abs(bow)/Math.sqrt(len2);
    if(n<11){
      // 短い直線では丸めを取り、弧の始まりでは推定した曲がりの一部を残す。
      const arc=Math.min(1,Math.max(0,bend-5));
      if(arc) correction={gain:.15*arc,bow,base,tilt};
    } else {
      const gain = Math.min(1, Math.max(0, bend-3));
      correction = {gain,bow,base,tilt};
    }
  }
  return {a,dx,dy,len2,slope,intercept,correction};
}
function straightNode(points, i, nodes, k, span = fitSpan, fit = fitLine(points,i,span)) {
  if (!fit) return false;
  const {a,dx,dy,len2,slope,intercept,correction}=fit;
  const u=points[i][0]-a[0], v=points[i][1]-a[1];
  let offset=(u*dy-v*dx - slope*(u*dx+v*dy) - intercept)/len2;
  if (correction) {
    const {gain,bow,base,tilt}=correction;
    const at=(u*dx+v*dy)/len2;
    offset -= gain*bow*(at*(1-at)-base-tilt*at)/len2;
  }
  nodes[k] -= offset*dy;
  nodes[k+1] += offset*dx;
  return true;
}

// 用紙上の距離で左右を対称に読み直す。保存点や消しゴムの座標は動かさない。
// 直線の揺れだけを直すため、同じ向きに曲がり続ける部分と角を除く。
function turn(a,b,c) {
  return (b[0]-a[0])*(c[1]-b[1]) - (b[1]-a[1])*(c[0]-b[0]);
}
function distanceNode(points,i,nodes,k,width,buf) {
  const p=points[i], a=points[i-1], b=points[i+1];
  const bend=turn(a,p,b);
  if ((i>1 && bend*turn(points[i-2],a,p)>0) ||
      (i+2<points.length && bend*turn(p,b,points[i+2])>0)) return;
  let pairs=5;
  for(let side=0;side<2;side++){
    const dir=side ? 1 : -1;
    let count=0, length=0, prev=p;
    for(let j=1;j<=10 && count<pairs;j++){
      const q=points[i+j*dir];
      if(!q) break;
      const dx=q[0]-prev[0], dy=q[1]-prev[1], d=Math.sqrt(dx*dx+dy*dy);
      if(!d) continue;
      while(count<pairs && length+d>=(count+1)*4){
        const t=((count+1)*4-length)/d, slot=count*4+side*2;
        buf[slot]=prev[0]-p[0]+t*dx;
        buf[slot+1]=prev[1]-p[1]+t*dy;
        count++;
      }
      length+=d;
      prev=q;
    }
    pairs=count;
    if(!pairs) return;
  }
  for(let j=pairs-1;j>=0;j--){
    const h=j*4, dx=buf[h+2]-buf[h], dy=buf[h+3]-buf[h+1];
    const len2=dx*dx+dy*dy;
    if(len2<0.90*(8*(j+1))**2) continue;
    let sum=0, peak=0;
    for(let l=0;l<h+4;l+=2){
      const off=buf[l]*dy-buf[l+1]*dx;
      sum+=off;
      peak=Math.max(peak,Math.abs(off));
    }
    const limit=Math.min(len2*.09, width*Math.sqrt(len2));
    if(peak>=limit) continue;
    const gain=sum/((2*j+3)*len2)*Math.min(1,2*(1-peak/limit));
    nodes[k]+=dy*gain;
    nodes[k+1]-=dx*gain;
    return;
  }
}

// 端の弦に対して隣の接線を反転する。急な折れや長さの偏りがある時は直線のまま。
function endTangent(nodes,k,step) {
  const m=k+step;
  const x=nodes[m]-nodes[k], y=nodes[m+1]-nodes[k+1];
  const u=nodes[m+step]-nodes[m], v=nodes[m+step+1]-nodes[m+1];
  const a=x*x+y*y, b=u*u+v*v;
  if(!a || b<a*.3 || b>a*3.4 || x*u+y*v<.65*Math.sqrt(a*b)) return;
  const dot=2*(x*nodes[m+2]+y*nodes[m+3])/a;
  nodes[k+2]=dot*x-nodes[m+2];
  nodes[k+3]=dot*y-nodes[m+3];
}

// 端末が返す座標は升目 grid（用紙単位）に落ち、ペンの位置検出にも揺れがある。
// 強さの違う滑らかな線を順に解き、升の誤差だけが消えて字の形が変わらない範囲で、
// 場所ごとに最も滑らかなものを選ぶ。小さな輪や角では狭く、ゆるい線では広く均す。
// 画の先頭から16点ごとに区切り、前後32点を含めて解く。追記中と再表示で同じ結果になる。
const block=16, around=32, room=block+2*around+1, flowMargin=block+around+3;
// どこまで短い波を消すか（升の何倍か）と、曲がりの強さの上限。
const reaches=[1.7,2.4,3.4,4.8,7], tight=.22;
const arc=new Float64Array(room), level=new Float64Array(room), gap=new Float64Array(room+1), third=[0,0,0,0];
const band=new Float64Array(room*4), stiff=new Float64Array(room*4);
const fitX=reaches.map(()=>new Float64Array(room)), fitY=reaches.map(()=>new Float64Array(room));
// 升の誤差より十分離れた両側の点から、進む向きの変化を余弦で返す。測れなければ2。
function heading(points,i,lo,hi,grid) {
  const [x,y]=points[i], reach=(2.6*grid)**2;
  let a=i-1, b=i+1;
  const far=j=>(points[j][0]-x)**2+(points[j][1]-y)**2;
  while(a>lo && far(a)<reach) a--;
  while(b<hi && far(b)<reach) b++;
  const l=far(a), r=far(b), near=(1.5*grid)**2;
  if(l<near || r<near) return 2;
  return ((x-points[a][0])*(points[b][0]-x)+(y-points[a][1])*(points[b][1]-y))/Math.sqrt(l*r);
}
const apart=(points,i,grid)=>
  (points[i+1][0]-points[i][0])**2+(points[i+1][1]-points[i][1])**2>=(2.6*grid)**2;
// 点からの距離と、弧長に対する3階微分（3点では2階）の二乗和を最小にする。
// 微分の係数は強さによらないので、線の区間ごとに1回だけ作る。
function prepareArc(m) {
  const order=Math.min(3,m-1);
  stiff.fill(0,0,m*4);
  for(let i=0;i+order<m;i++){
    for(let a=0;a<=order;a++){
      let d=order===3 ? 1/6 : .5;
      for(let b=0;b<=order;b++) if(a!==b) d*=arc[i+a]-arc[i+b];
      third[a]=1/d;
    }
    const g=(arc[i+order]-arc[i])/order;
    for(let a=0;a<=order;a++) for(let b=a;b<=order;b++) stiff[(i+a)*4+b-a]+=g*third[a]*third[b];
  }
}
function solveArc(points,from,m,size,grid,first,X,Y) {
  const order=Math.min(3,m-1), strength=(size*grid)**(2*order)/grid;
  // 対称な帯行列の前進消去と後退代入。直前の3行だけを使う。
  for(let i=0;i<m;i++){
    // 角と画の両端は、離れにくいように重みを大きくする。角では隣の線とつながる。
    const w=i && i<m-1 ? 1 : (i ? from+i<points.length-1 : !first) ? 30 : 3, p=points[from+i], k=i*4;
    let a=strength*stiff[k]+w, b=strength*stiff[k+1], c=strength*stiff[k+2];
    const d=strength*stiff[k+3];
    let x=w*p[0], y=w*p[1];
    if(i){
      const f=band[k-3];
      a-=f*f*band[k-4]; b-=f*band[k-2]*band[k-4]; c-=f*band[k-1]*band[k-4];
      x-=f*X[i-1]; y-=f*Y[i-1];
    }
    if(i>1){
      const f=band[k-6];
      a-=f*f*band[k-8]; b-=f*band[k-5]*band[k-8];
      x-=f*X[i-2]; y-=f*Y[i-2];
    }
    if(i>2){
      const f=band[k-9];
      a-=f*f*band[k-12];
      x-=f*X[i-3]; y-=f*Y[i-3];
    }
    band[k]=a; band[k+1]=b/a; band[k+2]=c/a; band[k+3]=d/a;
    X[i]=x; Y[i]=y;
  }
  for(let i=m-1;i>=0;i--){
    const k=i*4;
    let x=X[i]/band[k], y=Y[i]/band[k];
    if(i+1<m){ x-=band[k+1]*X[i+1]; y-=band[k+1]*Y[i+1]; }
    if(i+2<m){ x-=band[k+2]*X[i+2]; y-=band[k+2]*Y[i+2]; }
    if(i+3<m){ x-=band[k+3]*X[i+3]; y-=band[k+3]*Y[i+3]; }
    X[i]=x; Y[i]=y;
  }
}
// 弱い方から順に解き、各点で使ってよい強さを小数の番号で level に残す。
// 隣り合う強さの差が、升の誤差で説明できる大きさを超える所は、字の形とみなして均すのをやめる。
function chooseReach(points,from,m,grid,first) {
  const top=reaches.length-1;
  // 点の間隔が広いほど、同じ強さでも升の誤差が多く残る。
  const sparse=Math.min(3,Math.max(.6,arc[m-1]/(m-1)/grid));
  level.fill(top,0,m);
  prepareArc(m);
  solveArc(points,from,m,reaches[0],grid,first,fitX[0],fitY[0]);
  for(let l=1;l<=top;l++){
    const X=fitX[l], Y=fitY[l], A=fitX[l-1], B=fitY[l-1];
    solveArc(points,from,m,reaches[l],grid,first,X,Y);
    for(let j=0;j<m;j++) gap[j+1]=gap[j]+((X[j]-A[j])**2+(Y[j]-B[j])**2)/(grid*grid);
    const reach=1.5*reaches[l]*grid, limit=.17*Math.sqrt(sparse*reaches[0]/reaches[l-1]);
    let a=0, b=0, u=0, v=1, more=false;
    for(let j=1;j<m-1;j++){
      while(arc[j]-arc[a]>reach) a++;
      while(b<m-1 && arc[b+1]-arc[j]<=reach) b++;
      while(u<j-1 && arc[j]-arc[u+1]>=3*grid) u++;
      while(v<=j || (v<m-1 && arc[v]-arc[j]<3*grid)) v++;
      if(level[j]<=l-1) continue;
      const change=Math.sqrt((gap[b+1]-gap[a])/(b+1-a));
      let most=change>limit/2 ? l-1+Math.max(0,2-2*change/limit) : top;
      // 弱い方の線の曲がりから、均すと縮む量を見積もり、山や輪が縮まない所で止める。
      const ax=A[j]-A[u], ay=B[j]-B[u], bx=A[v]-A[j], by=B[v]-B[j];
      const bend=2*grid*Math.abs(Math.atan2(ax*by-ay*bx,ax*bx+ay*by))/
        (Math.sqrt(ax*ax+ay*ay)+Math.sqrt(bx*bx+by*by)+1e-9);
      if(bend*reaches[l]**1.2>tight)
        most=Math.min(most,l-1+Math.max(0,((tight/bend)**(5/6)-reaches[l-1])/(reaches[l]-reaches[l-1])));
      if(most<level[j]) level[j]=most;
      if(level[j]>l) more=true;
    }
    if(!more) break;
  }
  // 強さは線に沿ってなだらかに変える。
  for(let j=1;j<m;j++) level[j]=Math.min(level[j],level[j-1]+(arc[j]-arc[j-1])/(3*grid));
  for(let j=m-2;j>=0;j--) level[j]=Math.min(level[j],level[j+1]+(arc[j+1]-arc[j])/(3*grid));
}
const within=(v,at,half)=>Math.min(at+half,Math.max(at-half,v));
// offset は points の先頭が画全体の何番目か。区切りの位置を画の先頭から数える。
function smoothArc(points,nodes,start,grid,offset,straight) {
  const n=points.length;
  for(let base=Math.floor((start+offset)/block)*block-offset;base<n-1;base+=block){
    const end=Math.min(n-1,base+block);
    let rest=false;
    for(let i=Math.max(1,start,base);i<end;i++) if(!straight[i]) { rest=true; break; }
    if(!rest) continue;
    const lo=Math.max(0,base-around), hi=Math.min(n-1,base+block+around);
    // 角で線を分け、両側を別々に解く。角の点そのものは動かさない。
    let from=lo, before=2, now=lo+1<hi ? heading(points,lo+1,lo,hi,grid) : 2;
    for(let i=lo+1;i<=hi;i++){
      const next=i+1<hi ? heading(points,i+1,lo,hi,grid) : 2;
      // 近い点が同じ角を測っているときは最も鋭い点だけを選び、離れた隣の角は別に残す。
      const corner=now<.3 && (now<=before || apart(points,i-1,grid)) && (now<next || apart(points,i,grid));
      before=now; now=next;
      if(i<hi && !corner) continue;
      const m=i-from+1;
      if(m>2 && from<end && i>base){
        arc[0]=0;
        for(let j=1;j<m;j++){
          const p=points[from+j], q=points[from+j-1];
          arc[j]=arc[j-1]+Math.max(.5*grid,Math.sqrt((p[0]-q[0])**2+(p[1]-q[1])**2));
        }
        chooseReach(points,from,m,grid,!(from+offset));
        const place=(j,l,t,half)=>{
          const k=(from+j)*4, p=points[from+j], next=Math.min(l+1,reaches.length-1);
          nodes[k]=within(fitX[l][j]+t*(fitX[next][j]-fitX[l][j]),p[0],half);
          nodes[k+1]=within(fitY[l][j]+t*(fitY[next][j]-fitY[l][j]),p[1],half);
        };
        // 画の両端も升の中で動かす。升の端に固定すると、その分だけ線が曲がる。
        if(!(from+offset) && !base && start<=1) place(0,0,0,.5*grid);
        if(from+m===n) place(m-1,0,0,.5*grid);
        for(let j=Math.max(1,start-from,base-from);j<m-1 && from+j<end;j++){
          if(straight[from+j]) continue;
          const l=Math.floor(level[j]);
          place(j,l,level[j]-l,(.5+.25*Math.min(1,level[j]))*grid);
        }
      }
      from=i;
    }
  }
}

function modern(s) {
  return s.inkMode==="distance" || s.inkMode==="flow";
}

// For widely spaced points use cubic segments with a shared tangent at each join.
// Weight directions by distance so that a tiny step cannot steer a long arc.
function arcSegments(points, width, strength, steady, distance, start = 0, flow = false, cache = null, grid = 1, offset = 0) {
  let buf;
  const n = points.length;
  // 長画の末尾だけを繰り返し計算するときに限り、一画の間だけ領域を保つ。
  // 一括入力が大きい場合はその回だけ必要量を確保し、次回まで抱えない。
  const reuse = cache && flow && n<=128;
  const nodes = reuse ? (cache.nodes ??= new Float64Array(128*4)).fill(0,0,n*4) : new Float64Array(n*4);
  // 前の区間は確定済み。先頭の接線に必要な直前の節点だけ再計算する。
  for (let i = flow ? 0 : Math.max(0,start-1); i < n; i++) {
    const k = i * 4,
      p = points[i];
    nodes[k] = p[0];
    nodes[k + 1] = p[1];
    if (!i || i === n - 1) continue;
    if (flow) continue;
    const a = points[i - 1],
      b = points[i + 1];
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      px = p[0] - a[0],
      py = p[1] - a[1];
    if (px * (dx - px) + py * (dy - py) <= 0) continue;
    const cross = px * dy - py * dx,
      length2 = dx * dx + dy * dy;
    if (strength) {
      // 局所の点間隔に比例させる。拡大率や線幅に関係なく、角と折り返しは固定する。
      const a2 = px * px + py * py;
      const b2 = (dx - px) ** 2 + (dy - py) ** 2;
      const dot = px * (dx - px) + py * (dy - py);
      const cos = dot / Math.sqrt(a2 * b2);
      if (cos <= 0.45) continue;
      if (distance) {
        // 前後も同じ向きに曲がり、中央で約1.2度以上向きが変わるなら、
        // 振幅が小さくても緩い曲線として節点を残す。
        if (i>1 && i+2<n && cross*cross > .0004*a2*b2 &&
            cross*turn(points[i-2],a,p)>1e-8 && cross*turn(p,b,points[i+2])>1e-8) continue;
        // 3点では直線と弧を識別できない。浅い段差だけを半分まで弱める。
        if (n===3 && Math.max(a2,b2)<=100 && cos>.8) {
          // 両側がほぼ等長の浅い弧は、ふくらみを8割以上残す。
          const cap = Math.min(a2,b2)>.96*Math.max(a2,b2) ? .2 : .5;
          const gain = Math.min(cap, (cos-.8)*4)*cross/length2;
          nodes[k] -= dy*gain;
          nodes[k+1] += dx*gain;
          continue;
        }
        // 等間隔で左右に大きく折れる短いジグザグを直線にしない。
        if (n<=5 && cos<.72 && Math.min(a2,b2)>.9*Math.max(a2,b2)) continue;
        if (straightNode(points,i,nodes,k)) continue;
        // 前後に曲線が混ざった時だけ、境目の近くで短い区間を再評価。
        if ((i>7 || n-1-i>7) && straightNode(points,i,nodes,k,7)) continue;
        if (steadyNode(points,i,nodes,k,width)) continue;
        const alternating = (i>1 && cross*turn(points[i-2],a,p)<0) ||
          (i+2<n && cross*turn(p,b,points[i+2])<0);
        if (!alternating || Math.max(a2,b2)>64) {
          distanceNode(points,i,nodes,k,width,buf ??= new Float64Array(20));
          continue;
        }
      }
      if (steady && !distance && steadyNode(points, i, nodes, k, width)) continue;
      const gain = strength * Math.min(1, (cos - 0.45) / 0.35) * cross / length2;
      nodes[k] -= dy * gain;
      nodes[k + 1] += dx * gain;
      continue;
    }
    const radius = Math.min(1.1, 0.22 * width + 0.025 * Math.sqrt(length2));
    const gain =
      (0.56 * cross) / (length2 + (cross * cross) / (radius * radius));
    nodes[k] -= dy * gain;
    nodes[k + 1] += dx * gain;
  }
  if (flow && n>2) {
    // 直線は広い範囲の回帰、それ以外は升の中で最も滑らかな弧。同じ点に二重にはかけない。
    const straight=new Uint8Array(n);
    let shared;
    for(let i=Math.max(1,start-1);i<n-1;i++){
      const k=i*4, a=points[i-1], p=points[i], b=points[i+1];
      if ((p[0]-a[0])*(b[0]-p[0])+(p[1]-a[1])*(b[1]-p[1])<=0) continue;
      // 前後16点が画全体を含む節点は、直線かどうかの判定も共有する。
      const whole=i<=fitSpan && n-1-i<=fitSpan;
      if(whole && shared===undefined) shared=fitLine(points,i,fitSpan,true);
      if(!straightNode(points,i,nodes,k,fitSpan,whole ? shared : undefined)) continue;
      nodes[k]=within(nodes[k],p[0],.5*grid);
      nodes[k+1]=within(nodes[k+1],p[1],.5*grid);
      straight[i]=1;
    }
    smoothArc(points,nodes,Math.max(1,start-1),grid,offset,straight);
  }
  for (let k = Math.max(1,start)*4; k < n*4 - 4; k += 4) {
    const ax = nodes[k] - nodes[k - 4],
      ay = nodes[k + 1] - nodes[k - 3];
    const bx = nodes[k + 4] - nodes[k],
      by = nodes[k + 5] - nodes[k + 1];
    const a = Math.sqrt(ax * ax + ay * ay),
      b = Math.sqrt(bx * bx + by * by);
    // 曲線は直角より鋭い所だけを折れにする。小さな輪は隣の点まで75度以上曲がることがある。
    if (!a || !b || ax * bx + ay * by <= (flow ? 0 : 0.26) * a * b) continue;
    // 中程度の間隔差なら前後の弦を逆距離で重み付け。極端な短区間は従来通り弱める。
    const balanced = distance && a/b > .55 && a/b < 1.82;
    const u = balanced ? a*a : Math.sqrt(a),
      v = balanced ? b*b : Math.sqrt(b);
    const tx = ax / u + bx / v,
      ty = ay / u + by / v;
    const mag = Math.sqrt(tx * tx + ty * ty);
    nodes[k + 2] = tx / mag;
    nodes[k + 3] = ty / mag;
  }
  if (distance && n>=3) {
    if (!start) endTangent(nodes,0,4);
    endTangent(nodes,(n-1)*4,-4);
  }
  return nodes;
}
function traceArc(group, nodes, k, compact, pressure) {
  const path=group.path;
  const x = nodes[k],
    y = nodes[k + 1],
    u = nodes[k + 4],
    v = nodes[k + 5];
  const dx = u - x,
    dy = v - y,
    d = Math.sqrt(dx * dx + dy * dy) / 3;
  if (compact && pressure) {
    // 制御点は両端から弦長の半分以内。線端とアンチエイリアスの余裕も取る。
    const pad=1.5*d + group.w/2 + 4;
    const box=group.box ??= [Infinity,Infinity,-Infinity,-Infinity];
    box[0]=Math.min(box[0],x-pad,u-pad);
    box[1]=Math.min(box[1],y-pad,v-pad);
    box[2]=Math.max(box[2],x+pad,u+pad);
    box[3]=Math.max(box[3],y+pad,v+pad);
  }
  const t = nodes[k + 2] || nodes[k + 3],
    r = nodes[k + 6] || nodes[k + 7];
  // 両制御点が弦から0.08用紙単位以内なら、曲線全体もこの範囲に収まる。
  if (compact && (!t || Math.abs(nodes[k+2]*dy-nodes[k+3]*dx)<=.24 &&
      nodes[k+2]*dx+nodes[k+3]*dy>=0) &&
      (!r || Math.abs(nodes[k+6]*dy-nodes[k+7]*dx)<=.24 &&
      nodes[k+6]*dx+nodes[k+7]*dy>=0)) {
    path.lineTo(u,v);
    return;
  }
  if (compact && t && r) {
    const ux=nodes[k+2]*d, uy=nodes[k+3]*d;
    const vx=nodes[k+6]*d, vy=nodes[k+7]*d;
    // 始点側と終点側から求めた二次曲線の制御点を平均。
    // 三次との差は |t(1-t)(1-2t)| 倍で、係数は最大約0.0963。
    const ex=1.5*(ux+vx)-dx, ey=1.5*(uy+vy)-dy;
    if (ex*ex+ey*ey<=.64) {
      path.quadraticCurveTo(x+1.5*ux-.5*ex,y+1.5*uy-.5*ey,u,v);
      return;
    }
  }
  path.bezierCurveTo(
    x + (t ? nodes[k + 2] * d : dx / 3),
    y + (t ? nodes[k + 3] * d : dy / 3),
    u - (r ? nodes[k + 6] * d : dx / 3),
    v - (r ? nodes[k + 7] * d : dy / 3),
    u,
    v,
  );
}

// 追記中の自然補正だけで使用。補正の前後最大16点と接線の前後1点の外では
// 次のサンプルが来ても曲線が変わらない。最後の太さのパスだけ複製して続ける。
function liveSteady(s, Path, cache) {
  const pts = s.pts, flow = s.inkMode==="flow";
  // 曲線では次の節点の接線まで、その節点が属する区切りと後ろ32点を必要とする。
  const margin = flow ? flowMargin : (modern(s) ? fitSpan : spans[0]) + 1;
  if (!cache.groups || (modern(s) && pts.length>128 && !cache.compact)) {
    cache.compact = pts.length>128;
    cache.groups = [];
    cache.next = 0;
    cache.pressure = pts[0][2];
  }
  const first = Math.max(0, flow
    ? Math.min(cache.next-1-fitSpan, Math.floor((cache.next-1)/block)*block-around)
    : cache.next - margin);
  const nodes = arcSegments(pts.slice(first), s.w, 0.55, true, modern(s), cache.next-first, flow, cache, s.grid>0 ? s.grid : 1, first);
  const boundary = pts.length - 1 - margin;
  let groups = cache.groups, pressure = cache.pressure, g = groups.at(-1);
  for (let i = cache.next; i < pts.length - 1; i++) {
    if (i === boundary) {
      cache.next = i;
      cache.pressure = pressure;
      groups = groups.slice();
      if (g) {
        g = { w: g.w, path: new Path(g.path), ...(g.box ? {box:g.box.slice()} : {}) };
        groups[groups.length - 1] = g;
      }
    }
    const k = (i - first) * 4;
    pressure += pressureGain(s,i) * (pts[i][2] - pressure);
    const w = s.entry && s.fixed ? entryWidth(s, i) : strokeWidth(s, g, pressure);
    if (!g || g.w !== w) {
      g = { w, path: new Path() };
      groups.push(g);
      g.path.moveTo(nodes[k], nodes[k+1]);
    }
    traceArc(g, nodes, k, modern(s) && pts.length>128, !s.fixed);
  }
  return groups;
}

// 同じ色・太さで範囲が離れた区間だけを1回で描く。重なる筆跡は
// 別々のままにして重ね塗りを保つ。元の点列・PDF・SVGには適用しない。
export function batchPressure(groups, Path, cache) {
  const size=64;
  if (groups.length<=size || !Path.prototype.addPath) return groups;
  const blocks=cache && (cache.blocks ??= []);
  const result=[];
  let i=0;
  for (; i+size<groups.length; i+=size) {
    const found=blocks?.[i/size];
    if (found) {
      result.push(...found);
      continue;
    }
    const buckets=new Map(), block=[];
    for(let j=i; j<i+size; j++) {
      const g=groups[j], b=g.box;
      let bucket=buckets.get(g.w);
      if (!bucket || bucket.boxes.some(a=>a[0]<=b[2] && b[0]<=a[2] && a[1]<=b[3] && b[1]<=a[3])) {
        bucket={w:g.w,path:new Path(),boxes:[]};
        buckets.set(g.w,bucket);
        block.push(bucket);
      }
      bucket.path.addPath(g.path);
      bucket.boxes.push(b);
    }
    const paths=block.map(({w,path})=>({w,path}));
    // キャッシュの最後の線幅区間は次の点で伸び得る。
    if (blocks && i+size<cache.groups.length) blocks[i/size]=paths;
    result.push(...paths);
  }
  for (;i<groups.length;i++) result.push(groups[i]);
  return result;
}

// 変化の速さを点数ではなく用紙上の移動距離で決める。
function pressureGain(s,i) {
  if (!modern(s) || s.fixed || !i) return 0.3;
  const a=s.pts[i-1], b=s.pts[i];
  return -Math.expm1(-Math.hypot(b[0]-a[0],b[1]-a[1])/6);
}
function strokeWidth(s, g, pressure) {
  // 境界付近で線幅が交互に切り替わるのを防ぐ。
  if (s.marker || s.fixed) return s.w;
  if (g && Math.abs(pressure * s.w - g.w) < s.w * 0.025) return g.w;
  return (s.w * Math.round(pressure * 32)) / 32;
}

// 始点を削らず、線幅の1.5倍を進む間だけ丸い線端から太くする。
// 区間の中点までの距離で決め、飛び飛びの長い区間を丸ごと細くしない。
// 確定後も同じ計算。単独の点と既存の画の幅は変えない。
export function entryTip(s) {
  // 全体表示の細字では、座標の一刻みより細くしない。
  return Math.min(s.w, Math.max(.5*s.w, s.grid || 0));
}
function entryWidth(s, i) {
  const pts = s.pts;
  if (pts.length === 1 || i >= 16) return s.w;
  let distance = 0;
  for (let j=1; j<=i+1 && j<pts.length; j++) {
    const a=pts[j-1], b=pts[j];
    distance += Math.hypot(b[0]-a[0], b[1]-a[1]) * (j>i ? .5 : 1);
    if (distance >= 1.5*s.w) return s.w;
  }
  const tip = entryTip(s);
  return tip + (s.w - tip) * Math.round(8 * distance / (1.5*s.w)) / 8;
}

// 書き始めに、ペンが着地して滑った短い折れ（カエシ）の終わりの番号を返す。無ければ0。
// 折れは太さの2.4倍までのほぼまっすぐな線で、その場で70度以上曲がり、後に3.5倍以上の長さが続く時だけ。
// 角はその前後の短い区間だけで探す。本画が丸く続いても、すぐ曲がっても見つける。
// px は画面の1pxに当たる用紙の長さ。times があれば、折れるまで0.1秒以内に限る。
// early は書いている途中の見え方だけに使う。後の長さを待たず、曲がった時点で返す。
const landingMost=(width,px)=>Math.min(12*px, Math.max(2.4*width, 2.5*px));
export function landing(points, width, px, times, early=false) {
  const n=points.length, [x,y]=points[0];
  const most=landingMost(width,px);
  const run=[0];
  for(let i=1;i<n;i++) run.push(run[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
  let corner=0, sharp=.35;
  for(let i=1;i<n-1 && run[i]<=most;i++){
    const [cx,cy]=points[i], a=cx-x, b=cy-y, leg=run[i], direct=Math.hypot(a,b);
    if(leg<1.5*px || !direct || (!early && run[n-1]-leg<Math.max(3.5*leg,8*px))) continue;
    if(times && !(times[i]-times[0]<=100)) break;
    const reach=Math.max(2*px,Math.min(leg,3*px));
    let next=i+1;
    while(next<n-1 && Math.hypot(points[next][0]-cx,points[next][1]-cy)<reach) next++;
    const c=points[next][0]-cx, d=points[next][1]-cy, size=Math.hypot(c,d);
    if(size<reach) continue;
    const cos=(a*c+b*d)/(direct*size);
    if(cos>=sharp) continue;
    // 丸い出だし（2・の など）は、着地点から角までがふくらむ。折れはほぼまっすぐ。
    let swell=0;
    for(let j=1;j<i;j++) swell=Math.max(swell,Math.abs((points[j][0]-x)*b-(points[j][1]-y)*a)/direct);
    if(swell>Math.max(.6*px,.13*direct)) continue;
    sharp=cos; corner=i;
  }
  if(!corner) return 0;
  // 見つけた角を、着地点と少し先の点の両方からいちばん遠い点（折れの頂点）に合わせる。
  let end=corner+1, top=0;
  while(end<n-1 && run[end]-run[corner]<Math.max(run[corner],5*px)) end++;
  const [ex,ey]=points[end];
  for(let i=1;i<end;i++){
    const [u,v]=points[i], sum=Math.hypot(u-x,v-y)+Math.hypot(u-ex,v-ey);
    if(sum>top){ top=sum; corner=i; }
  }
  if(run[corner]>most || (!early && run[n-1]-run[corner]<3.5*run[corner])) return 0;
  if(times && !(times[corner]-times[0]<=100)) return 0;
  if(early) return corner;
  // 同じ場所を往復しただけの短い画は残す。
  const [cx,cy]=points[corner], far=2*run[corner];
  for(let i=corner+1;i<n;i++) if(Math.hypot(points[i][0]-cx,points[i][1]-cy)>=far) return corner;
  return 0;
}

export const landingWait=60;
// 書き始めの見え方。-1 はまだ折れか分からないのでペン先の点だけ、0以上はその番号の点から描く。
export function landingView(points, width, px, times) {
  const n=points.length, corner=n>2 ? landing(points,width,px,times,true) : 0;
  if(corner) return corner;
  // 折れの長さの上限に、曲がったと分かるまでの3.5pxを足した長さの、4分の3まで待つ。長くても0.06秒。
  // 長く待つほど折れは減るが、線が遅れる。残った折れはそのまま見せる（比べた表は AUDIT.md）。
  const limit=0.75*(landingMost(width,px)+3.5*px);
  let run=0;
  for(let i=1;i<n;i++) run+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  return run<=limit && times[n-1]-times[0]<=landingWait ? -1 : 0;
}

export function strokePaths(s, Path = Path2D, cache = null) {
  // 均一のペンと旧版で折れを外した画は、折れの終わりから描く。
  if (s.lead>0 && s.lead<s.pts.length-1) s = { ...s, pts: s.pts.slice(s.lead), lead: 0 };
  const grid = s.grid>0 ? s.grid : 1;
  const pts = s.pts,
    groups = [];
  const distance = modern(s);
  const steady = distance || s.inkMode === "steady";
  // 確定できる区間がまだ無い短い画は、毎回全体を描く。控えに書きかけを混ぜない。
  if (cache && steady && !s.marker && pts.length > (s.inkMode==="flow" ? flowMargin : 32))
    return liveSteady(s, Path, cache);
  const strength = steady ? 0.55 : s.inkMode === "soft" ? 0.56 : s.inkMode === "smooth" ? 0.8 : 0;
  const arc =
    !s.marker && pts.length >= 3 && (strength || hasWideGaps(pts))
      ? arcSegments(pts, s.w, strength, steady, distance, 0, s.inkMode==="flow", null, grid)
      : null;
  // 曲線は画の始点も動かすので、描き始めも補正後の位置に合わせる。
  let ax = arc ? arc[0] : pts[0][0],
    ay = arc ? arc[1] : pts[0][1],
    pressure = pts[0][2],
    g;
  // Only smooth sub-width noise perpendicular to the local direction.
  // Keep the original samples for erasing, backup and future rendering.
  const radius = Math.min(0.55, s.w * 0.22);
  let u = ax,
    v = ay;
  for (let i = 0; i < pts.length; i++) {
    const current = pts[i],
      next = pts[i + 1] || current;
    let bx = next[0],
      by = next[1];
    if (arc && i === pts.length - 1) break;
    if (!arc && !s.marker && i + 2 < pts.length) {
      const after = pts[i + 2];
      const dx = after[0] - current[0],
        dy = after[1] - current[1];
      const len2 = dx * dx + dy * dy;
      const px = bx - current[0],
        py = by - current[1];
      const dot = px * dx + py * dy;
      // Preserve turns and pen reversals. Fade correction on wide arcs.
      if (dot > 0 && dot < len2 && px * px + py * py < dot) {
        const cross = px * dy - py * dx;
        const gain =
          (0.48 * cross) / (len2 + (cross * cross) / (radius * radius));
        bx -= dy * gain;
        by += dx * gain;
      }
    }
    pressure += pressureGain(s,i) * (current[2] - pressure);
    const w = s.entry && s.fixed ? entryWidth(s, i) : strokeWidth(s, g, pressure);
    if (!g || g.w !== w) {
      g = { w, path: new Path() };
      groups.push(g);
      g.path.moveTo(ax, ay);
    }
    if (arc) {
      traceArc(g, arc, i * 4, distance && pts.length>128, !s.fixed);
      ax = arc[i * 4 + 4];
      ay = arc[i * 4 + 5];
      continue;
    }
    const reverse = (u - ax) * (bx - u) + (v - ay) * (by - v) < 0;
    ax = reverse ? u : (u + bx) / 2;
    ay = reverse ? v : (v + by) / 2;
    g.path.quadraticCurveTo(u, v, ax, ay);
    u = bx;
    v = by;
  }
  if (pts.length === 1) g.path.lineTo(ax + 0.001, ay);
  return groups;
}

// 編集・縮小一覧・書き出しで用紙座標を共通にする。旧ページは白のA4横。
export const paperColors = { white: "#ffffff", beige: "#f7f4ec", gray: "#e9edf1" };
export function paperTone(sheet) {
  return sheet.tone === "beige" || sheet.tone === "gray" ? sheet.tone : "white";
}
export const dotStep = 1980 / (297 / 5);
export function pageSize(source, sheet) {
  const size = source?.getViewport({ scale: 1 });
  if (source && !sheet.margin) {
    const ratio = size.width / size.height;
    const width = Math.round(1980 * Math.min(1, ratio));
    return { width, height: Math.round(width / ratio), size };
  }
  return !source && sheet.portrait === true
    ? { width: 1400, height: 1980, size }
    : { width: 1980, height: 1400, size };
}

// 切り抜き。x・y・w・h は画像全体の置き場所のまま残し、crop に見せる範囲を画像に対する割合で持つ。
// 旧版は crop を知らないので、同じ大きさのまま全体が見える。壊れた値の時も全体を見せる。
export function cropOf(s) {
  const c = s.crop;
  return c && [c.x, c.y, c.w, c.h].every(Number.isFinite) && c.x >= 0 && c.y >= 0 && c.w > 0 && c.h > 0 &&
    c.x + c.w <= 1 + 1e-6 && c.y + c.h <= 1 + 1e-6 ? c : null;
}
// 用紙の上で実際に見えている四角。
export function imageFrame(s) {
  const c = cropOf(s);
  return c ? { x: s.x + c.x * s.w, y: s.y + c.y * s.h, w: c.w * s.w, h: c.h * s.h } : s;
}
export function drawPhoto(g, img, s) {
  const c = cropOf(s);
  if (!c) return g.drawImage(img, s.x, s.y, s.w, s.h);
  const f = imageFrame(s), w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  g.drawImage(img, c.x * w, c.y * h, c.w * w, c.h * h, f.x, f.y, f.w, f.h);
}

// 図形の道具で描いた一画を見分けて、整えた形の点を返す。どれとも言えない時は null（描いたまま残す）。
// w は線の太さ、px は画面の1pxにあたる用紙の長さ。点は4以下の間隔で置き、角は同じ点を重ねて、曲線の補正で丸まらないようにする。
export function denseLine(corners) {
  return corners.flatMap(([a, b], i) => {
    const [c, d] = corners[i + 1] || [], n = c === undefined ? 0 : Math.ceil(Math.hypot(c - a, d - b) / 4);
    return [[a, b, 1], [a, b, 1], [a, b, 1], ...Array.from({ length: Math.max(0, n - 1) }, (_, j) => [a + (c - a) * (j + 1) / n, b + (d - b) * (j + 1) / n, 1])];
  });
}
const spanOf = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
const middle = (list) => [0, 1].map((k) => list.reduce((s, p) => s + p[k], 0) / list.length);
function evenly(pts, n) {
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + spanOf(pts[i - 1], pts[i]));
  const total = at.at(-1), out = [];
  for (let k = 0, i = 1; k < n; k++) {
    const want = total * k / (n - 1);
    while (i < pts.length - 1 && at[i] < want) i++;
    const t = Math.min(1, Math.max(0, (want - at[i - 1]) / (at[i] - at[i - 1] || 1)));
    out.push([0, 1].map((j) => pts[i - 1][j] + (pts[i][j] - pts[i - 1][j]) * t));
  }
  return out;
}
function offLine(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1],
    t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
const missOf = (pts, corners, closed) => Math.sqrt(pts.reduce((s, p) => {
  let near = Infinity;
  for (let i = closed ? 0 : 1; i < corners.length; i++) near = Math.min(near, offLine(p, corners.at(i - 1), corners[i]));
  return s + near * near;
}, 0) / pts.length);
// 両端から折れ目を探す。
function bends(pts, limit) {
  let worst = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = offLine(pts[i], pts[0], pts.at(-1));
    if (d > worst) { worst = d; at = i; }
  }
  if (worst < limit) return [pts[0], pts.at(-1)];
  return [...bends(pts.slice(0, at + 1), limit), ...bends(pts.slice(at), limit).slice(1)];
}
// 輪の点から、面積への効き目が小さい点を順に外し、n 個の角を残す。辺ごとに直線を当て直し、交わる所を角にする。
function polygon(ring, n) {
  const keep = ring.map((_, i) => i), area = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  while (keep.length > n) {
    let least = Infinity, at = 0;
    for (let i = 0; i < keep.length; i++) {
      const v = area(ring[keep.at(i - 1)], ring[keep[i]], ring[keep[(i + 1) % keep.length]]);
      if (v < least) { least = v; at = i; }
    }
    keep.splice(at, 1);
  }
  const lines = keep.map((from, i) => {
    let to = keep[(i + 1) % n];
    if (to <= from) to += ring.length;
    const cut = Math.floor((to - from) * 0.15), list = [];
    for (let k = from + cut; k <= to - cut; k++) list.push(ring[k % ring.length]);
    const [u, v] = middle(list);
    let a = 0, b = 0, c = 0;
    for (const [p, q] of list) { a += (p - u) ** 2; b += (p - u) * (q - v); c += (q - v) ** 2; }
    const turn = Math.atan2(2 * b, a - c) / 2;
    return [u, v, Math.cos(turn), Math.sin(turn)];
  });
  const corners = lines.map((l, i) => {
    const k = lines.at(i - 1), cross = k[2] * l[3] - k[3] * l[2];
    if (Math.abs(cross) < 0.15) return ring[keep[i]];
    const t = ((l[0] - k[0]) * l[3] - (l[1] - k[1]) * l[2]) / cross, p = [k[0] + t * k[2], k[1] + t * k[3]];
    return p;
  });
  return corners.every((p, i) => spanOf(p, ring[keep[i]]) < 0.3 * Math.max(spanOf(corners.at(i - 1), p), 1)) ? corners : keep.map((i) => ring[i]);
}
const degree = Math.PI / 180;
// 揺れや閉じ目のせいで増えた角を、本物の角と数えない。どの角も十分に曲がり、向かいの辺より極端に短い辺が無いこと。
function fullCorners(c) {
  const n = c.length;
  let around = 0;
  return c.every((p, i) => {
    const a = c.at(i - 1), b = c[(i + 1) % n], u = Math.atan2(p[1] - a[1], p[0] - a[0]), v = Math.atan2(b[1] - p[1], b[0] - p[0]);
    const turn = Math.atan2(Math.sin(v - u), Math.cos(v - u));
    around += turn;
    if (Math.abs(turn) < 32 * degree) return false;
    return n === 4 ? spanOf(p, b) > 0.28 * spanOf(c[(i + 2) % n], c[(i + 3) % n]) : spanOf(p, b) > 0.35 * spanOf(a, p);
  }) && Math.abs(Math.abs(around) - 2 * Math.PI) < 0.01; // 星のように2周する形は除く。
}
// 角度 a を、step ごとの向きに近ければそろえる。
function snapTurn(a, step, within) {
  const near = Math.round(a / step) * step;
  return Math.abs(a - near) < within ? near : a;
}
// 水平・垂直に近い辺を、ちょうどにそろえる。
function squareUp(corners, within = 8 * degree) {
  const out = corners.map((p) => [...p]);
  for (let i = 0; i < out.length; i++) {
    const p = out.at(i - 1), q = out[i], u = Math.abs(q[0] - p[0]), v = Math.abs(q[1] - p[1]);
    if (v < u * Math.tan(within)) p[1] = q[1] = (p[1] + q[1]) / 2;
    else if (u < v * Math.tan(within)) p[0] = q[0] = (p[0] + q[0]) / 2;
  }
  return out;
}
function tidyTriangle(c) {
  const out = squareUp(c);
  for (let i = 0; i < 3; i++) {
    const a = out[i], b = out[(i + 1) % 3], top = out[(i + 2) % 3], wide = b[0] - a[0];
    if (a[1] !== b[1]) continue;
    // 底辺が水平で頂点が真ん中に近ければ、二等辺に。高さも近ければ正三角形に。
    if (Math.abs(top[0] - (a[0] + b[0]) / 2) < 0.1 * Math.abs(wide)) {
      top[0] = (a[0] + b[0]) / 2;
      const high = top[1] - a[1], even = Math.abs(wide) * Math.sqrt(3) / 2;
      if (Math.abs(Math.abs(high) - even) < 0.1 * even) top[1] = a[1] + Math.sign(high) * even;
    }
    break;
  }
  return out;
}
function tidyFour(c) {
  const side = c.map((p, i) => { const q = c[(i + 1) % 4]; return { turn: Math.atan2(q[1] - p[1], q[0] - p[0]), long: spanOf(p, q) }; });
  const angle = side.map((s, i) => Math.abs(Math.atan2(Math.sin(side[(i + 1) % 4].turn - s.turn), Math.cos(side[(i + 1) % 4].turn - s.turn))) / degree);
  const [u, v] = middle(c);
  if (angle.every((a) => Math.abs(a - 90) < 19)) {
    let s = 0, k = 0;
    for (const { turn, long } of side) { s += long * Math.sin(4 * turn); k += long * Math.cos(4 * turn); }
    // 4辺の向きの平均。近ければ水平・垂直か、45度（ひし形に立てた正方形）にする。
    const lean = Math.atan2(s, k) / 4, first = lean + Math.round((side[0].turn - lean) / (Math.PI / 2)) * Math.PI / 2;
    const turn = snapTurn(snapTurn(first, Math.PI / 2, 12 * degree), Math.PI / 4, 6 * degree);
    let wide = (side[0].long + side[2].long) / 2, high = (side[1].long + side[3].long) / 2;
    if (Math.min(wide, high) > 0.88 * Math.max(wide, high)) wide = high = (wide + high) / 2;
    const way = Math.sign(Math.sin(side[1].turn - side[0].turn)) || 1, a = Math.cos(turn), b = Math.sin(turn);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([m, n]) => [u + m * wide / 2 * a - n * way * high / 2 * b, v + m * wide / 2 * b + n * way * high / 2 * a]);
  }
  const apart = (i) => Math.abs(180 - Math.abs(Math.atan2(Math.sin(side[i].turn - side[i + 2].turn), Math.cos(side[i].turn - side[i + 2].turn))) / degree);
  if (apart(0) < 13 && apart(1) < 13) {
    // 平行四辺形。辺の長さも近ければひし形とみなし、対角線が水平・垂直に近ければ立てる。
    const a = [(c[2][0] - c[0][0]) / 2, (c[2][1] - c[0][1]) / 2], b = [(c[3][0] - c[1][0]) / 2, (c[3][1] - c[1][1]) / 2];
    const long = side.map((s) => s.long), corners = [[u - a[0], v - a[1]], [u - b[0], v - b[1]], [u + a[0], v + a[1]], [u + b[0], v + b[1]]];
    if (Math.min(...long) > 0.78 * Math.max(...long)) {
      const p = Math.hypot(...a), q = Math.hypot(...b), turn = snapTurn(Math.atan2(a[1], a[0]), Math.PI / 2, 12 * degree);
      const way = Math.sign(a[0] * b[1] - a[1] * b[0]), m = [Math.cos(turn), Math.sin(turn)], n = [-way * m[1], way * m[0]];
      return [[u - p * m[0], v - p * m[1]], [u - q * n[0], v - q * n[1]], [u + p * m[0], v + p * m[1]], [u + q * n[0], v + q * n[1]]];
    }
    const flat = squareUp(corners);
    return [flat[0], flat[1], flat[2], [flat[0][0] + flat[2][0] - flat[1][0], flat[0][1] + flat[2][1] - flat[1][1]]];
  }
  return squareUp(c);
}
function tidyMany(c) {
  const [u, v] = middle(c), far = c.map((p) => Math.hypot(p[0] - u, p[1] - v)), r = far.reduce((a, b) => a + b) / c.length, n = c.length;
  const long = c.map((p, i) => spanOf(p, c[(i + 1) % n])), mean = long.reduce((a, b) => a + b) / n;
  if (!far.every((d) => Math.abs(d - r) < 0.16 * r) || !long.every((d) => Math.abs(d - mean) < 0.3 * mean)) return squareUp(c);
  const step = 2 * Math.PI / n, way = Math.sign(Math.sin(Math.atan2(c[1][1] - v, c[1][0] - u) - Math.atan2(c[0][1] - v, c[0][0] - u)));
  let s = 0, k = 0;
  for (const p of c) { const t = Math.atan2(p[1] - v, p[0] - u) * n; s += Math.sin(t); k += Math.cos(t); }
  // 頂点が真上、または辺が水平になる向きに近ければそろえる。
  const turn = -Math.PI / 2 + snapTurn(Math.atan2(s, k) / n + Math.PI / 2, step / 2, step / 6);
  return Array.from({ length: n }, (_, i) => [u + r * Math.cos(turn + way * i * step), v + r * Math.sin(turn + way * i * step)]);
}
function roundOf(ring) {
  let area = 0, u = 0, v = 0;
  const each = (fn) => ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; fn(p, q, p[0] * q[1] - q[0] * p[1]); });
  each((p, q, k) => { area += k / 2; u += (p[0] + q[0]) * k / 6; v += (p[1] + q[1]) * k / 6; });
  u /= area; v /= area;
  const moved = ring.map((p) => [p[0] - u, p[1] - v]);
  let a = 0, b = 0, c = 0;
  moved.forEach((p, i) => {
    const q = moved[(i + 1) % moved.length], k = p[0] * q[1] - q[0] * p[1];
    a += (p[0] ** 2 + p[0] * q[0] + q[0] ** 2) * k / 12;
    c += (p[1] ** 2 + p[1] * q[1] + q[1] ** 2) * k / 12;
    b += (p[0] * q[1] + 2 * p[0] * p[1] + 2 * q[0] * q[1] + q[0] * p[1]) * k / 24;
  });
  a /= area; b /= area; c /= area;
  const mid = (a + c) / 2, off = Math.hypot((a - c) / 2, b), turn = Math.atan2(2 * b, a - c) / 2;
  const p = 2 * Math.sqrt(Math.max(0, mid + off)), q = 2 * Math.sqrt(Math.max(0, mid - off));
  const m = Math.cos(turn), n = Math.sin(turn);
  const miss = Math.sqrt(moved.reduce((s, [d, e]) => {
    const f = d * m + e * n, g = e * m - d * n, k = Math.hypot(f / p, g / q);
    return s + ((k - 1) / (k || 1) * Math.hypot(f, g)) ** 2;
  }, 0) / ring.length);
  return { u, v, p, q, turn, miss, area: Math.abs(area) };
}
export function tidyShape(raw, w, px = 1) {
  return tidyCorners(raw, w, px) ?? tidyArc(raw, px);
}
// 角も輪も無い一画。片側にだけ曲がる物は、書き始めと終わりを通る円の弧にする。円から外れた物と、途中で1回だけ反対に曲がる物（S字）は、なめらかな1つの曲線にする。
function tidyArc(raw, px) {
  const pts = raw.filter((p, i) => !i || spanOf(p, raw[i - 1]) > 0);
  if (pts.length < 3) return null;
  const us = pts.map((p) => p[0]), vs = pts.map((p) => p[1]);
  const size = Math.hypot(Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs));
  if (size < 24 * px) return null;
  const line = evenly(pts, 160), a = line[0], b = line.at(-1), c = spanOf(a, b);
  if (c < 0.2 * size) return null;
  // 両端を結ぶ線から見た、ふくらみの向きと深さ。
  const m = [(b[0] - a[0]) / c, (b[1] - a[1]) / c], n = [-m[1], m[0]];
  const deep = line.map((p) => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]), far = Math.max(...deep) > -Math.min(...deep) ? Math.max(...deep) : Math.min(...deep);
  if (Math.abs(far) < 0.03 * size) return null;
  const snake = deep.some((d) => d * Math.sign(far) < -0.035 * size);
  // 端の向きは、5度までのずれなら水平・垂直にそろえる。形ごと書き始めを中心に回す。
  const lean = Math.atan2(m[1], m[0]), turn = snapTurn(lean, Math.PI / 2, 5 * degree) - lean, s = Math.sin(turn), k = Math.cos(turn);
  const level = (list) => list.map(([u, v]) => [a[0] + (u - a[0]) * k - (v - a[1]) * s, a[1] + (u - a[0]) * s + (v - a[1]) * k, 1]);
  const off = (list) => [Math.sqrt(list.reduce((t, d) => t + d * d, 0) / list.length), Math.max(...list.map(Math.abs))];
  let best = null;
  for (let i = -20; i <= 20 && !snake; i++) {
    const h = far * (1 + i / 80), r = (c * c / 4 + h * h) / (2 * h), u = a[0] + m[0] * c / 2 + n[0] * (h - r), v = a[1] + m[1] * c / 2 + n[1] * (h - r);
    const [mean, most] = off(line.map((p) => Math.hypot(p[0] - u, p[1] - v) - Math.abs(r)));
    if (!best || mean < best.mean) best = { mean, most, u, v, r, h };
  }
  if (best && best.mean < 0.022 * size && best.most < 0.06 * size) {
    const { u, v, r, h } = best, from = Math.atan2(a[1] - v, a[0] - u), half = Math.asin(Math.min(1, c / 2 / Math.abs(r)));
    const sweep = -Math.sign(h) * 2 * (Math.abs(h) > Math.abs(r) ? Math.PI - half : half), steps = Math.max(12, Math.ceil(Math.abs(r * sweep) / 3.9));
    return { kind: "arc", pts: level(Array.from({ length: steps + 1 }, (_, i) => [u + Math.abs(r) * Math.cos(from + sweep * i / steps), v + Math.abs(r) * Math.sin(from + sweep * i / steps)])) };
  }
  // 両端を止めた曲線を、描いた線にいちばん近づける。3次で足りなければ、「し」のように曲がり方が途中で変わる線のために5次で試す。
  for (const order of [3, 5]) {
    const curve = bentCurve(line, order, size, snake ? 0 : Math.sign(far));
    if (!curve) continue;
    const long = curve.reduce((s, p, i) => s + (i ? spanOf(curve[i - 1], p) : 0), 0);
    return { kind: "arc", pts: level(evenly(curve, Math.max(12, Math.ceil(long / 3.9) + 1))) };
  }
  return null;
}
// line は等間隔の160点。side は曲がってよい向き（0なら、途中で1回だけ反対に曲がってよい）。合わなければ null。
function bentCurve(line, order, size, side) {
  const a = line[0], b = line.at(-1), many = order - 1, choose = order === 3 ? [1, 3, 3, 1] : [1, 5, 10, 10, 5, 1];
  const parts = (t) => choose.map((n, i) => n * t ** i * (1 - t) ** (order - i));
  const at = (q, t) => { const f = parts(t); return [0, 1].map((j) => f[0] * a[j] + f[order] * b[j] + q.reduce((s, p, i) => s + f[i + 1] * p[j], 0)); };
  let times = line.map((_, i) => i / 159), q;
  for (let round = 0; round < 8; round++) {
    // 最小二乗。右の2列が、横と縦の答え。
    const m = Array.from({ length: many }, () => Array(many + 2).fill(0));
    line.forEach((p, k) => {
      const f = parts(times[k]);
      for (let i = 0; i < many; i++) {
        for (let j = 0; j < many; j++) m[i][j] += f[i + 1] * f[j + 1];
        for (const j of [0, 1]) m[i][many + j] += f[i + 1] * (p[j] - f[0] * a[j] - f[order] * b[j]);
      }
    });
    for (let i = 0; i < many; i++) for (let r = 0; r < many; r++) if (r !== i) {
      const k = m[r][i] / m[i][i];
      for (let j = i; j < many + 2; j++) m[r][j] -= k * m[i][j];
    }
    q = m.map((row, i) => [row[many] / row[i], row[many + 1] / row[i]]);
    if (!q.flat().every(Number.isFinite)) return null;
    const dense = Array.from({ length: 401 }, (_, i) => at(q, i / 400));
    let from = 0;
    times = line.map((p, i) => {
      if (!i) return 0;
      if (i === 159) return 1;
      let near = from;
      for (let j = from; j < Math.min(401, from + 40); j++) if (spanOf(dense[j], p) < spanOf(dense[near], p)) near = j;
      return (from = near) / 400;
    });
  }
  const curve = Array.from({ length: 81 }, (_, i) => at(q, i / 80)), miss = line.map((p, i) => spanOf(p, at(q, times[i])));
  if (!(Math.sqrt(miss.reduce((t, d) => t + d * d, 0) / 160) < 0.016 * size && Math.max(...miss) < 0.04 * size)) return null;
  // 2回以上反対に曲がる線（波）と、急に折れる線は、描いたまま残す。まっすぐな所の、10度までの小さな揺れは数えない。
  const runs = [];
  for (let i = 1; i < 80; i++) {
    const p = curve[i - 1], o = curve[i], e = curve[i + 1], d = (o[0] - p[0]) * (e[1] - o[1]) - (o[1] - p[1]) * (e[0] - o[0]);
    const bend = Math.atan2(d, (o[0] - p[0]) * (e[0] - o[0]) + (o[1] - p[1]) * (e[1] - o[1]));
    if (Math.abs(bend) > 16 * degree) return null;
    if (runs.length && runs.at(-1) * bend >= 0) runs[runs.length - 1] += bend;
    else runs.push(bend);
  }
  const lobes = runs.filter((v) => Math.abs(v) > 10 * degree), turns = lobes.filter((v, i) => i && v * lobes[i - 1] < 0).length;
  return lobes.reduce((t, v) => t + Math.abs(v), 0) < 20 * degree || turns > (side ? 0 : 1) ? null : curve;
}
function tidyCorners(raw, w, px) {
  const pts = raw.filter((p, i) => !i || spanOf(p, raw[i - 1]) > 0);
  if (pts.length < 3) return null;
  const us = pts.map((p) => p[0]), vs = pts.map((p) => p[1]);
  const size = Math.hypot(Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs));
  // 点や小さな印は直さない。
  if (size < 24 * px) return null;
  const line = evenly(pts, 160), a = line[0], b = line.at(-1);
  let long = 0;
  for (let i = 1; i < pts.length; i++) long += spanOf(pts[i - 1], pts[i]);
  const flat = (p, q) => {
    const turn = snapTurn(Math.atan2(q[1] - p[1], q[0] - p[0]), Math.PI / 2, 5 * degree), l = spanOf(p, q);
    return [p[0] + l * Math.cos(turn), p[1] + l * Math.sin(turn)];
  };
  if (long < 1.25 * spanOf(a, b) && line.every((p) => offLine(p, a, b) < 0.065 * size)) return { kind: "line", pts: [[a[0], a[1], 1], [...flat(a, b), 1]] };
  // 書き始めと終わりが近ければ輪とみなし、行き過ぎた端は外す。
  let best = Infinity, from = 0, to = 159;
  for (let i = 0; i < 32; i++) for (let j = 128; j < 160; j++) {
    const v = spanOf(line[i], line[j]) + 0.12 * long * (i + 159 - j) / 159;
    if (v < best) { best = v; from = i; to = j; }
  }
  if (spanOf(line[from], line[to]) < 0.27 * size && long > 1.7 * size) {
    const closed = evenly([...line.slice(from, to + 1), line[from]], 121).slice(0, 120), round = roundOf(closed), unit = Math.sqrt(round.area);
    if (round.area > 0.07 * size * size) {
      let pick = { kind: "round", cost: round.miss / unit + 0.004 };
      for (let n = 3; n <= 6; n++) {
        const corners = polygon(closed, n);
        if (n > 3 && !fullCorners(corners)) continue;
        const cost = missOf(closed, corners, true) / unit + [0, 0.005, 0.018, 0.021][n - 3];
        if (cost < pick.cost) pick = { kind: ["triangle", "box", "five", "six"][n - 3], corners, cost };
      }
      if (pick.cost < 0.08) {
        if (pick.kind !== "round") {
          const c = (pick.corners.length === 3 ? tidyTriangle : pick.corners.length === 4 ? tidyFour : tidyMany)(pick.corners);
          return { kind: pick.kind, pts: denseLine([...c, c[0]]) };
        }
        let { u, v, p, q, turn } = round;
        if (q > 0.84 * p) { p = q = Math.sqrt(p * q); turn = 0; }
        else turn = snapTurn(turn, Math.PI / 2, 12 * degree);
        const n = Math.max(24, Math.ceil(2 * Math.PI * p / 3.9)), m = Math.cos(turn), k = Math.sin(turn);
        return { kind: "round", pts: Array.from({ length: n + 1 }, (_, i) => {
          const t = (i % n) / n * 2 * Math.PI, d = p * Math.cos(t), e = q * Math.sin(t);
          return [u + d * m - e * k, v + d * k + e * m, 1];
        }) };
      }
    }
    return null;
  }
  const corners = bends(line, Math.max(5 * px, 0.045 * size));
  if (corners.length < 3 || corners.length > 7) return null;
  // 矢印。軸の先から羽を1本ずつ引いた形と、三角の頭を続けて引いた形。
  if (corners.length === 5 || corners.length === 6) {
    const [s, t] = corners, shaft = spanOf(s, t), turn = Math.atan2(t[1] - s[1], t[0] - s[0]);
    const side = (p) => { const d = p[0] - t[0], e = p[1] - t[1]; return [d * Math.cos(turn) + e * Math.sin(turn), e * Math.cos(turn) - d * Math.sin(turn)]; };
    for (const [m, n, back] of [[2, 4, 3], [2, 3, 4]]) {
      const f = side(corners[m]), g = side(corners[n]), wing = (Math.hypot(...f) + Math.hypot(...g)) / 2;
      if (f[1] * g[1] < 0 && f[0] < 0.15 * wing && g[0] < 0.15 * wing && wing < 0.7 * shaft && spanOf(corners[back], t) < 0.6 * wing) {
        const [c, d] = flat(s, t), way = Math.atan2(d - s[1], c - s[0]), len = Math.min(Math.max(wing, 3 * w), 0.6 * shaft);
        const tip = (k) => [c - len * Math.cos(way + k * 0.5), d - len * Math.sin(way + k * 0.5)];
        return { kind: "arrow", pts: denseLine([s, [c, d], tip(1), [c, d], tip(-1)]) };
      }
    }
  }
  // 折れ線。ゆるい弧や文字のような曲線は、描いたまま残す。
  if (missOf(line, corners, false) > 0.018 * size) return null;
  for (let i = 1; i < corners.length - 1; i++) {
    const p = Math.atan2(corners[i][1] - corners[i - 1][1], corners[i][0] - corners[i - 1][0]), q = Math.atan2(corners[i + 1][1] - corners[i][1], corners[i + 1][0] - corners[i][0]);
    const whole = Math.abs(Math.atan2(Math.sin(q - p), Math.cos(q - p)));
    if (whole < 25 * degree) return null;
    // 角のすぐ両側だけで見ても、ほぼ同じだけ曲がっていること。波や弧の山は、ここで曲がりが足りない。
    const at = line.indexOf(corners[i]), back = line.indexOf(corners[i - 1]), next = line.indexOf(corners[i + 1]);
    const near = Math.max(3, Math.round(Math.min(at - back, next - at) * 0.25)), l = line[at - near], r = line[at + near], c = corners[i];
    if (!l || !r) return null;
    const m = Math.atan2(c[1] - l[1], c[0] - l[0]), n = Math.atan2(r[1] - c[1], r[0] - c[0]);
    if (Math.abs(Math.atan2(Math.sin(n - m), Math.cos(n - m))) < 0.68 * whole) return null;
  }
  const out = corners.map((p) => [...p]);
  for (let i = 1; i < out.length; i++) {
    const p = out[i - 1], q = out[i], u = Math.abs(q[0] - p[0]), v = Math.abs(q[1] - p[1]);
    if (v < u * Math.tan(5 * degree)) q[1] = p[1];
    else if (u < v * Math.tan(5 * degree)) q[0] = p[0];
  }
  return { kind: "bend", pts: denseLine(out) };
}
