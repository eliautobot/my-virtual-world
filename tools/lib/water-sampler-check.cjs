// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Link the unchanged production fragment with a sampler-free vertex variant.
module.exports=async function fragmentSamplerDemand(programs){
 const gl=__mvw.stage.renderer.getContext(),out=[];
 const types=new Set([gl.SAMPLER_2D,gl.SAMPLER_3D,gl.SAMPLER_CUBE,gl.SAMPLER_2D_ARRAY,gl.SAMPLER_2D_SHADOW,gl.SAMPLER_CUBE_SHADOW,gl.SAMPLER_2D_ARRAY_SHADOW,gl.INT_SAMPLER_2D,gl.UNSIGNED_INT_SAMPLER_2D]);
 function stripFetches(source){
  const pattern=/\b(?:texture2D|texture|textureLod|texelFetch)\s*\(/g;let result='',at=0,match;
  while((match=pattern.exec(source))){let end=pattern.lastIndex,depth=1;while(end<source.length&&depth){const c=source[end++];if(c==='(')depth++;else if(c===')')depth--;}if(depth)throw Error('Unbalanced vertex texture call');result+=source.slice(at,match.index)+'vec4(0.0)';at=end;pattern.lastIndex=end;}
  return result+source.slice(at);
 }
 for(const program of programs){
  const shaders=gl.getAttachedShaders(program.program),vs=shaders.find(s=>gl.getShaderParameter(s,gl.SHADER_TYPE)===gl.VERTEX_SHADER),fs=shaders.find(s=>gl.getShaderParameter(s,gl.SHADER_TYPE)===gl.FRAGMENT_SHADER);
  if(!gl.getShaderParameter(fs,gl.COMPILE_STATUS))throw Error('Production fragment: '+gl.getShaderInfoLog(fs));
  const source=stripFetches(gl.getShaderSource(vs)),fragment=gl.getShaderSource(fs),vertex=gl.createShader(gl.VERTEX_SHADER),probe=gl.createProgram();
  try{
   gl.shaderSource(vertex,source);gl.compileShader(vertex);if(!gl.getShaderParameter(vertex,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(vertex));
   gl.attachShader(probe,vertex);gl.attachShader(probe,fs);gl.linkProgram(probe);if(!gl.getProgramParameter(probe,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(probe));
   const uniforms=Array.from({length:gl.getProgramParameter(probe,gl.ACTIVE_UNIFORMS)},(_,i)=>gl.getActiveUniform(probe,i)).filter(u=>types.has(u.type));
   out.push({id:program.id,count:uniforms.reduce((n,u)=>n+u.size,0),budgeted:fragment.includes('water-fragment-budget-v1'),displacementReferences:(fragment.match(/\buOcD0\b/g)||[]).length,uniforms:uniforms.map(u=>({name:u.name,size:u.size}))});
  }finally{gl.deleteProgram(probe);gl.deleteShader(vertex);}
 }return out;
};
