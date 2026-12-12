import fs from 'node:fs/promises';
import path from 'node:path';
import {inflateRawSync}from 'node:zlib';
import {createHash}from 'node:crypto';
function crc32(buffer){let c=0xffffffff;for(const byte of buffer){c^=byte;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
export function readZip(buffer){
 let end=-1;for(let i=buffer.length-22;i>=Math.max(0,buffer.length-65557);i--)if(buffer.readUInt32LE(i)===0x06054b50){end=i;break;}
 if(end<0)throw new Error('制造文件不是有效 ZIP');const count=buffer.readUInt16LE(end+10);let offset=buffer.readUInt32LE(end+16),total=0;const entries=[];
 for(let i=0;i<count;i++){
  if(buffer.readUInt32LE(offset)!==0x02014b50)throw new Error('ZIP 目录损坏');const method=buffer.readUInt16LE(offset+10),crc=buffer.readUInt32LE(offset+16),compressed=buffer.readUInt32LE(offset+20),size=buffer.readUInt32LE(offset+24),nameLength=buffer.readUInt16LE(offset+28),extraLength=buffer.readUInt16LE(offset+30),commentLength=buffer.readUInt16LE(offset+32),local=buffer.readUInt32LE(offset+42);
  const name=buffer.subarray(offset+46,offset+46+nameLength).toString('utf8').replaceAll('\\','/');offset+=46+nameLength+extraLength+commentLength;
  if(name.startsWith('/')||name.includes(':')||name.includes('\0')||name.split('/').includes('..'))throw new Error('制造包包含不安全的文件路径');
  total+=size;if(total>100*1024*1024||size>25*1024*1024)throw new Error('制造包解压规模超限');
  if(buffer.readUInt32LE(local)!==0x04034b50)throw new Error('ZIP 文件头损坏');const start=local+30+buffer.readUInt16LE(local+26)+buffer.readUInt16LE(local+28);const raw=buffer.subarray(start,start+compressed);
  const data=method===0?raw:method===8?inflateRawSync(raw,{maxOutputLength:25*1024*1024}):null;if(!data||data.length!==size||crc32(data)!==crc)throw new Error('制造文件压缩或 CRC 校验失败: '+name);
  if(!name.endsWith('/'))entries.push({name,data});
 }
 return entries;
}
export function gerberBounds(text){
 const format=text.match(/%FSLAX(\d)(\d)Y(\d)(\d)\*%/);if(!format)throw new Error('不支持的 Gerber 坐标格式');
 const scale=/%MOMM\*%/.test(text)?1:/%MOIN\*%/.test(text)?25.4:null;if(!scale)throw new Error('Gerber 缺少单位');
 let x=0,y=0;const points=[];
 for(const command of text.split('*')){if(!/D0[123]$/.test(command.trim()))continue;const mx=command.match(/X([+-]?\d+)/),my=command.match(/Y([+-]?\d+)/);if(!mx&&!my)continue;if(mx)x=Number(mx[1])/10**Number(format[2])*scale;if(my)y=Number(my[1])/10**Number(format[4])*scale;points.push([x,y]);}
 if(points.length<4)throw new Error('板框 Gerber 几何不足');const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);return {width_mm:Math.max(...xs)-Math.min(...xs),height_mm:Math.max(...ys)-Math.min(...ys),points:points.length};
}
export async function inspectManufacturing(artifactDirectory,spec){
 const buffer=await fs.readFile(path.join(artifactDirectory,'manufacturing.zip'));const entries=readZip(buffer);const outline=entries.find(e=>/\.GKO$/i.test(e.name));const copper=entries.find(e=>/\.GTL$/i.test(e.name));const drill=entries.find(e=>/M48/.test(e.data.toString('utf8'))&&/^T\d+C[\d.]+/m.test(e.data.toString('utf8')));
 if(!outline||!copper||!drill)throw new Error('制造包缺少板框、顶层铜或钻孔数据');const bounds=gerberBounds(outline.data.toString('utf8'));
 if(Math.abs(bounds.width_mm-spec.width_mm)>.05||Math.abs(bounds.height_mm-spec.height_mm)>.05)throw new Error('制造包板框与规格不符');
 if(!/D01\*/.test(copper.data.toString('utf8')))throw new Error('顶层铜缺少实际绘制');
 return {passed:true,zip_sha256:createHash('sha256').update(buffer).digest('hex'),outline:bounds,files:entries.map(e=>({name:e.name,bytes:e.data.length,sha256:createHash('sha256').update(e.data).digest('hex')}))};
}
