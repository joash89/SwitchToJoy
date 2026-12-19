// QR Code Model 2, version 4-L, byte mode, mask 0.
function multiply(a,b) {
  let r=0;
  for(let i=7;i>=0;i--){r=(r<<1)^((r>>>7)*0x11d);r^=((b>>>i)&1)*a}
  return r;
}
function qrMatrix(text){
  const bytes=new TextEncoder().encode(text);
  if(bytes.length>78) throw Error('QR URL exceeds 78 bytes');
  const bits=[];
  const put=(v,n)=>{for(let i=n-1;i>=0;i--) bits.push((v>>>i)&1)};
  put(4,4);put(bytes.length,8);for(const b of bytes)put(b,8);
  put(0,Math.min(4,640-bits.length));while(bits.length%8)bits.push(0);
  const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>(a<<1)|b,0));
  for(let i=0;data.length<80;i++)data.push(i%2?0x11:0xec);
  let gen=[1], root=1;
  for(let i=0;i<20;i++){const next=Array(gen.length+1).fill(0);for(let j=0;j<gen.length;j++){next[j]^=gen[j];next[j+1]^=multiply(gen[j],root)}gen=next;root=multiply(root,2)}
  const rem=Array(20).fill(0);
  for(const b of data){const f=b^rem.shift();rem.push(0);for(let j=0;j<20;j++)rem[j]^=multiply(gen[j+1],f)}
  const all=[...data,...rem].flatMap(b=>Array.from({length:8},(_,i)=>(b>>>(7-i))&1));
  const n=33,m=Array.from({length:n},()=>Array(n).fill(false)),fixed=Array.from({length:n},()=>Array(n).fill(false));
  const set=(x,y,v)=>{if(x>=0&&y>=0&&x<n&&y<n){m[y][x]=!!v;fixed[y][x]=true}};
  for(let i=0;i<n;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
  for(const [cx,cy] of [[3,3],[29,3],[3,29]])for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy));set(cx+dx,cy+dy,d!==2&&d!==4)}
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(26+dx,26+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);
  const fmt=0x77c4, bit=i=>(fmt>>>i)&1;
  for(let i=0;i<=5;i++)set(8,i,bit(i));
  set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));
  for(let i=9;i<15;i++)set(14-i,8,bit(i));
  for(let i=0;i<8;i++)set(n-1-i,8,bit(i));
  for(let i=8;i<15;i++)set(8,n-15+i,bit(i));
  set(8,n-8,true);
  let k=0;
  for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let v=0;v<n;v++){const y=((right+1)&2)===0?n-1-v:v;for(let j=0;j<2;j++){const x=right-j;if(!fixed[y][x])m[y][x]=!!((all[k++]||0)^((x+y)%2===0?1:0))}}}
  return m;
}
function qrSvg(text){const m=qrMatrix(text);let d='';for(let y=0;y<33;y++)for(let x=0;x<33;x++)if(m[y][x])d+=`M${x+4} ${y+4}h1v1h-1z`;return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 41 41" shape-rendering="crispEdges"><path fill="white" d="M0 0h41v41H0z"/><path fill="black" d="${d}"/></svg>`}
export {qrSvg,qrMatrix};
