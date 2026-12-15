import {numField,readFields,round} from '../common';
import type {Calculator} from '../types';
export const pipeWaterCapacity:Calculator={id:'pipe-water-capacity',name:'Pipe water capacity',trade:'plumbing',category:'Plumbing design',summary:'Calculate water volume using actual internal pipe diameter and length.',keywords:['pipe','water','volume','plumbing'],
fields:[numField('diameterMm','Inside diameter','mm',50,1,1000,1),numField('lengthM','Length','m',10,0,100000,1)],
run(input){const warnings:string[]=[];const p=readFields(input,this.fields,warnings);const d=p.n('diameterMm');const l=p.n('lengthM');const v=Math.PI*d*d*l/4000;
return {summary:[{label:"Water capacity",value:`${round(v,3)} L`,emphasis:true}],values:{volume_litres:round(v,6)},takeoff:[],warnings,references:["Circular cylinder volume using actual internal diameter."]};}};
