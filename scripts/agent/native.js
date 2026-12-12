const a=__CLI__.args;
const must=(result,label)=>{if(result?.ok!==true)throw new Error(label+': '+JSON.stringify(result?.error));return result.value;};
let project,board; const until=Date.now()+15000;
while(Date.now()<until){project=await eda.dmt_Project.getCurrentProjectInfo();board=project?.data?.find(x=>x.itemType==='Board');if(project?.friendlyName===a.projectName&&board?.schematic?.page?.length&&board?.pcb?.uuid)break;await new Promise(r=>setTimeout(r,250));}
if(project?.friendlyName!==a.projectName||!board?.pcb?.uuid)throw new Error('工程身份或文档树不符，拒绝操作');
const identity={projectId:project.uuid,schematicName:board.schematic.name,pageName:board.schematic.page[0].name};
async function open(id){const tab=await eda.dmt_EditorControl.openDocument(id);if(!tab||!await eda.dmt_EditorControl.waitForDocumentReady(tab,15000))throw new Error('文档未就绪');}
async function getPart(c){
  let rows=await eda.lib_Device.searchByProperties(c.supplierId?{supplierId:c.supplierId}:{name:c.partNumber},undefined,undefined,undefined,10,1);
  const match=p=>c.supplierId?p.otherProperty?.['Supplier Part']===c.supplierId:p.name===c.partNumber;
  if(!rows.some(match)&&!c.supplierId)rows=await eda.lib_Device.search(c.partNumber,undefined,undefined,undefined,10,1);
  const part=rows.filter(match).find(p=>p.otherProperty?.['Manufacturer Part']&&p.otherProperty?.Datasheet);
  if(!part)throw new Error('器件库缺少精确匹配: '+JSON.stringify(c));
  const libraryUuid=await eda.lib_LibrariesList.getSystemLibraryUuid(); if(!libraryUuid)throw new Error('系统库不可用');
  return {...part,libraryUuid};
}
async function fileResult(f,name){if(!f?.size)throw new Error('文件导出为空: '+name);const b64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(f);});return {name:name||f.name,size:f.size,b64};}
if(a.op==='schematic'){
  const records=[];
  for(const c of a.plan.components){
    const part=await getPart(c);let data;
    if(a.update){
      const old=must(await eda.sch_SourcePrimitiveComponent.get({...identity,designator:c.ref}),'读取旧器件');
      if(old.properties['Manufacturer Part']!==part.name&&old.properties['Supplier Part']!==part.otherProperty['Supplier Part'])must(await eda.sch_SourcePrimitiveComponent.replace({...identity,primitiveId:old.primitiveId,libraryUuid:part.libraryUuid,name:part.name}),'替换器件');
      data=must(await eda.sch_SourcePrimitiveComponent.get({...identity,designator:c.ref}),'回读器件');
      if(data.primitiveId!==old.primitiveId||data.x!==old.x||data.y!==old.y)throw new Error('器件替换破坏 ID 或位置');
    }else{
      must(await eda.sch_SourcePrimitiveComponent.add({...identity,libraryUuid:part.libraryUuid,name:part.name,x:c.sch[0],y:c.sch[1],designator:c.ref}),'放置器件');
      data=must(await eda.sch_SourcePrimitiveComponent.get({...identity,designator:c.ref}),'回读器件');
      const geometry=must(await eda.sch_SourcePin.getGeometry({...identity,primitiveId:data.primitiveId}),'引脚几何');
      for(const pin of data.pins){
        let key=pin.pinNumber;
        if(c.ref==='D1'){const label=String(pin.pinName).toUpperCase();key=/^(A|ANODE|\+)$/.test(label)?'A':/^(K|C|CATHODE|\-)$/.test(label)?'K':null;if(!key)throw new Error('无法识别 LED 极性: '+JSON.stringify(pin));}
        const net=c.pinNets[key]; if(!net)throw new Error('未定义引脚网络: '+c.ref+'.'+key);
        const g=geometry.find(g=>g.pinId===pin.pinId||g.pinNumber===pin.pinNumber);
        console.log('pin-geometry',JSON.stringify({ref:c.ref,pin,g}));
        const side=String(g?.side||'').toLowerCase();
        let dx=pin.x<data.x?-40:pin.x>data.x?40:0,dy=pin.y<data.y?-40:pin.y>data.y?40:0;
        if(['top','bottom','up','down'].includes(side))dx=0;else if(dx)dy=0;
        if(!dx&&!dy)throw new Error('引脚与器件锚点重合，无法生成安全引出线');
        const x=pin.x+dx,y=pin.y+dy;
        must(await eda.sch_SourcePrimitiveWire.add({...identity,line:[pin.x,pin.y,x,y],net}),'引出线');
        must(await eda.sch_SourcePrimitiveAttribute.addNetLabel({...identity,net,x,y}),'网络标签');
      }
    }
    records.push({ref:c.ref,...data,selectedPart:{name:part.name,supplierId:part.otherProperty['Supplier Part'],description:part.description,datasheet:part.otherProperty.Datasheet,footprint:part.footprint?.name}});
  }
  await open(board.schematic.page[0].uuid);if(!await eda.sch_Document.save())throw new Error('保存原理图失败');
  return {projectId:project.uuid,identity,records};
}
if(a.op==='schematic-check'){
  await open(board.schematic.page[0].uuid);
  const violations=await eda.sch_Drc.check(true,false,true);if(!Array.isArray(violations))throw new Error('原理图检查缺少明细');
  return {passed:violations.length===0,violations,files:[await fileResult(await eda.sch_ManufactureData.getPngFile('schematic',{width:1600}),'schematic.png'),await fileResult(await eda.sch_ManufactureData.getNetlistFile('netlist','Protel2'),'netlist.net'),await fileResult(await eda.sch_ManufactureData.getBomFile('bom','csv'),'bom.csv')]};
}
if(a.op==='pcb'){
  await open(board.pcb.uuid);if(!await eda.pcb_Document.importChanges(board.schematic.uuid,true))throw new Error('PCB 导入原理图变更失败');
  let components=[];const deadline=Date.now()+10000;
  do{components=await eda.pcb_PrimitiveComponent.getAll();if(components.length===a.plan.components.length)break;await new Promise(r=>setTimeout(r,250));}while(Date.now()<deadline);
  const mm=1000/25.4;
  if(!a.update){
    await eda.pcb_Layer.setTheNumberOfCopperLayers(2);
    if((await eda.pcb_PrimitivePolyline.getAll(11)).length)throw new Error('新板框已存在，禁止重复创建');
    await eda.pcb_PrimitivePolyline.create('',11,eda.pcb_MathPolygon.createPolygon(['R',0,0,a.plan.spec.width_mm*mm,a.plan.spec.height_mm*mm,0,0]),0.05*mm,true);
  }
  const placed=[];
  for(const c of components){
    const ref=c.getState_Designator();const planned=a.plan.components.find(p=>p.ref===ref);if(!planned)throw new Error('PCB 存在额外元件: '+ref);
    if(!a.update)await eda.pcb_PrimitiveComponent.modify(c.getState_PrimitiveId(),{x:planned.pcb[0]*mm,y:-planned.pcb[1]*mm,rotation:0});
    const data=await eda.pcb_PrimitiveComponent.get(c.getState_PrimitiveId());
    const pads=await eda.pcb_PrimitiveComponent.getAllPinsByPrimitiveId(c.getState_PrimitiveId());
    placed.push({ref,id:c.getState_PrimitiveId(),x:data.getState_X(),y:data.getState_Y(),rotation:data.getState_Rotation(),pads:pads.map(p=>({x:p.getState_X(),y:p.getState_Y(),net:p.getState_Net(),number:p.getState_PadNumber()}))});
  }
  if(placed.length!==a.plan.components.length)throw new Error('PCB 元件数量不符');
  if(!await eda.pcb_Document.save())throw new Error('PCB 保存失败');
  return {placed};
}
if(a.op==='route'){
  await open(board.pcb.uuid);
  const handle=await eda.pcb_Document.startAutoRouting({optimization:2,layers:[1,2]});if(!handle?.jobId)throw new Error('未返回布线作业');return handle;
}
if(a.op==='route-status'){await open(board.pcb.uuid);return await eda.pcb_Document.getAutoJobStatus(a.jobId);}
if(a.op==='pcb-check'){
  await open(board.pcb.uuid);if(!await eda.pcb_Document.save())throw new Error('保存 PCB 失败');
  const drc=await eda.pcb_Drc.checkDetailed({includeGroups:true});
  const components=await eda.pcb_PrimitiveComponent.getAll();
  return {drc,placed:components.map(c=>({ref:c.getState_Designator(),id:c.getState_PrimitiveId(),x:c.getState_X(),y:c.getState_Y(),rotation:c.getState_Rotation()}))};
}
if(a.op==='export'){
  await open(board.pcb.uuid);const drc=await eda.pcb_Drc.checkDetailed({includeGroups:true});
  if(drc.state!=='passed'||drc.totalCount!==0||drc.failedItems!==0)throw new Error('制造导出门禁: PCB 检查未通过');
  await eda.pcb_Document.zoomToBoardOutline();
  return {drc,files:[await fileResult(await eda.pcb_ManufactureData.getGerberFile('manufacturing',false,'mm',{integerNumber:4,decimalNumber:5}),'manufacturing.zip'),await fileResult(await eda.dmt_EditorControl.getCurrentRenderedAreaImage(),'pcb.png'),await fileResult(await eda.sys_FileManager.getProjectFile('project',undefined,'epro2'),'project.epro2')]};
}
throw new Error('不支持的工程操作');
