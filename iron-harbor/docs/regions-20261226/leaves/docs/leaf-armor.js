// Render only the supported side plates on the existing leaf-drive cart.
export function leafArmorFromSearch(search=globalThis.location?.search??''){
  const name=new URLSearchParams(search).get('leaf-armor');
  return name==='shell'||name==='patch'?name:'bare';
}
