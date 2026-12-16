// Only the existing relay's paper notes reveal this clue. Never insert a map
// marker or use its coordinates; the player finds the rails in the landscape.
export function excavationNote(id,state){
  if(id!=='relay')return '';
  if(!state.digGalleryOpen)
    return '発掘メモ・未発見｜クレーンの北西、線路が土に消える辺り。鉄片や導線束を探すならあの一帯。';
  if(!state.digGalleryCollected)
    return '旧導水坑・発見済み（未回収）｜クレーンの北西。回収品を荷台に積むと、石の入口から地下に入れる。';
  return '旧導水坑・回収済み｜クレーンの北西の石の入口へ。坑内から地上に戻ると、同じ入口に出る。';
}
