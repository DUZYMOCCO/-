// Private rubble entrance: arrival-aware map-surface for the existing map.
// The r180 game files stay byte-identical (README rule). This wrapper re-exports
// the whole existing map-surface and changes only how an already-selected map
// pin reports itself once the vehicle is inside that pin's radius: the map then
// uses the same arrival state it already uses for a displayed arrival, instead
// of keeping the destination pin highlighted as an active destination.
// No new pin, destination, navigation, alternate route, terrain, art or save
// rule is added.
//
// The original module is the untouched game copy. Node resolves the relative
// path directly; the entry import map sends the same specifier to the served
// game file with ?entry-original=1 so the override of './03_field/map-surface.js'
// below cannot remap this import back to this wrapper.
import * as base from '../03_field/map-surface.js?entry-original=1';

export * from '../03_field/map-surface.js?entry-original=1';

// The game's travel tick already clears a 'home' destination on arrival, so
// only the other selectable pins can stay selected inside their own radius.
export function mapArrivedDestination(state, byId) {
  const id = base.mapDestinationId(state, byId);
  if (!id || id === 'home') return null;
  if (!Number.isFinite(state?.x) || !Number.isFinite(state?.z)) return null;
  const marker = byId?.[id];
  if (!marker || typeof marker !== 'object') return null;
  const radius = Number.isFinite(marker.r) ? marker.r : 0;
  const distance = Math.hypot(marker.x - state.x, marker.z - state.z);
  return distance <= radius ? { id, marker, distance } : null;
}

// Same heading rule as the existing map: a displayed arrival wins, then the
// ordinary '案内中：<short name>' while travelling. Once the selected pin is
// reached, show the normal arrival heading with the same short place name.
export function mapRouteHeading(state, arrival, byId) {
  if (arrival?.name) return '到着：' + arrival.name;
  const arrived = mapArrivedDestination(state, byId);
  if (arrived) return '到着：' + arrived.marker.name;
  return base.mapRouteHeading(state, arrival, byId);
}

// Browsing stays the unchanged base rule. In the arrival state there is no
// active destination mark (no is-destination / aria-current), so the pin is
// offered by its short name again instead of looking like a route in progress.
export function mapSelectionState(state, selectedId, byId) {
  const arrived = mapArrivedDestination(state, byId);
  if (!arrived) return base.mapSelectionState(state, selectedId, byId);
  const view = base.mapSelectionState({ ...state, destination: null }, selectedId, byId);
  return { ...view, arrived: true, arrivedId: arrived.id };
}

// The follow action keeps the existing arrival branch ('到着表示を消す'), which
// clears the destination exactly as before; while travelling it is unchanged.
export function mapFollowState(state, arrival, byId) {
  const arrived = mapArrivedDestination(state, byId);
  if (!arrived) return base.mapFollowState(state, arrival, byId);
  return base.mapFollowState({ ...state, destination: null }, arrival ?? arrived.marker, byId);
}
