import fs from 'node:fs';
import path from 'node:path';

// Generated files are ready before any live file is moved. Keep the originals
// in the stage until every replacement has been installed.
export function publishCatalogueFiles(files, backup, rename=fs.renameSync) {
  for(const {source,target} of files){
    if(!fs.statSync(source).isFile())throw new Error(`Not a staged file: ${source}`);
    if(fs.existsSync(target)&&!fs.statSync(target).isFile())throw new Error(`Not a catalogue file: ${target}`);
  }
  fs.mkdirSync(backup,{recursive:true});
  const changes=[];
  try{
    for(const [index,{source,target}] of files.entries()){
      const previous=path.join(backup,String(index));
      const hadFile=fs.existsSync(target);
      if(hadFile)rename(target,previous);
      const change={target,previous,hadFile,installed:false};
      changes.push(change);
      rename(source,target);
      change.installed=true;
    }
  }catch(error){
    const rollbackErrors=[];
    for(const {target,previous,hadFile,installed} of changes.reverse()){
      try{
        if(installed)fs.rmSync(target);
        if(hadFile)rename(previous,target);
      }catch(rollbackError){
        rollbackErrors.push(rollbackError);
      }
    }
    if(rollbackErrors.length)throw new AggregateError([error,...rollbackErrors],`Catalogue rollback failed. Backups are in ${backup}`);
    throw error;
  }
}
