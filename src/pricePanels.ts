type Box={x:number;y:number;w:number;h:number}
export function panels(data:Uint8ClampedArray,w:number,h:number){
 const mask=new Uint8Array(w*h),queue=new Int32Array(w*h)
 for(let k=0;k<mask.length;k++){
  const r=data[4*k],g=data[4*k+1],b=data[4*k+2]
  mask[k]=(r+g+b)<195?1:Math.max(r,g,b)-Math.min(r,g,b)>95?2:0
 }
 const prices:Box[]=[],titles:Box[]=[]
 for(let k=0;k<mask.length;k++){
  const color=mask[k];if(!color)continue
  let n=1,left=w,right=0,top=h,bottom=0
  queue[0]=k;mask[k]=0
  for(let j=0;j<n;j++){
   const i=queue[j],x=i%w,y=Math.floor(i/w)
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
   for(const t of [i-1,i+1,i-w,i+w]){
    if(mask[t]===color&&Math.abs(t%w-x)<=1){mask[t]=0;queue[n++]=t}
   }
  }
  const box={x:left,y:top,w:right-left+1,h:bottom-top+1}
  if(n<box.w*box.h*.39||box.h<h*.008||box.h>h*.102)continue
  if(color===1&&box.w>w*.068&&box.w<w*.34&&box.w>box.h*2.7&&box.w<box.h*8)prices.push(box)
  else if(box.w>w*.25&&box.w>box.h*4)titles.push(box)
 }
 return {prices,titles}
}
export function buildSheets(data:Uint8ClampedArray,w:number,h:number){
 const {prices,titles}=panels(data,w,h)
 if(prices.length<5||prices.length>160)return null
 const rows=prices.map(p=>{
  const mid=p.y+p.h/2
  const title=titles.filter(b=>b.x<p.x&&b.x+b.w>p.x+p.w*.45&&b.y+b.h*.8<mid&&b.w<w*.76).pop()
  const side=titles.find(b=>b.x+b.w<p.x&&mid>b.y&&mid<b.y+b.h&&b.y>(title?.y??0))
  const header=side||title
  if(!header)return null
  const start=side?side.x+side.w:header.x
  const x=Math.round(start+header.w*.06)
  if(p.x-x<p.w*.8)return null
  const hist:number[]=[]
  for(let y=p.y-p.h;y<p.y+2*p.h;y++){
   let ink=0
   for(let u=x;u<x+(p.x-x)*.45;u++){
    const k=(y*w+u)*4
    if(data[k]+data[k+1]+data[k+2]<390)ink++
   }
   hist.push(ink)
  }
  const peak=Math.max(...hist),runs:number[][]=[]
  for(let j=0;j<hist.length;j++)if(hist[j]>peak*.18){
   const r=runs[runs.length-1]
   if(!r||j>r[1]+3)runs.push([j,j]);else r[1]=j
  }
  const dist=(r:number[])=>Math.abs((r[0]+r[1])/2-p.h*1.5)
  const line=runs.filter(r=>r[1]-r[0]>p.h*.24).sort((a,b)=>dist(a)-dist(b))[0]
  const y=line?Math.round(p.y-p.h+(line[0]+line[1])/2-p.h*.46):p.y
  return {header,p,name:{x,y,w:p.x-x-Math.round(p.w*.045),h:Math.round(p.h*.92)}}
 }).filter((r):r is NonNullable<typeof r>=>!!r)
 if(rows.length<5||rows.length<prices.length*.85)return null
 const headers=[...new Set(rows.map(r=>r.header))]
 const sheet=(boxes:Box[],kind:string)=>{
  const step=kind==='header'?108:76
  const width=Math.ceil(Math.max(...boxes.map(b=>b.w))+50),height=step*boxes.length
  if(width*height>13500000)throw Error('sheet too large')
  const pixels=new Uint8ClampedArray(width*height).fill(255)
  boxes.forEach((b,index)=>{
   const title=kind==='header',price=kind==='price'
   const left=Math.round(b.w*(title ? .18 : price ? .08 : 0)),right=Math.round(b.w*(price ? .92 : title ? .957 : 1))
   const top=Math.round(b.h*(title ? .25 : price ? .1 : 0)),bottom=Math.round(b.h*(title ? .82 : price ? .9 : 1))
   const scale=Math.min(1,(step-12)/(bottom-top))
   const start=Math.round((index+.5)*step-(bottom-top)*scale/2)
   let end=right
   for(let x=right-1;x>=left;x--){
    let ink=0
    for(let y=top;y<bottom;y++){
     const k=((y+b.y)*w+b.x+x)*4
     if((title||price)?Math.min(data[k],data[k+1],data[k+2])>149:data[k]+data[k+1]+data[k+2]<389)ink++
    }
    if(!price&&!title&&x===end-1&&ink<b.h*.22){end--;continue}
    for(let y=top;y<bottom;y++){
     const k=((y+b.y)*w+b.x+x)*4
     const dark=title||price?Math.min(data[k],data[k+1],data[k+2])>149:data[k]+data[k+1]+data[k+2]<389
     if(dark)pixels[(start+Math.floor((y-top)*scale))*width+24+Math.floor((x-left)*scale)]=0
    }
   }
  })
  return {width,height,step,pixels}
 }
 return {headers,rows,sheets:[sheet(headers,'header'),sheet(rows.map(r=>r.name),'name'),sheet(rows.map(r=>r.p),'price')]}
}