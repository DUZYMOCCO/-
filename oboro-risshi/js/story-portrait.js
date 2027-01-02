const BASE = './oboro-risshi/assets/portraits/';
export const STORY_PORTRAIT_FILES = Object.freeze({
  '町の古老': 'story-elder.webp',
  '町人': 'story-townsman.webp',
  '古参鍛冶': 'story-smith.webp',
  '通行人': 'story-passerby.webp',
  '白衣の客僧': 'story-monk.webp',
});
const visualRequest = new WeakMap();

export function storyPortraitUrl(speaker) {
  const key = typeof speaker === 'string' ? speaker.trim() : '';
  if (!Object.hasOwn(STORY_PORTRAIT_FILES, key)) return null;
  return BASE + STORY_PORTRAIT_FILES[key];
}

// Expose the seal while the current portrait is loading. A failed/older image
// cannot make a different speaker's face flash into this single shared panel.
export function showStorySpeaker(img, seal, {url, glyph}) {
  if (seal) {
    seal.textContent = glyph;
    seal.classList.remove('oboro-hidden');
  }
  if (!img) return;
  const ticket = {};
  visualRequest.set(img, ticket);
  img.classList.add('oboro-hidden');
  if (!url) {
    img.removeAttribute('src');
    return;
  }
  const reveal = () => {
    if (visualRequest.get(img) !== ticket) return;
    img.classList.remove('oboro-hidden');
    seal?.classList.add('oboro-hidden');
  };
  img.src = url;
  if (img.complete && img.naturalWidth > 0) { reveal(); return; }
  if (typeof img.decode === 'function') {
    img.decode().then(reveal, () => {}); // current seal is already the fallback
  } else {
    img.addEventListener('load', reveal, {once:true});
  }
}
