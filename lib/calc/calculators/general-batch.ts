import { compact, core, numField, readFields, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';
const refs=['General estimating takeoff only; verify site conditions, rental periods, delivery, pickup and disposal.'];
function simple(id:string,name:string,code:string,unit:string):Calculator{
 const fields:CalcField[]=[numField('qty','Quantity',unit,1,1,100,1)];
 return{id,name,trade:'general',category:'General site work',summary:name+' quantity takeoff for estimating.',fields,keywords:[name.toLowerCase(),'general','rental','estimating'],
 run(input:CalcInput):CalcResult{const warnings:string[]=[];const p=readFields(input,fields,warnings);const qty=Math.ceil(p.n('qty'));const takeoff=compact([core(code,qty)]);warnings.push('Confirm supplier billing, delivery, pickup and project requirements.');return{summary:[{label:'Quantity',value:String(qty),emphasis:true}],values:values({qty}),takeoff,warnings,references:refs};}};
}
export const wasteBinRental=simple('waste-bin-rental','Waste bin rental','BIN-20YD','haul');
export const portableToiletRental=simple('portable-toilet-rental','Portable toilet rental','TOILET-RENTAL','month');
export const scaffoldRental=simple('scaffold-rental','Scaffold rental','SCAFFOLD-WEEK','week');
export const scissorLiftRental=simple('scissor-lift-rental','Scissor lift rental','SCISSOR-LIFT-DAY','day');
export const boomLiftRental=simple('boom-lift-rental','Boom lift rental','BOOM-LIFT-DAY','day');
export const miniExcavatorRental=simple('mini-excavator-rental','Mini excavator rental','MINI-EX-DAY','day');

const pf:CalcField[]=[numField('primary','Primary quantity','ea',1,1,100,1),numField('secondary','Secondary quantity','ea',1,1,100,1)];
function pack(id:string,name:string,a:string,b:string):Calculator{return{id,name,trade:'general',category:'General site work',summary:name+' combined site-resource takeoff for estimating.',fields:pf,keywords:[name.toLowerCase(),'general','site','package'],run(input:CalcInput):CalcResult{const warnings:string[]=[];const p=readFields(input,pf,warnings);const primary=Math.ceil(p.n('primary'));const secondary=Math.ceil(p.n('secondary'));const takeoff=compact([core(a,primary),core(b,secondary)]);warnings.push('Confirm quantities, rental duration, delivery and pickup.');return{summary:[{label:'Package quantity',value:String(primary+secondary),emphasis:true}],values:values({primary,secondary}),takeoff,warnings,references:refs};}};}
export const siteServicesSetup=pack('site-services-setup','Site services setup','TOILET-RENTAL','BIN-20YD');
export const interiorAccessPackage=pack('interior-access-package','Interior access package','SCAFFOLD-WEEK','SCISSOR-LIFT-DAY');
export const exteriorAccessPackage=pack('exterior-access-package','Exterior access package','SCAFFOLD-WEEK','BOOM-LIFT-DAY');
export const demolitionSitePackage=pack('demolition-site-package','Demolition site package','MINI-EX-DAY','BIN-20YD');
