'use strict';
const fs=require('node:fs');
module.exports=function({replace}){
  const code=fs.readFileSync(__dirname+'/src/assets/ui-overhaul.js','utf8');
  replace('const luciDesktopMode=Fi;','const luciDesktopMode=Fi;\n'+code);
};
