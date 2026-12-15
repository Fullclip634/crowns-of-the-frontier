// A blocked order is cancelled by the simulation. Later displacement does
// not establish that the original destination was reached.
export class BlockedOrderObserver {
  pending=[];
  stationaryExamples=[];
  counts={moved:0,removed:0,embarked:0,stationary:0};

  record(unit,time){
    const {id,type,owner,x,z,order}=unit;
    this.pending.push({id,type,owner,x,z,time,action:order?.type??'idle',
      destination:[order?.x??null,order?.z??null],target:order?.target??null});
  }

  sample(sim){
    for(let i=this.pending.length-1;i>=0;i--){
      const p=this.pending[i],unit=sim.get(p.id);
      let outcome;
      if(!unit)outcome='removed';
      else if(unit.embarked)outcome='embarked';
      else if(Math.hypot(unit.x-p.x,unit.z-p.z)>=2)outcome='moved';
      else if(sim.time-p.time>=60-1e-8)outcome='stationary';
      else continue;
      if(outcome==='stationary'&&this.stationaryExamples.length<30){
        this.stationaryExamples.push({...p,after:{
          action:unit.order?.type??'idle',target:unit.order?.target??null,
          pathStatus:unit.pathStatus,stance:unit.stance,x:unit.x,z:unit.z
        }});
      }
      this.counts[outcome]++;
      this.pending.splice(i,1);
    }
  }

  report(){
    return {...this.counts,incomplete:this.pending.length};
  }
}
