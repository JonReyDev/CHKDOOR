import fs from 'node:fs/promises';
import {Workbook,SpreadsheetFile} from '@oai/artifact-tool';
const dir='/Users/jonyreyes/Downloads/CHKDOOR/outputs/asuntos-20261111';
const wb=Workbook.create();
const s=wb.worksheets.add('Asuntos');
s.showGridLines=false;
s.getRange('A1:F15').format.font={name:'Arial',size:11,color:'#243247'};
s.getRange('A2').values=[['Control de asuntos y adelantos']];
s.getRange('A2').format.font={size:16,bold:true};
s.getRange('A4:D4').values=[['Asunto','Monto total','Adelanto indicado','Estado']];
s.getRange('F4').values=[['Observaciones']];
s.getRange('A5:D8').values=[
 ['Reconocimiento de paternidad',18000,4500,'Datos por confirmar'],
 ['Registro de la propiedad',6000,0,'Sin adelanto'],
 ['Civil',null,null,'Revisar al fin del periodo'],
 ['Divorcio',12000,null,'Adelanto por confirmar']
];
s.getRange('F5:F8').values=[['Adelanto estimado de 4,500. Revisar todos los datos.'],['Adelanto indicado: 0.'],['Hay detalles y ajustes. Por lo pronto se queda así.'],['Revisar cuánto corresponde de adelanto.']];
s.getRange('A10').values=[['Total de montos indicados']];
s.getRange('B10').formulas=[['=SUM(B5:B8)']];
s.getRange('C10').formulas=[['=SUM(C5:C8)']];
s.getRange('D10').values=[['Adelantos parciales / estimados']];
s.getRange('A12').values=[['Las celdas vacías indican importes no proporcionados. Moneda no especificada.']];
s.getRange('A13').values=[['Se conservó “Civil” como asunto separado. Confirmar si era una categoría.']];
s.getRange('A14').values=[['La nota “Este es familiar” queda pendiente de asignar al asunto correspondiente.']];
s.getRange('A15').values=[['Fuente: información proporcionada en el chat.']];
s.getRange('A4:D4').format={fill:'#203853',font:{bold:true,color:'#FFFFFF'},rowHeight:30,horizontalAlignment:'center'};
s.getRange('A5:D8').format.rowHeight=34;
s.getRange('A6:D6').format.fill='#F0F4F8';
s.getRange('A8:D8').format.fill='#F0F4F8';
s.getRange('B5:C8').setNumberFormat('#,##0');
s.getRange('B10:C10').setNumberFormat('#,##0');
s.getRange('B5:C8').format.horizontalAlignment='right';
s.getRange('C5').format.fill='#FFF0C2';
s.getRange('B7:C7').format.fill='#FFF0C2';
s.getRange('C8').format.fill='#FFF0C2';
s.getRange('A10:D10').format={font:{bold:true},fill:'#E4EBF2',rowHeight:32};
s.getRange('F4').format.font={bold:true};
s.getRange('F5:F8').format.rowHeight=34;
s.getRange('A12:A15').format.font={size:10,color:'#59677A'};
for(const [col,width] of [['A',38],['B',18],['C',23],['D',36],['E',3],['F',77]]) s.getRange(`${col}1:${col}15`).format.columnWidth=width;
wb.recalculate();
console.log((await wb.inspect({kind:'table',range:'Asuntos!A4:D10',include:'values,formulas',tableMaxRows:10,tableMaxCols:4})).ndjson);
console.log((await wb.inspect({kind:'match',searchTerm:'#REF!|#DIV/0!|#VALUE!|#NAME\\?|#NUM!',options:{useRegex:true,maxResults:20}})).ndjson);
const p=await wb.render({sheetName:'Asuntos',range:'A1:F15',scale:1.3,format:'png'});
await fs.writeFile(`${dir}/preview.png`,new Uint8Array(await p.arrayBuffer()));
await (await SpreadsheetFile.exportXlsx(wb)).save(`${dir}/Asuntos_y_adelantos.xlsx`);
