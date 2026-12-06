(() => {
"use strict";
const $=id=>document.getElementById(id),M=window.SpriteMap;
const S={filename:"",mimeType:"image/png",dataUrl:"",width:0,height:0,pixels:null,labels:null,groups:[],selectedId:null,tool:"paint",brush:1,grid:true,scale:8,painting:false,atlasMeta:null,atlasQueue:[],dirty:false,storageName:null};
let atlasOffset=0,atlasTotal=0,atlasTerm="",atlasBusy=false;
const ATLAS_QUEUE_KEY="sprite-studio.atlas-queue";
const COLORS=["#55c7a6","#f0a35e","#79a8f5","#d08bea","#e77f91","#d1bf62","#62c7d9","#a5c879","#e29dce","#a3aab8"];
const group=()=>S.groups.find(g=>g.id===S.selectedId)||null,byIndex=i=>S.groups.find(g=>g.index===i);
const slug=s=>String(s||"sprite").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9_-]+/g,"-").replace(/^-+|-+$/g,"").slice(0,48)||"sprite";
const status=t=>$("statusText").textContent=t;
function currentMap(){return{format:"sprite-map",version:1,sprite:{width:S.width,height:S.height,filename:S.filename,mimeType:S.mimeType,dataUrl:S.dataUrl,atlas:S.atlasMeta?{...S.atlasMeta}:null},labelMap:{encoding:"uint16-row-major",data:Array.from(S.labels)},groups:S.groups.map(g=>({...g,pivot:g.pivot?{x:g.pivot.x,y:g.pivot.y}:null}))};}
function fit(){
 if(!S.pixels)return;const stage=$("dropZone"),w=Math.max(120,stage.clientWidth-90),h=Math.max(120,stage.clientHeight-90);
 S.scale=Math.max(1,Math.min(24,Math.floor(Math.min(w/S.width,h/S.height))));
 const c=$("spriteCanvas");c.width=S.width;c.height=S.height;c.style.width=S.width*S.scale+"px";c.style.height=S.height*S.scale+"px";$("zoomLabel").textContent=S.scale+"×";draw();
}
function draw(){
 if(!S.pixels)return;const c=$("spriteCanvas"),ctx=c.getContext("2d");ctx.imageSmoothingEnabled=false;
 const pixels=new ImageData(new Uint8ClampedArray(S.pixels),S.width,S.height);
 for(let i=0;i<S.labels.length;i++){const g=byIndex(S.labels[i]);if(g&&g.visible===false)pixels.data[i*4+3]=0;}
 ctx.putImageData(pixels,0,0);
 for(let i=0;i<S.labels.length;i++){const g=byIndex(S.labels[i]);if(!g||g.visible===false)continue;ctx.fillStyle=g.color||"#55c7a6";ctx.globalAlpha=g.id===S.selectedId?.55:.2;ctx.fillRect(i%S.width,Math.floor(i/S.width),1,1);}
 ctx.globalAlpha=1;
 if(S.grid&&S.scale>=5&&S.width*S.height<250000){ctx.beginPath();ctx.strokeStyle="rgba(0,0,0,.28)";ctx.lineWidth=.035;for(let x=1;x<S.width;x++){ctx.moveTo(x,0);ctx.lineTo(x,S.height);}for(let y=1;y<S.height;y++){ctx.moveTo(0,y);ctx.lineTo(S.width,y);}ctx.stroke();}
 const g=group();if(g?.pivot){ctx.strokeStyle="#fff";ctx.lineWidth=.12;ctx.beginPath();ctx.moveTo(g.pivot.x-1,g.pivot.y);ctx.lineTo(g.pivot.x+1,g.pivot.y);ctx.moveTo(g.pivot.x,g.pivot.y-1);ctx.lineTo(g.pivot.x,g.pivot.y+1);ctx.stroke();}
 preview();
}
function preview(){
 const c=$("previewCanvas"),ctx=c.getContext("2d");if(!S.pixels){ctx.clearRect(0,0,c.width,c.height);return;}
 const g=group(),locals={};
 if(g)locals[g.id]={pivot:g.pivot||{x:S.width/2,y:S.height/2},rotation:Number($("rotation").value),translate:{x:Number($("offsetX").value||0),y:Number($("offsetY").value||0)}};
 const composed=M.composeHierarchy(currentMap(),S.pixels,locals);
 const canvas=composed.width?composed:{width:S.width,height:S.height,originX:0,originY:0,data:new Uint8Array(S.width*S.height*4),drawOrder:[]};
 const bgData=new Uint8Array(canvas.width*canvas.height*4);
 for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
  const gx=canvas.originX+x,gy=canvas.originY+y;
  if(gx<0||gy<0||gx>=S.width||gy>=S.height)continue;
  const i=gy*S.width+gx;if(S.labels[i]!==0)continue;
  bgData.set(S.pixels.subarray(i*4,i*4+4),(y*canvas.width+x)*4);
 }
 const composite=M.compose([
  {width:canvas.width,height:canvas.height,data:bgData,zIndex:-10000,visible:true},
  {...canvas,zIndex:0,visible:true}
 ],canvas.width,canvas.height);
 c.width=canvas.width;c.height=canvas.height;ctx.imageSmoothingEnabled=false;
 ctx.putImageData(new ImageData(new Uint8ClampedArray(composite),canvas.width,canvas.height),0,0);
 if(g){$("rotationValue").textContent=$("rotation").value+"°";$("pivotValue").textContent=g.pivot?g.pivot.x+", "+g.pivot.y:"não definido";}
}
function count(g){let n=0;for(const i of S.labels)if(i===g.index)n++;return n;}
function updateProps(){
 const g=group();$("noSelection").hidden=!!g;$("groupProperties").hidden=!g;if(!g)return;
 $("groupName").value=g.name;$("groupColor").value=g.color||"#55c7a6";$("pixelCount").textContent=count(g);$("pivotValue").textContent=g.pivot?g.pivot.x+", "+g.pivot.y:"não definido";
 const select=$("groupParent");select.innerHTML='<option value="">Nenhuma</option>';
 for(const p of S.groups)if(p.id!==g.id){const o=document.createElement("option");o.value=p.id;o.textContent=p.name;select.append(o);}
 select.value=g.parentId||"";
}
function renderGroups(){
 const list=$("groupList");list.innerHTML="";$("groupCount").textContent=S.groups.length;
 if(!S.groups.length){const d=document.createElement("div");d.className="group-empty";d.textContent="Crie um grupo e pinte seus pixels.";list.append(d);}
 for(const g of [...S.groups].sort((a,b)=>(b.zIndex||0)-(a.zIndex||0))){
  const row=document.createElement("div");row.className="group-row"+(g.id===S.selectedId?" selected":"");
  const choose=document.createElement("button");choose.className="group-select";const sw=document.createElement("span");sw.className="group-swatch";sw.style.background=g.color;
  const n=document.createElement("span");n.className="group-name";n.textContent=g.name;choose.append(sw,n);choose.onclick=()=>select(g.id);
  const vis=document.createElement("button");vis.className="group-mini"+(g.visible===false?" off":"");vis.textContent=g.visible===false?"○":"◉";vis.title="Mostrar/ocultar";vis.onclick=()=>{recordAction("Mostrar/ocultar grupo",()=>{g.visible=g.visible===false;});markDirty();renderGroups();draw();};
  const lock=document.createElement("button");lock.className="group-mini"+(g.locked?" off":"");lock.textContent=g.locked?"▣":"□";lock.title="Bloquear edição";lock.onclick=()=>{recordAction("Bloquear grupo",()=>{g.locked=!g.locked;});markDirty();renderGroups();};
  row.append(choose,vis,lock);list.append(row);
 }
 updateProps();
}
function select(id){S.selectedId=id;renderGroups();draw();status("Grupo: "+(group()?.name||""));}
function addGroup(){recordAction("Criar grupo",createGroup);}
function createGroup(){
  if(!S.pixels){status("Abra uma imagem antes de criar grupos.");return;}
  const used=new Set(S.groups.map(g=>g.index));let index=1;while(used.has(index)&&index<=65535)index++;if(index>65535){status("Limite de grupos atingido.");return;}
  const g={id:crypto.randomUUID?crypto.randomUUID():"g-"+Date.now()+"-"+index,name:"Grupo "+index,index,parentId:null,pivot:{x:Math.floor(S.width/2),y:Math.floor(S.height/2)},zIndex:S.groups.length,visible:true,locked:false,color:COLORS[(index-1)%COLORS.length]};
  S.groups.push(g);markDirty();select(g.id);tool("paint");status("Grupo criado. Pinte os pixels do sprite.");
}
function deleteGroup(){recordAction("Excluir grupo",removeGroup);}
function removeGroup(){
  const g=group();if(!g)return;if(S.groups.some(x=>x.parentId===g.id)){status("Antes de excluir, remova os grupos filhos.");return;}
  for(let i=0;i<S.labels.length;i++)if(S.labels[i]===g.index)S.labels[i]=0;
  S.groups=S.groups.filter(x=>x.id!==g.id);S.selectedId=S.groups[0]?.id||null;markDirty();renderGroups();draw();status("Grupo excluído.");
}
function tool(t){S.tool=t;document.querySelectorAll(".tool-button").forEach(b=>b.classList.toggle("active",b.dataset.tool===t));}
function paint(x,y,erase=false){
  const g=group();if(!erase&&(!g||g.locked))return;const size=S.brush,start=-Math.floor((size-1)/2);
  for(let yy=start;yy<start+size;yy++)for(let xx=start;xx<start+size;xx++){const px=x+xx,py=y+yy;if(px<0||py<0||px>=S.width||py>=S.height)continue;S.labels[py*S.width+px]=erase?0:g.index;}
  markDirty();
}
function bucket(x,y){
 const g=group();if(!g||g.locked)return;const start=y*S.width+x,p=start*4,t=[...S.pixels.subarray(p,p+4)];if(t[3]===0)return;
 const match=i=>{const q=i*4;return S.pixels[q]===t[0]&&S.pixels[q+1]===t[1]&&S.pixels[q+2]===t[2]&&S.pixels[q+3]===t[3];};
 const seen=new Uint8Array(S.width*S.height),stack=[start];let n=0;
 while(stack.length){const i=stack.pop();if(i<0||i>=seen.length||seen[i]||!match(i))continue;seen[i]=1;S.labels[i]=g.index;n++;const px=i%S.width,py=Math.floor(i/S.width);if(px)stack.push(i-1);if(px<S.width-1)stack.push(i+1);if(py)stack.push(i-S.width);if(py<S.height-1)stack.push(i+S.width);}
  if(n)markDirty();
  status(n+" pixels marcados.");
}
function pos(e){const r=$("spriteCanvas").getBoundingClientRect();return{x:Math.floor((e.clientX-r.left)*S.width/r.width),y:Math.floor((e.clientY-r.top)*S.height/r.height)};}
function down(e){
 if(!S.pixels)return;const p=pos(e);if(p.x<0||p.y<0||p.x>=S.width||p.y>=S.height)return;$("spriteCanvas").setPointerCapture(e.pointerId);
 if(S.tool==="pivot"){const g=group();if(!g)return;recordAction("Definir pivô",()=>{g.pivot=p;});markDirty();updateProps();draw();status("Pivô definido: "+p.x+", "+p.y);return;}
 if(S.tool==="bucket"){recordAction("Balde",()=>bucket(p.x,p.y));renderGroups();draw();return;}
 if(S.tool==="paint"&&!group()){status("Crie ou selecione um grupo antes de pintar.");return;}
 if(S.tool==="paint"&&group().locked){status("Grupo bloqueado.");return;}
 S.painting=true;undoHistory.begin(S,S.tool==="erase"?"Borracha":"Pincelada");paint(p.x,p.y,S.tool==="erase");draw();
}
function move(e){if(!S.pixels)return;const p=pos(e);$("pixelPosition").textContent="x: "+p.x+"  y: "+p.y;if(S.painting){paint(p.x,p.y,S.tool==="erase");draw();}}
function up(){if(S.painting){S.painting=false;finishAction();renderGroups();draw();}}
const DRAFT_DB="sprite-studio-drafts",DRAFT_STORE="drafts",DRAFT_KEY="current";
function openDraftDb(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DRAFT_DB,1);req.onupgradeneeded=()=>req.result.createObjectStore(DRAFT_STORE);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function draftTx(mode,op){const db=await openDraftDb();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(DRAFT_STORE,mode);const req=op(tx.objectStore(DRAFT_STORE));tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}}
const draftStore={write:record=>draftTx("readwrite",st=>st.put(record,DRAFT_KEY)),remove:()=>draftTx("readwrite",st=>st.delete(DRAFT_KEY))};
let drafts=null;
let undoHistory=null;
function finishAction(){const r=undoHistory.commit(S);if(r==="too-large")status("Ação grande demais para o histórico; o histórico anterior foi limpo.");}
function recordAction(label,fn){const owned=undoHistory.begin(S,label);try{return fn();}finally{if(owned)finishAction();}}
function updateHistoryButtons(){const u=$("undoButton"),r=$("redoButton");if(u)u.disabled=!undoHistory.canUndo();if(r)r.disabled=!undoHistory.canRedo();}
function afterHistory(msg){markDirty();renderGroups();draw();updateProps();status(msg);}
function undo(){if(S.painting)return;const label=undoHistory.undo(S);if(!label){status("Nada para desfazer.");return;}afterHistory("Desfeito: "+label);}
function redo(){if(S.painting)return;const label=undoHistory.redo(S);if(!label){status("Nada para refazer.");return;}afterHistory("Refeito: "+label);}
function markDirty(){S.dirty=true;if(drafts)drafts.markDirty();}
async function offerDraft(){
  let record=null;
  try{record=await draftTx("readonly",st=>st.get(DRAFT_KEY));}catch(e){return;}
  if(!record||!record.map)return;
  const when=new Date(record.savedAt).toLocaleString("pt-BR");
  if(confirm("Há um rascunho não salvo de "+when+". OK: restaurar. Cancelar: descartá-lo.")){
    try{loadMap(record.map,record.storageName,true);}catch(e){status("Rascunho inválido: "+e.message);}
  }else{drafts.clear();status("Rascunho descartado.");}
}
function confirmImageReplace(file){
  if(S.dirty&&!confirm("Há alterações não salvas. Descartar e abrir outra imagem?"))return;
  openImage(file);
}
function pickImage(e){
  const file=e.target.files[0];e.target.value="";
  if(file)confirmImageReplace(file);
}
function openImage(file,atlasMeta=null){
  if(!file)return;const r=new FileReader();r.onload=()=>{const img=new Image();img.onload=()=>{
   if(img.width>2048||img.height>2048){status("Limite da primeira versão: 2048×2048.");return;}
   const c=document.createElement("canvas");c.width=img.width;c.height=img.height;const x=c.getContext("2d",{willReadFrequently:true});x.imageSmoothingEnabled=false;x.drawImage(img,0,0);
   S.filename=file.name;S.mimeType=file.type||"image/png";S.dataUrl=r.result;S.width=img.width;S.height=img.height;S.pixels=new Uint8ClampedArray(x.getImageData(0,0,img.width,img.height).data);S.labels=new Uint16Array(img.width*img.height);S.groups=[];S.selectedId=null;S.atlasMeta=atlasMeta?{...atlasMeta}:null;S.dirty=false;S.storageName=null;drafts.clear();undoHistory.reset();
   $("projectName").value=atlasMeta?slug("atlas-"+atlasMeta.rowIndex+"-"+atlasMeta.caption):slug(file.name.replace(/\.[^.]+$/,""));$("emptyState").hidden=true;$("canvasWrap").hidden=false;$("documentInfo").hidden=true;$("documentMeta").hidden=false;
   $("documentMeta").textContent=atlasMeta?atlasMeta.caption+" · "+img.width+"×"+img.height+" · Pixel Atlas #"+atlasMeta.rowIndex:file.name+" · "+img.width+"×"+img.height;$("canvasTitle").textContent=atlasMeta?atlasMeta.caption:file.name;renderGroups();fit();status(atlasMeta?"Sprite do Pixel Atlas carregado. Marque os grupos sobre os 16×16 pixels.":"Imagem carregada. Crie um grupo.");
  };img.onerror=()=>status("Não foi possível abrir a imagem.");img.src=r.result;};r.readAsDataURL(file);
}
function loadMap(data,storageName=null,fromDraft=false){
 const m=M.importMap(data),im=new Image();im.onload=()=>{
  if(im.width!==m.sprite.width||im.height!==m.sprite.height){status("Imagem e dimensões do mapa não correspondem.");return;}
  const c=document.createElement("canvas");c.width=im.width;c.height=im.height;const x=c.getContext("2d",{willReadFrequently:true});x.drawImage(im,0,0);
  S.width=im.width;S.height=im.height;S.pixels=new Uint8ClampedArray(x.getImageData(0,0,im.width,im.height).data);S.labels=Uint16Array.from(m.labelMap.data);S.groups=m.groups.map(g=>({...g}));S.selectedId=S.groups[0]?.id||null;
  S.filename=m.sprite.filename||"sprite.png";S.mimeType=m.sprite.mimeType||"image/png";S.dataUrl=m.sprite.dataUrl;S.atlasMeta=m.sprite.atlas||null;if(fromDraft){S.dirty=true;drafts.adoptRestored();}else{S.dirty=false;drafts.clear();}S.storageName=storageName;$("projectName").value=storageName||slug(S.filename.replace(/\.[^.]+$/,""));$("canvasTitle").textContent=S.atlasMeta?.caption||S.filename;
  $("emptyState").hidden=true;$("canvasWrap").hidden=false;$("documentInfo").hidden=true;$("documentMeta").hidden=false;$("documentMeta").textContent=(S.atlasMeta?S.atlasMeta.caption+" · Pixel Atlas #"+S.atlasMeta.rowIndex+" · ":"")+S.width+"×"+S.height+" · "+S.groups.length+" grupos";
  undoHistory.reset();renderGroups();fit();status(fromDraft?"Rascunho recuperado.":"Mapa carregado.");
 };im.onerror=()=>status("Imagem embutida no mapa não pôde ser aberta.");im.src=m.sprite.dataUrl;
}
function download(){
 if(!S.pixels){status("Abra uma imagem primeiro.");return;}const data=M.exportMap(currentMap()),blob=new Blob([data],{type:"application/json"}),a=document.createElement("a");
 a.href=URL.createObjectURL(blob);a.download=slug($("projectName").value)+".sprite-map.json";a.click();URL.revokeObjectURL(a.href);
}
async function postProject(name,overwrite){
  return fetch("/api/projects/"+name+(overwrite?"?overwrite=1":""),{method:"POST",headers:{"Content-Type":"application/json"},body:M.exportMap(currentMap())});
}
async function save(){
  if(!S.pixels){status("Abra uma imagem primeiro.");return;}
  const name=slug($("projectName").value);$("projectName").value=name;
  $("saveButton").disabled=true;status("Salvando no Cloud Shell…");
  try{
    // Cada envio registra a revisao do snapshot que esta sendo enviado.
    const send=overwrite=>{const token=drafts.beginSave();return postProject(name,overwrite).then(response=>({response,token}));};
    let {response:r,token}=await send(name===S.storageName);
    if(r.status===409){
      if(!confirm('Já existe um projeto salvo como "'+name+'". Substituí-lo?')){status("Salvamento cancelado.");return;}
      ({response:r,token}=await send(true));
    }
    const data=await r.json();if(!r.ok)throw Error(data.error||"Falha ao salvar.");
    S.storageName=name;
    const clean=drafts.completeSave(token);
    if(clean)S.dirty=false;
    if(S.atlasMeta){const queued=S.atlasQueue.find(item=>item.rowIndex===S.atlasMeta.rowIndex);if(queued){queued.savedName=name;persistAtlasQueue();renderAtlasQueue();}}
    status(clean?"Projeto salvo: "+name:"Projeto salvo: "+name+". Há alterações posteriores ao salvamento.");
    await refresh();
  }catch(e){status("Erro ao salvar: "+e.message);}finally{$("saveButton").disabled=false;}
}
async function refresh(){
  try{const r=await fetch("/api/projects"),data=await r.json(),s=$("savedProjects");s.innerHTML='<option value="">Selecionar projeto…</option>';for(const p of data.projects||[]){const o=document.createElement("option");o.value=p.name;o.textContent=p.name+" · "+Math.round(p.size/1024)+" KB";s.append(o);}}
  catch(e){status("Não foi possível listar os projetos.");}
}
function restoreAtlasQueue(){
  try{const items=JSON.parse(localStorage.getItem(ATLAS_QUEUE_KEY)||"[]");S.atlasQueue=Array.isArray(items)?items.filter(x=>Number.isInteger(x.rowIndex)&&x.rowIndex>=0).slice(0,100):[];}
  catch(e){S.atlasQueue=[];}
  renderAtlasQueue();
}
function persistAtlasQueue(){
  try{localStorage.setItem(ATLAS_QUEUE_KEY,JSON.stringify(S.atlasQueue));}
  catch(e){$("atlasSearchStatus").textContent="Não foi possível guardar a seleção neste navegador.";}
}
function renderAtlasQueue(){
  const list=$("atlasQueue");list.replaceChildren();$("atlasQueueCount").textContent=S.atlasQueue.length;
  if(!S.atlasQueue.length){const empty=document.createElement("div");empty.className="muted-note";empty.textContent="Adicione sprites para editar em sequência.";list.append(empty);return;}
  for(const item of S.atlasQueue){
    const row=document.createElement("div");row.className="atlas-queue-row";
    const info=document.createElement("div");info.className="atlas-queue-info";
    const name=document.createElement("div");name.className="atlas-queue-name";name.textContent=item.caption||("Sprite #"+item.rowIndex);
    const state=document.createElement("div");state.className="atlas-queue-state";state.textContent=item.savedName?"Salvo: "+item.savedName:"Aguardando edição";info.append(name,state);
    const actions=document.createElement("div");actions.className="atlas-queue-actions";
    const edit=document.createElement("button");edit.textContent="Editar";edit.title="Abrir este sprite no editor";edit.onclick=()=>loadAtlasItem(item);
    const remove=document.createElement("button");remove.className="remove";remove.textContent="×";remove.title="Remover da seleção";remove.onclick=()=>{S.atlasQueue=S.atlasQueue.filter(x=>x.rowIndex!==item.rowIndex);persistAtlasQueue();renderAtlasQueue();renderAtlasResultButtons();};
    actions.append(edit,remove);row.append(info,actions);list.append(row);
  }
}
function renderAtlasResultButtons(){
  document.querySelectorAll(".atlas-card").forEach(card=>{
    const rowIndex=Number(card.dataset.rowIndex),button=card.querySelector(".atlas-add");
    const exists=S.atlasQueue.some(item=>item.rowIndex===rowIndex);
    button.disabled=exists;button.textContent=exists?"Na seleção":"＋ Selecionar";
  });
}
function renderAtlasResults(items,append=false){
  const list=$("atlasResults");if(!append)list.replaceChildren();
  if(!items.length&&!append){const empty=document.createElement("div");empty.className="group-empty";empty.textContent="Nenhum sprite encontrado. Tente outra palavra em inglês.";list.append(empty);return;}
  for(const item of items){
    const card=document.createElement("article");card.className="atlas-card";card.dataset.rowIndex=item.rowIndex;
    const thumb=document.createElement("div");thumb.className="atlas-thumb";
    const image=document.createElement("img");image.src=item.src;image.alt=item.caption||"Sprite do Pixel Atlas";image.loading="lazy";image.decoding="async";image.referrerPolicy="no-referrer";thumb.append(image);
    const caption=document.createElement("div");caption.className="atlas-card-name";caption.textContent=item.caption||"Sem descrição";
    const subject=document.createElement("div");subject.className="atlas-card-subject";subject.textContent=item.subject||("Registro "+item.rowId);
    const add=document.createElement("button");add.className="atlas-add";add.type="button";add.onclick=()=>addAtlasItem(item);
    card.append(thumb,caption,subject,add);list.append(card);
  }
  renderAtlasResultButtons();
}
function addAtlasItem(item){
  if(S.atlasQueue.some(x=>x.rowIndex===item.rowIndex)){status("Esse sprite já está na seleção.");return;}
  if(S.atlasQueue.length>=100){status("Limite de 100 sprites na seleção.");return;}
  S.atlasQueue.push({rowIndex:item.rowIndex,rowId:item.rowId,caption:item.caption,subject:item.subject,savedName:""});
  persistAtlasQueue();renderAtlasQueue();renderAtlasResultButtons();status("Adicionado à seleção: "+item.caption);
}
async function searchAtlas(append=false){
  const term=$("atlasQuery").value.trim();
  if(term.length<2){$("atlasSearchStatus").textContent="Digite pelo menos 2 caracteres.";return;}
  if(atlasBusy)return;
  if(!append){atlasTerm=term;atlasOffset=0;atlasTotal=0;$("atlasResults").replaceChildren();$("atlasMore").hidden=true;}
  if(append&&term!==atlasTerm)return;
  atlasBusy=true;$("atlasSearchButton").disabled=true;$("atlasMore").disabled=true;$("atlasSearchStatus").textContent="Buscando no Pixel Atlas…";
  try{
    const url="/api/atlas/search?q="+encodeURIComponent(atlasTerm)+"&offset="+atlasOffset+"&length=24";
    const response=await fetch(url),data=await response.json();if(!response.ok)throw Error(data.error||"Falha na busca.");
    renderAtlasResults(data.results||[],append);atlasOffset+=(data.results||[]).length;atlasTotal=Number(data.total||atlasOffset);
    $("atlasSearchStatus").textContent=atlasTotal.toLocaleString("pt-BR")+" resultados para “"+atlasTerm+"”. As miniaturas são 16×16 px.";
    $("atlasMore").hidden=atlasOffset>=atlasTotal||!(data.results||[]).length;
  }catch(e){$("atlasSearchStatus").textContent="Erro na busca: "+e.message;if(!append)$("atlasResults").innerHTML='<div class="group-empty">Tente novamente em instantes.</div>';}
  finally{atlasBusy=false;$("atlasSearchButton").disabled=false;$("atlasMore").disabled=false;}
}
async function loadAtlasItem(item){
  if(S.dirty&&!confirm("Há alterações não salvas. Descartar e abrir outro sprite?"))return;
  if(S.atlasMeta?.rowIndex===item.rowIndex){status("Este sprite já está aberto.");return;}
  status("Carregando “"+item.caption+"” do Pixel Atlas…");
  try{
    const response=await fetch("/api/atlas/asset?row_idx="+item.rowIndex);
    if(!response.ok){const error=await response.json();throw Error(error.error||"Falha ao baixar o sprite.");}
    const blob=await response.blob(),filename="pixel-atlas-"+item.rowIndex+".png";
    const file=new File([blob],filename,{type:blob.type||"image/png"});
    openImage(file,{dataset:"Angais/pixel-art-atlas-1.4m",split:"train",rowIndex:item.rowIndex,rowId:item.rowId,caption:item.caption,subject:item.subject});
  }catch(e){status("Não foi possível carregar o sprite: "+e.message);}
}
async function openSaved(){const name=$("savedProjects").value;if(!name)return;if(S.dirty&&!confirm("Há alterações não salvas. Descartar e abrir o projeto salvo?"))return;try{const r=await fetch("/api/projects/"+name),data=await r.json();if(!r.ok)throw Error(data.error);loadMap(data,name);}catch(e){status("Falha ao abrir: "+e.message);}}
function reorder(delta){recordAction("Reordenar camadas",()=>reorderLayer(delta));}
function reorderLayer(delta){const g=group();if(!g)return;const arr=[...S.groups].sort((a,b)=>(a.zIndex||0)-(b.zIndex||0)),i=arr.findIndex(x=>x.id===g.id),j=i+delta;if(j<0||j>=arr.length)return;const z=g.zIndex;g.zIndex=arr[j].zIndex;arr[j].zIndex=z;markDirty();renderGroups();draw();}
function centerPivot(){recordAction("Centralizar pivô",centerPivotLayer);}
function centerPivotLayer(){
 const g=group();if(!g)return;let minX=S.width,minY=S.height,maxX=-1,maxY=-1;
 for(let i=0;i<S.labels.length;i++)if(S.labels[i]===g.index){const x=i%S.width,y=Math.floor(i/S.width);minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
 if(maxX<0){status("Grupo vazio.");return;}g.pivot={x:(minX+maxX+1)/2,y:(minY+maxY+1)/2};markDirty();updateProps();draw();status("Pivô centralizado.");
}
function setup(){
 undoHistory=HistoryModule.createHistory({onChange:updateHistoryButtons});$("undoButton").onclick=undo;$("redoButton").onclick=redo;$("imageInput").onchange=pickImage;$("emptyImageInput").onchange=pickImage;$("jsonInput").onchange=e=>{const f=e.target.files[0];if(!f)return;if(S.dirty&&!confirm("Há alterações não salvas. Descartar e importar o mapa?"))return;const r=new FileReader();r.onload=()=>{try{loadMap(JSON.parse(r.result));}catch(err){status("JSON inválido: "+err.message);}};r.readAsText(f);};
 $("atlasSearchForm").onsubmit=e=>{e.preventDefault();searchAtlas(false);};$("atlasMore").onclick=()=>searchAtlas(true);restoreAtlasQueue();
 $("addGroup").onclick=addGroup;$("deleteGroup").onclick=deleteGroup;$("saveButton").onclick=save;$("exportButton").onclick=download;$("refreshProjects").onclick=refresh;$("loadProject").onclick=openSaved;
 $("groupName").oninput=e=>{const g=group();if(g){g.name=e.target.value;markDirty();const row=[...$("groupList").querySelectorAll(".group-row")].find(r=>r.classList.contains("selected"));if(row)row.querySelector(".group-name").textContent=g.name;const old=$("groupParent").value;updateProps();$("groupParent").value=old;}};
 $("groupColor").oninput=e=>{const g=group();if(g){g.color=e.target.value;markDirty();renderGroups();draw();}};
 $("groupName").onfocus=()=>undoHistory.begin(S,"Renomear grupo");$("groupName").onblur=finishAction;$("groupColor").onfocus=()=>undoHistory.begin(S,"Cor do grupo");$("groupColor").onblur=finishAction;
 $("groupParent").onchange=e=>recordAction("Alterar grupo pai",()=>{const g=group();if(!g)return;let id=e.target.value||null;let cursor=id;while(cursor){if(cursor===g.id){status("Essa relação criaria um ciclo.");e.target.value=g.parentId||"";return;}cursor=S.groups.find(x=>x.id===cursor)?.parentId||null;}g.parentId=id;markDirty();status("Grupo pai atualizado.");});
 $("lowerGroup").onclick=()=>reorder(-1);$("raiseGroup").onclick=()=>reorder(1);$("centerPivot").onclick=centerPivot;
 document.querySelectorAll(".tool-button").forEach(b=>b.onclick=()=>tool(b.dataset.tool));$("brushSize").onchange=e=>S.brush=Number(e.target.value);$("showGrid").onchange=e=>{S.grid=e.target.checked;draw();};
 $("spriteCanvas").addEventListener("pointerdown",down);$("spriteCanvas").addEventListener("pointermove",move);$("spriteCanvas").addEventListener("pointerup",up);$("spriteCanvas").addEventListener("pointercancel",up);
 ["rotation","offsetX","offsetY"].forEach(id=>$(id).addEventListener("input",preview));$("resetTransform").onclick=()=>{$("rotation").value=0;$("offsetX").value=0;$("offsetY").value=0;preview();};
 $("zoomIn").onclick=()=>{if(!S.pixels)return;S.scale=Math.min(32,S.scale+1);$("spriteCanvas").style.width=S.width*S.scale+"px";$("spriteCanvas").style.height=S.height*S.scale+"px";$("zoomLabel").textContent=S.scale+"×";draw();};
 $("zoomOut").onclick=()=>{if(!S.pixels)return;S.scale=Math.max(1,S.scale-1);$("spriteCanvas").style.width=S.width*S.scale+"px";$("spriteCanvas").style.height=S.height*S.scale+"px";$("zoomLabel").textContent=S.scale+"×";draw();};$("fitCanvas").onclick=fit;
 const zone=$("dropZone");zone.ondragover=e=>{e.preventDefault();zone.classList.add("drag-over");};zone.ondragleave=()=>zone.classList.remove("drag-over");zone.ondrop=e=>{e.preventDefault();zone.classList.remove("drag-over");const f=e.dataTransfer.files[0];if(f?.type.startsWith("image/"))confirmImageReplace(f);};
 document.addEventListener("keydown",e=>{if(["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();save();return;}if(HistoryModule.isTextEntry(document.activeElement))return;if((e.ctrlKey||e.metaKey)&&!e.altKey){const k0=e.key.toLowerCase();if(k0==="z"&&!e.shiftKey){e.preventDefault();undo();return;}if((k0==="z"&&e.shiftKey)||(k0==="y"&&e.ctrlKey&&!e.metaKey)){e.preventDefault();redo();return;}}
 const k=e.key.toLowerCase();if(k==="b"||k==="1")tool("paint");if(k==="e"||k==="2")tool("erase");if(k==="g"||k==="3")tool("bucket");if(k==="p"||k==="4")tool("pivot");});
 window.addEventListener("resize",()=>{if(S.pixels)fit();});refresh();drafts=DraftCoordinator.createDraftCoordinator({store:draftStore,hasSprite:()=>!!S.pixels,buildRecord:()=>({savedAt:new Date().toISOString(),storageName:S.storageName,map:currentMap()}),onStatus:msg=>status(msg),delayMs:1000,setTimer:(fn,ms)=>setTimeout(fn,ms),clearTimer:id=>clearTimeout(id)});offerDraft();
}
setup();
})();