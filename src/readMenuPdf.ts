import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist/legacy/build/pdf.mjs'
import pdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import workerPath from 'tesseract.js/dist/worker.min.js?url'
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import {parseList} from './pdfList'

GlobalWorkerOptions.workerSrc=pdfWorker

export async function readMenuPdf(file:File,known:string[],progress:(message:string)=>void){
 if(file.size>20*1024*1024)throw Error('Escolha um PDF de até 20 MB.')
 const task=getDocument({data:await file.arrayBuffer(),isEvalSupported:false})
 let ocr:import('tesseract.js').Worker|undefined
 const pages:string[]=[]
 const missed:number[]=[]
 try{
  const pdf=await task.promise
  if(pdf.numPages>20)throw Error('Divida o PDF em arquivos de até 20 páginas.')
  for(let i=1;i<=pdf.numPages;i++){
   progress('Lendo PDF · página '+i+' de '+pdf.numPages)
   const page=await pdf.getPage(i)
   try{
    const view=page.getViewport({scale:1})
    const content=await page.getTextContent()
    const fragments=content.items.flatMap(t=>{
     if(!('str' in t)||!t.str.trim())return []
     const [x,y]=view.convertToViewportPoint(t.transform[4],t.transform[5])
     return [{x,y,w:t.width,h:t.height,s:t.str.trim()}]
    }).sort((a,b)=>a.y-b.y)
    const lines:typeof fragments[]=[]
    for(const f of fragments){
     const line=lines.at(-1)
     if(line&&Math.abs(line[0].y-f.y)<=Math.max(2,f.h*.3))line.push(f)
     else lines.push([f])
    }
    let text=lines.map(line=>line.sort((a,b)=>a.x-b.x).map((f,j)=>{
     const prev=line[j-1]
     return (prev&&f.x-prev.x-prev.w>Math.max(14,f.h*1.5)?'\t':j?' ':'')+f.s
    }).join('')).join('\n')
    if(!/\d/.test(text)||!/\p{L}{2}/u.test(text)||(!parseList(text,known).length&&fragments.length<10)){
     progress('Reconhecendo imagem · página '+i+' de '+pdf.numPages)
     if(!ocr){
      const {createWorker}=await import('tesseract.js')
      const start=(langPath?:string)=>createWorker('por',1,{workerPath,corePath,workerBlobURL:false,langPath})
      ocr=await start().catch(()=>start('https://tessdata.projectnaptha.com/4.0.0'))
     }
     const viewport=page.getViewport({scale:Math.min(3,2200/Math.max(view.width,view.height))})
     const canvas=document.createElement('canvas')
     canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
     try{
      await page.render({canvas,viewport}).promise
      text=(await ocr.recognize(canvas)).data.text
     }finally{canvas.width=canvas.height=0}
    }
    if(!parseList(text,known).length)missed.push(i)
    pages.push(text)
   }finally{page.cleanup()}
  }
  const text=pages.join('\n')
  return {text,entries:parseList(text,known),missed}
 }finally{
  await Promise.allSettled([ocr?.terminate(),task.destroy()])
 }
}
