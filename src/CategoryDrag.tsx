import type {ReactNode} from 'react'
import {closestCenter,DndContext,KeyboardSensor,PointerSensor,useSensor,useSensors,type Modifier} from '@dnd-kit/core'
import {arrayMove,SortableContext,sortableKeyboardCoordinates,useSortable,verticalListSortingStrategy} from '@dnd-kit/sortable'
import {CSS} from '@dnd-kit/utilities'
import {GripVertical} from 'lucide-react'

const vertical:Modifier=({transform})=>({...transform,x:0})

export function CategoryDragList({ids,change,children}:{ids:string[];change:(next:string[])=>void;children:ReactNode}){
 const sensors=useSensors(
  useSensor(PointerSensor,{activationConstraint:{distance:5}}),
  useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates})
 )
 const pos=(id:string|number)=>ids.indexOf(String(id))+1
 return <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[vertical]}
  accessibility={{
   screenReaderInstructions:{draggable:'Pressione espaço para mover a categoria, use as setas e pressione espaço para soltar ou Esc para cancelar.'},
   announcements:{
    onDragStart:({active})=>'Movendo categoria da posição '+pos(active.id),
    onDragOver:({over})=>over?'Posição '+pos(over.id)+' de '+ids.length:'Fora da lista',
    onDragEnd:({over})=>over?'Categoria na posição '+pos(over.id)+'. Salve para aplicar.':'Movimento cancelado',
    onDragCancel:()=>'Movimento cancelado'
   }
  }}
  onDragEnd={({active,over})=>{
   if(!over||active.id===over.id)return
   const from=ids.indexOf(String(active.id)),to=ids.indexOf(String(over.id))
   if(from>=0&&to>=0)change(arrayMove(ids,from,to))
  }}>
  <SortableContext items={ids} strategy={verticalListSortingStrategy}>{children}</SortableContext>
 </DndContext>
}

export function CategoryDragRow({id,name,disabled,children}:{id:string;name:string;disabled:boolean;children:ReactNode}){
 const {attributes,listeners,setNodeRef,setActivatorNodeRef,transform,transition,isDragging}=useSortable({id,disabled})
 return <div ref={setNodeRef} className="category-row" style={{
  display:'flex',alignItems:'center',flexWrap:'wrap',gap:8,position:'relative',
  transform:CSS.Translate.toString(transform),transition,
  ...(isDragging?{zIndex:5,background:'var(--panel, Canvas)',borderRadius:12,boxShadow:'0 6px 22px #0003',outline:'2px solid var(--accent, currentColor)'}:{})
 }}>
  <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
   disabled={disabled} aria-label={'Arrastar '+name} title="Arrastar categoria"
   style={{touchAction:'none',userSelect:'none',cursor:isDragging?'grabbing':'grab',display:'grid',placeItems:'center',width:44,height:44,borderRadius:10,border:'1px solid var(--line)',background:'#8881',color:'inherit'}}>
   <GripVertical size={21}/>
  </button>
  {children}
 </div>
}
