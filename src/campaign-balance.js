// Version 1 saves and replays retain the campaign rules they started with.
export function campaignRulesVersion({mode,difficulty}){
  return difficulty==='story'&&['campaign8','campaign12','campaign14'].includes(mode)?2:1;
}

export function campaignMasonryLimit(options,owner){
  if(options.campaignSimulation>=2&&options.difficulty==='story'){
    if(options.mode==='campaign12'&&owner===2)return 2;
    if(options.mode==='campaign14'&&(owner===1||owner===2))return 1;
  }
  return Infinity;
}
